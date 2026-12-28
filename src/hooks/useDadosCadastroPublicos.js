import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../services/firebase";
import { obterAnoLetivoAtual, filtrarRegistrosPorAno } from "../utils/anoLetivo";

function normalizarLista(valor) {
  if (Array.isArray(valor)) return valor.map((item) => String(item).trim()).filter(Boolean);
  if (typeof valor === "string") return valor.split(",").map((item) => item.trim()).filter(Boolean);
  return [];
}

function normalizarTexto(valor) {
  return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function useDadosCadastroPublicos({ anoLetivo = obterAnoLetivoAtual() } = {}) {
  const [unidades, setUnidades] = useState([]);
  const [segmentos, setSegmentos] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    setUnidades([]);
    setSegmentos([]);
    setTurmas([]);
    const carregarApi = async () => {
      try {
        const response = await fetch(`/api/register-options?anoLetivo=${encodeURIComponent(anoLetivo)}&anoAtual=${encodeURIComponent(obterAnoLetivoAtual())}`, { cache: "no-store" });
        const dados = await response.json();
        if (!response.ok || !dados?.success) throw new Error(dados?.message || "Falha ao carregar opções.");
        if (!ativo) return;
        setUnidades(dados.unidades || []);
        setSegmentos(dados.segmentos || []);
        setTurmas(dados.turmas || []);
        setCarregando(false);
      } catch (error) {
        console.warn("Não foi possível usar a API pública de cadastro; usando Firestore:", error);
      }
    };
    carregarApi();

    const pendentes = new Set(["unidades", "segmentos", "turmas"]);
    const finalizar = (colecao) => {
      pendentes.delete(colecao);
      if (pendentes.size === 0) setCarregando(false);
    };
    const tratarErro = (error) => {
      console.error("Erro ao carregar dados públicos do cadastro:", error);
      setErro("Não foi possível carregar unidades, segmentos e turmas.");
      setCarregando(false);
    };

    const cancelarUnidades = onSnapshot(collection(db, "unidades_db"), (snap) => {
      setUnidades(filtrarRegistrosPorAno(snap.docs, anoLetivo, (doc) => doc.data())
        .map((doc) => String(doc.data().nome || "").trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, "pt-BR")));
      finalizar("unidades");
    }, tratarErro);
    const cancelarSegmentos = onSnapshot(collection(db, "segmentos_db"), (snap) => {
      setSegmentos(filtrarRegistrosPorAno(snap.docs, anoLetivo, (doc) => doc.data())
        .map((doc) => ({ id: doc.id, ...doc.data() }))
        .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR")));
      finalizar("segmentos");
    }, tratarErro);
    const cancelarTurmas = onSnapshot(collection(db, "turmas_escolares"), (snap) => {
      setTurmas(filtrarRegistrosPorAno(snap.docs, anoLetivo, (doc) => doc.data())
        .map((doc) => ({ id: doc.id, ...doc.data() })));
      finalizar("turmas");
    }, tratarErro);

    return () => {
      ativo = false;
      cancelarUnidades();
      cancelarSegmentos();
      cancelarTurmas();
    };
  }, [anoLetivo]);

  const getSeriesPorUnidades = useMemo(() => (unidadesSelecionadas) => {
    if (!unidadesSelecionadas?.length) return [];
    const series = new Set();
    segmentos.forEach((segmento) => {
      const unidadesSegmento = normalizarLista(segmento.unidades);
      if (!unidadesSegmento.length || unidadesSelecionadas.some((unidade) =>
        unidadesSegmento.some((item) => normalizarTexto(item) === normalizarTexto(unidade))
      )) {
        if (segmento.nome) series.add(String(segmento.nome).trim());
      }
    });
    turmas.forEach((turma) => {
      if (unidadesSelecionadas.some((unidade) => normalizarTexto(unidade) === normalizarTexto(turma.unidade)) && turma.serie) {
        series.add(String(turma.serie).trim());
      }
    });
    return [...series].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [segmentos, turmas]);

  const getTurmasPorUnidadesESeries = useMemo(() => (unidadesSelecionadas, seriesSelecionadas) => {
    if (!unidadesSelecionadas?.length || !seriesSelecionadas?.length) return [];
    const unidadesNormalizadas = unidadesSelecionadas.map(normalizarTexto);
    const seriesNormalizadas = seriesSelecionadas.map(normalizarTexto);
    return turmas.filter((turma) =>
      unidadesNormalizadas.includes(normalizarTexto(turma.unidade)) &&
      seriesNormalizadas.includes(normalizarTexto(turma.serie))
    ).map((turma) => ({ ...turma, turma: String(turma.turma || turma.nome || "").trim() }));
  }, [turmas]);

  return {
    unidades,
    segmentos,
    turmas,
    carregando,
    erro,
    getSeriesPorUnidades,
    getTurmasPorUnidadesESeries,
  };
}
