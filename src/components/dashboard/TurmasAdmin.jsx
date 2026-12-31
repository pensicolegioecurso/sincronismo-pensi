// Arquivo: src/components/dashboard/TurmasAdmin.jsx
import { useState, useEffect, useMemo, useRef } from "react";

import { X, AlertCircle, CheckCircle2 } from "lucide-react";

import {
  collection,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  writeBatch,
  query,
  getDocs,
  where,
} from "firebase/firestore";

import { db } from "../../services/firebase";
import { invalidarCachePorPrefixo, subscribeCacheInvalidation } from "../../services/cache/cacheService";
import { loadCachedQueryOnce } from "../../services/cache/cacheSync";
import { useAuth } from "../../hooks/useAuth";
import { permitirAcaoLocal } from "../../utils/actionRateLimit";
import { useUnidades } from "../../hooks/useUnidades";

import ConfigHeader from "./config/ConfigHeader";
import UnitsSection from "./config/UnitsSection";
import CalendarsSection from "./config/CalendarsSection";
import RegionalsSection from "./config/RegionalsSection";
import { confirmarAcao } from "../ConfirmSheetProvider";

import UnitModal from "./config/UnitModal";
import ClassModal from "./config/ClassModal";
import ImportClassesModal from "./config/ImportClassesModal";
import RegionalModal from "./config/RegionalModal";
import CalendarModal from "./config/CalendarModal";
import CalendarExceptionsModal from "./config/CalendarExceptionsModal";
import SyncModal from "./config/SyncModal";
import { removerSincronismo } from "../../services/sincronismos";
import * as XLSX from "xlsx";
import { useSegmentos } from "../../hooks/useSegmentos";
import RemoveModal from "./config/RemoveModal";
import { filtrarRegistrosPorAno, obterAnoLetivoAtual } from "../../utils/anoLetivo";
import { useAnosLetivos } from "../../hooks/useAnosLetivos";

const TURNOS = ["M", "T"];

const SERIES_DISPONIVEIS = [
  "Infantil 2", "Infantil 3", "Infantil 4", "Infantil 5",
  "1º ano", "2º ano", "3º ano", "4º ano", "5º ano",
  "6º ano", "7º ano", "8º ano", "9º ano",
  "1ª série ENEM e Vestibulares", "2ª série ENEM e Vestibulares",
  "3ª série ENEM e Vestibulares", "Pré-ENEM e Vestibulares",
  "1º ano bilíngue", "2º ano bilíngue", "3º ano bilíngue",
  "4º ano bilíngue", "5º Ano Bilíngue", "6º ano bilíngue",
  "7º ano bilíngue", "8º ano bilíngue", "9º ano bilíngue",
  "Infantil 2 bilíngue", "Infantil 3 bilíngue",
  "Infantil 4 bilíngue", "Infantil 5 bilíngue",
  "1ª série medicina", "2ª série medicina", "3ª série Medicina",
  "Medicina", "9º ano preparatório militar",
  "1ª série preparatória militar", "2ª série preparatória militar",
  "3ª série IME/ITA", "IME/ITA", "Preparatório CN",
  "3ª série AFA/EN/EFOMM", "AFA/EN/EFOMM",
  "Curso Pré IME/ITA 1", "Curso Pré IME/ITA 2",
].sort((a, b) => a.localeCompare(b, "pt-BR"));

const inputClass =
  "w-full rounded-xl border-2 border-black bg-white px-3 py-2.5 text-sm font-semibold outline-none transition focus:bg-yellow-50";

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl border-2 border-black px-4 py-2.5 text-xs font-black uppercase shadow-[3px_3px_0_#000] transition hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none disabled:cursor-not-allowed disabled:opacity-50";

function normalizarNome(nome) {
  const valor = nome.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
  return valor.charAt(0).toLocaleUpperCase("pt-BR") + valor.slice(1);
}

function normalizarCargos(perfil) {
  if (!perfil) return [];
  const cargos = new Set();
  if (Array.isArray(perfil.cargos)) {
    perfil.cargos.forEach((c) => c && cargos.add(String(c).toLowerCase()));
  }
  if (typeof perfil.cargo === "string") {
    cargos.add(perfil.cargo.toLowerCase());
  }
  return Array.from(cargos);
}

function normalizarUnidadesComando(perfil) {
  if (!perfil) return [];
  const lista = perfil.unidadesComando;
  if (Array.isArray(lista)) {
    return lista
      .flatMap((item) => (typeof item === "string" ? item.split(",") : []))
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (typeof lista === "string") {
    return lista.split(",").map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

function obterUnidadePerfil(perfil) {
  if (!perfil) return "";
  if (typeof perfil.unidade === "string" && perfil.unidade.trim()) {
    return perfil.unidade.trim().split(",")[0].trim();
  }
  if (Array.isArray(perfil.unidade) && perfil.unidade.length) {
    return String(perfil.unidade[0]).trim();
  }
  return "";
}

function pertenceAoEscopo(unidade, escopo) {
  if (!unidade) return false;
  if (!Array.isArray(escopo) || !escopo.length) return true;
  const alvo = String(unidade).toLocaleLowerCase("pt-BR");
  return escopo.some(
    (item) => String(item).toLocaleLowerCase("pt-BR") === alvo
  );
}

function unidadeDaExcecao(excecao) {
  if (!excecao) return null;
  const valor = excecao.unidade;
  if (valor === null || valor === undefined || valor === "") return null;
  return String(valor);
}

function excecaoContaParaUnidade(excecao, unidade) {
  const unidadeExcecao = unidadeDaExcecao(excecao);
  if (unidadeExcecao === null) return true;
  if (!unidade) return false;
  return unidadeExcecao === String(unidade);
}

function calcularDiasLetivos(cal, unidade) {
  if (!cal.inicio || !cal.fim) return 0;

  const inicio = new Date(`${cal.inicio}T12:00:00`);
  const fim = new Date(`${cal.fim}T12:00:00`);
  const datasExcluidas = new Set();

  const excecoes = cal.excecoes || [];
  const excecoesUnidade = unidade
    ? excecoes.filter((item) => excecaoContaParaUnidade(item, unidade))
    : excecoes;

  excecoesUnidade.forEach((item) => {
    const inicioExcecao = new Date(`${item.dataInicio}T12:00:00`);
    const fimExcecao = new Date(`${item.dataFim || item.dataInicio}T12:00:00`);

    for (
      let data = new Date(inicioExcecao);
      data <= fimExcecao;
      data.setDate(data.getDate() + 1)
    ) {
      if (data.getDay() !== 0 && data.getDay() !== 6) {
        datasExcluidas.add(data.toISOString().split("T")[0]);
      }
    }
  });

  let diasUteis = 0;

  for (let data = new Date(inicio); data <= fim; data.setDate(data.getDate() + 1)) {
    if (data.getDay() === 0 || data.getDay() === 6) continue;
    if (datasExcluidas.has(data.toISOString().split("T")[0])) continue;
    diasUteis++;
  }

  return Math.max(0, diasUteis);
}

export default function TurmasAdmin({
  perfilAtivo,
  unidadeFoco,
  unidadesEscopo,
  acaoPendente,
  onAcaoConsumida,
}) {
  const { user } = useAuth();
  const anoAtual = obterAnoLetivoAtual();
  const { anosLetivos, carregandoAnos, erroAnos } = useAnosLetivos();
  const [anoLetivo, setAnoLetivo] = useState(anoAtual);
  useEffect(() => {
    if (carregandoAnos) return;
    setAnoLetivo((atual) => anosLetivos.includes(atual)
      ? atual
      : anosLetivos.includes(anoAtual)
        ? anoAtual
        : anosLetivos[anosLetivos.length - 1] || "");
  }, [carregandoAnos, anosLetivos, anoAtual]);
  const {
    todasUnidades = [],
    criarUnidade,
    excluirUnidade,
  } = useUnidades({ enabled: Boolean(anoLetivo) && !carregandoAnos, anoLetivo });

  const cargos = useMemo(() => normalizarCargos(perfilAtivo), [perfilAtivo]);

  const temPerfil = cargos.length > 0;

  const ehAdmin = cargos.includes("admin") || cargos.includes("administrador");
  const ehNucleo = cargos.includes("nucleo");
  const ehRegional = cargos.includes("regional");
  const ehDirecao =
    cargos.includes("diretor") ||
    cargos.includes("direcao") ||
    cargos.includes("coordenador");

  const podeGerenciar = temPerfil
    ? ehAdmin || ehNucleo || ehRegional || ehDirecao
    : true;

  const podeVerRegionais = temPerfil ? ehAdmin || ehNucleo : true;
  const podeExcluirUnidade = temPerfil ? ehAdmin || ehNucleo : true;
  const podeCriarUnidade = temPerfil ? ehAdmin || ehNucleo : true;
  const podeGerenciarCalendario = temPerfil ? ehAdmin || ehNucleo : true;

  const unidadesComando = useMemo(
    () => normalizarUnidadesComando(perfilAtivo),
    [perfilAtivo]
  );

  const unidadePerfil = useMemo(
    () => obterUnidadePerfil(perfilAtivo),
    [perfilAtivo]
  );

  const escopoUnidades = useMemo(() => {
    if (!temPerfil) return todasUnidades;
    if (ehAdmin || ehNucleo) return todasUnidades;
    if (ehRegional) {
      const base = unidadesComando.length ? unidadesComando : [];
      if (!base.length) return [];
      return todasUnidades.filter((u) => pertenceAoEscopo(u, base));
    }
    if (ehDirecao) {
      if (!unidadePerfil) return [];
      return todasUnidades.filter((u) => pertenceAoEscopo(u, [unidadePerfil]));
    }
    return todasUnidades;
  }, [todasUnidades, temPerfil, ehAdmin, ehNucleo, ehRegional, ehDirecao, unidadesComando, unidadePerfil]);

  const unidadesPermitidas = escopoUnidades;

  const [secaoUnidadesVisivel, setSecaoUnidadesVisivel] = useState(true);
  const [unidadesAbertas, setUnidadesAbertas] = useState({});

  const [modalUnidade, setModalUnidade] = useState(false);
  const [modalTurma, setModalTurma] = useState(false);
  const [modalImportar, setModalImportar] = useState(false);
  const [modalRegional, setModalRegional] = useState(null);
  const [modalNovoCal, setModalNovoCal] = useState(false);
  const [modalNovoSincronismo, setModalNovoSincronismo] = useState(false);
  const [modalExcecao, setModalExcecao] = useState(null);
  const [modalRemover, setModalRemover] = useState(null); // "turma" | "unidade" | "calendario" | null

  const [novaUnidadeNome, setNovaUnidadeNome] = useState("");

  const [novaTurma, setNovaTurma] = useState({
    unidade: "",
    serie: "",
    turno: "M",
    turma: "",
  });

  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");

  const fileInputRef = useRef(null);
  const [csvData, setCsvData] = useState([]);
  const [csvErros, setCsvErros] = useState([]);
  const [csvIgnoradas, setCsvIgnoradas] = useState([]);
  const { segmentos } = useSegmentos({ enabled: Boolean(anoLetivo) && !carregandoAnos, anoLetivo });

  const [calendarios, setCalendarios] = useState([]);
  const [sincronismos, setSincronismos] = useState([]);
  const [carregandoCal, setCarregandoCal] = useState(true);
  const [unidadeCalendario, setUnidadeCalendario] = useState(
    ehDirecao && unidadePerfil
      ? unidadePerfil
      : ehRegional && unidadesComando.length
        ? unidadesComando[0]
        : "Todas"
  );

  useEffect(() => {
    if (ehDirecao && unidadePerfil) {
      setUnidadeCalendario(unidadePerfil);
      return;
    }
    if (ehRegional) {
      if (unidadesComando.length) {
        if (
          unidadeCalendario === "Todas" ||
          !pertenceAoEscopo(unidadeCalendario, unidadesComando)
        ) {
          setUnidadeCalendario(unidadesComando[0]);
        }
      }
      return;
    }
    if (
      unidadeCalendario !== "Todas" &&
      !unidadesPermitidas.some(
        (u) =>
          String(u).toLocaleLowerCase("pt-BR") ===
          String(unidadeCalendario).toLocaleLowerCase("pt-BR")
      )
    ) {
      setUnidadeCalendario("Todas");
    }
  }, [ehDirecao, ehRegional, unidadePerfil, unidadesComando, unidadesPermitidas, unidadeCalendario]);

  const [novoCal, setNovoCal] = useState({
    nome: "",
    inicio: "",
    fim: "",
  });

  const [excecao, setExcecao] = useState({
    dataInicio: "",
    dataFim: "",
    motivo: "",
    tipo: "todas",
    serie: "",
    turma: "",
  });

  const [regionais, setRegionais] = useState([]);
  const [carregandoReg, setCarregandoReg] = useState(false);
  const [unidadesTemp, setUnidadesTemp] = useState([]);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [turmasCacheVersion, setTurmasCacheVersion] = useState(0);
  const [turmasDaExcecao, setTurmasDaExcecao] = useState([]);
  const [carregandoTurmasExcecao, setCarregandoTurmasExcecao] = useState(false);
  const [erroTurmasExcecao, setErroTurmasExcecao] = useState("");

  useEffect(() => subscribeCacheInvalidation(({ prefix }) => {
    if (prefix === "calendarios" || prefix === "calplan:") setRefreshVersion((value) => value + 1);
    if (prefix === "turmas_escolares:") setTurmasCacheVersion((value) => value + 1);
  }), []);

  useEffect(() => {
    loadCachedQueryOnce(
      "public",
      "calendarios",
      collection(db, "calendarios"),
      (snapshot) => {
        const lista = snapshot.docs.map((item) => ({
          id: item.id,
          ...item.data(),
        }));

        lista.sort(
          (a, b) => new Date(b.inicio).getTime() - new Date(a.inicio).getTime()
        );
        return lista;
      },
      (lista) => {
        setCalendarios(lista);
        setCarregandoCal(false);
      },
      (error) => {
        console.error("Erro ao carregar calendários:", error);
        setCarregandoCal(false);
      },
    );
  }, [refreshVersion]);

  useEffect(() => {
    loadCachedQueryOnce(
      "public",
      "calplan:sincronismos:catalogo:v1",
      collection(db, "sincronismos"),
      (snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
        .sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR")),
      (lista) => setSincronismos(lista),
      (error) => console.error("Erro ao carregar sincronismos:", error),
    );
  }, [refreshVersion]);

  useEffect(() => {
    if (!podeVerRegionais) return;

    async function carregarRegionais() {
      setCarregandoReg(true);

      try {
        const resultado = await getDocs(
          query(
            collection(db, "users"),
            where("cargos", "array-contains", "regional")
          )
        );

        setRegionais(
          resultado.docs.map((item) => {
            const data = item.data();

            return {
              id: item.id,
              nome: data.nome || "Sem nome",
              email: data.email || "",
              unidadesComando: data.unidadesComando || [],
            };
          })
        );
      } catch (error) {
        console.error("Erro ao carregar regionais:", error);
      } finally {
        setCarregandoReg(false);
      }
    }

    carregarRegionais();
  }, [podeVerRegionais]);

  useEffect(() => {
    const unidade = unidadeCalendario;
    if (!modalExcecao || excecao.tipo !== "turma" || !user?.uid || !unidade || unidade === "Todas") {
      setTurmasDaExcecao([]);
      setCarregandoTurmasExcecao(false);
      setErroTurmasExcecao("");
      return undefined;
    }

    let active = true;
    setTurmasDaExcecao([]);
    setCarregandoTurmasExcecao(true);
    setErroTurmasExcecao("");
    loadCachedQueryOnce(
      user.uid,
      `turmas_escolares:calendar-exception:${anoLetivo}:${encodeURIComponent(unidade)}`,
      query(collection(db, "turmas_escolares"), where("unidade", "==", unidade)),
      (snapshot) => filtrarRegistrosPorAno(snapshot.docs, anoLetivo, (item) => item.data())
        .map((item) => ({ id: item.id, ...item.data() }))
        .filter((item) => item.ativo !== false),
      (lista) => {
        if (active) {
          setTurmasDaExcecao(lista);
          setCarregandoTurmasExcecao(false);
        }
      },
      (error) => {
        console.error("Erro ao carregar turmas da exceção:", error);
        if (active) {
          setErroTurmasExcecao("Não foi possível carregar as turmas desta unidade.");
          setCarregandoTurmasExcecao(false);
        }
      }
    );
    return () => { active = false; };
  }, [modalExcecao, excecao.tipo, user?.uid, unidadeCalendario, anoLetivo, turmasCacheVersion]);

  const abrirNovaTurma = (unidade = "") => {
    setErro("");

    setNovaTurma({
      unidade: unidade || unidadesPermitidas[0] || "",
      serie: "",
      turno: "M",
      turma: "",
    });

    setModalTurma(true);
  };

  const abrirModalUnidade = () => {
    setErro("");
    setNovaUnidadeNome("");
    setModalUnidade(true);
  };

  const abrirNovoCalendario = () => {
    setErro("");
    setModalNovoCal(true);
  };

  const abrirExcecoes = (cal) => {
    setErro("");
    setModalExcecao(cal);
  };

  const abrirModalRegional = (regional) => {
    setModalRegional(regional);
    setUnidadesTemp([...(regional.unidadesComando || [])]);
  };

  const adicionarUnidade = async (event) => {
    event.preventDefault();
    setErro("");
    setSucesso("");

    const nome = normalizarNome(novaUnidadeNome);

    if (!nome) {
      setErro("Informe o nome da unidade.");
      return;
    }

    if (
      todasUnidades.some(
        (item) => item.toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR")
      )
    ) {
      setErro("Essa unidade já está cadastrada.");
      return;
    }

    setSalvando(true);

    try {
      const resultado = await criarUnidade(nome);

      if (!resultado) {
        setErro("Não foi possível cadastrar a unidade.");
        return;
      }

      setNovaUnidadeNome("");
      setModalUnidade(false);
      setSucesso("Unidade cadastrada com sucesso.");
      setTimeout(() => setSucesso(""), 3000);
    } catch (error) {
      console.error(error);
      setErro("Erro ao cadastrar unidade.");
    } finally {
      setSalvando(false);
    }
  };

  const adicionarTurma = async (event) => {
    event.preventDefault();
    setErro("");
    setSucesso("");

    const nomeTurma = novaTurma.turma.trim();

    if (!novaTurma.unidade || !novaTurma.serie || !novaTurma.turno || !nomeTurma) {
      setErro("Preencha todos os campos.");
      return;
    }

    if (!pertenceAoEscopo(novaTurma.unidade, unidadesPermitidas)) {
      setErro("Você não tem permissão para cadastrar turmas nessa unidade.");
      return;
    }

    setSalvando(true);

    try {
      const existentes = await getDocs(query(
        collection(db, "turmas_escolares"),
        where("unidade", "==", novaTurma.unidade)
      ));
      const duplicada = filtrarRegistrosPorAno(existentes.docs, anoLetivo, (item) => item.data())
        .some((item) => String(item.data().turma || "").trim().toLocaleLowerCase("pt-BR") === nomeTurma.toLocaleLowerCase("pt-BR"));
      if (duplicada) {
        setErro("Já existe uma turma com esse nome nessa unidade.");
        return;
      }

      await addDoc(collection(db, "turmas_escolares"), {
        unidade: novaTurma.unidade,
        serie: novaTurma.serie,
        turno: novaTurma.turno,
        turma: nomeTurma,
        ativo: true,
        anoLetivo,
        criadoEm: serverTimestamp(),
      });
      await invalidarCachePorPrefixo("turmas_escolares:");

      setModalTurma(false);
      setSucesso("Turma cadastrada com sucesso.");
      setTimeout(() => setSucesso(""), 3000);
    } catch (error) {
      console.error(error);
      setErro("Erro ao cadastrar turma.");
    } finally {
      setSalvando(false);
    }
  };

  const excluirTurma = async (turma, anoExclusao = anoLetivo) => {
    if (!pertenceAoEscopo(turma.unidade, unidadesPermitidas)) {
      setErro("Você não tem permissão para excluir turmas dessa unidade.");
      return;
    }

    if (!(await confirmarAcao({
      title: `Excluir turma · ${anoExclusao}`,
      message: `Excluir a turma "${turma.turma}" somente do ano letivo ${anoExclusao}?\n\nOs registros dos anos anteriores não serão alterados.`,
      danger: true,
      confirmLabel: "Excluir deste ano",
    }))) return;

    try {
      await deleteDoc(doc(db, "turmas_escolares", turma.id));
      await invalidarCachePorPrefixo("turmas_escolares:");
    } catch (error) {
      console.error(error);
      setErro("Não foi possível excluir a turma.");
    }
  };

  const excluirUnidadeCompleta = async (nomeUnidade) => {
    if (!podeExcluirUnidade) {
      setErro("Você não tem permissão para excluir unidades.");
      return;
    }

    if (!(await confirmarAcao({
      title: `Excluir unidade · ${anoLetivo}`,
      message: `Deseja excluir a unidade "${nomeUnidade}" e as turmas dela somente do ano letivo ${anoLetivo}?\n\nOs registros dos anos anteriores não serão alterados.`,
      danger: true,
      confirmLabel: "Excluir deste ano",
    }))) return;

    setSalvando(true);

    try {
      const snapshot = await getDocs(query(
        collection(db, "turmas_escolares"),
        where("unidade", "==", nomeUnidade)
      ));
      const turmasDaUnidade = filtrarRegistrosPorAno(snapshot.docs, anoLetivo, (item) => item.data());
      const batch = writeBatch(db);

      turmasDaUnidade.forEach((item) => {
        batch.delete(doc(db, "turmas_escolares", item.id));
      });

      await batch.commit();
      await excluirUnidade(nomeUnidade);
      await invalidarCachePorPrefixo("turmas_escolares:");

      setSucesso("Unidade excluída.");
      setTimeout(() => setSucesso(""), 3000);
    } catch (error) {
      console.error(error);
      setErro("Erro ao excluir unidade.");
    } finally {
      setSalvando(false);
    }
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024 || !permitirAcaoLocal("import-school-classes", 3000)) { setCsvData([]); setCsvErros(["Aguarde antes de importar novamente e use um arquivo de até 10 MB."]); event.target.value = ""; return; }
    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      setCsvData([]); setCsvIgnoradas([]); setCsvErros(["Envie uma planilha Excel .xlsx ou .xls."]); event.target.value = ""; return;
    }
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: "", raw: false });
      if (rows.length > 5000) throw new Error("A planilha excede o limite de 5 mil linhas.");
      const canon = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
      const cabecalho = rows[0] || [];
      const temCabecalho = canon(cabecalho[0]).includes("unidade");
      const inicio = temCabecalho ? 1 : 0;
      const cabecalhoCanonico = cabecalho.map(canon);
      const primeiraColunaTurma = temCabecalho
        ? (cabecalhoCanonico.findIndex((coluna) => coluna.includes("nome da turma")) >= 0 ? cabecalhoCanonico.findIndex((coluna) => coluna.includes("nome da turma")) : 3)
        : 3;
      const nomesSegmentos = segmentos.map((item) => item.nome);
      const dados = [];
      const erros = [];
      const ignoradas = [];
      rows.slice(inicio).forEach((row, offset) => {
        if (!row.some((cell) => String(cell || "").trim())) return;
        const [unidadeRaw, serieRaw, turnoRaw] = row;
        const unidade = String(unidadeRaw || "").trim();
        const serie = String(serieRaw || "").trim();
        const serieCadastrada = nomesSegmentos.find((item) => canon(item) === canon(serie));
        const linha = inicio + offset + 1;
        if (!unidade || !serie || !turnoRaw) { erros.push(`Linha ${linha}: unidade, série e turno são obrigatórios.`); return; }
        if (!serieCadastrada) { ignoradas.push(`Linha ${linha}: segmento "${serie}" não cadastrado.`); return; }
        const turnoTxt = canon(turnoRaw);
        const turno = turnoTxt === "manha" || turnoTxt === "m" ? "M" : turnoTxt === "tarde" || turnoTxt === "t" ? "T" : "";
        if (!turno) { erros.push(`Linha ${linha}: turno inválido (use Manhã/M ou Tarde/T).`); return; }
        const nomesTurmas = row.slice(primeiraColunaTurma).map((item) => String(item || "").trim()).filter(Boolean);
        if (!nomesTurmas.length) { erros.push(`Linha ${linha}: preencha pelo menos um nome de turma.`); return; }
        nomesTurmas.forEach((turma) => dados.push({ unidade: normalizarNome(unidade), serie: serieCadastrada, turno, turma }));
      });
      setCsvData(dados); setCsvErros(erros); setCsvIgnoradas(ignoradas);
    } catch (error) {
      console.error(error); setCsvData([]); setCsvErros(["Não foi possível ler a planilha. Envie um arquivo .xlsx ou .xls."]); setCsvIgnoradas([]);
    }
    event.target.value = "";
  };

  const confirmarImportacao = async () => {
    if (!csvData.length || csvErros.length) return;

    setSalvando(true);

    try {
      const batch = writeBatch(db);

      const unidadesExistentes = new Set(
        todasUnidades.map((item) => item.toLocaleLowerCase("pt-BR"))
      );

      const unidadesNovas = new Set();

      csvData.forEach((item) => {
        const chave = item.unidade.toLocaleLowerCase("pt-BR");

        if (!unidadesExistentes.has(chave)) {
          unidadesNovas.add(item.unidade);
          unidadesExistentes.add(chave);
        }
      });

      unidadesNovas.forEach((nome) => {
        batch.set(doc(collection(db, "unidades_db")), {
          nome,
          anoLetivo,
          criadoEm: serverTimestamp(),
        });
      });

      csvData.forEach((item) => {
        batch.set(doc(collection(db, "turmas_escolares")), {
          ...item,
          ativo: true,
          anoLetivo,
          criadoEm: serverTimestamp(),
          atualizadoEm: serverTimestamp(),
        });
      });

      await batch.commit();
      await invalidarCachePorPrefixo("unidades_db:", "public");
      await invalidarCachePorPrefixo("turmas_escolares:");

      setModalImportar(false);
      setCsvData([]);
      setCsvErros([]);
      setSucesso("Importação concluída.");
      setTimeout(() => setSucesso(""), 3000);
    } catch (error) {
      console.error(error);
      setErro("Erro ao importar os dados.");
    } finally {
      setSalvando(false);
    }
  };

  const criarCalendario = async (event) => {
    event.preventDefault();
    setErro("");

    if (!novoCal.nome.trim() || !novoCal.inicio || !novoCal.fim) {
      setErro("Preencha todos os campos.");
      return;
    }

    if (novoCal.fim < novoCal.inicio) {
      setErro("A data final deve ser posterior à inicial.");
      return;
    }
    if (novoCal.inicio.slice(0, 4) !== novoCal.fim.slice(0, 4)) {
      setErro("As datas do calendário devem pertencer ao mesmo ano.");
      return;
    }

    setSalvando(true);

    try {
      await addDoc(collection(db, "calendarios"), {
        nome: novoCal.nome.trim(),
        inicio: novoCal.inicio,
        fim: novoCal.fim,
        excecoes: [],
        criadoEm: serverTimestamp(),
      });
      await invalidarCachePorPrefixo("calendarios", "public");

      setNovoCal({ nome: "", inicio: "", fim: "" });
      setModalNovoCal(false);
    } catch (error) {
      console.error(error);
      setErro("Erro ao criar calendário.");
    } finally {
      setSalvando(false);
    }
  };

  const adicionarExcecao = async (event) => {
    event.preventDefault();
    setErro("");

    if (!excecao.dataInicio) {
      setErro("Informe a data inicial.");
      return;
    }

    const fim = excecao.dataFim || excecao.dataInicio;

    if (fim < excecao.dataInicio) {
      setErro("A data final é inválida.");
      return;
    }

    if (excecao.tipo === "serie" && !excecao.serie) {
      setErro("Selecione uma série.");
      return;
    }

    if (excecao.tipo === "turma" && !excecao.turma) {
      setErro("Selecione uma turma.");
      return;
    }

    const unidadeExcecao =
      unidadeCalendario === "Todas" ? null : unidadeCalendario;

    if (unidadeExcecao && !pertenceAoEscopo(unidadeExcecao, unidadesPermitidas)) {
      setErro("Você não tem permissão para adicionar exceções nessa unidade.");
      return;
    }

    if (ehRegional && !unidadeExcecao) {
      setErro("Selecione uma unidade específica para adicionar a exceção.");
      return;
    }

    if (ehDirecao && (!unidadeExcecao || unidadeExcecao !== unidadePerfil)) {
      setErro("Você só pode adicionar exceções na sua unidade.");
      return;
    }

    setSalvando(true);

    try {
      const novaExcecao = {
        id: crypto.randomUUID(),
        dataInicio: excecao.dataInicio,
        dataFim: fim,
        motivo: excecao.motivo.trim() || "Sem motivo",
        tipo: excecao.tipo,
        serie: excecao.tipo === "serie" ? excecao.serie : null,
        turma: excecao.tipo === "turma" ? excecao.turma : null,
        unidade: unidadeExcecao,
      };

      const novasExcecoes = [...(modalExcecao.excecoes || []), novaExcecao];

      await updateDoc(doc(db, "calendarios", modalExcecao.id), {
        excecoes: novasExcecoes,
      });
      await invalidarCachePorPrefixo("calendarios", "public");

      setModalExcecao((atual) => ({ ...atual, excecoes: novasExcecoes }));

      setExcecao({
        dataInicio: "",
        dataFim: "",
        motivo: "",
        tipo: "todas",
        serie: "",
        turma: "",
      });
    } catch (error) {
      console.error(error);
      setErro("Erro ao adicionar exceção.");
    } finally {
      setSalvando(false);
    }
  };

  const removerExcecao = async (id) => {
    if (!(await confirmarAcao({ title: "Remover exceção?", message: "Remover esta exceção?", danger: true, confirmLabel: "Remover" }))) return;

    try {
      const novasExcecoes = (modalExcecao.excecoes || []).filter(
        (item) => item.id !== id
      );

      await updateDoc(doc(db, "calendarios", modalExcecao.id), {
        excecoes: novasExcecoes,
      });
      await invalidarCachePorPrefixo("calendarios", "public");

      setModalExcecao((atual) => ({ ...atual, excecoes: novasExcecoes }));
    } catch (error) {
      console.error(error);
      setErro("Erro ao remover exceção.");
    }
  };

  const salvarUnidadesRegional = async () => {
    if (!modalRegional) return;

    setSalvando(true);

    try {
      await updateDoc(doc(db, "users", modalRegional.id), {
        unidadesComando: unidadesTemp,
      });

      setRegionais((atuais) =>
        atuais.map((item) =>
          item.id === modalRegional.id
            ? { ...item, unidadesComando: unidadesTemp }
            : item
        )
      );

      setModalRegional(null);
    } catch (error) {
      console.error(error);
      setErro("Erro ao salvar as unidades do regional.");
    } finally {
      setSalvando(false);
    }
  };

  const excecoesDaUnidade = modalExcecao
    ? (modalExcecao.excecoes || []).filter((item) => {
        const unidadeExcecao = unidadeDaExcecao(item);
        if (unidadeCalendario === "Todas") return unidadeExcecao === null;
        return unidadeExcecao === String(unidadeCalendario);
      })
    : [];

  const excluirCalendario = async (cal) => {
    if (await confirmarAcao({ title: "Excluir calendário?", message: "Excluir este calendário?", danger: true, confirmLabel: "Excluir" })) {
      await deleteDoc(doc(db, "calendarios", cal.id));
      await invalidarCachePorPrefixo("calendarios", "public");
    }
  };

  const excluirSincronismo = async (sincronismo) => {
    if (!(await confirmarAcao({ title: "Remover sincronismo?", message: `Remover o sincronismo "${sincronismo.nome}" e todas as guias?`, danger: true, confirmLabel: "Remover" }))) return;
    try {
      await removerSincronismo(sincronismo.id);
    } catch (error) {
      console.error(error);
      setErro("Não foi possível remover o sincronismo.");
    }
  };

  const fecharModalUnidade = () => {
    setModalUnidade(false);
    setErro("");
  };

  const fecharModalTurma = () => {
    setModalTurma(false);
    setErro("");
  };

  const fecharModalImportacao = () => {
    setModalImportar(false);
    setCsvData([]);
    setCsvErros([]);
    setErro("");
  };

  const fecharModalCalendario = () => {
    setModalNovoCal(false);
    setErro("");
  };

  const fecharModalExcecao = () => {
    setModalExcecao(null);
    setErro("");
  };

  const fecharModalRemover = () => {
    setModalRemover(null);
    setErro("");
  };

  // Ações vindas do botão "+" da navbar
  useEffect(() => {
    if (!acaoPendente) return;

    switch (acaoPendente.id) {
      case "nova-turma": abrirNovaTurma(); break;
      case "nova-unidade": abrirModalUnidade(); break;
      case "importar-csv": setModalImportar(true); break;
      case "novo-calendario": abrirNovoCalendario(); break;
      case "remover-turma": setModalRemover("turma"); break;
      case "remover-unidade": setModalRemover("unidade"); break;
      case "remover-calendario": setModalRemover("calendario"); break;
      default: break;
    }

    onAcaoConsumida?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acaoPendente]);

  return (
    <div className="w-full min-w-0 space-y-8 pb-28">

      <ConfigHeader />

      <section className="flex flex-col gap-3 rounded-2xl border-2 border-black bg-white p-4 shadow-[3px_3px_0_#000] sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase">Ano letivo</p>
          <p className="mt-1 text-[11px] text-gray-500">
            Segmentos, unidades e matérias são importados automaticamente do ano anterior.
            Turmas não são reaproveitadas: elas devem ser cadastradas em cada ano.
          </p>
        </div>
        <select
          value={anoLetivo}
          onChange={(event) => setAnoLetivo(event.target.value)}
          disabled={carregandoAnos || anosLetivos.length === 0}
          className={`${inputClass} sm:w-44`}
          aria-label="Ano letivo"
        >
          {anosLetivos.length === 0 && <option value="">{carregandoAnos ? "Carregando anos…" : erroAnos || "Nenhum calendário cadastrado"}</option>}
          {anosLetivos.map((ano) => <option key={ano} value={ano}>{ano}</option>)}
        </select>
      </section>

      {erro &&
        !modalUnidade &&
        !modalTurma &&
        !modalNovoCal &&
        !modalExcecao &&
        !modalRemover && (
          <div className="flex items-center gap-2 rounded-xl border-2 border-red-400 bg-red-50 p-3 text-sm font-bold text-red-700">
            <AlertCircle size={17} />
            {erro}
            <button onClick={() => setErro("")} className="ml-auto">
              <X size={16} />
            </button>
          </div>
        )}

      {sucesso && (
        <div className="flex items-center gap-2 rounded-xl border-2 border-green-500 bg-green-50 p-3 text-sm font-bold text-green-800">
          <CheckCircle2 size={17} />
          {sucesso}
          <button onClick={() => setSucesso("")} className="ml-auto">
            <X size={16} />
          </button>
        </div>
      )}

      <UnitsSection
        unidadesPermitidas={unidadesPermitidas}
        anoLetivo={anoLetivo}
        ehRegional={ehRegional}
        ehDirecao={ehDirecao}
        podeGerenciar={podeGerenciar}
        podeExcluirTurma={podeGerenciar}
        podeExcluirUnidade={podeExcluirUnidade}
        excluirUnidadeCompleta={excluirUnidadeCompleta}
        secaoUnidadesVisivel={secaoUnidadesVisivel}
        setSecaoUnidadesVisivel={setSecaoUnidadesVisivel}
        unidadesAbertas={unidadesAbertas}
        setUnidadesAbertas={setUnidadesAbertas}
        excluirTurma={excluirTurma}
        inputClass={inputClass}
        buttonClass={buttonClass}
      />

      <CalendarsSection
        podeGerenciar={podeGerenciar}
        podeExcluirCalendario={podeGerenciarCalendario}
        ehDirecao={ehDirecao}
        ehRegional={ehRegional}
        unidadeAtivaPerfil={unidadePerfil}
        buttonClass={buttonClass}
        unidadeCalendario={unidadeCalendario}
        setUnidadeCalendario={setUnidadeCalendario}
        unidadesPermitidas={unidadesPermitidas}
        carregandoCal={carregandoCal}
        calendarios={calendarios}
        sincronismos={sincronismos}
        calcularDiasLetivos={calcularDiasLetivos}
        abrirNovoCalendario={abrirNovoCalendario}
        abrirNovoSincronismo={() => setModalNovoSincronismo(true)}
        excluirSincronismo={excluirSincronismo}
        abrirExcecoes={abrirExcecoes}
        excluirCalendario={excluirCalendario}
      />

      {podeVerRegionais && (
        <RegionalsSection
          carregandoReg={carregandoReg}
          regionais={regionais}
          abrirModalRegional={abrirModalRegional}
          buttonClass={buttonClass}
        />
      )}

      {modalUnidade && (
        <UnitModal
          onClose={fecharModalUnidade}
          adicionarUnidade={adicionarUnidade}
          erro={erro}
          novaUnidadeNome={novaUnidadeNome}
          setNovaUnidadeNome={setNovaUnidadeNome}
          inputClass={inputClass}
          buttonClass={buttonClass}
          salvando={salvando}
          anoLetivo={anoLetivo}
        />
      )}

      {modalTurma && (
        <ClassModal
          onClose={fecharModalTurma}
          adicionarTurma={adicionarTurma}
          erro={erro}
          novaTurma={novaTurma}
          setNovaTurma={setNovaTurma}
          unidadesPermitidas={unidadesPermitidas}
          SERIES_DISPONIVEIS={SERIES_DISPONIVEIS}
          TURNOS={TURNOS}
          inputClass={inputClass}
          buttonClass={buttonClass}
          salvando={salvando}
          anoLetivo={anoLetivo}
        />
      )}

      {modalImportar && (
        <ImportClassesModal
          onClose={fecharModalImportacao}
          fileInputRef={fileInputRef}
          handleFileUpload={handleFileUpload}
          csvErros={csvErros}
          csvIgnoradas={csvIgnoradas}
          csvData={csvData}
          confirmarImportacao={confirmarImportacao}
          salvando={salvando}
          buttonClass={buttonClass}
        />
      )}

      {modalRegional && (
        <RegionalModal
          regional={modalRegional}
          onClose={() => setModalRegional(null)}
          todasUnidades={todasUnidades}
          unidadesTemp={unidadesTemp}
          setUnidadesTemp={setUnidadesTemp}
          salvarUnidadesRegional={salvarUnidadesRegional}
          salvando={salvando}
          buttonClass={buttonClass}
        />
      )}

      {modalNovoCal && (
        <CalendarModal
          onClose={fecharModalCalendario}
          criarCalendario={criarCalendario}
          novoCal={novoCal}
          setNovoCal={setNovoCal}
          erro={erro}
          inputClass={inputClass}
          buttonClass={buttonClass}
          salvando={salvando}
        />
      )}

      {modalExcecao && (
        <CalendarExceptionsModal
          calendario={modalExcecao}
          onClose={fecharModalExcecao}
          adicionarExcecao={adicionarExcecao}
          excecao={excecao}
          setExcecao={setExcecao}
          unidadeCalendario={unidadeCalendario}
          SERIES_DISPONIVEIS={SERIES_DISPONIVEIS}
          turmas={turmasDaExcecao}
          carregandoTurmas={carregandoTurmasExcecao}
          erroTurmas={erroTurmasExcecao}
          inputClass={inputClass}
          buttonClass={buttonClass}
          salvando={salvando}
          erro={erro}
          excecoesDaUnidade={excecoesDaUnidade}
          removerExcecao={removerExcecao}
          podeGerenciar={podeGerenciar}
          podeAdicionarGeral={!ehDirecao && !ehRegional}
          ehDirecao={ehDirecao}
          ehRegional={ehRegional}
        />
      )}

      {modalNovoSincronismo && <SyncModal unidades={unidadesPermitidas} onClose={() => setModalNovoSincronismo(false)} />}

      {modalRemover && (
        <RemoveModal
          tipo={modalRemover}
          onClose={fecharModalRemover}
          unidades={unidadesPermitidas}
          calendarios={calendarios}
          excluirTurma={excluirTurma}
          excluirUnidadeCompleta={excluirUnidadeCompleta}
          excluirCalendario={excluirCalendario}
          podeExcluirUnidade={podeExcluirUnidade}
          erro={erro}
          salvando={salvando}
        />
      )}

    </div>
  );
}
