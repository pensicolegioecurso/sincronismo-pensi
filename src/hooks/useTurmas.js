import { useEffect, useMemo, useState } from "react";
import { collection, query, where } from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "./useAuth";
import { subscribeCacheInvalidation } from "../services/cache/cacheService";
import { loadCachedQueryOnce } from "../services/cache/cacheSync";
import { obterAnoLetivoAtual, filtrarRegistrosPorAno } from "../utils/anoLetivo";

function normalizarLista(valor) {
  if (Array.isArray(valor)) return valor.map((item) => String(item).trim()).filter(Boolean);
  if (typeof valor === "string") return valor.split(",").map((item) => item.trim()).filter(Boolean);
  return [];
}

function possuiCargo(perfil, cargos) {
  const lista = [...(Array.isArray(perfil?.cargos) ? perfil.cargos : []), perfil?.cargo]
    .filter(Boolean).map((cargo) => String(cargo).toLowerCase());
  return cargos.some((cargo) => lista.includes(cargo));
}

function normalizarUnidade(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]/g, "");
}

function mapearTurmas(snapshot) {
  return snapshot.docs.map((documento) => {
    const data = documento.data();
    return { id: documento.id, unidade: data.unidade, serie: data.serie, turno: data.turno, turma: data.turma, ativo: data.ativo !== false, anoLetivo: data.anoLetivo };
  }).sort((a, b) => [a.unidade, a.serie, a.turno, a.turma].join("|").localeCompare([b.unidade, b.serie, b.turno, b.turma].join("|"), "pt-BR"));
}

export function useTurmas({ enabled = true, somenteAtivas = false, anoLetivo = obterAnoLetivoAtual(), unidade = "" } = {}) {
  const { user } = useAuth();
  const [todas, setTodas] = useState([]);
  const [dataScope, setDataScope] = useState("");
  const [carregando, setCarregando] = useState(Boolean(user?.uid));
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => subscribeCacheInvalidation(({ prefix }) => {
    if (prefix === "turmas_escolares:") setRefreshVersion((value) => value + 1);
  }), []);

  const admin = possuiCargo(user, ["admin", "administrador"]);
  const nucleo = possuiCargo(user, ["nucleo"]);
  const regional = possuiCargo(user, ["regional"]);
  const direcao = possuiCargo(user, ["diretor", "direcao", "coordenador"]);
  const unidadeSelecionada = String(unidade || "").trim();
  const unidadesPermitidas = useMemo(
    () => regional ? normalizarLista(user?.unidadesComando) : normalizarLista(user?.unidade),
    [regional, user?.unidadesComando, user?.unidade]
  );
  const unidadesPermitidasKey = unidadesPermitidas.join("|");
  const scopeKey = user?.uid ? `turmas_escolares:${anoLetivo}:${JSON.stringify({ admin, nucleo, regional, direcao, unidade: unidadeSelecionada, unidadesPermitidas: unidadesPermitidas.slice().sort() })}` : "";
  const unidadeSelecionadaNormalizada = normalizarUnidade(unidadeSelecionada);
  const unidadeNoEscopo = !unidadeSelecionada || admin || nucleo || unidadesPermitidas.some(
    (item) => normalizarUnidade(item) === unidadeSelecionadaNormalizada
  );
  const autorizado = unidadeNoEscopo && (admin || nucleo || ((regional || direcao) && unidadesPermitidas.length > 0));

  useEffect(() => {
    if (!enabled) return undefined;
    if (!user?.uid || !autorizado) {
      setTodas([]);
      setDataScope("");
      setCarregando(false);
      return undefined;
    }

    let active = true;
    setCarregando(true);
    const ref = collection(db, "turmas_escolares");
    const consulta = unidadeSelecionada
      ? (admin || nucleo
        ? ref
        : query(ref, where("unidade", "in", unidadesPermitidas.slice(0, 30))))
      : admin || nucleo
        ? ref
        : query(ref, where("unidade", "in", unidadesPermitidas.slice(0, 30)));
    loadCachedQueryOnce(user.uid, scopeKey, consulta, (snapshot) => mapearTurmas({
      docs: filtrarRegistrosPorAno(snapshot.docs, anoLetivo, (item) => item.data()),
    }).filter((turma) => !unidadeSelecionadaNormalizada
      || normalizarUnidade(turma.unidade) === unidadeSelecionadaNormalizada), (lista) => {
      if (active) { setTodas(lista); setDataScope(scopeKey); setCarregando(false); }
    }, (error) => {
      console.error("Erro ao sincronizar turmas escolares:", error);
      if (active) setCarregando(false);
    });
    return () => { active = false; };
  }, [enabled, user?.uid, scopeKey, autorizado, admin, nucleo, regional, direcao, unidadesPermitidas, unidadesPermitidasKey, anoLetivo, unidadeSelecionada, refreshVersion]);

  const todasAutorizadas = useMemo(() => dataScope === scopeKey ? todas : [], [dataScope, scopeKey, todas]);
  const turmas = useMemo(() => somenteAtivas ? todasAutorizadas.filter((turma) => turma.ativo) : todasAutorizadas, [todasAutorizadas, somenteAtivas]);

  const getSeriesPorUnidades = (unidadesSelecionadas) => {
    if (!unidadesSelecionadas?.length) return [];
    const filtradas = turmas.filter((turma) => unidadesSelecionadas.includes(turma.unidade));
    return [...new Set(filtradas.map((turma) => turma.serie))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  };

  const getTurmasPorUnidadesESeries = (unidadesSelecionadas, seriesSelecionadas) => {
    if (!unidadesSelecionadas?.length || !seriesSelecionadas?.length) return [];
    return turmas.filter((turma) => unidadesSelecionadas.includes(turma.unidade) && seriesSelecionadas.includes(turma.serie));
  };

  return { turmas, todas: todasAutorizadas, carregando, getSeriesPorUnidades, getTurmasPorUnidadesESeries };
}
