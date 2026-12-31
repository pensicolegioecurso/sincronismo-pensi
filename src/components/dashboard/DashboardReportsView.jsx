import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as XLSX from "xlsx";
import { collection, query, where } from "firebase/firestore";
import {
  Building2, CalendarDays, ChartNoAxesCombined, ChevronLeft, ChevronRight,
  Clock3, ClipboardList, Download, Eye, EyeOff, Printer, Settings2, Users, X,
} from "lucide-react";
import { obterDataAtual } from "../../config/dataAtual";
import { db } from "../../services/firebase";
import { loadCachedQueryOnce } from "../../services/cache/cacheSync";
import { agruparUnidades, extrairUnidades, unidadeDentroDoEscopo } from "../../utils/unidades";
import { classificarStatusCheck } from "../../utils/classDaySummary";
import BottomSheetHandle from "./BottomSheetHandle";
import { proximaImagemDashboard } from "./dashboardImages";

const CATEGORIAS = [
  { id: "resumo", titulo: "Resumo geral", descricao: "Indicadores e percentual", icon: ChartNoAxesCombined },
  { id: "unidades", titulo: "Desempenho das unidades", descricao: "Resultados por unidade", icon: Building2 },
  { id: "professores", titulo: "Ranking de professores", descricao: "Desempenho dos professores", icon: Users },
  { id: "pendencias", titulo: "Pendências por dia", descricao: "Pendências diárias", icon: Clock3 },
  { id: "registros", titulo: "Registros detalhados", descricao: "Aulas e status", icon: ClipboardList },
  { id: "excecoes", titulo: "Exceções do calendário", descricao: "Feriados e recessos", icon: CalendarDays },
];
const DADOS_VAZIOS = { total: { concluidas: 0, pendentes: 0, justificadas: 0 }, porUnidade: [] };
const USUARIOS_VAZIOS = [];
const CHECKS_VAZIOS = [];

function normalizarTexto(valor) {
  return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");
}

function escaparHTML(valor) {
  return String(valor ?? "-").replace(/[&<>"']/g, (caractere) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[caractere]);
}

export default function DashboardReportsView({ dados, currentUser, perfilAtivo, unidadesEscopo }) {
  const [categoriaAtiva, setCategoriaAtiva] = useState("resumo");
  const [selecionadas, setSelecionadas] = useState(["resumo", "unidades", "pendencias", "registros"]);
  const [modalAberto, setModalAberto] = useState(false);
  const [previewVisivel, setPreviewVisivel] = useState(false);
  const [exportPendente, setExportPendente] = useState("");
  const [filtroPeriodo, setFiltroPeriodo] = useState("mes");
  const [filtroUnidades, setFiltroUnidades] = useState([]);
  const [mesFiltro, setMesFiltro] = useState(() => obterDataAtual());
  const [dataInicioCustom, setDataInicioCustom] = useState("");
  const [dataFimCustom, setDataFimCustom] = useState("");
  const [respostaChecks, setRespostaChecks] = useState({ chave: "", registros: [], erro: "", carregado: false });
  const carrosselRef = useRef(null);
  const janelaPdfPendenteRef = useRef(null);
  const exportPendenteRef = useRef("");

  const dadosFiltrados = dados?.dadosFiltrados || DADOS_VAZIOS;
  const porUnidade = dadosFiltrados.porUnidade ?? DADOS_VAZIOS.porUnidade;
  const usuarios = dados?.users || USUARIOS_VAZIOS;
  const unidadesPermitidas = useMemo(() => extrairUnidades(unidadesEscopo), [unidadesEscopo]);
  const escopoRestrito = perfilAtivo === "regional"
    || ["diretor", "direcao", "coordenador"].includes(perfilAtivo);
  const chaveEscopo = JSON.stringify(unidadesPermitidas.slice().sort());
  const escopoSemUnidades = escopoRestrito && unidadesPermitidas.length === 0;
  const intervaloRelatorio = useMemo(() => {
    if (filtroPeriodo === "mes") {
      const ultimoDia = new Date(mesFiltro.getFullYear(), mesFiltro.getMonth() + 1, 0);
      return {
        inicio: `${mesFiltro.getFullYear()}-${String(mesFiltro.getMonth() + 1).padStart(2, "0")}-01`,
        fim: `${ultimoDia.getFullYear()}-${String(ultimoDia.getMonth() + 1).padStart(2, "0")}-${String(ultimoDia.getDate()).padStart(2, "0")}`,
      };
    }
    if (filtroPeriodo === "anual") {
      return { inicio: `${mesFiltro.getFullYear()}-01-01`, fim: `${mesFiltro.getFullYear()}-12-31` };
    }
    if (!dataInicioCustom || !dataFimCustom) return null;
    return { inicio: dataInicioCustom, fim: dataFimCustom };
  }, [filtroPeriodo, mesFiltro, dataInicioCustom, dataFimCustom]);
  const chaveRelatorio = currentUser?.uid && intervaloRelatorio
    ? `${currentUser.uid}:${perfilAtivo || ""}:${chaveEscopo}:${intervaloRelatorio.inicio}:${intervaloRelatorio.fim}`
    : "";
  const checksRelatorio = useMemo(
    () => !escopoSemUnidades && respostaChecks.chave === chaveRelatorio ? respostaChecks.registros : CHECKS_VAZIOS,
    [respostaChecks, chaveRelatorio, escopoSemUnidades]
  );
  const exportIncluiChecks = exportPendente && selecionadas.some((id) => id !== "excecoes");
  const precisaConsultarChecks = (previewVisivel && categoriaAtiva !== "excecoes") || exportIncluiChecks;
  const carregandoChecks = Boolean(precisaConsultarChecks && chaveRelatorio && !escopoSemUnidades && (respostaChecks.chave !== chaveRelatorio || !respostaChecks.carregado));
  const erroChecks = !precisaConsultarChecks ? "" : escopoSemUnidades
    ? "Nenhuma unidade está associada ao escopo deste perfil."
    : respostaChecks.chave === chaveRelatorio ? respostaChecks.erro : "";

  const registros = useMemo(() => porUnidade.flatMap((unidade) =>
    (unidade.historico || []).map((registro) => ({
      id: registro.id || "",
      unidade: unidade.nome,
      professor: registro.responsavel || "-",
      professorUid: registro.responsavelUid || "",
      dataISO: typeof registro.data === "string" ? registro.data.slice(0, 10) : "",
      data: registro.dataFormatada || registro.data || "-",
      turma: registro.turma || "-",
      tipo: registro.tipo || "-",
      status: registro.status || "-",
      observacao: registro.observacao || registro.descricao || "",
      justificativa: registro.justificativa || registro.motivo || "",
    }))
  ), [porUnidade]);

  const registrosComChecks = useMemo(() => {
    const porId = new Map(checksRelatorio.map((registro) => [registro.id, registro]));
    registros.forEach((registro, index) => {
      porId.set(registro.id || `historico-${index}`, registro);
    });
    return [...porId.values()];
  }, [checksRelatorio, registros]);

  const unidadesDoFiltro = useMemo(() => {
    if (escopoRestrito) return unidadesPermitidas;
    const unidades = new Map();
    [
      ...usuarios.flatMap((usuario) => extrairUnidades(usuario.unidade)),
      ...porUnidade.map((unidade) => unidade.nome),
      ...registrosComChecks.map((registro) => registro.unidade),
    ].forEach((unidade) => {
      const nome = String(unidade || "").trim();
      const chave = normalizarTexto(nome);
      if (chave && chave !== "-" && !unidades.has(chave)) unidades.set(chave, nome);
    });
    return [...unidades.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [escopoRestrito, unidadesPermitidas, usuarios, porUnidade, registrosComChecks]);

  const registrosDoPeriodo = useMemo(() => registrosComChecks.filter((registro) => {
    if (!registro.dataISO) return false;
    if (filtroUnidades.length && !filtroUnidades.some((unidade) => normalizarTexto(unidade) === normalizarTexto(registro.unidade))) return false;
    if (filtroPeriodo === "mes") {
      return registro.dataISO.startsWith(`${mesFiltro.getFullYear()}-${String(mesFiltro.getMonth() + 1).padStart(2, "0")}`);
    }
    if (filtroPeriodo === "anual") return registro.dataISO.startsWith(String(mesFiltro.getFullYear()));
    return (!dataInicioCustom || registro.dataISO >= dataInicioCustom)
      && (!dataFimCustom || registro.dataISO <= dataFimCustom);
  }), [registrosComChecks, filtroUnidades, filtroPeriodo, mesFiltro, dataInicioCustom, dataFimCustom]);

  const contagensPeriodo = useMemo(() => registrosDoPeriodo.reduce((contagens, registro) => {
    const status = normalizarTexto(registro.status);
    if (["realizado", "concluido", "concluida", "concluidas"].includes(status)) contagens.concluidas += 1;
    else if (["justificado", "justificada", "justificadas"].includes(status)) contagens.justificadas += 1;
    else if (status === "pendente") contagens.pendentes += 1;
    return contagens;
  }, { concluidas: 0, pendentes: 0, justificadas: 0 }), [registrosDoPeriodo]);

  const totalGeral = contagensPeriodo.concluidas + contagensPeriodo.pendentes + contagensPeriodo.justificadas;
  const percentual = totalGeral ? Math.round((contagensPeriodo.concluidas / totalGeral) * 100) : 0;
  const pendencias = registrosDoPeriodo.filter((registro) => normalizarTexto(registro.status) === "pendente");

  const unidadesDoPeriodo = useMemo(() => {
    const unidades = new Map();
    registrosDoPeriodo.forEach((registro) => {
      const atual = unidades.get(registro.unidade) || { concluidas: 0, pendentes: 0, justificadas: 0 };
      const status = normalizarTexto(registro.status);
      if (["realizado", "concluido", "concluida", "concluidas"].includes(status)) atual.concluidas += 1;
      else if (["justificado", "justificada", "justificadas"].includes(status)) atual.justificadas += 1;
      else if (status === "pendente") atual.pendentes += 1;
      unidades.set(registro.unidade, atual);
    });
    return [...unidades.entries()].map(([unidade, totais]) => ({ unidade, ...totais }));
  }, [registrosDoPeriodo]);

  const professoresDoPeriodo = useMemo(() => {
    const professores = new Map();
    registrosDoPeriodo.forEach((registro) => {
      const chave = `${registro.professorUid || registro.professor}|${registro.unidade}`;
      const atual = professores.get(chave) || {
        professor: registro.professor,
        unidade: registro.unidade,
        concluidas: 0,
        pendentes: 0,
        justificadas: 0,
      };
      const status = normalizarTexto(registro.status);
      if (["realizado", "concluido", "concluida", "concluidas"].includes(status)) atual.concluidas += 1;
      else if (["justificado", "justificada", "justificadas"].includes(status)) atual.justificadas += 1;
      else if (status === "pendente") atual.pendentes += 1;
      professores.set(chave, atual);
    });
    return [...professores.values()].sort((a, b) => b.concluidas - a.concluidas);
  }, [registrosDoPeriodo]);

  const secoes = useMemo(() => {
    const resultado = {};
    resultado.resumo = {
      colunas: ["Indicador", "Quantidade"],
      linhas: [
        ["Total de registros", totalGeral],
        ["Concluídas", contagensPeriodo.concluidas],
        ["Pendentes", contagensPeriodo.pendentes],
        ["Justificadas", contagensPeriodo.justificadas],
        ["Percentual de conclusão", `${percentual}%`],
      ],
    };
    resultado.unidades = {
      colunas: ["Unidade", "Concluídas", "Pendentes", "Justificadas", "Total", "Conclusão"],
      linhas: unidadesDoPeriodo.map((unidade) => {
        const total = unidade.concluidas + unidade.pendentes + unidade.justificadas;
        return [unidade.unidade, unidade.concluidas, unidade.pendentes, unidade.justificadas, total, `${total ? Math.round((unidade.concluidas / total) * 100) : 0}%`];
      }),
    };
    resultado.professores = {
      colunas: ["Professor", "Unidade", "Concluídas", "Pendentes", "Justificadas"],
      linhas: professoresDoPeriodo.map((professor) => [
        professor.professor,
        professor.unidade,
        professor.concluidas,
        professor.pendentes,
        professor.justificadas,
      ]),
    };
    resultado.pendencias = {
      colunas: ["Professor", "Unidade", "Data", "Turma", "Tipo", "Status"],
      linhas: pendencias.map((registro) => [registro.professor, registro.unidade, registro.data, registro.turma, registro.tipo, "Pendente"]),
    };
    resultado.registros = {
      colunas: ["Unidade", "Professor", "Data", "Turma", "Tipo", "Status", "Observação", "Justificativa"],
      linhas: registrosDoPeriodo.map((registro) => [registro.unidade, registro.professor, registro.data, registro.turma, registro.tipo, registro.status, registro.observacao, registro.justificativa]),
    };
    resultado.excecoes = {
      colunas: ["Calendário", "Unidade", "Início", "Fim", "Tipo", "Motivo"],
      linhas: (dados?.excecoesCalendario || [])
        .filter((excecao) => !escopoRestrito
          || !excecao.unidade
          || unidadeDentroDoEscopo(excecao.unidade, unidadesPermitidas))
        .filter((excecao) => !filtroUnidades.length
          || !excecao.unidade
          || filtroUnidades.some((unidade) => normalizarTexto(unidade) === normalizarTexto(excecao.unidade)))
        .map((excecao) => [
          excecao.calendario || "-",
          excecao.unidade || "-",
          excecao.inicio || "-",
          excecao.fim || "-",
          excecao.tipo || "-",
          excecao.motivo || "-",
        ]),
    };
    return resultado;
  }, [dados, escopoRestrito, unidadesPermitidas, filtroUnidades, contagensPeriodo, pendencias, percentual, professoresDoPeriodo, registrosDoPeriodo, totalGeral, unidadesDoPeriodo]);

  const categoriaAtual = secoes[categoriaAtiva];
  const categoriaInfo = CATEGORIAS.find((item) => item.id === categoriaAtiva);
  const periodoLabel = filtroPeriodo === "anual"
    ? String(mesFiltro.getFullYear())
    : mesFiltro.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

  function alternarSelecionada(id) {
    setSelecionadas((atuais) => atuais.includes(id) ? atuais.filter((item) => item !== id) : [...atuais, id]);
  }

  function alternarFiltroUnidade(unidade) {
    setFiltroUnidades((atuais) => {
      const selecionada = atuais.some((item) => normalizarTexto(item) === normalizarTexto(unidade));
      return selecionada
        ? atuais.filter((item) => normalizarTexto(item) !== normalizarTexto(unidade))
        : [...atuais, unidade];
    });
  }

  function moverPeriodo(direcao) {
    setMesFiltro((atual) => {
      const incremento = filtroPeriodo === "anual" ? direcao * 12 : direcao;
      return new Date(atual.getFullYear(), atual.getMonth() + incremento, 1);
    });
  }

  function rolarCarrossel(ref, direcao) {
    ref.current?.scrollBy({ left: direcao * 240, behavior: "smooth" });
  }

  const baixarExcel = useCallback(() => {
    const workbook = XLSX.utils.book_new();
    CATEGORIAS.filter((item) => selecionadas.includes(item.id)).forEach((item) => {
      const secao = secoes[item.id];
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([secao.colunas, ...secao.linhas]), item.titulo.slice(0, 31));
    });
    XLSX.writeFile(workbook, "relatorio.xlsx");
  }, [selecionadas, secoes]);

  const baixarPdf = useCallback((janelaExistente = null) => {
    const linhasHtml = CATEGORIAS.filter((item) => selecionadas.includes(item.id)).map((item) => {
      const secao = secoes[item.id];
      const cabecalho = secao.colunas.map((coluna) => `<th>${escaparHTML(coluna)}</th>`).join("");
      const linhas = secao.linhas.map((linha) => `<tr>${linha.map((valor) => `<td>${escaparHTML(valor)}</td>`).join("")}</tr>`).join("");
      return `<h2>${escaparHTML(item.titulo)}</h2><table><thead><tr>${cabecalho}</tr></thead><tbody>${linhas}</tbody></table>`;
    }).join("");
    const janela = janelaExistente || window.open("", "_blank");
    if (!janela) return;
    janela.document.write(`<html><head><title>Relatório</title><style>body{font-family:Arial,sans-serif;padding:32px;color:#111}table{width:100%;border-collapse:collapse;margin:12px 0 28px}th,td{border:1px solid #ddd;padding:8px;font-size:12px;text-align:left}th{background:#f3f4f6}</style></head><body><h1>Relatórios</h1>${linhasHtml}</body></html>`);
    janela.document.close();
    janela.focus();
    janela.print();
  }, [selecionadas, secoes]);

  useEffect(() => {
    if (!precisaConsultarChecks || !currentUser?.uid || !intervaloRelatorio) return undefined;

    let cancelado = false;
    const { inicio, fim } = intervaloRelatorio;
    const gruposUnidades = escopoRestrito ? agruparUnidades(unidadesPermitidas) : [null];
    if (escopoRestrito && gruposUnidades.length === 0) return undefined;

    const mapear = (snapshot) => snapshot.docs.map((documento) => {
      const dado = documento.data();
      const professorUid = dado.professorUid || dado.uid || "";
      const professor = usuarios.find((usuario) => usuario.uid === professorUid);
      const classificacao = classificarStatusCheck(dado);
      return {
        id: documento.id,
        unidade: dado.unidade || "-",
        professor: professor?.nome || dado.professorNome || dado.professorEmail || professorUid || "-",
        professorUid,
        dataISO: typeof dado.dataReal === "string" ? dado.dataReal.slice(0, 10) : "",
        data: typeof dado.dataReal === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dado.dataReal)
          ? `${dado.dataReal.slice(8, 10)}/${dado.dataReal.slice(5, 7)}/${dado.dataReal.slice(0, 4)}`
          : dado.dataReal || "-",
        turma: dado.turma || "-",
        tipo: dado.tipo || "-",
        status: classificacao === "concluidas"
          ? "concluido"
          : classificacao === "justificadas"
            ? "justificado"
            : classificacao === "pendentes"
              ? "pendente"
              : "",
        observacao: dado.observacao || dado.observacaoAula || dado.descricao || dado.comentario || "",
        justificativa: dado.justificativa || dado.motivo || dado.descricaoJustificativa || "",
      };
    }).filter((registro) => registro.status
      && registro.dataISO >= inicio
      && registro.dataISO <= fim
      && (!escopoRestrito || unidadeDentroDoEscopo(registro.unidade, unidadesPermitidas)));

    const resultados = gruposUnidades.map(() => null);
    let ocorreuErro = false;
    const chaveBase = `reports:checks:${chaveEscopo}:${inicio}:${fim}`;

    function publicarResultados() {
      const porId = new Map();
      resultados.filter(Boolean).flat().forEach((registro) => porId.set(registro.id, registro));
      const resposta = {
        chave: chaveRelatorio,
        registros: [...porId.values()],
        erro: ocorreuErro ? "Não foi possível carregar os registros deste período e escopo." : "",
        carregado: resultados.every((resultado) => resultado !== null),
      };
      setRespostaChecks(resposta);
      if (resposta.carregado && exportPendenteRef.current) {
        const tipo = exportPendenteRef.current;
        exportPendenteRef.current = "";
        setExportPendente("");
        if (resposta.erro) {
          janelaPdfPendenteRef.current?.close();
          janelaPdfPendenteRef.current = null;
          setPreviewVisivel(true);
        } else if (tipo === "pdf") {
          const janela = janelaPdfPendenteRef.current;
          janelaPdfPendenteRef.current = null;
          baixarPdf(janela);
        } else baixarExcel();
      }
    }

    function iniciarConsulta(indice, semFiltroDeData = false) {
      const grupo = gruposUnidades[indice];
      const filtros = [];
      if (grupo?.length === 1) filtros.push(where("unidade", "==", grupo[0]));
      else if (grupo?.length) filtros.push(where("unidade", "in", grupo));
      if (!semFiltroDeData) filtros.push(where("dataReal", ">=", inicio), where("dataReal", "<=", fim));
      const consulta = query(collection(db, "checks"), ...filtros);
      const chave = `${chaveBase}:parte:${indice}${semFiltroDeData ? ":compat" : ""}`;
      loadCachedQueryOnce(
        currentUser.uid,
        chave,
        consulta,
        mapear,
        (lista) => {
          if (cancelado) return;
          resultados[indice] = lista;
          publicarResultados();
        },
        (error) => {
          if (!semFiltroDeData && grupo?.length && error.code === "failed-precondition") {
            iniciarConsulta(indice, true);
            return;
          }
          console.error("Erro ao carregar registros do relatório:", error);
          if (!cancelado) {
            ocorreuErro = true;
            resultados[indice] = [];
            publicarResultados();
          }
        }
      );
    }

    gruposUnidades.forEach((_, indice) => iniciarConsulta(indice));

    return () => {
      cancelado = true;
    };
  }, [currentUser?.uid, intervaloRelatorio, usuarios, perfilAtivo, chaveEscopo, escopoRestrito, unidadesPermitidas, chaveRelatorio, precisaConsultarChecks, baixarPdf, baixarExcel]);

  function solicitarExportacao(tipo) {
    const incluiChecks = selecionadas.some((id) => id !== "excecoes");
    const checksCarregados = respostaChecks.chave === chaveRelatorio && respostaChecks.carregado;
    if (!incluiChecks || escopoSemUnidades || !intervaloRelatorio || checksCarregados) {
      if (tipo === "pdf") baixarPdf();
      else baixarExcel();
      return;
    }
    if (tipo === "pdf") {
      const janela = window.open("", "_blank");
      if (!janela) return;
      janela.document.write("<p style=\"font-family:Arial,sans-serif;padding:24px\">Preparando o relatório...</p>");
      janelaPdfPendenteRef.current = janela;
    }
    exportPendenteRef.current = tipo;
    setExportPendente(tipo);
  }

  useEffect(() => () => janelaPdfPendenteRef.current?.close(), []);

  return (
    <section className="w-full p-5">
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-950">Relatórios</h1>
          <p className="mt-1 text-sm text-gray-500">Consulte e exporte os dados da sua escola.</p>
        </div>
        <button type="button" onClick={() => setModalAberto(true)} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50">
          <Settings2 size={16} /> O que incluir
        </button>
      </header>

      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-gray-100 bg-gray-50/70 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1 rounded-xl border border-gray-100 bg-white p-1">
          {[["mes", "Mês"], ["anual", "Ano"], ["custom", "Personalizado"]].map(([id, label]) => (
            <button
              type="button"
              key={id}
              onClick={() => setFiltroPeriodo(id)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${filtroPeriodo === id ? "bg-gray-900 text-white" : "text-gray-500 hover:bg-gray-50 hover:text-gray-900"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {filtroPeriodo === "custom" ? (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-500">
              De <input type="date" value={dataInicioCustom} onChange={(event) => setDataInicioCustom(event.target.value)} className="bg-transparent text-xs text-gray-800 outline-none" />
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-500">
              Até <input type="date" min={dataInicioCustom || undefined} value={dataFimCustom} onChange={(event) => setDataFimCustom(event.target.value)} className="bg-transparent text-xs text-gray-800 outline-none" />
            </label>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 bg-white px-1 py-1 sm:min-w-[220px]">
            <button type="button" onClick={() => moverPeriodo(-1)} aria-label="Período anterior" className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900">
              <ChevronLeft size={17} />
            </button>
            <span className="min-w-[130px] text-center text-sm font-semibold capitalize text-gray-800">{periodoLabel}</span>
            <button type="button" onClick={() => moverPeriodo(1)} aria-label="Próximo período" className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900">
              <ChevronRight size={17} />
            </button>
          </div>
        )}
        {unidadesDoFiltro.length > 0 && (
          <details className="group relative">
            <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-500">
              Unidade
              <span className="max-w-[180px] truncate font-semibold text-gray-800">
                {filtroUnidades.length ? `${filtroUnidades.length} selecionada(s)` : "Todas"}
              </span>
              <ChevronRight size={14} className="shrink-0 text-gray-400 transition group-open:rotate-90" />
            </summary>
            <div className="absolute right-0 z-30 mt-2 max-h-64 w-64 overflow-y-auto rounded-xl border border-gray-200 bg-white p-2 shadow-xl">
              <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50">
                <input
                  type="checkbox"
                  checked={!filtroUnidades.length}
                  onChange={() => setFiltroUnidades([])}
                  className="h-4 w-4 accent-gray-900"
                />
                Todas as unidades
              </label>
              <div className="my-1 border-t border-gray-100" />
              {unidadesDoFiltro.map((unidade) => (
                <label key={unidade} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-xs text-gray-700 hover:bg-gray-50">
                  <input
                    type="checkbox"
                    checked={filtroUnidades.some((item) => normalizarTexto(item) === normalizarTexto(unidade))}
                    onChange={() => alternarFiltroUnidade(unidade)}
                    className="h-4 w-4 accent-gray-900"
                  />
                  <span className="truncate">{unidade}</span>
                </label>
              ))}
            </div>
          </details>
        )}
      </div>

      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-base font-semibold text-gray-950">Categorias</h2>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => rolarCarrossel(carrosselRef, -1)} aria-label="Categorias anteriores" className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50">
            <ChevronLeft size={17} />
          </button>
          <button type="button" onClick={() => rolarCarrossel(carrosselRef, 1)} aria-label="Próximas categorias" className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50">
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      <div ref={carrosselRef} className="mb-5 flex snap-x gap-3 overflow-x-auto pb-2 hide-scrollbar">
        {CATEGORIAS.map((categoria) => {
          const Icon = categoria.icon;
          const ativa = categoriaAtiva === categoria.id;
          return (
            <button type="button" key={categoria.id} onClick={() => {
              setCategoriaAtiva(categoria.id);
              setPreviewVisivel(false);
            }} className={`relative h-[140px] w-[200px] shrink-0 snap-start overflow-hidden rounded-2xl border text-left ${ativa ? "border-gray-900" : "border-black/10"}`}>
              <img src={proximaImagemDashboard()} alt="" className="absolute inset-0 h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
              <div className="absolute bottom-2 left-2 right-2 rounded-xl border border-white/20 bg-black/40 px-3 py-2 text-white backdrop-blur-xl">
                <span className="flex items-center gap-2">
                  <Icon size={16} className="shrink-0" />
                  <span className="truncate text-sm font-semibold">{categoria.titulo}</span>
                </span>
                <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-white/90">Acessar <ChevronRight size={13} /></span>
              </div>
            </button>
          );
        })}
      </div>

      {erroChecks ? (
        <p role="alert" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{erroChecks}</p>
      ) : carregandoChecks ? (
        <p role="status" className="mb-3 text-xs text-gray-500">Carregando registros do período...</p>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2.5">
          <h2 className="text-base font-semibold text-gray-950">{categoriaInfo?.titulo}</h2>
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-gray-400">{previewVisivel ? `${categoriaAtual.linhas.length} registros` : "••• registros"}</span>
            <button type="button" onClick={() => setPreviewVisivel((visivel) => !visivel)} aria-label={previewVisivel ? "Ocultar prévia do relatório" : "Mostrar prévia do relatório"} aria-expanded={previewVisivel} title={previewVisivel ? "Ocultar prévia" : "Mostrar prévia"} className="flex h-8 w-8 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 hover:text-gray-900">
              {previewVisivel ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
        <div className="max-h-[360px] overflow-auto">
          <table className="w-full min-w-[620px] border-collapse text-left">
            <thead>
              <tr>{categoriaAtual.colunas.map((coluna) => <th key={coluna} className="sticky top-0 border-b border-gray-100 bg-gray-50/95 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500 backdrop-blur">{coluna}</th>)}</tr>
            </thead>
            <tbody>
              {categoriaAtual.linhas.length ? categoriaAtual.linhas.map((linha, indice) => (
                <tr key={indice} className="border-b border-gray-50 last:border-0 even:bg-gray-50/40 hover:bg-amber-50/40">
                  {linha.map((valor, coluna) => (
                    <td key={coluna} className={`max-w-[280px] truncate px-3 py-2 text-xs ${previewVisivel ? "text-gray-700" : "text-gray-400"}`} title={previewVisivel ? String(valor ?? "-") : undefined}>
                      {previewVisivel ? String(valor ?? "-") : "•••"}
                    </td>
                  ))}
                </tr>
              )) : (
                <tr><td colSpan={categoriaAtual.colunas.length} className="px-4 py-8 text-center text-xs text-gray-500">Nenhum dado disponível para esta categoria.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={() => solicitarExportacao("pdf")} disabled={!selecionadas.length || Boolean(exportPendente)} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-5 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-40">
          <Printer size={16} /> Baixar PDF
        </button>
        <button type="button" onClick={() => solicitarExportacao("excel")} disabled={!selecionadas.length || Boolean(exportPendente)} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-black px-5 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-40">
          <Download size={16} /> Baixar Excel
        </button>
      </div>

      {modalAberto && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-end justify-center bg-black/35 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && setModalAberto(false)}>
          <div className="bottom-sheet-panel max-h-[94dvh] w-full max-w-xl overflow-y-auto rounded-t-[28px] bg-white p-5 pb-8 font-sans shadow-2xl">
            <BottomSheetHandle onClose={() => setModalAberto(false)} />
            <div className="mb-5 flex items-center justify-between">
              <div>
                <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100 text-gray-800"><ChartNoAxesCombined size={19} /></span>
                <h2 className="text-xl font-bold text-gray-950">O que incluir</h2>
                <p className="mt-1 text-sm text-gray-500">Escolha as categorias do relatório.</p>
              </div>
              <button type="button" onClick={() => setModalAberto(false)} aria-label="Fechar" className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-100 text-gray-600"><X size={18} /></button>
            </div>
            <p className="mb-3 text-xs font-medium text-gray-500">Selecione os dados para exportar.</p>
            <div className="space-y-2">
              {CATEGORIAS.map((categoria) => {
                const ativa = selecionadas.includes(categoria.id);
                const Icon = categoria.icon;
                return (
                  <label key={categoria.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition ${ativa ? "border-gray-300 bg-gray-50" : "border-gray-100 hover:border-gray-200 hover:bg-gray-50/70"}`}>
                    <input
                      type="checkbox"
                      checked={ativa}
                      onChange={() => alternarSelecionada(categoria.id)}
                      className="h-4 w-4 shrink-0 accent-gray-900"
                    />
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-700">
                      <Icon size={17} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-gray-900">{categoria.titulo}</span>
                      <span className="mt-0.5 block text-xs text-gray-500">{categoria.descricao}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>,
        document.body
      )}
    </section>
  );
}
