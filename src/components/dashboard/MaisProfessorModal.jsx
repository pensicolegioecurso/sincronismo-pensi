import { useMemo, useState, useEffect, useRef } from "react";
import {
  ChevronLeft, ChevronRight, Search, BookOpen, GraduationCap,
  Layers, MapPin, ArrowUpRight,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useTurmasDoProfessor } from "../../hooks/useTurmasDoProfessor";
import { segmentoAbrangeTurma, normalizarTurma } from "../../utils/turmas";
import { professorPodeLecionarMateriaNaTurma } from "../../utils/vinculosTurmaMateria";
import { obterAnoLetivoAtual, obterValorPorAno } from "../../utils/anoLetivo";
import { obterSincronismosDasMaterias } from "../../services/sincronismos";
import { useMaterias } from "../../hooks/useMaterias";
import { proximaImagemDashboard } from "./dashboardImages";

const normalizarBusca = (valor) => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");

export default function MaisProfessorModal({ onClose, onNavigate, onScreenChange, inline = false, abaInicial = "materia" }) {
  const { user } = useAuth();
  const [busca, setBusca] = useState("");
  const [sincronismos, setSincronismos] = useState([]);
  const [aba, setAba] = useState(abaInicial);
  const [materiaExpandida, setMateriaExpandida] = useState("");
  const [unidadeExpandida, setUnidadeExpandida] = useState("");
  const opcoesRef = useRef(null);
  const professor = user;
  const { materias: materiasCadastradas = [] } = useMaterias({
    enabled: Boolean(user?.uid),
    anoLetivo: obterAnoLetivoAtual(),
  });
  const nomesMaterias = useMemo(() => new Map(materiasCadastradas.flatMap((materia) => [
    ...(materia.key ? [[String(materia.key), materia.nome]] : []),
    ...(materia.id ? [[String(materia.id), materia.nome]] : []),
  ])), [materiasCadastradas]);
  const professorComVinculosAprovados = useMemo(() => {
    if (!professor) return null;
    const anoLetivo = obterAnoLetivoAtual();
    const materiasDoAno = obterValorPorAno(
      professor.disciplinasPorAno,
      anoLetivo,
      professor.disciplinas || []
    );
    const materiasDoPerfil = Array.isArray(materiasDoAno)
      ? materiasDoAno
      : String(materiasDoAno || "").split(",");
    const materiasDeTurma = (Array.isArray(professor.vinculosTurmaMateria) ? professor.vinculosTurmaMateria : [])
      .map((vinculo) => vinculo?.materiaKey);
    const materiasAprovadas = Object.keys(professor.disciplinasVinculadasEm || {});
    const disciplinas = [...new Set([...materiasDoPerfil, ...materiasDeTurma, ...materiasAprovadas]
      .map((materia) => String(materia || "").trim())
      .filter(Boolean))];
    return { ...professor, disciplinas };
  }, [professor]);

  useEffect(() => {
    onScreenChange?.();
  }, [aba, onScreenChange]);

  const turmasPorUnidade = useTurmasDoProfessor(professorComVinculosAprovados);

  useEffect(() => {
    const materiasDoProfessor = professorComVinculosAprovados?.disciplinas || [];
    if (!user?.uid || !materiasDoProfessor.length) {
      setSincronismos([]);
      return undefined;
    }
    let ativo = true;
    obterSincronismosDasMaterias(materiasDoProfessor).then((lista) => {
      if (ativo) setSincronismos(lista);
    }).catch((error) => console.error("Erro ao carregar sincronismos do professor:", error));
    return () => { ativo = false; };
  }, [user?.uid, professorComVinculosAprovados]);

  const disciplinas = useMemo(() => {
    if (!professorComVinculosAprovados) return [];
    const disciplinasDoUsuario = new Set(
      professorComVinculosAprovados.disciplinas
        .map((item) => String(item).trim())
        .filter(Boolean)
    );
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
        const turmasCompativeis = turmas.filter((turma) =>
          professorPodeLecionarMateriaNaTurma(professorComVinculosAprovados, sync.materia, unidade, turma.nome)
          && segmentos.some((segmento) =>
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
          nome: nomesMaterias.get(String(sync.materia)) || sync.materiaNome || sync.materia,
          unidade,
          turmas: [...new Map([...(anterior?.turmas || []), ...turmasCompativeis.map((turma) => turma.nome)].map((nome) => [normalizarTurma(nome), nome])).values()],
        });
      });
    });

    return [...cards.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || Number(a.ano) - Number(b.ano) || a.unidade.localeCompare(b.unidade, "pt-BR"));
  }, [professorComVinculosAprovados, sincronismos, turmasPorUnidade, nomesMaterias]);

  const cardsMateria = useMemo(() => disciplinas.map((d) => ({ ...d, id: `${d.key}-${d.ano}-${d.unidade}`, turma: null, qtdTurmas: d.turmas.length })), [disciplinas]);
  const cardsTurma = useMemo(() => disciplinas.flatMap((d) => d.turmas.map((turma) => ({ ...d, id: `${d.key}-${d.ano}-${d.unidade}-${turma}`, turma, qtdTurmas: null }))), [disciplinas]);
  const unidadesDisponiveis = useMemo(() => {
    const unidades = new Map();
    cardsMateria.forEach((materia) => {
      const chave = normalizarBusca(materia.unidade);
      if (!unidades.has(chave)) unidades.set(chave, { id: chave, nome: materia.unidade, materias: [] });
      unidades.get(chave).materias.push(materia);
    });
    return [...unidades.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [cardsMateria]);

  const termo = normalizarBusca(busca);
  const bate = (...partes) => !termo || normalizarBusca(partes.filter(Boolean).join(" ")).includes(termo);

  const abrir = (card) => {
    onNavigate?.(card);
    onClose();
  };

  const materiasFiltradas = cardsMateria.filter((c) => bate(c.nome, c.unidade));
  const turmasFiltradas = cardsTurma.filter((c) => bate(c.turma, c.nome, c.unidade));
  const unidadesFiltradas = unidadesDisponiveis.filter((unidade) =>
    bate(unidade.nome, ...unidade.materias.flatMap((materia) => [materia.nome, ...materia.turmas]))
  );
  const materiaSelecionada = materiasFiltradas.find((item) => item.id === materiaExpandida);
  const unidadeSelecionada = unidadesFiltradas.find((item) => item.id === unidadeExpandida);

  const rolarCarrossel = (ref, direcao) => {
    ref.current?.scrollBy({ left: direcao * 260, behavior: "smooth" });
  };

  return (
    <div className={`${inline ? "min-h-full w-full" : "fixed inset-0 overflow-y-auto"} flex flex-col bg-white animate-fade-in`}>
      <div className="mx-auto flex w-full max-w-[1100px] flex-1 flex-col p-5">
        <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#111]">Sincronismos</h1>
            <p className="mt-1 text-sm text-gray-500">Encontre os sincronismos disponíveis para suas matérias e turmas.</p>
          </div>
          <label className="relative w-full sm:w-[320px]">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
            <span className="sr-only">Buscar sincronismos</span>
            <input
              type="search"
              placeholder="Buscar matéria, turma ou unidade"
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-white py-2.5 pl-11 pr-4 text-sm outline-none transition focus:border-gray-400 focus:ring-1 focus:ring-gray-400"
            />
          </label>
          {!inline && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-600 transition hover:bg-gray-50"
            >
              Fechar
            </button>
          )}
        </header>

        <section className="mb-8">
          <div className="mb-3">
            <h2 className="text-base font-semibold text-gray-950">Explorar por</h2>
            <p className="mt-0.5 text-xs text-gray-500">Escolha como quer encontrar seus conteúdos.</p>
          </div>
          <div className="inline-flex max-w-full rounded-xl border border-gray-200 bg-gray-100 p-1">
            {[
              { id: "materia", label: "Matéria", Icone: BookOpen },
              { id: "turma", label: "Turma", Icone: GraduationCap },
              { id: "unidade", label: "Unidade", Icone: MapPin },
            ].map(({ id, label, Icone }) => (
              <button
                type="button"
                key={id}
                onClick={() => {
                  setAba(id);
                  setBusca("");
                  setMateriaExpandida("");
                  setUnidadeExpandida("");
                }}
                aria-pressed={aba === id}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                  aba === id ? "bg-white text-gray-950 shadow-sm" : "text-gray-500 hover:text-gray-900"
                }`}
              >
                <Icone size={16} />
                Explorar por {label.toLocaleLowerCase("pt-BR")}
              </button>
            ))}
          </div>
        </section>

        <section className="min-w-0">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-gray-950">Para você</h2>
              <p className="mt-0.5 text-xs text-gray-500">
                {aba === "materia"
                  ? "Sincronismos organizados por matéria."
                  : aba === "turma"
                    ? "Acesse os sincronismos de cada turma."
                    : "Escolha uma unidade para ver as matérias e turmas disponíveis."}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => rolarCarrossel(opcoesRef, -1)} aria-label="Opções anteriores" className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50">
                <ChevronLeft size={17} />
              </button>
              <button type="button" onClick={() => rolarCarrossel(opcoesRef, 1)} aria-label="Próximas opções" className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50">
                <ChevronRight size={17} />
              </button>
            </div>
          </div>

          {aba === "materia" ? (
            <>
              <div ref={opcoesRef} className="flex snap-x gap-3 overflow-x-auto pb-3 hide-scrollbar">
                {materiasFiltradas.map((item, index) => {
                  const selecionada = materiaExpandida === item.id;
                  return (
                    <article key={item.id} className={`w-[220px] shrink-0 snap-start overflow-hidden rounded-2xl border bg-white transition ${selecionada ? "border-gray-900 shadow-sm" : "border-gray-200"}`}>
                      <div className="relative h-[100px] overflow-hidden">
                        <img src={proximaImagemDashboard()} alt="" className="h-full w-full object-cover" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent" />
                        <span className="absolute bottom-2 left-2 flex h-9 w-9 items-center justify-center rounded-xl border border-white/40 bg-white/90 text-gray-800 backdrop-blur">
                          <BookOpen size={18} strokeWidth={1.6} />
                        </span>
                      </div>
                      <div className="flex min-h-[140px] flex-col p-4">
                        <h3 className="truncate text-sm font-semibold text-gray-950">{item.nome}</h3>
                        <p className="mt-1 truncate text-xs text-gray-500">{item.unidade} · {item.ano}</p>
                        <p className="mt-2 text-xs text-gray-500">{item.qtdTurmas} {item.qtdTurmas === 1 ? "turma disponível" : "turmas disponíveis"}</p>
                        <button
                          type="button"
                          onClick={() => setMateriaExpandida((atual) => atual === item.id ? "" : item.id)}
                          aria-expanded={selecionada}
                          className="mt-auto flex w-full items-center justify-center gap-1.5 rounded-lg bg-black py-2 text-xs font-semibold text-white transition hover:bg-gray-800"
                        >
                          {selecionada ? "Fechar turmas" : "Ver turmas"}
                          <ArrowUpRight size={14} />
                        </button>
                      </div>
                    </article>
                  );
                })}
                {materiasFiltradas.length === 0 && (
                  <div className="w-full rounded-xl border border-dashed border-gray-200 py-10 text-center text-sm text-gray-500">
                    Nenhuma matéria encontrada.
                  </div>
                )}
              </div>
              {materiaSelecionada && (
                <div className="mt-2 rounded-2xl border border-gray-200 bg-gray-50/70 p-4 sm:p-5">
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-gray-950">{materiaSelecionada.nome}</h3>
                      <p className="mt-1 flex items-center gap-1 text-xs text-gray-500">
                        <MapPin size={13} /> {materiaSelecionada.unidade} · {materiaSelecionada.ano}
                      </p>
                    </div>
                    <Layers size={17} className="shrink-0 text-gray-400" />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {materiaSelecionada.turmas.map((turma) => (
                      <button
                        key={turma}
                        type="button"
                        onClick={() => abrir({ ...materiaSelecionada, turma })}
                        className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-left text-sm font-medium text-gray-700 transition hover:border-gray-400 hover:text-gray-950"
                      >
                        <span className="truncate">{turma}</span>
                        <ChevronRight size={16} className="shrink-0 text-gray-400" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : aba === "turma" ? (
            <div ref={opcoesRef} className="flex snap-x gap-3 overflow-x-auto pb-3 hide-scrollbar">
              {turmasFiltradas.map((item, index) => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => abrir(item)}
                  className="group w-[220px] shrink-0 snap-start overflow-hidden rounded-2xl border border-gray-200 bg-white text-left transition hover:border-gray-400 hover:shadow-sm"
                >
                  <div className="relative h-[100px] overflow-hidden">
                    <img src={proximaImagemDashboard()} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent" />
                    <span className="absolute bottom-2 left-2 flex h-9 w-9 items-center justify-center rounded-xl border border-white/40 bg-white/90 text-gray-800 backdrop-blur">
                      <GraduationCap size={19} strokeWidth={1.6} />
                    </span>
                  </div>
                  <span className="flex min-h-[140px] flex-col p-4">
                    <span className="truncate text-sm font-semibold text-gray-950">{item.turma}</span>
                    <span className="mt-1 truncate text-xs text-gray-500">{item.nome} · {item.ano}</span>
                    <span className="mt-1 flex items-center gap-1 truncate text-xs text-gray-500"><MapPin size={12} /> {item.unidade}</span>
                    <span className="mt-auto flex items-center gap-1 pt-3 text-xs font-semibold text-gray-900">
                      Acessar <ChevronRight size={14} />
                    </span>
                  </span>
                </button>
              ))}
              {turmasFiltradas.length === 0 && (
                <div className="w-full rounded-xl border border-dashed border-gray-200 py-10 text-center text-sm text-gray-500">
                  Nenhuma turma encontrada.
                </div>
              )}
            </div>
          ) : (
            <>
              <div ref={opcoesRef} className="flex snap-x gap-3 overflow-x-auto pb-3 hide-scrollbar">
                {unidadesFiltradas.map((unidade) => {
                  const selecionada = unidadeExpandida === unidade.id;
                  const totalTurmas = unidade.materias.reduce((total, materia) => total + materia.turmas.length, 0);
                  return (
                    <article key={unidade.id} className={`w-[220px] shrink-0 snap-start overflow-hidden rounded-2xl border bg-white transition ${selecionada ? "border-gray-900 shadow-sm" : "border-gray-200"}`}>
                      <div className="relative h-[100px] overflow-hidden">
                        <img src={proximaImagemDashboard()} alt="" className="h-full w-full object-cover" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent" />
                        <span className="absolute bottom-2 left-2 flex h-9 w-9 items-center justify-center rounded-xl border border-white/40 bg-white/90 text-gray-800 backdrop-blur">
                          <MapPin size={18} strokeWidth={1.6} />
                        </span>
                      </div>
                      <div className="flex min-h-[140px] flex-col p-4">
                        <h3 className="truncate text-sm font-semibold text-gray-950">{unidade.nome}</h3>
                        <p className="mt-2 text-xs text-gray-500">{unidade.materias.length} matérias · {totalTurmas} turmas</p>
                        <button
                          type="button"
                          onClick={() => setUnidadeExpandida((atual) => atual === unidade.id ? "" : unidade.id)}
                          aria-expanded={selecionada}
                          className="mt-auto flex w-full items-center justify-center gap-1.5 rounded-lg bg-black py-2 text-xs font-semibold text-white transition hover:bg-gray-800"
                        >
                          {selecionada ? "Fechar matérias" : "Ver matérias"}
                          <ArrowUpRight size={14} />
                        </button>
                      </div>
                    </article>
                  );
                })}
                {unidadesFiltradas.length === 0 && (
                  <div className="w-full rounded-xl border border-dashed border-gray-200 py-10 text-center text-sm text-gray-500">
                    Nenhuma unidade encontrada.
                  </div>
                )}
              </div>
              {unidadeSelecionada && (
                <div className="mt-2 space-y-3 rounded-2xl border border-gray-200 bg-gray-50/70 p-4 sm:p-5">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-950">{unidadeSelecionada.nome}</h3>
                    <p className="mt-1 text-xs text-gray-500">Escolha a matéria e a turma para abrir o calendário.</p>
                  </div>
                  {unidadeSelecionada.materias.map((materia) => (
                    <section key={materia.id} className="rounded-xl border border-gray-200 bg-white p-3">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <h4 className="truncate text-sm font-semibold text-gray-900">{materia.nome} · {materia.ano}</h4>
                        <span className="shrink-0 text-xs text-gray-500">{materia.qtdTurmas} turmas</span>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {materia.turmas.map((turma) => (
                          <button
                            key={`${materia.id}-${turma}`}
                            type="button"
                            onClick={() => abrir({ ...materia, turma })}
                            className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 px-3 py-2.5 text-left text-sm font-medium text-gray-700 transition hover:border-gray-400 hover:text-gray-950"
                          >
                            <span className="truncate">{turma}</span>
                            <ChevronRight size={16} className="shrink-0 text-gray-400" />
                          </button>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}