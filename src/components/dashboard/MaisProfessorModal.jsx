import { useMemo, useState, useEffect } from "react";
import {
  X, ChevronRight, Search, BookOpen, GraduationCap, User,
  LayoutGrid, Settings
} from "lucide-react";

import { useAuth } from "../../hooks/useAuth";
import { DISCIPLINAS_POR_ANO } from "../../utils/disciplinas";
import { useMaterias } from "../../hooks/useMaterias";
import { useTurmasDoProfessor } from "../../hooks/useTurmasDoProfessor";
import { segmentoAbrangeTurma, normalizarTurma } from "../../utils/turmas";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../../services/firebase";
import { useBottomSheet } from "../../hooks/useBottomSheet";

const ABAS = [
  ["materia", "Matéria", BookOpen],
  ["turma", "Turma", GraduationCap],
];
const normalizarBusca = (valor) => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");

function Item({ icon: Icon, titulo, subtitulo, onClick, expanded }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      className="flex w-full items-center gap-3 border-b border-gray-100 px-2 py-3 text-left transition-colors hover:bg-gray-50 active:bg-gray-100"
    >
      <Icon size={18} className="shrink-0 text-black" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{titulo}</span>
        {subtitulo && <span className="block truncate text-sm text-gray-400">{subtitulo}</span>}
      </span>
      <ChevronRight size={18} className="shrink-0 text-gray-300" />
    </button>
  );
}

function Vazio({ children }) {
  return <p className="py-8 text-center text-sm text-gray-400">{children}</p>;
}

export default function MaisProfessorModal({ onClose, onNavigate }) {
  const { closing, close } = useBottomSheet(onClose);
  const { user } = useAuth();
  const { materias } = useMaterias();
  const [aba, setAba] = useState("materia");
  const [busca, setBusca] = useState("");
  const [unidadeMateria, setUnidadeMateria] = useState("");
  const [materiaExpandida, setMateriaExpandida] = useState("");
  const [sincronismos, setSincronismos] = useState([]);

  useEffect(() => {
    let ativo = true;
    getDocs(collection(db, "sincronismos")).then((snapshot) => {
      if (ativo) setSincronismos(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).filter((item) => item.ativo !== false));
    }).catch((error) => console.error("Erro ao carregar sincronismos:", error));
    return () => { ativo = false; };
  }, []);

  const turmasPorUnidade = useTurmasDoProfessor(user);

  const disciplinas = useMemo(() => {
    if (!user) return [];
    const disciplinasDoUsuario = new Set(
      (Array.isArray(user.disciplinas) ? user.disciplinas : String(user.disciplinas || "").split(","))
        .map((item) => String(item).trim())
        .filter(Boolean)
    );
    const base = Object.fromEntries(materias.map((item) => [item.key, item]));
    const normalizarUn = (valor) => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
    const cards = new Map();

    sincronismos.forEach((sync) => {
      if (!disciplinasDoUsuario.has(sync.materia)) return;
      const segmentos = sync.segmentos || [];
      if (!segmentos.length) return;
      Object.entries(turmasPorUnidade).forEach(([unidade, turmas]) => {
        const unidadeNormalizada = normalizarUn(unidade);
        const unidadePermitida = sync.todasUnidades !== false || (sync.unidades || []).some((item) => normalizarUn(item) === unidadeNormalizada);
        const unidadeExcluida = (sync.unidadesExcluidas || []).some((item) => normalizarUn(item) === unidadeNormalizada);
        if (!unidadePermitida || unidadeExcluida) return;
        // A lista de turmas vem do vínculo do professor. Os segmentos do
        // sincronismo descrevem a planilha, não quais turmas ele leciona.
        const turmasCompativeis = turmas.filter((turma) =>
          segmentos.some((segmento) =>
            [turma.serie, turma.nome].filter(Boolean).some((referencia) =>
              segmentoAbrangeTurma(segmento, referencia)
            )
          )
        );
        if (!turmasCompativeis.length) return;
        const chave = `${sync.materia}:${sync.ano}:${unidadeNormalizada}`;
        const anterior = cards.get(chave);
        cards.set(chave, {
          key: sync.materia,
          ano: String(sync.ano),
          nome: base[sync.materia]?.nome || sync.materiaNome || sync.materia,
          unidade,
          turmas: [...new Map([...(anterior?.turmas || []), ...turmasCompativeis.map((turma) => turma.nome)].map((nome) => [normalizarTurma(nome), nome])).values()],
        });
      });
    });

    Object.entries(DISCIPLINAS_POR_ANO).forEach(([ano, lista]) => {
      disciplinasDoUsuario.forEach((key) => {
        if (!lista[key] || sincronismos.some((item) => item.materia === key)) return;
        Object.entries(turmasPorUnidade).forEach(([unidade, turmas]) => {
          const segmentosLegados = lista[key].abas || [];
          const turmasCompativeis = turmas.filter((turma) =>
            segmentosLegados.some((segmento) =>
              [turma.serie, turma.nome].filter(Boolean).some((referencia) =>
                segmentoAbrangeTurma(segmento, referencia)
              )
            )
          );
          if (!turmasCompativeis.length) return;
          const chave = `${key}:${ano}:${normalizarUn(unidade)}`;
          if (!cards.has(chave)) cards.set(chave, { key, ano, nome: base[key]?.nome || lista[key].nome || key, unidade, turmas: [...new Map(turmasCompativeis.map((turma) => [normalizarTurma(turma.nome), turma.nome])).values()] });
        });
      });
    });

    return [...cards.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || Number(a.ano) - Number(b.ano) || a.unidade.localeCompare(b.unidade, "pt-BR"));
  }, [user, sincronismos, materias, turmasPorUnidade]);

  const cardsMateria = useMemo(() => {
    return disciplinas.map((d) => ({ ...d, id: `${d.key}-${d.ano}-${d.unidade}`, turma: null, qtdTurmas: d.turmas.length }));
  }, [disciplinas]);

  const cardsTurma = useMemo(() => {
    return disciplinas.flatMap((d) => d.turmas.map((turma) => ({ ...d, id: `${d.key}-${d.ano}-${d.unidade}-${turma}`, turma, qtdTurmas: null })));
  }, [disciplinas]);

  const unidadesMateria = useMemo(
    () => [...new Set(cardsMateria.map((card) => card.unidade))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [cardsMateria]
  );
  const termo = normalizarBusca(busca);
  const bate = (...partes) =>
    !termo || normalizarBusca(partes.filter(Boolean).join(" ")).includes(termo);

  const abrir = (card) => {
    onNavigate?.(card);
    close();
  };

  const trocarAba = (id) => {
    setAba(id);
    setBusca("");
    setMateriaExpandida("");
  };

  const materiasFiltradas = cardsMateria.filter((c) =>
    (!unidadeMateria || normalizarBusca(c.unidade) === normalizarBusca(unidadeMateria))
      && bate(c.nome, c.unidade)
  );
  const turmasFiltradas = cardsTurma.filter((c) => bate(c.turma, c.nome, c.unidade));
  const titulo = "Mais";

  return (
    <div
      className={`bottom-sheet-backdrop fixed inset-0 z-[200] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${closing ? "is-closing" : ""}`}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
    >
      <div
        className={`bottom-sheet-panel max-h-[94dvh] w-full max-w-3xl overflow-y-auto rounded-t-[28px] border border-gray-100 bg-white p-5 pb-[max(24px,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.12)] sm:p-8 ${closing ? "is-closing" : ""}`}
        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        onClick={(e) => e.stopPropagation()}
      >
        <style>{`::-webkit-scrollbar { display: none; }`}</style>

        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <LayoutGrid size={19} className="shrink-0 text-black" />
            <h2 className="truncate text-xl font-extrabold">{titulo}</h2>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Fechar"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f2f2f2]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mb-5"><h3 className="text-base font-semibold text-gray-950">O que você gostaria de acessar?</h3><p className="mt-1 text-sm text-gray-500">Busque suas matérias ou turmas.</p></div>

        <>
          <div className="mb-4 flex rounded-2xl bg-[#f2f2f2] p-1">
            {ABAS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => trocarAba(id)}
                className={`flex-1 rounded-xl py-3 text-sm font-semibold transition-colors ${
                  aba === id ? "bg-white shadow-sm" : "text-gray-400"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </>

        <label className="mb-3 flex items-center gap-3 rounded-2xl bg-[#f2f2f2] px-4 py-3">
          <Search size={18} className="text-gray-400" />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar..."
            className="min-w-0 flex-1 bg-transparent text-[16px] outline-none"
          />
        </label>

        {aba === "materia" && (
          <label className="mb-3 flex items-center gap-3 rounded-2xl bg-[#f2f2f2] px-4 py-3">
            <span className="shrink-0 text-sm font-semibold text-gray-500">Unidade</span>
            <select
              value={unidadeMateria}
              onChange={(event) => setUnidadeMateria(event.target.value)}
              className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-gray-900 outline-none"
              aria-label="Filtrar matérias por unidade"
            >
              <option value="">Todas as unidades</option>
              {unidadesMateria.map((unidade) => <option key={unidade} value={unidade}>{unidade}</option>)}
            </select>
          </label>
        )}

        <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
          {aba === "materia" && (
            <>
              {materiasFiltradas.map((c) => (
                <div key={c.id} className="rounded-xl border-b border-gray-100">
                  <Item
                    icon={BookOpen}
                    titulo={c.nome}
                    subtitulo={`${c.ano} · ${c.unidade} · ${c.qtdTurmas} ${c.qtdTurmas === 1 ? "turma" : "turmas"}`}
                    onClick={() => setMateriaExpandida((atual) => atual === c.id ? "" : c.id)}
                    expanded={materiaExpandida === c.id}
                  />
                  {materiaExpandida === c.id && (
                    <div className="mb-2 ml-8 border-l-2 border-gray-100 pl-2">
                      {c.turmas.map((turma) => (
                        <button
                          key={turma}
                          type="button"
                          onClick={() => abrir({ ...c, turma })}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-gray-700 transition hover:bg-gray-50"
                        >
                          <GraduationCap size={16} className="shrink-0 text-gray-500" />
                          <span className="min-w-0 flex-1 truncate">{turma}</span>
                          <ChevronRight size={16} className="shrink-0 text-gray-300" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {materiasFiltradas.length === 0 && <Vazio>Nenhuma matéria encontrada.</Vazio>}
            </>
          )}

          {aba === "turma" && (
            <>
              {turmasFiltradas.map((c) => (
                <Item
                  key={c.id}
                  icon={GraduationCap}
                  titulo={c.turma}
                  subtitulo={`${c.nome} · ${c.ano} · ${c.unidade}`}
                  onClick={() => abrir(c)}
                />
              ))}
              {turmasFiltradas.length === 0 && <Vazio>Nenhuma turma encontrada.</Vazio>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
