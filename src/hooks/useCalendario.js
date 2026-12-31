
import { useState, useEffect, useCallback } from "react";
import { collection, query, where } from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "./useAuth";
import { getCachedData, subscribeCacheCleared, subscribeCacheInvalidation } from "../services/cache/cacheService";
import { subscribeCachedQuery } from "../services/cache/cacheSync";

import {
  normalizarTurma,
  normalizarUnidade,
  extrairSerieTurma,
} from "../utils/turmas";

function formatarData(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");

  return `${ano}-${mes}-${dia}`;
}

function converterData(valor) {
  if (!valor) return "";

  if (typeof valor === "string") {
    return valor.slice(0, 10);
  }

  if (valor instanceof Date) {
    return formatarData(valor);
  }

  if (typeof valor.toDate === "function") {
    return formatarData(valor.toDate());
  }

  return "";
}

function normalizarSerie(valor) {
  return (
    extrairSerieTurma(valor) ||
    normalizarTurma(valor)
  );
}

function assinarConsultaComCache(uid, chave, referencia, aoReceber, aoFalhar) {
  let ativo = true;
  let pararAssinatura;

  getCachedData(uid, chave).then((cache) => {
    if (!ativo) return;
    if (cache) aoReceber(cache.data);
    pararAssinatura = subscribeCachedQuery(
      uid,
      chave,
      referencia,
      (snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data() })),
      (dados) => { if (ativo) aoReceber(dados); },
      (erro) => { if (ativo) aoFalhar(erro); }
    );
  }).catch((erro) => {
    if (ativo) aoFalhar(erro);
  });

  return () => {
    ativo = false;
    pararAssinatura?.();
  };
}

export function useCalendario(enabled = true, unidadeAdicional = "") {
  const { user } = useAuth();
  const [calendarios, setCalendarios] = useState([]);
  const [calendariosUid, setCalendariosUid] = useState(user?.uid || null);
  const [erroCarregamento, setErroCarregamento] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [excecoesCompartilhadas, setExcecoesCompartilhadas] = useState([]);
  const [excecoesOwner, setExcecoesOwner] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    const pararInvalidacao = subscribeCacheInvalidation(({ prefix }) => {
      if (prefix === "calendarios" || prefix === "excecoes_calendario:") {
        setRefreshVersion((value) => value + 1);
      }
    });
    const pararLimpeza = subscribeCacheCleared(({ uid }) => {
      if (!uid || uid === user?.uid) setRefreshVersion((value) => value + 1);
    });
    return () => {
      pararInvalidacao();
      pararLimpeza();
    };
  }, [user?.uid]);

  const escopoExcecoes = JSON.stringify([...new Set([
    ...String(user?.unidade || "").split(","),
    ...(Array.isArray(user?.unidadesComando) ? user.unidadesComando : String(user?.unidadesComando || "").split(",")),
    unidadeAdicional,
  ].map((item) => String(item || "").trim()).filter(Boolean))].sort());
  const unidadesExcecoes = JSON.parse(escopoExcecoes);
  const cargosUsuario = [...(user?.cargos || []), user?.cargo].map((cargo) => String(cargo || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase());
  const podeVerTodasExcecoes = cargosUsuario.some((cargo) => ["admin", "administrador", "nucleo"].includes(cargo));
  const chaveExcecoes = podeVerTodasExcecoes ? "excecoes_calendario:todos" : `excecoes_calendario:${unidadesExcecoes.map(normalizarUnidade).sort().join("|")}`;
  const ownerExcecoesAtual = user?.uid ? `${user.uid}:${chaveExcecoes}` : "";
  const excecoesAtuais = excecoesOwner === ownerExcecoesAtual ? excecoesCompartilhadas : [];
  const calendariosAtuais = calendariosUid === user?.uid ? calendarios : [];

  useEffect(() => {
    if (!enabled || !user?.uid) {
      if (!user?.uid) { setCalendarios([]); setErroCarregamento(false); setCarregando(false); }
      return undefined;
    }
    let ativo = true;
    setCalendariosUid(user.uid);
    setCarregando(true);
    const parar = assinarConsultaComCache(
      "public",
      "calendarios",
      collection(db, "calendarios"),
      (data) => {
        if (ativo) { setCalendarios(data); setErroCarregamento(false); setCarregando(false); }
      },
      (error) => {
        if (ativo) { console.error("Erro ao sincronizar calendários:", error); setErroCarregamento(true); setCarregando(false); }
      }
    );
    return () => { ativo = false; parar(); };
  }, [user?.uid, enabled, refreshVersion]);

  useEffect(() => {
    if (!enabled || !user?.uid) { setExcecoesCompartilhadas([]); return undefined; }
    if (!podeVerTodasExcecoes && !unidadesExcecoes.length) { setExcecoesCompartilhadas([]); setExcecoesOwner(ownerExcecoesAtual); return undefined; }
    if (!podeVerTodasExcecoes && unidadesExcecoes.length > 30) {
      let active = true;
      const partes = [];
      const partesCache = unidadesExcecoes.reduce((lista, _, index) => {
        if (index % 30 === 0) lista.push(unidadesExcecoes.slice(index, index + 30));
        return lista;
      }, []);
      const stops = partesCache.map((grupo, index) => {
        const chaveParte = `${chaveExcecoes}:parte:${index}`;
        const consultaParte = query(collection(db, "excecoes_calendario"), where("unidade", "in", grupo));
        const parar = assinarConsultaComCache(user.uid, chaveParte, consultaParte, (data) => {
          partes[index] = data;
          if (active) { setExcecoesCompartilhadas(partes.flat()); setExcecoesOwner(ownerExcecoesAtual); }
        }, (error) => console.error("Erro ao sincronizar exceções de unidades:", error));
        return parar;
      });
      return () => { active = false; stops.forEach((stop) => stop()); };
    }
    const consulta = podeVerTodasExcecoes
      ? collection(db, "excecoes_calendario")
      : query(collection(db, "excecoes_calendario"), where("unidade", unidadesExcecoes.length === 1 ? "==" : "in", unidadesExcecoes.length === 1 ? unidadesExcecoes[0] : unidadesExcecoes.slice(0, 30)));
    let active = true;
    const parar = assinarConsultaComCache(user.uid, chaveExcecoes, consulta, (data) => {
      if (active) { setExcecoesCompartilhadas(data); setExcecoesOwner(ownerExcecoesAtual); }
    }, (error) => console.error("Erro ao sincronizar exceções compartilhadas:", error));
    return () => { active = false; parar(); };
  }, [user?.uid, escopoExcecoes, enabled, podeVerTodasExcecoes, ownerExcecoesAtual, chaveExcecoes, refreshVersion]);

  const isDiaLetivo = useCallback(
    (dataObj, turmaNome, serieNome, unidadeNome) => {
      if (!dataObj) return false;

      const dataDate =
        dataObj instanceof Date
          ? dataObj
          : new Date(dataObj);

      if (Number.isNaN(dataDate.getTime())) {
        return false;
      }

      const diaSemana = dataDate.getDay();

      if (diaSemana === 0 || diaSemana === 6) {
        return false;
      }

      const data = formatarData(dataDate);

      const unidadeAtual = normalizarUnidade(unidadeNome);
      const turmaAtual = normalizarTurma(turmaNome);
      const serieAtual = normalizarSerie(serieNome);

      return !calendariosAtuais.some((calendario) => {
        const inicioCalendario = converterData(calendario.inicio);
        const fimCalendario = converterData(calendario.fim);

        if (!inicioCalendario || !fimCalendario) {
          return false;
        }

        if (
          data < inicioCalendario ||
          data > fimCalendario
        ) {
          return false;
        }

        const excecoes = [
          ...(calendario.excecoes || []),
          ...excecoesAtuais.filter((item) => !item.calendarioId || item.calendarioId === calendario.id),
        ];
        return excecoes.some((excecao) => {
          const inicioExcecao = converterData(
            excecao.dataInicio
          );

          const fimExcecao =
            converterData(excecao.dataFim) ||
            inicioExcecao;

          if (!inicioExcecao) return false;

          if (
            data < inicioExcecao ||
            data > fimExcecao
          ) {
            return false;
          }

          // Se a exceção possui unidade, ela só vale
          // para aquela unidade.
          if (excecao.unidade) {
            const unidadeExcecao = normalizarUnidade(
              excecao.unidade
            );

            if (unidadeExcecao !== unidadeAtual) {
              return false;
            }
          }

          // Exceção para todas as turmas da unidade.
          if (excecao.tipo === "todas") {
            return true;
          }

          // Exceção para uma série inteira.
          if (excecao.tipo === "serie") {
            return (
              normalizarSerie(excecao.serie) === serieAtual
            );
          }

          // Exceção para uma turma específica.
          if (excecao.tipo === "turma") {
            return (
              normalizarTurma(excecao.turma) === turmaAtual
            );
          }

          return false;
        });
      });
    },
    [calendariosAtuais, excecoesAtuais]
  );

  return {
    calendarios: calendariosAtuais,
    isDiaLetivo,
    erroCarregamento,
    carregandoCalendarios: carregando,
  };
}
