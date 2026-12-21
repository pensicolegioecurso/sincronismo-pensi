import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Send } from "lucide-react";
import { carregarMaterias } from "../../services/materias";
import { criarSolicitacaoVinculo } from "../../services/teacherAffiliationRequests";
import { normalizarUnidade } from "../../utils/turmas";
import { useDadosCadastroPublicos } from "../../hooks/useDadosCadastroPublicos";
import BottomSheetShell from "./BottomSheetShell";

function normalizarLista(valor) {
  if (Array.isArray(valor)) return valor.map((item) => String(item).trim()).filter(Boolean);
  if (typeof valor === "string") return valor.split(",").map((item) => item.trim()).filter(Boolean);
  return [];
}

export default function TeacherAffiliationRequestModal({ open, onClose, user }) {
  const {
    unidades,
    turmas,
    carregando: carregandoCadastro,
    erro: erroCadastro,
  } = useDadosCadastroPublicos();
  const [materias, setMaterias] = useState([]);
  const [unidadesSelecionadas, setUnidadesSelecionadas] = useState([]);
  const [turmasSelecionadas, setTurmasSelecionadas] = useState({});
  const [materiasPorTurma, setMateriasPorTurma] = useState({});
  const [disciplinasSelecionadas, setDisciplinasSelecionadas] = useState([]);
  const [tipoSolicitacao, setTipoSolicitacao] = useState("turma");
  const [carregandoMaterias, setCarregandoMaterias] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [erroMaterias, setErroMaterias] = useState("");
  const [sucesso, setSucesso] = useState(false);

  useEffect(() => {
    let ativo = true;

    carregarMaterias().then((listaMaterias) => {
      if (ativo) setMaterias(listaMaterias);
    }).catch((error) => {
      console.error("Erro ao carregar matérias para solicitação de vínculo:", error);
      if (ativo) setErroMaterias("Não foi possível carregar as matérias. Tente novamente.");
    }).finally(() => {
      if (ativo) setCarregandoMaterias(false);
    });

    return () => { ativo = false; };
  }, []);

  const turmasNormalizadas = useMemo(() => turmas
    .map((item) => ({ ...item, turma: String(item.turma || item.nome || "").trim() }))
    .filter((item) => item.turma), [turmas]);
  const carregando = carregandoCadastro || carregandoMaterias;
  const erroOpcoes = erroCadastro || erroMaterias;
  const disciplinasAtuais = useMemo(() => new Set(normalizarLista(user?.disciplinas)), [user?.disciplinas]);
  const materiasDisponiveis = materias.filter((materia) => !disciplinasAtuais.has(materia.key));
  const materiasDoProfessor = [...disciplinasAtuais].map((key) => (
    materias.find((materia) => materia.key === key) || { key, nome: key }
  ));
  const chaveTurmaSelecionada = (unidade, turmaId) => `${normalizarUnidade(unidade)}::${turmaId}`;

  const fecharSolicitacao = () => {
    if (sucesso) {
      setSucesso(false);
      setErro("");
    }
    onClose?.();
  };

  const alternarUnidade = (unidade) => {
    setUnidadesSelecionadas((atuais) => atuais.includes(unidade)
      ? atuais.filter((item) => item !== unidade)
      : [...atuais, unidade]);
    setTurmasSelecionadas((atuais) => ({ ...atuais, [unidade]: [] }));
    setMateriasPorTurma((atuais) => Object.fromEntries(
      Object.entries(atuais).filter(([chave]) => !chave.startsWith(`${normalizarUnidade(unidade)}::`))
    ));
  };

  const alternarTurma = (unidade, turmaId) => {
    const selecionada = (turmasSelecionadas[unidade] || []).includes(turmaId);
    if (selecionada) {
      setMateriasPorTurma((materiasAtuais) => {
        const atualizadas = { ...materiasAtuais };
        delete atualizadas[chaveTurmaSelecionada(unidade, turmaId)];
        return atualizadas;
      });
    }
    setTurmasSelecionadas((atuais) => {
      const lista = atuais[unidade] || [];
      return {
        ...atuais,
        [unidade]: selecionada ? lista.filter((item) => item !== turmaId) : [...lista, turmaId],
      };
    });
  };

  const alternarMateriaDaTurma = (unidade, turmaId, materiaKey) => {
    const chave = chaveTurmaSelecionada(unidade, turmaId);
    setMateriasPorTurma((atuais) => {
      const selecionadas = atuais[chave] || [];
      return {
        ...atuais,
        [chave]: selecionadas.includes(materiaKey)
          ? selecionadas.filter((key) => key !== materiaKey)
          : [...selecionadas, materiaKey],
      };
    });
  };

  const enviarSolicitacao = async (event) => {
    event.preventDefault();
    setErro("");
    const turmasSolicitadas = tipoSolicitacao === "turma" ? unidadesSelecionadas.map((unidade) => ({
      unidade,
      turmas: (turmasSelecionadas[unidade] || [])
        .map((id) => turmasNormalizadas.find((item) => normalizarUnidade(item.unidade) === normalizarUnidade(unidade) && item.id === id))
        .filter(Boolean)
        .map((turma) => ({
          id: turma.id,
          nome: turma.turma,
          serie: turma.serie || "",
          disciplinas: (materiasPorTurma[chaveTurmaSelecionada(unidade, turma.id)] || [])
            .map((key) => materiasDoProfessor.find((materia) => materia.key === key))
            .filter(Boolean)
            .map(({ key, nome }) => ({ key, nome })),
        })),
    })).filter((grupo) => grupo.turmas.length) : [];
    const disciplinasSolicitadas = tipoSolicitacao === "materia"
      ? materias
        .filter((materia) => disciplinasSelecionadas.includes(materia.key))
        .map(({ key, nome }) => ({ key, nome }))
      : [];

    if (!turmasSolicitadas.length && !disciplinasSolicitadas.length) {
      setErro("Escolha ao menos uma turma ou matéria para solicitar.");
      return;
    }
    if (turmasSolicitadas.some((grupo) => grupo.turmas.some((turma) => !turma.disciplinas.length))) {
      setErro("Selecione ao menos uma matéria que você já leciona para cada turma.");
      return;
    }

    setSalvando(true);
    try {
      await criarSolicitacaoVinculo({
        professor: user,
        turmasSolicitadas,
        disciplinasSolicitadas,
      });
      setUnidadesSelecionadas([]);
      setTurmasSelecionadas({});
      setMateriasPorTurma({});
      setDisciplinasSelecionadas([]);
      setSucesso(true);
    } catch (error) {
      console.error("Erro ao enviar solicitação de vínculo:", error);
      setErro(error.message || "Não foi possível enviar sua solicitação. Tente novamente.");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <BottomSheetShell
      open={open}
      title="Solicitar novo vínculo"
      description="Solicite turmas com as matérias correspondentes ou seu vínculo em uma matéria nova."
      icon={Send}
      onClose={fecharSolicitacao}
      maxWidth="max-w-xl"
    >
        <form onSubmit={enviarSolicitacao} className="space-y-7">
          {(erro || erroOpcoes) && <div role="alert" className="mb-4 flex gap-2 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-800"><AlertCircle size={17} className="mt-0.5 shrink-0" />{erro || erroOpcoes}</div>}
          {sucesso ? (
            <div className="flex flex-col items-center py-10 text-center">
              <CheckCircle2 size={42} className="mb-3 text-emerald-600" />
              <h3 className="text-lg font-black text-gray-900">Solicitação enviada</h3>
              <p className="mt-2 max-w-sm text-sm text-gray-600">O Admin ou o Núcleo analisará seu pedido. Seu vínculo será atualizado após a aprovação.</p>
              <button type="button" onClick={fecharSolicitacao} className="mt-6 rounded-full bg-black px-5 py-3 text-sm font-semibold text-white">Concluir</button>
            </div>
          ) : carregando ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm font-semibold text-gray-500"><Loader2 className="animate-spin" size={18} />Carregando opções...</div>
          ) : (
            <div className="space-y-7">
              <div className="flex justify-center">
                <div className="inline-flex max-w-full rounded-xl border border-gray-200 bg-gray-100 p-1">
                  {[
                    { id: "turma", label: "Turma" },
                    { id: "materia", label: "Matéria" },
                  ].map((tipo) => (
                    <button
                      key={tipo.id}
                      type="button"
                      aria-pressed={tipoSolicitacao === tipo.id}
                      onClick={() => setTipoSolicitacao(tipo.id)}
                      className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${tipoSolicitacao === tipo.id ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-800"}`}
                    >
                      {tipo.label}
                    </button>
                  ))}
                </div>
              </div>

              {tipoSolicitacao === "turma" ? (
                <section>
                  <h3 className="mb-1 text-sm font-black text-gray-900">Unidades e turmas</h3>
                  <p className="mb-3 text-sm text-gray-500">Selecione as turmas e as matérias que você já leciona em cada uma.</p>
                  <div className="space-y-3">
                    {unidades.map((unidade) => {
                      const selecionada = unidadesSelecionadas.includes(unidade);
                      const turmasDaUnidade = turmasNormalizadas
                        .filter((item) => normalizarUnidade(item.unidade) === normalizarUnidade(unidade))
                        .sort((a, b) => [a.serie, a.turma].join("|").localeCompare([b.serie, b.turma].join("|"), "pt-BR"));
                      return (
                        <div key={unidade} className="border-b border-gray-200 py-3">
                          <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-gray-800">
                            <input type="checkbox" checked={selecionada} onChange={() => alternarUnidade(unidade)} className="h-4 w-4 accent-black" />
                            {unidade}
                            {normalizarLista(user?.unidade).includes(unidade) && <span className="text-xs font-medium text-gray-400">Sua unidade</span>}
                          </label>
                          {selecionada && (
                            <div className="mt-3 grid gap-2 border-t border-gray-100 pt-3 sm:grid-cols-2">
                              {turmasDaUnidade.length ? turmasDaUnidade.map((turma) => {
                                const turmaSelecionada = (turmasSelecionadas[unidade] || []).includes(turma.id);
                                const chave = chaveTurmaSelecionada(unidade, turma.id);
                                return (
                                  <div key={turma.id} className="rounded-lg px-2 py-2">
                                    <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
                                      <input type="checkbox" checked={turmaSelecionada} onChange={() => alternarTurma(unidade, turma.id)} className="h-4 w-4 accent-black" />
                                      <span>{turma.turma}{turma.serie ? ` · ${turma.serie}` : ""}</span>
                                    </label>
                                    {turmaSelecionada && (
                                      <div className="ml-6 mt-2 border-l border-gray-200 pl-3">
                                        <p className="mb-1 text-xs font-semibold text-gray-600">Matérias que você leciona nesta turma</p>
                                        {materiasDoProfessor.length ? materiasDoProfessor.map((materia) => (
                                          <label key={materia.key} className="flex cursor-pointer items-center gap-2 py-1 text-xs text-gray-700">
                                            <input
                                              type="checkbox"
                                              checked={(materiasPorTurma[chave] || []).includes(materia.key)}
                                              onChange={() => alternarMateriaDaTurma(unidade, turma.id, materia.key)}
                                              className="h-3.5 w-3.5 accent-black"
                                            />
                                            {materia.nome}
                                          </label>
                                        )) : <p className="text-xs text-gray-500">Você ainda não possui matérias vinculadas. Solicite uma matéria nova primeiro.</p>}
                                      </div>
                                    )}
                                  </div>
                                );
                              }) : <p className="text-sm text-gray-500">Não há novas turmas ativas cadastradas nesta unidade.</p>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {!unidades.length && <p className="py-3 text-sm text-gray-500">Nenhuma unidade cadastrada foi encontrada.</p>}
                  </div>
                </section>
              ) : (
                <section>
                  <h3 className="mb-1 text-sm font-black text-gray-900">Matérias</h3>
                  <p className="mb-3 text-sm text-gray-500">Solicite vínculo como professor em matérias que ainda não estão no seu perfil.</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {materiasDisponiveis.map((materia) => {
                      const selecionada = disciplinasSelecionadas.includes(materia.key);
                      return <label key={materia.key} className="flex cursor-pointer items-center gap-2 border-b border-gray-100 px-2 py-3 text-sm text-gray-700">
                        <input type="checkbox" checked={selecionada} onChange={() => setDisciplinasSelecionadas((atual) => selecionada ? atual.filter((key) => key !== materia.key) : [...atual, materia.key])} className="h-4 w-4 accent-black" />
                        {materia.nome}
                      </label>;
                    })}
                    {!materiasDisponiveis.length && <p className="text-sm text-gray-500">Não há novas matérias disponíveis para solicitar.</p>}
                  </div>
                </section>
              )}

              <div className="flex justify-end border-t border-gray-100 pt-4">
                <button type="submit" disabled={salvando} className="inline-flex items-center gap-2 rounded-full bg-black px-5 py-3 text-sm font-semibold text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60">
                  {salvando ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />}
                  Enviar solicitação
                </button>
              </div>
            </div>
          )}
        </form>
    </BottomSheetShell>
  );
}
