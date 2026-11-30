import { useMemo, useState, useEffect } from "react";
import {
  X, ChevronLeft, ChevronRight, Search, BookOpen, GraduationCap, Building2, User,
  LayoutGrid, Settings
} from "lucide-react";

import { useAuth } from "../../hooks/useAuth";
import { DISCIPLINAS_POR_ANO } from "../../utils/disciplinas";
import { useMaterias } from "../../hooks/useMaterias";
import { useTurmasDoProfessor } from "../../hooks/useTurmasDoProfessor";
import { segmentoCorrespondeATurma } from "../../utils/turmas";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../../services/firebase";
import { useBottomSheet } from "../../hooks/useBottomSheet";

const ABAS = [
  ["materia", "Matéria", BookOpen],
  ["turma", "Turma", GraduationCap],
  ["unidade", "Unidade", Building2],
];
const normalizarBusca = (valor) => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");

function Item({ icon: Icon, titulo, subtitulo, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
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
  const [unidadeSel, setUnidadeSel] = useState(null);
  const [sincronismos, setSincronismos] = useState([]);
  const [turmasBanco, setTurmasBanco] = useState([]);

  useEffect(() => onSnapshot(collection(db, "sincronismos"), (snapshot) => {
    setSincronismos(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).filter((item) => item.ativo !== false));
  }, (error) => console.error("Erro ao carregar sincronismos:", error)), []);

  useEffect(() => onSnapshot(collection(db, "turmas_escolares"), (snapshot) => {
    setTurmasBanco(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
  }, (error) => console.error("Erro ao carregar turmas cadastradas:", error)), []);

  const turmasPorUnidade = useTurmasDoProfessor(user);

  const disciplinas = useMemo(() => {
    if (!user) return [];
    const disciplinasDoUsuario = new Set(Array.isArray(user.disciplinas) ? user.disciplinas : []);
    const base = Object.fromEntries(materias.map((item) => [item.key, item]));
    const normalizarUn = (valor) => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
    const cards = new Map();

    sincronismos.forEach((sync) => {
      const segmentos = sync.segmentos || [];
      if (!segmentos.length) return;
      Object.entries(turmasPorUnidade).forEach(([unidade, turmas]) => {
        const unidadeNormalizada = normalizarUn(unidade);
        const unidadePermitida = sync.todasUnidades !== false || (sync.unidades || []).some((item) => normalizarUn(item) === unidadeNormalizada);
        const unidadeExcluida = (sync.unidadesExcluidas || []).some((item) => normalizarUn(item) === unidadeNormalizada);
        if (!unidadePermitida || unidadeExcluida) return;
        // O cadastro antigo de turmas nem sempre tem a série preenchida em
        // turmas_escolares. Ainda assim, o nome da turma (ex.: "6º ano A - M")
        // contém a série e precisa ser associado ao segmento do sincronismo.
        const turmasCompativeis = turmas.filter((turma) =>
          segmentos.some((segmento) =>
            [turma.serie, turma.nome].filter(Boolean).some((referencia) =>
              segmentoCorrespondeATurma(segmento, referencia)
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
          turmas: [...new Set([...(anterior?.turmas || []), ...turmasCompativeis.map((turma) => turma.nome)])],
        });
      });
    });

    Object.entries(DISCIPLINAS_POR_ANO).forEach(([ano, lista]) => {
      disciplinasDoUsuario.forEach((key) => {
        if (!lista[key] || sincronismos.some((item) => item.materia === key && String(item.ano) === ano)) return;
        Object.entries(turmasPorUnidade).forEach(([unidade, turmas]) => {
          if (!turmas.length) return;
          const chave = `${key}:${ano}:${normalizarUn(unidade)}`;
          if (!cards.has(chave)) cards.set(chave, { key, ano, nome: base[key]?.nome || lista[key].nome || key, unidade, turmas: turmas.map((turma) => turma.nome) });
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

  const unidades = useMemo(
    () => {
      const normalizar = (valor) => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");
      const perfilUnidades = Array.isArray(user?.unidade) ? user.unidade : String(user?.unidade || "").split(",");
      const nomes = [...new Set([...Object.keys(turmasPorUnidade), ...perfilUnidades.map((nome) => String(nome).trim()).filter(Boolean)])];
      return nomes
        .map((nome) => {
          const classes = turmasBanco.filter((item) => normalizar(item.unidade) === normalizar(nome));
          const unicas = new Set(classes.map((item) => `${normalizar(item.turma)}|${normalizar(item.serie)}|${item.turno || ""}`));
          return { nome, qtd: unicas.size };
        })
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    },
    [turmasPorUnidade, user?.unidade, turmasBanco]
  );

  const turmasDaUnidade = useMemo(() => turmasBanco
    .filter((item) => normalizarBusca(item.unidade) === normalizarBusca(unidadeSel) && (!busca || normalizarBusca(`${item.turma} ${item.serie} ${item.turno}`).includes(normalizarBusca(busca))))
    .sort((a, b) => String(a.serie || "").localeCompare(String(b.serie || ""), "pt-BR") || String(a.turma || "").localeCompare(String(b.turma || ""), "pt-BR")), [turmasBanco, unidadeSel, busca]);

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
    setUnidadeSel(null);
  };

  const materiasFiltradas = cardsMateria.filter((c) => bate(c.nome, c.unidade));
  const turmasFiltradas = cardsTurma.filter((c) => bate(c.turma, c.nome, c.unidade));
  const unidadesFiltradas = unidades.filter((u) => bate(u.nome));
  const materiasDaUnidade = cardsMateria.filter(
    (c) => c.unidade === unidadeSel && bate(c.nome)
  );

  const titulo = unidadeSel || "Mais";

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
            {unidadeSel ? (
              <button
                type="button"
                onClick={() => { setUnidadeSel(null); setBusca(""); }}
                aria-label="Voltar"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f2f2f2]"
              >
                <ChevronLeft size={18} />
              </button>
            ) : (
              <LayoutGrid size={19} className="shrink-0 text-black" />
            )}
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

        {!unidadeSel && <div className="mb-5"><h3 className="text-base font-semibold text-gray-950">O que você gostaria de acessar?</h3><p className="mt-1 text-sm text-gray-500">Busque suas matérias, turmas ou unidades.</p></div>}

        {!unidadeSel && (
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
        )}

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

        <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
          {aba === "materia" && !unidadeSel && (
            <>
              {materiasFiltradas.map((c) => (
                <Item
                  key={c.id}
                  icon={BookOpen}
                  titulo={c.nome}
                  subtitulo={`${c.ano} · ${c.unidade} · ${c.qtdTurmas} ${c.qtdTurmas === 1 ? "turma" : "turmas"}`}
                  onClick={() => abrir(c)}
                />
              ))}
              {materiasFiltradas.length === 0 && <Vazio>Nenhuma matéria encontrada.</Vazio>}
            </>
          )}

          {aba === "turma" && !unidadeSel && (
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

          {aba === "unidade" && !unidadeSel && (
            <>
              {unidadesFiltradas.map((u) => (
                <Item
                  key={u.nome}
                  icon={Building2}
                  titulo={u.nome}
                  subtitulo={`${u.qtd} ${u.qtd === 1 ? "turma" : "turmas"}`}
                  onClick={() => { setUnidadeSel(u.nome); setBusca(""); }}
                />
              ))}
              {unidadesFiltradas.length === 0 && <Vazio>Nenhuma unidade encontrada.</Vazio>}
            </>
          )}

          {unidadeSel && (
            <>
              {turmasDaUnidade.map((turma) => <Item key={`turma-${turma.id}`} icon={GraduationCap} titulo={turma.turma || "Turma sem nome"} subtitulo={`${turma.serie || "Série não informada"} · ${turma.turno === "M" ? "Manhã" : turma.turno === "T" ? "Tarde" : "Turno não informado"}${turma.ativo === false ? " · Inativa" : ""}`} />)}
              {turmasDaUnidade.length === 0 && <Vazio>Nenhuma turma cadastrada no banco para esta unidade.</Vazio>}
              {materiasDaUnidade.map((c) => (
                <Item
                  key={c.id}
                  icon={BookOpen}
                  titulo={c.nome}
                  subtitulo={`${c.qtdTurmas} ${c.qtdTurmas === 1 ? "turma" : "turmas"}`}
                  onClick={() => abrir(c)}
                />
              ))}
              {materiasDaUnidade.length === 0 && <Vazio>Nenhuma matéria encontrada.</Vazio>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
