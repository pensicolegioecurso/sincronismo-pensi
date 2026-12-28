import { useEffect, useMemo, useState } from "react";
import { collection, query, where } from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "./useAuth";
import { getCachedData } from "../services/cache/cacheService";
import { subscribeCachedQuery } from "../services/cache/cacheSync";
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

function mapearTurmas(snapshot) {
  return snapshot.docs.map((documento) => {
    const data = documento.data();
    return { id: documento.id, unidade: data.unidade, serie: data.serie, turno: data.turno, turma: data.turma, ativo: data.ativo !== false, anoLetivo: data.anoLetivo };
  }).sort((a, b) => [a.unidade, a.serie, a.turno, a.turma].join("|").localeCompare([b.unidade, b.serie, b.turno, b.turma].join("|"), "pt-BR"));
}

export function useTurmas({ somenteAtivas = false, anoLetivo = obterAnoLetivoAtual() } = {}) {
  const { user } = useAuth();
  const [todas, setTodas] = useState([]);
  const [dataScope, setDataScope] = useState("");
  const [carregando, setCarregando] = useState(Boolean(user?.uid));

  const admin = possuiCargo(user, ["admin", "administrador"]);
  const nucleo = possuiCargo(user, ["nucleo"]);
  const regional = possuiCargo(user, ["regional"]);
  const direcao = possuiCargo(user, ["diretor", "direcao", "coordenador"]);
  const unidadesPermitidas = regional ? normalizarLista(user?.unidadesComando) : normalizarLista(user?.unidade);
  const scopeKey = user?.uid ? `turmas_escolares:${anoLetivo}:${JSON.stringify({ admin, nucleo, regional, direcao, unidadesPermitidas: unidadesPermitidas.slice().sort() })}` : "";
  const autorizado = admin || nucleo || ((regional || direcao) && unidadesPermitidas.length > 0);

  useEffect(() => {
    if (!user?.uid || !autorizado) {
      setTodas([]);
      setDataScope("");
      setCarregando(false);
      return undefined;
    }

    let active = true;
    let gotSnapshot = false;
    setCarregando(true);
    const ref = collection(db, "turmas_escolares");
    const consulta = admin || nucleo
      ? ref
      : query(ref, where("unidade", "in", unidadesPermitidas.slice(0, 30)));
    const stop = subscribeCachedQuery(user.uid, scopeKey, consulta, (snapshot) => mapearTurmas({
      docs: filtrarRegistrosPorAno(snapshot.docs, anoLetivo, (item) => item.data()),
    }), (lista) => {
      gotSnapshot = true;
      if (active) { setTodas(lista); setDataScope(scopeKey); setCarregando(false); }
    }, (error) => {
      console.error("Erro ao sincronizar turmas escolares:", error);
      if (active) setCarregando(false);
    });
    getCachedData(user.uid, scopeKey).then((record) => {
      if (active && !gotSnapshot && record) { setTodas(record.data); setDataScope(scopeKey); setCarregando(false); }
    }).catch((error) => console.warn("Erro ao abrir o cache de turmas:", error));
    return () => { active = false; stop(); };
  }, [user?.uid, scopeKey, autorizado, admin, nucleo, regional, direcao, unidadesPermitidas.join("|"), anoLetivo]);

  const todasAutorizadas = dataScope === scopeKey ? todas : [];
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
