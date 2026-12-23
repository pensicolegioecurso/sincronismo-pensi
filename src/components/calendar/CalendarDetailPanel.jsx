import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { COLUNAS_DIAS, extrairAulas, resolverReferencia, pad2, extrairCapitulos, ehMarcadorProva } from "../../utils/formatters";
import { gerarIdCheck } from "../../services/firestoreChecks";
import { X, CheckCircle2, MessageSquare, AlertCircle, Lock, CalendarX, Pencil, Trash2, Plus } from "lucide-react";
import { useBottomSheet } from "../../hooks/useBottomSheet";
import { informarUsuario } from "../ConfirmSheetProvider";
import { obterDataAtual, dataLocalString } from "../../config/dataAtual";
import BottomSheetHandle from "../dashboard/BottomSheetHandle";

export default function CalendarDetailPanel({
  semData, diaIdx, currentModelo, currentAulas, currentCaps, currentSemanas,
  currentAulaIdx, checksSet, onCheck, disciplinaAtualKey, currentSheetName,
  weekIdx, unidadeSelecionada,
  isDiaLetivo, turmaSelecionada, serie, podeRegistrarChecks = true, alvosCheck = [],
  checksDocumentos = [], onEditarCheck, onExcluirCheck,
  podeEditarConteudoDia = false, conteudoDia = null, carregandoConteudoDia = false,
  salvandoConteudoDia = false, erroConteudoDia = "", onSalvarConteudoDia,
}) {
  const [modalAberto, setModalAberto] = useState(false);
  const [tipoAcao, setTipoAcao] = useState(null);
  const [aulaSelecionada, setAulaSelecionada] = useState(null);
  const [textoJustificativa, setTextoJustificativa] = useState("");
  const [obsAula, setObsAula] = useState("");
  const [alvosSelecionados, setAlvosSelecionados] = useState([]);
  const [textosPorAlvo, setTextosPorAlvo] = useState({});
  const [erroModal, setErroModal] = useState("");
  const [itensVisiveis, setItensVisiveis] = useState(12);
  const [checkEmEdicao, setCheckEmEdicao] = useState(null);
  const [textoEdicao, setTextoEdicao] = useState("");
  const [modalConteudoAberto, setModalConteudoAberto] = useState(false);
  const [tituloRascunho, setTituloRascunho] = useState("");
  const [ementaRascunho, setEmentaRascunho] = useState("");
  const [observacaoRascunho, setObservacaoRascunho] = useState("");
  const [caixinhasRascunho, setCaixinhasRascunho] = useState([]);
  const [alcanceSalvar, setAlcanceSalvar] = useState("dia");
  const [camposRascunho, setCamposRascunho] = useState({ semanas: {}, aulas: {} });
  const [erroEdicaoConteudo, setErroEdicaoConteudo] = useState("");
  const { closing, close: fecharModal } = useBottomSheet(() => { setModalAberto(false); setTipoAcao(null); setAulaSelecionada(null); setCheckEmEdicao(null); setErroModal(""); }, 280, modalAberto);
  const { closing: conteudoFechando, close: fecharModalConteudo } = useBottomSheet(() => {
    setModalConteudoAberto(false);
    setErroEdicaoConteudo("");
  }, 280, modalConteudoAberto);

  useEffect(() => {
    setItensVisiveis(12);
    setModalConteudoAberto(false);
  }, [semData, diaIdx]);

  if (!semData || diaIdx == null) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center p-10 bg-white rounded-[32px] border border-gray-200 shadow-sm min-h-[400px]">
        <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-6">
          <span className="text-2xl font-bold text-gray-300">?</span>
        </div>
        <h2 className="text-[24px] font-bold tracking-tight text-[#111] mb-2">Selecione uma data.</h2>
        <p className="text-[14px] font-medium text-gray-500 max-w-[240px]">
          Clique em qualquer dia do calendário ao lado para abrir o detalhamento.
        </p>
      </div>
    );
  }

  // ... (MANTIDAS TODAS AS VARIÁVEIS DE ESTADO E FUNÇÕES ORIGINAIS) ...

  const diaNome = COLUNAS_DIAS[diaIdx][0];
  const tagDia = semData.dias?.[diaNome] || "";
  const tituloDia = typeof conteudoDia?.titulo === "string" ? conteudoDia.titulo : tagDia;
  const textoEmenta = typeof conteudoDia?.ementa === "string" ? conteudoDia.ementa : (semData.ementas || "");
  const textoObservacao = typeof conteudoDia?.observacao === "string" ? conteudoDia.observacao : (semData.obs || "");
  const caixinhasConteudo = Array.isArray(conteudoDia?.caixinhas) ? conteudoDia.caixinhas : [];
  const camposConteudo = conteudoDia?.campos && typeof conteudoDia.campos === "object" ? conteudoDia.campos : {};
  const d = semData.datas ? semData.datas[diaIdx] : null;
  const dataTxt = d ? `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}` : "";

  let dataReal = "";
  if (d) {
    const dataCerta = new Date(d);
    dataCerta.setHours(12, 0, 0, 0);
    const y = dataCerta.getFullYear();
    const m = String(dataCerta.getMonth() + 1).padStart(2, "0");
    const dd = String(dataCerta.getDate()).padStart(2, "0");
    dataReal = `${y}-${m}-${dd}`;
  }

  const diaLetivo = d && typeof isDiaLetivo === "function"
    ? isDiaLetivo(d, turmaSelecionada || currentSheetName, serie || currentSheetName, unidadeSelecionada)
    : true;

  const diaFuturo = Boolean(dataReal && dataReal > dataLocalString(obterDataAtual()));
  const obterCheckRegistrado = (alvo, aulaKey) => {
    const id = gerarIdCheck({ disciplina: disciplinaAtualKey, serie: alvo.turma, unidade: alvo.unidade, semanaIdx: dataReal, diaNome, aulaIndex: aulaKey });
    const legado = gerarIdCheck({ disciplina: disciplinaAtualKey, serie: alvo.turma, semanaIdx: dataReal, diaNome, aulaIndex: aulaKey });
    return checksDocumentos.find((check) => check.id === id || check.id === legado) || null;
  };
  const alvosDisponiveis = (aulaKey) => alvosCheck.filter((alvo) => alvo.disponivel && !alvoJaTemCheck(alvo, aulaKey));
  const temAlvoLetivo = alvosCheck.some((alvo) => alvo.disponivel);
  const alvosIndisponiveis = alvosCheck.filter((alvo) => !alvo.disponivel);
  const diaBloqueado = !d || (!diaLetivo && !temAlvoLetivo);
  const registroPermitido = !diaBloqueado && !diaFuturo && podeRegistrarChecks && temAlvoLetivo;

  const alvoJaTemCheck = (alvo, aulaKey) => {
    const id = gerarIdCheck({ disciplina: disciplinaAtualKey, serie: alvo.turma, unidade: alvo.unidade, semanaIdx: dataReal, diaNome, aulaIndex: aulaKey });
    const legado = gerarIdCheck({ disciplina: disciplinaAtualKey, serie: alvo.turma, semanaIdx: dataReal, diaNome, aulaIndex: aulaKey });
    return Boolean(checksDocumentos.some((check) => check.id === id || check.id === legado))
      || checksSet?.has(id) || checksSet?.has(legado) || false;
  };

  const jaTemCheck = (aulaKey) => {
    const id = gerarIdCheck({ disciplina: disciplinaAtualKey, serie: currentSheetName, unidade: unidadeSelecionada, semanaIdx: dataReal, diaNome: diaNome, aulaIndex: aulaKey });
    const legado = gerarIdCheck({ disciplina: disciplinaAtualKey, serie: currentSheetName, semanaIdx: dataReal, diaNome: diaNome, aulaIndex: aulaKey });
    return checksSet?.has(id) || checksSet?.has(legado) || false;
  };

  const abrirModal = (tipo, aulaKey) => {
    if (diaFuturo) { informarUsuario("O conteúdo futuro pode ser consultado, mas não é possível registrar check ou justificativa antes da data."); return; }
    if (diaBloqueado) { informarUsuario("Não é possível registrar ações em um dia com exceção no calendário."); return; }
    if (!podeRegistrarChecks) { informarUsuario("Não existem turmas ativas nesta unidade. Você pode visualizar o calendário, mas não pode registrar checks."); return; }
    const disponiveis = alvosDisponiveis(aulaKey);
    if (!disponiveis.length) { informarUsuario("As turmas vinculadas a esta matéria já foram registradas ou estão indisponíveis neste dia."); return; }
    setAulaSelecionada(aulaKey); setTipoAcao(tipo); setModalAberto(true); setErroModal(""); setTextoJustificativa(""); setObsAula("");
    const turmaAtual = disponiveis.find((alvo) =>
      alvo.turma === turmaSelecionada && alvo.unidade === unidadeSelecionada
    ) || disponiveis.find((alvo) => alvo.turma === turmaSelecionada)
      || disponiveis[0];
    setAlvosSelecionados([turmaAtual.id]); setTextosPorAlvo({});
  };

  const handleConfirmarAcao = () => {
    setErroModal("");
    if (tipoAcao === "editar") {
      if (!checkEmEdicao) { setErroModal("Não foi possível identificar o registro selecionado."); return; }
      if (checkEmEdicao.tipo === "justificativa" && !textoEdicao.trim()) { setErroModal("A justificativa não pode ficar vazia."); return; }
      Promise.resolve(onEditarCheck?.(checkEmEdicao, textoEdicao))
        .then((salvo) => { if (salvo !== false) fecharModal(); })
        .catch((error) => { console.error("Erro ao editar registro:", error); setErroModal("Não foi possível editar o registro. Tente novamente."); });
      return;
    }
    if (diaFuturo) { setErroModal("Datas futuras permitem consultar o conteúdo, mas não permitem check ou justificativa."); return; }
    if (diaBloqueado) { setErroModal("Este dia possui uma exceção no calendário. O registro está bloqueado."); return; }
    if (!podeRegistrarChecks) { setErroModal("Não existem turmas ativas nesta unidade. Não é possível registrar checks."); return; }
    if (!aulaSelecionada || !tipoAcao) { setErroModal("Não foi possível identificar a aula selecionada."); return; }
    const disponiveis = alvosDisponiveis(aulaSelecionada);
    const selecionados = disponiveis.filter((alvo) => alvosSelecionados.includes(alvo.id));
    if (!selecionados.length) { setErroModal("Selecione ao menos uma turma disponível."); return; }
    if (tipoAcao === "justificativa" && selecionados.some((alvo) => !(textosPorAlvo[alvo.id] || "").trim())) { setErroModal("Escreva uma justificativa para cada turma selecionada."); return; }

    onCheck({
      semanaIdx: dataReal, diaNome: diaNome, aulaIndex: aulaSelecionada, tipo: tipoAcao,
      aplicacoes: selecionados.map((alvo) => ({ turma: alvo.turma, unidade: alvo.unidade, justificativa: tipoAcao === "justificativa" ? (textosPorAlvo[alvo.id] || "") : "", observacao: tipoAcao === "aula" ? (textosPorAlvo[alvo.id] || "") : "" })),
    });
    fecharModal();
  };

  const renderizarAcoes = (aulaKey) => {
    if (podeEditarConteudoDia) return null;

    const alvosLetivos = alvosCheck.filter((alvo) => alvo.disponivel);
    const feito = alvosLetivos.length ? alvosLetivos.every((alvo) => alvoJaTemCheck(alvo, aulaKey)) : (!alvosCheck.length && jaTemCheck(aulaKey));
    const registros = alvosCheck.map((alvo) => ({ alvo, check: obterCheckRegistrado(alvo, aulaKey) })).filter((item) => item.check);

    const abrirEdicao = (check) => {
      setCheckEmEdicao(check);
      setTextoEdicao(check.tipo === "justificativa" ? check.justificativa || "" : check.observacao || "");
      setTipoAcao("editar");
      setModalAberto(true);
      setErroModal("");
    };

    const acoesRegistro = registros.length > 0 && (
      <div className="flex flex-col gap-2">
        {registros.map(({ alvo, check }) => (
          <div key={check.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-[11px] font-bold text-gray-700">
            <span className="mr-auto">{registros.length > 1 ? `${alvo.turma} · ${alvo.unidade}` : "Registrado"}</span>
            <button type="button" onClick={() => abrirEdicao(check)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-gray-700 hover:bg-gray-100" aria-label="Editar registro">
              <Pencil className="h-3.5 w-3.5" /> Editar
            </button>
            <button type="button" onClick={() => onExcluirCheck?.(check)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-red-700 hover:bg-red-50" aria-label="Excluir registro">
              <Trash2 className="h-3.5 w-3.5" /> Excluir
            </button>
          </div>
        ))}
      </div>
    );

    if (feito && !registros.length) {
      return (
        <div className="inline-flex items-center gap-2 text-[#111111] bg-white border border-gray-200 px-4 py-2 rounded-full text-[11px] font-bold cursor-default shadow-sm">
          <CheckCircle2 className="w-4 h-4 text-green-600" strokeWidth={2.5} /> Registrado
        </div>
      );
    }
    if (feito) return acoesRegistro;

    // Estado: Dia Bloqueado
    if (diaFuturo) return <div className="space-y-2">{acoesRegistro}<span className="inline-flex items-center gap-2 text-gray-500 bg-gray-100 px-4 py-2 rounded-full text-[11px] font-bold border border-gray-200"><Lock className="w-4 h-4"/> Conteúdo futuro</span></div>;
    if (diaBloqueado) {
      return (
        <div className="space-y-2">
          {acoesRegistro}
          <div className="inline-flex items-center gap-2 text-gray-500 bg-gray-100 px-4 py-2 rounded-full text-[11px] font-bold cursor-not-allowed border border-gray-200">
            <Lock className="w-4 h-4" strokeWidth={2.5} /> Dia bloqueado
          </div>
        </div>
      );
    }

    // Estado: Sem Turmas
    if (!podeRegistrarChecks || !alvosDisponiveis(aulaKey).length) {
      return (
        <div className="space-y-2">
          {acoesRegistro}
          <div className="inline-flex items-center gap-2 text-gray-500 bg-gray-100 px-4 py-2 rounded-full text-[11px] font-bold cursor-not-allowed border border-gray-200">
            <Lock className="w-4 h-4" strokeWidth={2.5} /> Sem turmas
          </div>
        </div>
      );
    }

    // Estado: Ações Disponíveis (Botões Retos e Clean)
    return (
      <div className="flex flex-col items-start gap-3">
        {acoesRegistro}
        <div className="flex flex-wrap items-center gap-2">
        <button 
          type="button" 
          onClick={() => abrirModal("aula", aulaKey)} 
          className="group inline-flex items-center gap-2 px-4 py-2.5 bg-[#111] text-white rounded-xl text-[12px] font-bold hover:bg-black transition-all shadow-sm"
        >
          <CheckCircle2 className="w-4 h-4 text-green-400" strokeWidth={2.5} /> 
          Dar Aula
        </button>
        
        <button 
          type="button" 
          onClick={() => abrirModal("justificativa", aulaKey)} 
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-white text-gray-800 border border-gray-200 rounded-xl text-[12px] font-bold hover:bg-gray-50 transition-all shadow-sm"
        >
          <MessageSquare className="w-4 h-4 text-amber-500" strokeWidth={2.5} /> 
          Justificar
        </button>
        </div>
      </div>
    );
  };

  const salvarEdicaoConteudo = async () => {
    setErroEdicaoConteudo("");
    const datasSemana = (semData.datas || [])
      .map((data) => dataLocalString(data))
      .filter(Boolean);
    const salvo = await onSalvarConteudoDia?.({
      titulo: tituloRascunho,
      ementa: ementaRascunho,
      observacao: observacaoRascunho,
      campos: camposRascunho,
      caixinhas: caixinhasRascunho,
    }, alcanceSalvar, datasSemana);
    if (salvo !== false) fecharModalConteudo();
  };

  const modalConteudo = (
    <div
      className={`bottom-sheet-backdrop fixed inset-0 z-[10000] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${conteudoFechando ? "is-closing" : ""}`}
      onMouseDown={(event) => { if (event.target === event.currentTarget) fecharModalConteudo(); }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Editar conteúdo do dia"
        className={`bottom-sheet-panel max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-[28px] border border-gray-100 bg-white font-sans shadow-[0_-12px_40px_rgba(0,0,0,0.12)] ${conteudoFechando ? "is-closing" : ""}`}
      >
        <BottomSheetHandle onClose={fecharModalConteudo} />
        <div className="flex items-center justify-between border-b border-gray-100 px-5 pb-4 pt-3 sm:px-7">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gray-100 text-gray-800"><Pencil size={20} /></span>
            <div>
              <h3 className="text-[18px] font-bold text-[#111111]">Editar conteúdo do dia</h3>
              <p className="mt-1 text-xs text-gray-500">{dataTxt} · alterações compartilhadas entre os segmentos desta guia</p>
            </div>
          </div>
          <button type="button" onClick={fecharModalConteudo} aria-label="Fechar" className="p-2 rounded-full bg-gray-50 hover:bg-gray-100 transition-colors">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        <div className="space-y-5 p-5 sm:p-7">
          {(erroEdicaoConteudo || erroConteudoDia) && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
              {erroEdicaoConteudo || erroConteudoDia}
            </div>
          )}
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-gray-800">Texto principal do dia</span>
            <textarea value={tituloRascunho} onChange={(event) => setTituloRascunho(event.target.value)} rows={2} className="w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-gray-500" />
          </label>

          {currentModelo === "semana" && (
            <section className="space-y-4">
              <h4 className="text-sm font-bold text-gray-900">Campos do módulo</h4>
              {Object.entries(camposRascunho.semanas || {}).map(([numero, campos]) => (
                <div key={numero} className="space-y-3 rounded-xl border border-gray-200 p-4">
                  <p className="text-sm font-bold text-gray-900">Módulo {numero}</p>
                  {[
                    ["modulo", "Nome do módulo"],
                    ["tema", "Tema"],
                    ["divisao", "Divisão do conteúdo"],
                    ["objetivos", "Objetivos de aprendizagem"],
                    ["sala", "Exercícios de sala"],
                    ["casa", "Exercícios de casa"],
                    ["prat", "Atividades práticas"],
                  ].map(([campo, rotulo]) => (
                    <label key={campo} className="block">
                      <span className="mb-1 block text-xs font-semibold text-gray-600">{rotulo}</span>
                      <textarea
                        value={campos[campo] || ""}
                        onChange={(event) => setCamposRascunho((atuais) => ({
                          ...atuais,
                          semanas: {
                            ...atuais.semanas,
                            [numero]: {
                              ...(atuais.semanas?.[numero] || {}),
                              [campo]: event.target.value,
                            },
                          },
                        }))}
                        rows={campo === "tema" || campo === "modulo" ? 2 : 3}
                        className="w-full rounded-lg border border-gray-200 p-3 text-sm outline-none focus:border-gray-500"
                      />
                    </label>
                  ))}
                </div>
              ))}
            </section>
          )}

          {currentModelo !== "semana" && (
            <section className="space-y-4">
              <h4 className="text-sm font-bold text-gray-900">Campos das aulas</h4>
              {Object.entries(camposRascunho.aulas || {}).map(([numero, campos]) => (
                <div key={numero} className="space-y-3 rounded-xl border border-gray-200 p-4">
                  <p className="text-sm font-bold text-gray-900">Aula {numero}</p>
                  {[
                    ["cap", "Capítulo"],
                    ["tema", "Tema"],
                    ["expectativas", "Expectativas de aprendizagem"],
                    ["instrucoes", "Instruções de trabalho"],
                    ["exercicios", "Exercícios sugeridos"],
                  ].map(([campo, rotulo]) => (
                    <label key={campo} className="block">
                      <span className="mb-1 block text-xs font-semibold text-gray-600">{rotulo}</span>
                      <textarea
                        value={campos[campo] || ""}
                        onChange={(event) => setCamposRascunho((atuais) => ({
                          ...atuais,
                          aulas: {
                            ...atuais.aulas,
                            [numero]: {
                              ...(atuais.aulas?.[numero] || {}),
                              [campo]: event.target.value,
                            },
                          },
                        }))}
                        rows={campo === "cap" || campo === "tema" ? 2 : 3}
                        className="w-full rounded-lg border border-gray-200 p-3 text-sm outline-none focus:border-gray-500"
                      />
                    </label>
                  ))}
                </div>
              ))}
            </section>
          )}
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-gray-800">Ementa</span>
            <textarea value={ementaRascunho} onChange={(event) => setEmentaRascunho(event.target.value)} rows={3} className="w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-gray-500" />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-gray-800">Observação</span>
            <textarea value={observacaoRascunho} onChange={(event) => setObservacaoRascunho(event.target.value)} rows={3} className="w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-gray-500" />
          </label>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-gray-900">Conteúdo adicional</h4>
                <p className="mt-1 text-xs text-gray-500">Use um título e escreva o texto normalmente abaixo.</p>
              </div>
              <button
                type="button"
                onClick={() => setCaixinhasRascunho((atuais) => [...atuais, { id: crypto.randomUUID(), titulo: "", texto: "" }])}
                className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                <Plus size={16} /> Adicionar texto
              </button>
            </div>
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
              <p className="mb-2 text-xs font-semibold text-gray-600">Onde aplicar esta edição?</p>
              <div className="grid grid-cols-2 gap-2">
                {[["dia", "Somente neste dia"], ["semana", "Semana toda"]].map(([valor, rotulo]) => (
                  <button
                    key={valor}
                    type="button"
                    onClick={() => setAlcanceSalvar(valor)}
                    className={`min-h-10 rounded-lg px-3 py-2 text-sm font-semibold transition ${alcanceSalvar === valor ? "bg-[#111] text-white" : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-100"}`}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>
            </div>
            {caixinhasRascunho.length === 0 && <p className="text-sm text-gray-500">Nenhum texto adicional. Use o botão acima para criar um.</p>}
            {caixinhasRascunho.map((caixinha) => (
              <div key={caixinha.id} className="space-y-3 border-t border-gray-200 pt-4">
                <div className="flex items-center gap-2">
                  <input
                    value={caixinha.titulo}
                    onChange={(event) => setCaixinhasRascunho((atuais) => atuais.map((item) => item.id === caixinha.id ? { ...item, titulo: event.target.value } : item))}
                    placeholder="Título (opcional)"
                    className="min-h-10 min-w-0 flex-1 rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-gray-500"
                  />
                  <button
                    type="button"
                    onClick={() => setCaixinhasRascunho((atuais) => atuais.filter((item) => item.id !== caixinha.id))}
                    aria-label="Remover texto"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <textarea
                  value={caixinha.texto}
                  onChange={(event) => setCaixinhasRascunho((atuais) => atuais.map((item) => item.id === caixinha.id ? { ...item, texto: event.target.value } : item))}
                  placeholder="Escreva a explicação ou orientação..."
                  rows={3}
                  className="w-full rounded-lg border border-gray-200 p-3 text-sm outline-none focus:border-gray-500"
                />
              </div>
            ))}
          </section>
        </div>

        <div className="flex justify-end gap-3 border-t border-gray-100 p-5 sm:px-7">
          <button type="button" onClick={fecharModalConteudo} disabled={salvandoConteudoDia} className="rounded-xl px-5 py-3 text-sm font-bold text-gray-500 hover:text-gray-900 disabled:opacity-50">Cancelar</button>
          <button type="button" onClick={salvarEdicaoConteudo} disabled={salvandoConteudoDia || carregandoConteudoDia} className="rounded-xl bg-[#111] px-6 py-3 text-sm font-bold text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-50">
            {salvandoConteudoDia ? "Salvando..." : alcanceSalvar === "semana" ? "Salvar na semana toda" : "Salvar neste dia"}
          </button>
        </div>
      </section>
    </div>
  );

  const modalContent = (
    <div className={`bottom-sheet-backdrop fixed inset-0 z-[9999] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${closing ? "is-closing" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) fecharModal(); }}>
      <div className={`bottom-sheet-panel max-h-[94dvh] w-full max-w-xl overflow-y-auto rounded-t-[28px] border border-gray-100 bg-white font-sans shadow-[0_-12px_40px_rgba(0,0,0,0.12)] ${closing ? "is-closing" : ""}`}>
        <BottomSheetHandle onClose={fecharModal} />
        <div className="flex items-center justify-between border-b border-gray-100 px-5 pb-4 pt-3 sm:px-7">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gray-100 text-gray-800">{tipoAcao === "editar" ? <Pencil size={20} /> : tipoAcao === "aula" ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}</span>
            <h3 className="text-[18px] font-bold text-[#111111]">{tipoAcao === "editar" ? "Editar Registro" : tipoAcao === "aula" ? "Registrar Aula" : "Justificar Aula"}</h3>
          </div>
          <button type="button" onClick={fecharModal} className="p-2 bg-gray-50 rounded-full hover:bg-gray-100 transition-colors">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {erroModal && <div className="bg-red-50 text-red-600 text-[13px] font-bold px-4 py-3 rounded-xl">{erroModal}</div>}

          {tipoAcao === "editar" ? (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-gray-700">{checkEmEdicao?.serie} · {checkEmEdicao?.unidade || "Unidade"} — {checkEmEdicao?.tipo === "justificativa" ? "justificativa" : "observação da aula"}</p>
              <textarea autoFocus value={textoEdicao} onChange={(event) => setTextoEdicao(event.target.value)} placeholder={checkEmEdicao?.tipo === "justificativa" ? "Motivo da justificativa" : "Observação (opcional)"} rows={4} className="w-full rounded-xl border border-gray-200 bg-white p-3 text-sm outline-none focus:border-[#111] transition-colors" />
            </div>
          ) : (
            <>
              <p className="text-sm font-semibold text-gray-700">Selecione as turmas e unidades. O texto de cada registro pode ser diferente.</p>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-gray-50 p-3">
                <span className="text-xs font-semibold text-gray-600">
                  {alvosSelecionados.length} de {alvosDisponiveis(aulaSelecionada).length} selecionada(s)
                </span>
                <button type="button" onClick={() => setAlvosSelecionados(alvosDisponiveis(aulaSelecionada).map((alvo) => alvo.id))} className="rounded-lg bg-[#111111] px-4 py-2 text-xs font-bold text-white hover:bg-black">
                  Todas as turmas
                </button>
              </div>
              <div className="space-y-3">
                {alvosCheck.map((alvo) => {
                  const disponivel = alvo.disponivel && !alvoJaTemCheck(alvo, aulaSelecionada);
                  const marcado = alvosSelecionados.includes(alvo.id);
                  return <div key={alvo.id} className={`rounded-xl border p-3 ${disponivel ? "border-gray-200" : "border-amber-200 bg-amber-50"}`}>
                    <label className="flex items-start gap-2 text-sm font-bold"><input type="checkbox" disabled={!disponivel} checked={marcado} onChange={() => setAlvosSelecionados((atual) => marcado ? atual.filter((id) => id !== alvo.id) : [...atual, alvo.id])} className="mt-1" /><span>{alvo.turma} · {alvo.unidade}</span></label>
                    {!disponivel && <p className="ml-6 mt-1 text-xs font-medium text-amber-800">{alvoJaTemCheck(alvo, aulaSelecionada) ? "Já registrado" : alvo.motivo || "Indisponível neste dia"}</p>}
                    {marcado && <textarea value={textosPorAlvo[alvo.id] || ""} onChange={(e) => setTextosPorAlvo((atual) => ({ ...atual, [alvo.id]: e.target.value }))} placeholder={tipoAcao === "justificativa" ? "Motivo da justificativa (obrigatório)" : "Observação (opcional)"} rows={2} className="mt-2 w-full rounded-xl border border-gray-200 bg-white p-3 text-sm outline-none focus:border-[#111]" />}
                  </div>;
                })}
              </div>
            </>
          )}
        </div>

        <div className="p-6 border-t border-gray-100 flex justify-end gap-3">
          <button type="button" onClick={fecharModal} className="px-5 py-3 text-[14px] font-bold text-gray-500 hover:text-[#111111] transition-colors">Cancelar</button>
          <button type="button" onClick={handleConfirmarAcao} className="px-6 py-3 bg-[#111] text-white text-[14px] font-bold rounded-xl hover:bg-black transition-colors">{tipoAcao === "editar" ? "Salvar alterações" : "Confirmar"}</button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className={`bg-white rounded-[32px] relative transition-all border border-gray-200 shadow-sm h-full flex flex-col ${diaBloqueado ? "opacity-60 grayscale" : ""}`}>
        <div className="border-b border-gray-100 p-6">
          <div className="text-[11px] text-gray-400 font-bold uppercase tracking-wider">{semData.periodo || `Semana ${(weekIdx ?? 0) + 1}`} ({diaNome}{dataTxt ? `, ${dataTxt}` : ""})</div>
          
          <div className="mt-2 mb-4 flex flex-wrap items-start justify-between gap-3">
            <h2 className="text-[26px] font-bold tracking-tight text-[#111] leading-tight">{tituloDia || "Sem atividade"}</h2>
            {podeEditarConteudoDia && (
              <button
                type="button"
                onClick={() => {
                  setTituloRascunho(tituloDia);
                  setEmentaRascunho(textoEmenta);
                  setObservacaoRascunho(textoObservacao);
                  setAlcanceSalvar("dia");
                  setCamposRascunho(criarCamposRascunho(
                    tagDia,
                    currentModelo,
                    currentSemanas,
                    currentAulaIdx,
                    currentAulas,
                    camposConteudo
                  ));
                  setCaixinhasRascunho(caixinhasConteudo.map((caixinha, index) => ({
                    id: String(caixinha.id || `conteudo-${index}`),
                    titulo: String(caixinha.titulo || ""),
                    texto: String(caixinha.texto || ""),
                  })));
                  setErroEdicaoConteudo("");
                  setModalConteudoAberto(true);
                }}
                disabled={carregandoConteudoDia || salvandoConteudoDia}
                className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl bg-[#111] px-3 py-2 text-sm font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Pencil size={15} /> Editar conteúdo
              </button>
            )}
          </div>
          {erroConteudoDia && <div role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{erroConteudoDia}</div>}

          {diaFuturo && !podeEditarConteudoDia && <div className="mt-4 rounded-xl bg-blue-50 border border-blue-100 p-4 text-[13px] font-medium text-blue-800">Conteúdo futuro disponível para consulta. Check e justificativa ficam liberados somente na data da aula.</div>}
          {!diaFuturo && alvosIndisponiveis.length > 0 && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="text-[13px] font-bold text-amber-900">Algumas turmas não permitem registro nesta data:</p><ul className="mt-2 space-y-1 text-[12px] font-medium text-amber-800">{alvosIndisponiveis.map((alvo) => <li key={alvo.id}>{alvo.turma} · {alvo.unidade}: {alvo.motivo}</li>)}</ul></div>}
          {diaBloqueado && (
            <div className="mt-4 p-4 bg-gray-50 border border-gray-200 rounded-xl flex items-center gap-3">
              <CalendarX className="w-5 h-5 text-gray-400 shrink-0" />
              <div>
                <p className="text-[13px] font-bold text-gray-700">Dia bloqueado / exceção</p>
                <p className="text-[12px] font-medium text-gray-500 mt-0.5">Não é possível registrar aula ou justificativa nesta data.</p>
              </div>
            </div>
          )}

          {!diaBloqueado && !podeRegistrarChecks && !podeEditarConteudoDia && (
            <div className="mt-4 p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-3">
              <Lock className="w-5 h-5 text-amber-500 shrink-0" />
              <div>
                <p className="text-[13px] font-bold text-amber-800">Nenhuma turma ativa</p>
                <p className="text-[12px] font-medium text-amber-700 mt-0.5">Você pode visualizar, mas não pode registrar checks.</p>
              </div>
            </div>
          )}

          {textoObservacao && (
            <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50 p-4 text-[13px] text-blue-900">
              <strong className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-blue-700">Observação</strong>
              <p className="whitespace-pre-wrap">{textoObservacao}</p>
            </div>
          )}
        </div>

        <div className="p-6 sm:p-8 flex-1 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:'none'] [scrollbar-width:'none']">
          {currentModelo === "semana"
            ? renderDetalheSemana(tagDia, currentSemanas, currentAulaIdx, semData, renderizarAcoes, itensVisiveis, () => setItensVisiveis((n) => n + 12), camposConteudo)
            : renderDetalheAula(tagDia, currentAulas, currentCaps, renderizarAcoes, semData, itensVisiveis, () => setItensVisiveis((n) => n + 12), camposConteudo)}
          {caixinhasConteudo.length > 0 && (
            <section className="mt-8 space-y-3">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Conteúdo adicional</h3>
              {caixinhasConteudo.map((caixinha, index) => (
                <article key={caixinha.id || index} className="text-sm text-gray-700">
                  {caixinha.titulo && <h4 className="mb-1 font-bold">{caixinha.titulo}</h4>}
                  <p className="whitespace-pre-wrap">{caixinha.texto}</p>
                </article>
              ))}
            </section>
          )}
        </div>
      </div>

      {modalAberto && (tipoAcao === "editar" || registroPermitido) && createPortal(modalContent, document.body)}
      {modalConteudoAberto && createPortal(modalConteudo, document.body)}
    </>
  );
}

function renderDetalheAula(tagDia, currentAulas, currentCaps, renderizarAcoes, semData, limite, carregarMais, camposConteudo = {}) {
  const aulasDoDia = extrairAulas(tagDia);
  const blocos = [];

  if (aulasDoDia.length) {
    aulasDoDia.slice(0, limite).forEach((n) => {
      const linhasBase = currentAulas[n] || [];
      const camposAula = camposConteudo?.aulas?.[n];
      const linhas = camposAula
        ? [{ ...(linhasBase[0] || {}), ...camposAula }]
        : linhasBase;
      const caps = [...new Set(linhas.map((l) => l.cap).filter(Boolean))];
      const titulo = `Aula ${n}${caps.length ? " — Cap. " + caps.join(", ") : ""}`;

      blocos.push(
        <div key={n} className="mb-8 last:mb-0">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="text-[15px] font-bold text-[#111]">{titulo}</h3>
            {renderizarAcoes("A" + n)}
          </div>
          <div className="pl-1 space-y-4">
            {!linhas.length ? (
              <p className="text-[14px] font-medium text-gray-500 italic">Esta aula ainda não tem conteúdo cadastrado na planilha.</p>
            ) : (
              <>
                <BlocoTemas linhas={linhas} />
                <BlocoCampo linhas={linhas} campo="expectativas" titulo="Expectativas de Aprendizagem" />
                <BlocoCampo linhas={linhas} campo="instrucoes" titulo="Instruções de Trabalho" />
                <BlocoCampo linhas={linhas} campo="exercicios" titulo="Exercícios Sugeridos" />
              </>
            )}
          </div>
        </div>
      );
    });
    if (aulasDoDia.length > limite) blocos.push(<button key="mais-aulas" type="button" onClick={carregarMais} className="w-full rounded-xl border border-gray-200 bg-white p-3 text-sm font-bold text-gray-700 hover:bg-gray-50">Carregar mais aulas</button>);
  } else {
    const isProva = /prova|avaliação|simulado|recuperação/i.test(tagDia) || ehMarcadorProva(tagDia);
    const capsEmenta = extrairCapitulos(semData.ementas);
    const todosCaps = [...new Set(capsEmenta)].sort((a, b) => a - b);
    const ementaDaLinha = semData.ementas || (isProva ? tagDia : "");

    if (!isProva) {
      blocos.push(
        <div key="nf" className="bg-gray-50 border border-gray-200 border-dashed p-6 rounded-xl text-center mb-6">
          <p className="text-[14px] font-bold text-gray-500 uppercase">{tagDia ? `Evento: ${tagDia}` : "Nenhuma atividade registrada para este dia."}</p>
        </div>
      );
    }

    if ((isProva || todosCaps.length > 0) && ementaDaLinha) {
      blocos.push(
        <section key="prova" className="mb-6">
          <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-gray-400">
            Ementa {todosCaps.length > 0 && `(Capítulos ${todosCaps.join(", ")})`}
          </h4>
          <p className="text-[14px] font-medium text-gray-700 whitespace-pre-wrap">{ementaDaLinha}</p>
          {todosCaps.length > 0 && currentCaps && (
            <div className="space-y-6 mt-5 border-t border-gray-100 pt-5">
          {todosCaps.slice(0, limite).map((capNum) => {
                const linhasCap = currentCaps[capNum] || [];
                if (!linhasCap.length) return null;
                return (
                  <div key={capNum} className="bg-gray-50 p-5 rounded-xl border border-gray-200">
                    <h5 className="text-[12px] font-bold uppercase text-[#111] mb-4 bg-white px-3 py-1 rounded-lg inline-block shadow-sm">Capítulo {capNum}</h5>
                    <BlocoTemas linhas={linhasCap} />
                    <BlocoCampo linhas={linhasCap} campo="expectativas" titulo="Expectativas de Aprendizagem" />
                  </div>
                );
              })}
          {todosCaps.length > limite && <button type="button" onClick={carregarMais} className="mt-4 w-full rounded-xl border border-gray-200 bg-white p-3 text-sm font-bold text-gray-700 hover:bg-gray-50">Carregar mais capítulos</button>}
            </div>
          )}
        </section>
      );
    }

  }

  return <div>{blocos}</div>;
}

function renderDetalheSemana(tagDia, currentSemanas, currentAulaIdx, semData, renderizarAcoes, limite, carregarMais, camposConteudo = {}) {
  const ref = resolverReferencia(tagDia);
  if (!ref.nums.length && ehMarcadorProva(tagDia)) {
    const ementaDaLinha = semData?.ementas || tagDia;
    return ementaDaLinha
      ? (
        <section>
          <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-gray-400">Ementa</h4>
          <p className="whitespace-pre-wrap text-[14px] font-medium text-gray-700">{ementaDaLinha}</p>
        </section>
      )
      : null;
  }
  if (!ref.nums.length) {
    return <div className="text-center text-gray-500 font-medium text-[14px] py-8 bg-gray-50 border border-dashed border-gray-200 rounded-xl">Este dia refere-se a evento/recesso/feriado/avaliação/revisão.</div>;
  }

  let tipo = ref.tipo;
  if (tipo === "numero") { tipo = ref.nums.some((n) => currentAulaIdx[n]) ? "aula" : "semana"; }

  const alvos = new Map();
  ref.nums.forEach((n) => {
    if (tipo === "semana") { if (currentSemanas[n]) alvos.set(n, null); }
    else {
      const s = (currentAulaIdx[n] || [])[0];
      if (s === undefined) return;
      if (!alvos.has(s)) alvos.set(s, new Set());
      alvos.get(s).add(n);
    }
  });

  const blocos = [];
  [...alvos.entries()].slice(0, limite).forEach(([s, foco]) => {
    const dadosBase = currentSemanas[s];
    const camposSemana = camposConteudo?.semanas?.[s];
    const d = camposSemana
      ? {
        ...dadosBase,
        ...camposSemana,
        aulas: extrairAulasDaDivisao(camposSemana.divisao ?? dadosBase.divisao),
      }
      : dadosBase;
    if (!d) return;

    const modulo = String(d.modulo || "").trim();
    const tituloModulo = modulo
      ? (/^m[oó]dulo\b/i.test(modulo) ? modulo : `Módulo ${modulo}`)
      : `Módulo ${s}`;
    let aulas = d.aulas.length ? d.aulas : [{ num: null, key: "S" + s, texto: d.divisao || "Conteúdo da semana" }];
    if (foco && d.aulas.length) { aulas = aulas.filter((a) => foco.has(a.num)); }

    blocos.push(
      <div key={s} className="mb-8 last:mb-0">
        <h3 className="text-[15px] font-bold text-[#111] mb-4">{tituloModulo}</h3>
        {d.tema && <p className="text-[14px] mb-4 font-medium text-gray-600"><strong className="text-gray-400 text-[11px] uppercase tracking-wider block mb-1">Tema</strong>{d.tema}</p>}
        <div className="space-y-4 mb-6">
        {aulas.slice(0, limite).map((a, i) => (
            <div key={i} className="flex flex-col gap-3 pb-4 border-b border-gray-100 last:border-0 last:pb-0">
              <div className="text-[14px] leading-relaxed whitespace-pre-wrap font-medium text-gray-700">{a.texto}</div>
              {renderizarAcoes(a.key)}
            </div>
          ))}
        </div>
        <div className="space-y-3">
          <BlocoTexto titulo="Objetivos de aprendizagem" texto={d.objetivos} />
          <BlocoTexto titulo="Exercícios de sala" texto={d.sala} />
          <BlocoTexto titulo="Exercícios de casa" texto={d.casa} />
          <BlocoTexto titulo="Atividades práticas" texto={d.prat} />
        </div>
      </div>
    );
  });

  const temMais = alvos.size > limite || [...alvos.values()].some((foco, index) => {
    const semana = [...alvos.keys()][index];
    const dados = currentSemanas[semana];
    return dados && (foco ? dados.aulas.filter((a) => foco.has(a.num)).length : dados.aulas.length) > limite;
  });
  if (temMais) blocos.push(<button key="mais-semanas" type="button" onClick={carregarMais} className="w-full rounded-xl border border-gray-200 bg-white p-3 text-sm font-bold text-gray-700 hover:bg-gray-50">Carregar mais conteúdo</button>);

  return <div>{blocos}</div>;
}

function criarCamposRascunho(tagDia, modelo, currentSemanas, currentAulaIdx, currentAulas, camposConteudo = {}) {
  const resultado = { semanas: {}, aulas: {} };
  if (modelo === "semana") {
    const ref = resolverReferencia(tagDia);
    const numeros = ref.nums || [];
    numeros.forEach((numero) => {
      let semana = numero;
      if (ref.tipo === "aula" || (ref.tipo === "numero" && currentAulaIdx?.[numero])) {
        semana = currentAulaIdx?.[numero]?.[0];
      }
      if (!semana || !currentSemanas?.[semana]) return;
      resultado.semanas[semana] = {
        modulo: String(currentSemanas[semana].modulo || ""),
        tema: String(currentSemanas[semana].tema || ""),
        divisao: String(currentSemanas[semana].divisao || ""),
        objetivos: String(currentSemanas[semana].objetivos || ""),
        sala: String(currentSemanas[semana].sala || ""),
        casa: String(currentSemanas[semana].casa || ""),
        prat: String(currentSemanas[semana].prat || ""),
        ...(camposConteudo.semanas?.[semana] || {}),
      };
    });
  } else {
    extrairAulas(tagDia).forEach((numero) => {
      const linhas = currentAulas?.[numero] || [];
      const valor = (campo) => [...new Set(linhas.map((linha) => String(linha?.[campo] || "").trim()).filter(Boolean))].join("\n");
      resultado.aulas[numero] = {
        cap: valor("cap"),
        tema: valor("tema"),
        expectativas: valor("expectativas"),
        instrucoes: valor("instrucoes"),
        exercicios: valor("exercicios"),
        ...(camposConteudo.aulas?.[numero] || {}),
      };
    });
  }
  return resultado;
}

function extrairAulasDaDivisao(texto) {
  const aulas = [];
  String(texto || "").split(/\r?\n/).map((linha) => linha.trim()).filter(Boolean).forEach((linha) => {
    const match = linha.match(/aula\s*0*(\d+)/i);
    if (match) aulas.push({ num: parseInt(match[1], 10), key: `A${parseInt(match[1], 10)}`, texto: linha });
    else if (aulas.length) aulas[aulas.length - 1].texto += `\n${linha}`;
  });
  return aulas;
}

function BlocoTemas({ linhas }) {
  const temas = [...new Set(linhas.map((r) => r.tema).filter(Boolean))];
  if (!temas.length) { return <p className="text-[14px] mb-3 italic font-medium text-gray-400">Tema não especificado.</p>; }
  if (temas.length === 1) {
    return <p className="text-[14px] mb-4 text-gray-700"><strong className="text-[11px] font-bold uppercase tracking-wider block mb-1 text-gray-400">Tema do Capítulo</strong>{temas[0]}</p>;
  }
  return (
    <div className="mb-4">
      <p className="text-[11px] font-bold uppercase tracking-wider mb-2 text-gray-400">Temas do Capítulo</p>
      <ul className="list-disc list-inside text-[14px] space-y-1 text-gray-700">{temas.map((t, i) => <li key={i}>{t}</li>)}</ul>
    </div>
  );
}

function BlocoCampo({ linhas, campo, titulo }) {
  const comValor = linhas.filter((r) => r[campo]);
  if (!comValor.length) return null;
  const vistos = new Map();
  comValor.forEach((r) => { if (!vistos.has(r[campo])) vistos.set(r[campo], []); vistos.get(r[campo]).push(r.tema); });

  if (vistos.size === 1) {
    return <p className="text-[14px] mb-3 text-gray-700"><strong className="text-[11px] font-bold uppercase tracking-wider block mb-1 text-gray-400">{titulo}</strong>{[...vistos.keys()][0]}</p>;
  }

  return (
    <div className="mb-4">
      <p className="text-[11px] font-bold uppercase tracking-wider mb-2 text-gray-400">{titulo}</p>
      <ul className="list-disc list-inside text-[14px] space-y-1 text-gray-700">
        {[...vistos.entries()].map(([valor, temas], i) => {
          const rotulo = [...new Set(temas.filter(Boolean))].join(" / ");
          return <li key={i}>{rotulo && <em className="font-semibold text-gray-500">{rotulo}: </em>}{valor}</li>;
        })}
      </ul>
    </div>
  );
}

function BlocoTexto({ titulo, texto }) {
  if (!texto) return null;
  return (
    <div className="mt-3">
      <strong className="block text-[11px] font-bold uppercase tracking-wider mb-2 text-gray-400">{titulo}</strong>
      <div className="text-[14px] leading-relaxed bg-gray-50 border border-gray-200 rounded-xl p-4 whitespace-pre-wrap text-gray-700">{texto}</div>
    </div>
  );
}