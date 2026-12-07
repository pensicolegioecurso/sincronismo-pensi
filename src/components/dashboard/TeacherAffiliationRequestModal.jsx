import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, Loader2, Send, X } from "lucide-react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../../services/firebase";
import { carregarMaterias } from "../../services/materias";
import { criarSolicitacaoVinculo } from "../../services/teacherAffiliationRequests";
import { normalizarTurma, parseTurmasPorUnidade } from "../../utils/turmas";

function normalizarLista(valor) {
  if (Array.isArray(valor)) return valor.map((item) => String(item).trim()).filter(Boolean);
  if (typeof valor === "string") return valor.split(",").map((item) => item.trim()).filter(Boolean);
  return [];
}

export default function TeacherAffiliationRequestModal({ onClose, user }) {
  const [unidades, setUnidades] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const [materias, setMaterias] = useState([]);
  const [unidadesSelecionadas, setUnidadesSelecionadas] = useState([]);
  const [turmasSelecionadas, setTurmasSelecionadas] = useState({});
  const [disciplinasSelecionadas, setDisciplinasSelecionadas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState(false);

  useEffect(() => {
    let ativo = true;

    Promise.all([
      getDocs(collection(db, "unidades_db")),
      getDocs(collection(db, "turmas_escolares")),
      carregarMaterias(),
    ]).then(([unidadesSnap, turmasSnap, listaMaterias]) => {
      if (!ativo) return;
      setUnidades(unidadesSnap.docs
        .map((item) => item.data().nome)
        .filter((nome) => typeof nome === "string" && nome.trim())
        .sort((a, b) => a.localeCompare(b, "pt-BR")));
      setTurmas(turmasSnap.docs
        .map((item) => ({ id: item.id, ...item.data() }))
        .filter((item) => item.ativo !== false && item.unidade && item.turma)
        .sort((a, b) => [a.unidade, a.serie, a.turma].join("|").localeCompare([b.unidade, b.serie, b.turma].join("|"), "pt-BR")));
      setMaterias(listaMaterias);
    }).catch((error) => {
      console.error("Erro ao carregar opções para solicitação de vínculo:", error);
      if (ativo) setErro("Não foi possível carregar as unidades, turmas e matérias. Tente novamente.");
    }).finally(() => {
      if (ativo) setCarregando(false);
    });

    return () => { ativo = false; };
  }, []);

  const turmasAtuais = useMemo(() => parseTurmasPorUnidade(user?.turmas || ""), [user?.turmas]);
  const disciplinasAtuais = useMemo(() => new Set(normalizarLista(user?.disciplinas)), [user?.disciplinas]);
  const materiasDisponiveis = materias.filter((materia) => !disciplinasAtuais.has(materia.key));

  const alternarUnidade = (unidade) => {
    setUnidadesSelecionadas((atuais) => atuais.includes(unidade)
      ? atuais.filter((item) => item !== unidade)
      : [...atuais, unidade]);
    setTurmasSelecionadas((atuais) => ({ ...atuais, [unidade]: [] }));
  };

  const alternarTurma = (unidade, turmaId) => {
    setTurmasSelecionadas((atuais) => {
      const lista = atuais[unidade] || [];
      const selecionada = lista.includes(turmaId);
      return {
        ...atuais,
        [unidade]: selecionada ? lista.filter((item) => item !== turmaId) : [...lista, turmaId],
      };
    });
  };

  const enviarSolicitacao = async (event) => {
    event.preventDefault();
    setErro("");
    const turmasSolicitadas = unidadesSelecionadas.map((unidade) => ({
      unidade,
      turmas: (turmasSelecionadas[unidade] || [])
        .map((id) => turmas.find((item) => item.unidade === unidade && item.id === id))
        .filter(Boolean)
        .map((turma) => ({ nome: turma.turma, serie: turma.serie || "" })),
    })).filter((grupo) => grupo.turmas.length);

    if (!turmasSolicitadas.length && !disciplinasSelecionadas.length) {
      setErro("Escolha ao menos uma turma ou matéria para solicitar.");
      return;
    }

    setSalvando(true);
    try {
      await criarSolicitacaoVinculo({
        professor: user,
        turmasSolicitadas,
        disciplinasSolicitadas: materias
          .filter((materia) => disciplinasSelecionadas.includes(materia.key))
          .map(({ key, nome }) => ({ key, nome })),
      });
      setSucesso(true);
    } catch (error) {
      console.error("Erro ao enviar solicitação de vínculo:", error);
      setErro(error.message || "Não foi possível enviar sua solicitação. Tente novamente.");
    } finally {
      setSalvando(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-gray-950/45 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="affiliation-request-title" className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl sm:rounded-3xl">
        <header className="flex shrink-0 items-center gap-3 border-b border-gray-100 px-5 py-4 sm:px-7">
          <div className="min-w-0 flex-1">
            <h2 id="affiliation-request-title" className="text-lg font-black text-gray-950">Solicitar novo vínculo</h2>
            <p className="mt-1 text-xs text-gray-500">Escolha turmas cadastradas ou matérias para lecionar.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar solicitação" className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100"><X size={18} /></button>
        </header>

        <form onSubmit={enviarSolicitacao} className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-7">
          {erro && <div role="alert" className="mb-4 flex gap-2 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-800"><AlertCircle size={17} className="mt-0.5 shrink-0" />{erro}</div>}
          {sucesso ? (
            <div className="flex flex-col items-center py-10 text-center">
              <CheckCircle2 size={42} className="mb-3 text-emerald-600" />
              <h3 className="text-lg font-black text-gray-900">Solicitação enviada</h3>
              <p className="mt-2 max-w-sm text-sm text-gray-600">O Admin ou o Núcleo analisará seu pedido. Seu vínculo será atualizado após a aprovação.</p>
              <button type="button" onClick={onClose} className="mt-6 rounded-xl bg-black px-5 py-3 text-sm font-bold text-white">Concluir</button>
            </div>
          ) : carregando ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm font-semibold text-gray-500"><Loader2 className="animate-spin" size={18} />Carregando opções...</div>
          ) : (
            <div className="space-y-7">
              <section>
                <h3 className="mb-1 text-sm font-black text-gray-900">Unidades e turmas</h3>
                <p className="mb-3 text-xs text-gray-500">Selecione uma ou mais unidades e, em cada uma, as turmas que deseja incluir.</p>
                <div className="space-y-3">
                  {unidades.map((unidade) => {
                    const selecionada = unidadesSelecionadas.includes(unidade);
                    const turmasDaUnidade = turmas.filter((item) => item.unidade === unidade && !(turmasAtuais[unidade] || []).some((atual) => normalizarTurma(atual) === normalizarTurma(item.turma)));
                    return (
                      <div key={unidade} className="rounded-2xl border border-gray-200 p-3">
                        <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-gray-800">
                          <input type="checkbox" checked={selecionada} onChange={() => alternarUnidade(unidade)} className="h-4 w-4 accent-black" />
                          {unidade}
                          {normalizarLista(user?.unidade).includes(unidade) && <span className="text-[10px] font-semibold text-gray-400">Sua unidade</span>}
                        </label>
                        {selecionada && (
                          <div className="mt-3 grid gap-2 border-t border-gray-100 pt-3 sm:grid-cols-2">
                            {turmasDaUnidade.length ? turmasDaUnidade.map((turma) => (
                              <label key={turma.id} className="flex cursor-pointer items-center gap-2 rounded-lg bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700">
                                <input type="checkbox" checked={(turmasSelecionadas[unidade] || []).includes(turma.id)} onChange={() => alternarTurma(unidade, turma.id)} className="h-4 w-4 accent-black" />
                                <span>{turma.turma}{turma.serie ? ` · ${turma.serie}` : ""}</span>
                              </label>
                            )) : <p className="text-xs text-gray-500">Não há novas turmas ativas cadastradas nesta unidade.</p>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {!unidades.length && <p className="rounded-xl bg-gray-50 p-3 text-sm text-gray-500">Nenhuma unidade cadastrada foi encontrada.</p>}
                </div>
              </section>

              <section>
                <h3 className="mb-1 text-sm font-black text-gray-900">Matérias</h3>
                <p className="mb-3 text-xs text-gray-500">Você também pode solicitar novas matérias para lecionar.</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {materiasDisponiveis.map((materia) => {
                    const selecionada = disciplinasSelecionadas.includes(materia.key);
                    return <label key={materia.key} className="flex cursor-pointer items-center gap-2 rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-semibold text-gray-700">
                      <input type="checkbox" checked={selecionada} onChange={() => setDisciplinasSelecionadas((atual) => selecionada ? atual.filter((key) => key !== materia.key) : [...atual, materia.key])} className="h-4 w-4 accent-black" />
                      {materia.nome}
                    </label>;
                  })}
                  {!materiasDisponiveis.length && <p className="text-xs text-gray-500">Não há novas matérias disponíveis para solicitar.</p>}
                </div>
              </section>

              <div className="flex justify-end border-t border-gray-100 pt-4">
                <button type="submit" disabled={salvando} className="inline-flex items-center gap-2 rounded-xl bg-black px-5 py-3 text-sm font-bold text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60">
                  {salvando ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />}
                  Enviar solicitação
                </button>
              </div>
            </div>
          )}
        </form>
      </section>
    </div>,
    document.body
  );
}
