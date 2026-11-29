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

const ABAS = [
  ["materia", "Matéria", BookOpen],
  ["turma", "Turma", GraduationCap],
  ["unidade", "Unidade", Building2],
];

function Item({ icon: Icon, titulo, subtitulo, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-4 rounded-2xl bg-[#f2f2f2] px-4 py-3 text-left transition-transform active:scale-[0.99]"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-black">
        <Icon size={20} />
      </span>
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
  const { user } = useAuth();
  const { materias } = useMaterias();
  const [aba, setAba] = useState("materia");
  const [busca, setBusca] = useState("");
  const [unidadeSel, setUnidadeSel] = useState(null);
  const [sincronismos, setSincronismos] = useState([]);

  useEffect(() => onSnapshot(collection(db, "sincronismos"), (snapshot) => {
    setSincronismos(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).filter((item) => item.ativo !== false));
  }, (error) => console.error("Erro ao carregar sincronismos:", error)), []);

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
      const lista = new Map(Object.entries(turmasPorUnidade).map(([nome, turmas]) => [nome, turmas.length]));
      const perfilUnidades = Array.isArray(user?.unidade) ? user.unidade : String(user?.unidade || "").split(",");
      perfilUnidades.map((nome) => String(nome).trim()).filter(Boolean).forEach((nome) => {
        if (!lista.has(nome)) lista.set(nome, 0);
      });
      return [...lista.entries()]
        .map(([nome, qtd]) => ({ nome, qtd }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    },
    [turmasPorUnidade, user?.unidade]
  );

  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const bate = (...partes) =>
    !termo || partes.filter(Boolean).join(" ").toLocaleLowerCase("pt-BR").includes(termo);

  const abrir = (card) => {
    onNavigate?.(card);
    onClose();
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
      className="fixed inset-0 z-[200] flex items-end justify-center bg-black/50 backdrop-blur-sm p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] sm:rounded-[28px] bg-white p-5"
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
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-yellow-100 text-yellow-800">
                <LayoutGrid size={20} />
              </div>
            )}
            <h2 className="truncate text-xl font-extrabold">{titulo}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f2f2f2]"
          >
            <X size={18} />
          </button>
        </div>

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

        <div className="mb-3 flex items-center gap-3 rounded-2xl bg-[#f2f2f2] px-4 py-3">
          <Search size={18} className="text-gray-400" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar..."
            className="flex-1 bg-transparent text-[16px] outline-none"
          />
        </div>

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
