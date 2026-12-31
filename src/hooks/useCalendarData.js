import { useState, useCallback, useRef } from "react";
import { DISCIPLINAS_POR_ANO } from "../utils/disciplinas";
import { getAba, getAbas, loadGvizSheet } from "../services/api";
import { norm, nh, resolverReferencia } from "../utils/formatters";
import {
  carregarLinhasGuia,
  ehAbaAuxiliarSincronismo,
  obterGuiasSincronismo,
  obterSincronismosDoAno,
} from "../services/sincronismos";
import { getCachedData, saveCachedData } from "../services/cache/cacheService";
import { segmentoAbrangeTurma } from "../utils/turmas";

export function useCalendarData(uid) {
  const [dadosCache, setDadosCache] = useState({});
  const [currentWeeks, setCurrentWeeks] = useState([]);
  const [currentAulas, setCurrentAulas] = useState({});
  const [currentCaps, setCurrentCaps] = useState({});
  const [currentModulos, setCurrentModulos] = useState({});
  const [currentSemanas, setCurrentSemanas] = useState({});
  const [currentAulaIdx, setCurrentAulaIdx] = useState({});
  const [currentModelo, setCurrentModelo] = useState("aula");
  const abasCacheRef = useRef(new Map());
  const abasRequestsRef = useRef(new Map());
  const linhasCacheRef = useRef(new Map());
  const linhasRequestsRef = useRef(new Map());
  const sincronismosAnoCacheRef = useRef(new Map());
  const sincronismosAnoRequestsRef = useRef(new Map());
  const guiasCacheRef = useRef(new Map());
  const guiasRequestsRef = useRef(new Map());
  const sincronismosDoAno = async (ano) => {
    const chave = `public:${String(ano)}`;
    if (sincronismosAnoCacheRef.current.has(chave)) return sincronismosAnoCacheRef.current.get(chave);
    if (sincronismosAnoRequestsRef.current.has(chave)) return sincronismosAnoRequestsRef.current.get(chave);
    const request = obterSincronismosDoAno(ano);
    sincronismosAnoRequestsRef.current.set(chave, request);
    try {
      const dados = await request;
      sincronismosAnoCacheRef.current.set(chave, dados);
      return dados;
    } finally {
      sincronismosAnoRequestsRef.current.delete(chave);
    }
  };
  const guiasDoSincronismo = async (id) => {
    const cacheKey = `public:${id}`;
    if (guiasCacheRef.current.has(cacheKey)) return guiasCacheRef.current.get(cacheKey);
    if (guiasRequestsRef.current.has(cacheKey)) return guiasRequestsRef.current.get(cacheKey);
    const request = obterGuiasSincronismo(id);
    guiasRequestsRef.current.set(cacheKey, request);
    try {
      const dados = await request;
      guiasCacheRef.current.set(cacheKey, dados);
      return dados;
    } finally {
      guiasRequestsRef.current.delete(cacheKey);
    }
  };
  const sincronismoVisivelNaUnidade = (item, unidadesUsuario) => {
    if (!unidadesUsuario.length) return true;
    const normalizadas = new Set(unidadesUsuario.map((unidade) => norm(unidade)));
    const excluidas = new Set((item.unidadesExcluidas || []).map((unidade) => norm(unidade)));
    const permitidas = item.todasUnidades !== false
      ? [...normalizadas]
      : (item.unidades || []).map((unidade) => norm(unidade)).filter((unidade) => normalizadas.has(unidade));
    return permitidas.some((unidade) => !excluidas.has(unidade));
  };
  const normalizarMateria = (valor) => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]+/g, "");
  const sincronismosDaMateria = async (ano, key, disc) => {
    const candidatos = await sincronismosDoAno(ano);
    const chaves = new Set([normalizarMateria(key), normalizarMateria(disc?.nome)]);
    return candidatos.filter((item) => chaves.has(normalizarMateria(item.materia)) || chaves.has(normalizarMateria(item.materiaNome)));
  };

  const fetchAbas = useCallback(async (disc, ano, key, unidadesUsuario = [], porGuia = false, sincronismoId = null) => {
    const cacheKey = `${uid || "public"}:${ano}:${key}:${unidadesUsuario.join(",")}:unit-aware-v9:${porGuia ? "guide" : "segment"}:${sincronismoId || "all"}`;
    if (abasCacheRef.current.has(cacheKey)) return abasCacheRef.current.get(cacheKey);
    if (abasRequestsRef.current.has(cacheKey)) return abasRequestsRef.current.get(cacheKey);
    const request = (async () => {
      const persistentKey = `calplan:abas:${cacheKey}`;
      const salvo = uid ? await getCachedData(uid, persistentKey) : null;
      if (salvo) { abasCacheRef.current.set(cacheKey, salvo.data); return salvo.data; }
      const sincronismos = (await sincronismosDaMateria(ano, key, disc))
        .filter((item) => !sincronismoId || item.id === sincronismoId);
      let lista;
      if (sincronismos.length) {
        const guias = await Promise.all(sincronismos.map((sync) => guiasDoSincronismo(sync.id)));
        lista = sincronismos.flatMap((sync, index) => guias[index]
          .filter((guia) => !ehAbaAuxiliarSincronismo(guia.nome))
          .flatMap((guia) => {
          const segmentosConfigurados = Array.isArray(guia.segmentos) ? guia.segmentos : (guia.segmento ? [guia.segmento] : []);
          const segmentosDaGuia = (Array.isArray(sync.segmentos) ? sync.segmentos : []).filter((segmento) =>
            normalizarMateria(segmento) === normalizarMateria(guia.nome)
            || segmentoAbrangeTurma(segmento, guia.nome)
          );
          const segmentos = [...new Set([...segmentosConfigurados, ...segmentosDaGuia]
            .map((segmento) => String(segmento || "").trim())
            .filter(Boolean))];
          if (!segmentos.length && !porGuia) return [];
          const dadosGuia = {
            syncId: sync.id,
            guiaId: guia.id,
            segmentos,
            todasUnidades: sync.todasUnidades !== false,
            unidades: Array.isArray(sync.unidades) ? sync.unidades : [],
            unidadesExcluidas: Array.isArray(sync.unidadesExcluidas) ? sync.unidadesExcluidas : [],
          };
          if (porGuia) {
            return [{
              ...dadosGuia,
              id: JSON.stringify({ syncId: sync.id, guiaId: guia.id }),
              segmento: segmentos[0] || "",
              rotulo: `${sync.nome || "Sincronismo"} / ${guia.nome || "Guia"}`,
            }];
          }
          return segmentos.map((segmento) => ({
            ...dadosGuia,
            id: JSON.stringify({ syncId: sync.id, guiaId: guia.id, segmento }),
            segmento,
            rotulo: `${segmento} · ${sync.nome || "Sincronismo"} / ${guia.nome || "Guia"}`,
          }));
        }));
      } else if (disc.abas) lista = disc.abas;
      else {
        if (!disc.id) throw new Error("Não foi encontrado um sincronismo cadastrado para esta matéria e ano.");
        const json = await getAbas(disc.id);
        if (!json || json.status !== "success") throw new Error(json?.message || "Falha ao ler abas.");
        lista = json.abas.filter((nome) => !ehAbaAuxiliarSincronismo(nome));
      }
      abasCacheRef.current.set(cacheKey, lista);
      if (uid) await saveCachedData(uid, persistentKey, lista);
      return lista;
    })();
    abasRequestsRef.current.set(cacheKey, request);
    try { return await request; } finally { abasRequestsRef.current.delete(cacheKey); }
  }, [uid]);

  const carregarAba = useCallback(async (anoAtual, key, sheetName, discOverride, unidadesUsuario = []) => {
    const cacheKey = `${uid || "public"}:${anoAtual}:${key}:${sheetName}:${unidadesUsuario.join(",")}`;
    if (linhasCacheRef.current.has(cacheKey)) return linhasCacheRef.current.get(cacheKey);
    if (linhasRequestsRef.current.has(cacheKey)) return linhasRequestsRef.current.get(cacheKey);
    const request = (async () => {
      const persistentKey = `calplan:linhas:${cacheKey}`;
      const salvo = uid ? await getCachedData(uid, persistentKey) : null;
      if (salvo) {
        linhasCacheRef.current.set(cacheKey, salvo.data);
        setDadosCache((prev) => ({ ...prev, [key]: { ...(prev[key] || {}), [sheetName]: salvo.data } }));
        return salvo.data;
      }
      const disc = discOverride || DISCIPLINAS_POR_ANO[anoAtual]?.[key] || DISCIPLINAS_POR_ANO["2026"]?.[key];
      const sincronismos = (await sincronismosDaMateria(anoAtual, key, disc)).filter((item) => sincronismoVisivelNaUnidade(item, unidadesUsuario));
      let rows;
      if (sincronismos.length) {
        const selecionada = (() => { try { return JSON.parse(sheetName); } catch { return null; } })();
        if (selecionada?.syncId && selecionada?.guiaId) {
          const sync = sincronismos.find((item) => item.id === selecionada.syncId);
          const guia = sync && (await guiasDoSincronismo(sync.id)).find((item) => item.id === selecionada.guiaId);
          rows = sync && guia ? await carregarLinhasGuia(sync.id, guia) : [];
        } else {
          rows = [];
          for (const sync of sincronismos) {
            const guias = (await guiasDoSincronismo(sync.id)).filter((guia) => {
              const segmentos = guia.segmentos || (guia.segmento ? [guia.segmento] : []);
              return segmentos.includes(sheetName);
            });
            for (const guia of guias) rows.push(...await carregarLinhasGuia(sync.id, guia));
          }
        }
      } else {
        if (!disc) return [];
        if (disc.fonte === "script") {
          try {
            const json = await getAba(disc.id, sheetName);
            rows = json?.rows || [];
          } catch { rows = []; }
        } else rows = (await loadGvizSheet(disc.id, sheetName)) || [];
      }
      linhasCacheRef.current.set(cacheKey, rows);
      if (uid) await saveCachedData(uid, persistentKey, rows);
      setDadosCache((prev) => ({ ...prev, [key]: { ...(prev[key] || {}), [sheetName]: rows } }));
      return rows;
    })();
    linhasRequestsRef.current.set(cacheKey, request);
    try { return await request; } finally { linhasRequestsRef.current.delete(cacheKey); }
  }, [uid]);

  const detectarModelo = (rows) => {
    const limite = Math.min(rows.length, 30);
    for (let i = 0; i < limite; i++) {
      const r = rows[i] || [];
      const cabecalho = r.map(nh);
      const temDivisao = cabecalho.some((celula) => celula.startsWith("divisao do conteudo"));
      const temPlanejamentoPorCapitulo = cabecalho.some((celula) => celula.startsWith("livro/capitulo"))
        && cabecalho.some((celula) => celula.startsWith("titulo do capitulo"));
      if (temDivisao || (temPlanejamentoPorCapitulo && cabecalho.some((celula) => celula.startsWith("segunda")))) return "semana";
    }
    return "aula";
  };

  const processar = useCallback((rows) => {
    const modelo = detectarModelo(rows);
    setCurrentModelo(modelo);
    setCurrentModulos({});
    if (modelo === "semana") processarModeloSemana(rows, setCurrentWeeks, setCurrentSemanas, setCurrentAulaIdx, setCurrentModulos);
    else processarModeloAula(rows, setCurrentWeeks, setCurrentAulas, setCurrentCaps, setCurrentModulos);
  }, []);

  return {
    dadosCache, currentWeeks, currentAulas, currentCaps, currentModulos, currentSemanas,
    currentAulaIdx, currentModelo, fetchAbas, carregarAba, processar,
  };
}


function cel(r, c) {
  if (c === undefined || c < 0 || !r) return "";
  const v = r[c];
  return v == null ? "" : String(v).trim();
}
function uniqueKey(usadas, chave) {
  if (usadas[chave]) { usadas[chave]++; return chave + " #" + usadas[chave]; }
  usadas[chave] = 1; return chave;
}
function expandirNumeros(s) {
  const toks = String(s).match(/\d+|-|–|—|\bate\b|\ba\b/g) || [];
  const out = []; let prev = null, intervalo = false;
  toks.forEach((t) => {
    if (/^\d+$/.test(t)) {
      const v = parseInt(t, 10);
      if (intervalo && prev !== null && v > prev && v - prev <= 60)
        for (let k = prev + 1; k < v; k++) out.push(k);
      out.push(v); prev = v; intervalo = false;
    } else intervalo = true;
  });
  return [...new Set(out)];
}
function extrairCapitulos(texto) {
  let t = String(texto || ""); const lista = [];
  t = t.replace(/(\d+)\s*(?:a|à|até|-|–)\s*(\d+)/gi, (_, a, b) => {
    a = parseInt(a, 10); b = parseInt(b, 10);
    if (b >= a && b - a < 30) for (let k = a; k <= b; k++) lista.push(k);
    return " ";
  });
  (t.match(/\d+/g) || []).forEach((x) => lista.push(parseInt(x, 10)));
  return [...new Set(lista)].sort((a, b) => a - b);
}
function detectarColunas(rows) {
  const col = {}; let headerRow = -1, aulaHeaderRow = -1;
  const limite = Math.min(rows.length, 20);
  for (let i = 0; i < limite; i++) {
    const r = rows[i] || [];
    for (let j = 0; j < r.length; j++) {
      const n = norm(r[j]); if (!n) continue;
      const set = (k, cond) => { if (cond && col[k] === undefined) col[k] = j; };
      set("seg", n.startsWith("segunda")); set("ter", n.startsWith("terca"));
      set("qua", n.startsWith("quarta")); set("qui", n.startsWith("quinta"));
      set("sex", n.startsWith("sexta")); set("sab", n.startsWith("sabado") || n === "sab");
      set("ementas", n.startsWith("ementa")); set("obs", n.startsWith("observa"));
      set("aula", /^(n\s*(da\s*)?)?aulas?(\s*n)?$/.test(n.replace(/[ºª°.]/g, "").trim()));
      set("cap", n === "capitulo" || n === "cap.");
      set("tema", n.startsWith("tema")); set("expect", n.startsWith("expectativa"));
      set("instr", n.startsWith("instruc")); set("exerc", n.startsWith("exercicio"));
    }
    if (headerRow < 0 && col.seg !== undefined) headerRow = i;
    if (aulaHeaderRow < 0 && col.aula !== undefined) aulaHeaderRow = i;
  }
  const padrao = { seg: 2, ter: 3, qua: 4, qui: 5, sex: 6, sab: 7, ementas: 8, obs: 9, aula: 11, cap: 12, tema: 13, expect: 14, instr: 15, exerc: 16 };
  Object.keys(padrao).forEach((k) => { if (col[k] === undefined) col[k] = padrao[k]; });
  return { col, headerRow, aulaHeaderRow };
}
function processarModeloAula(rows, setCurrentWeeks, setCurrentAulas, setCurrentCaps, setCurrentModulos) {
  const { col, headerRow, aulaHeaderRow } = detectarColunas(rows);
  const aulasMap = {}, capsMap = {}, modulosMap = {};

  for (let i = aulaHeaderRow + 1; i < rows.length; i++) {
    const r = rows[i]; if (!r) continue;
    const aulaCell = cel(r, col.aula);
    const nAulaCell = norm(aulaCell);
    if (nAulaCell.indexOf("cortad") !== -1 || nAulaCell === "capitulo") break;

    const cap = cel(r, col.cap), tema = cel(r, col.tema);
    const linha = {
      numAula: aulaCell, cap, tema,
      expectativas: cel(r, col.expect),
      instrucoes: cel(r, col.instr),
      exercicios: cel(r, col.exerc),
    };
    if (!tema && !cap && !linha.expectativas && !linha.instrucoes && !linha.exercicios) continue;

    expandirNumeros(aulaCell.replace(/[ªº°]/g, "")).forEach((n) => {
      (aulasMap[n] = aulasMap[n] || []).push(linha);
    });
    extrairCapitulos(cap).forEach((c) => {
      (capsMap[c] = capsMap[c] || []).push(linha);
    });
  }

  Object.assign(modulosMap, extrairModulosTabela(rows));

  const semanas = [], chavesUsadas = {};
  const temPeriodo = col.seg > 0;
  const reDataPeriodo = /\d{1,2}\s*[\/.-]\s*(?:[a-z]{3,}|\d{1,2})/;

  for (let i = headerRow + 1; i < rows.length; i++) {
    const r = rows[i]; if (!r) continue;
    const dias = {
      "Segunda": cel(r, col.seg), "Terça": cel(r, col.ter), "Quarta": cel(r, col.qua),
      "Quinta": cel(r, col.qui), "Sexta": cel(r, col.sex), "Sábado": cel(r, col.sab),
    };
    const valores = Object.values(dias);
    const temTexto = valores.some((v) => v);
    const periodo = temPeriodo ? cel(r, 0) : "";
    const np = norm(periodo);
    let temData = false;
    if (temPeriodo) {
      if (!np) continue;
      if (np === "semana" || np === "periodo" || np.includes("capitulos") || np.includes("trabalhados")) continue;
      temData = reDataPeriodo.test(np);
    }
    if (!temData && !temTexto) continue;
    if (!temData && !temPeriodo && valores.every((v) => /^\d+$/.test(v))) continue;

    semanas.push({
      key: uniqueKey(chavesUsadas, periodo || ("Semana " + (semanas.length + 1))),
      periodo, ementas: cel(r, col.ementas), obs: cel(r, col.obs), dias,
    });
  }

  setCurrentWeeks(semanas);
  setCurrentAulas(aulasMap);
  setCurrentCaps(capsMap);
  setCurrentModulos(modulosMap);
}
function extrairAulasDaDivisao(texto) {
  const aulas = [];
  String(texto || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((linha) => {
    const m = linha.match(/aula\s*0*(\d+)/i);
    if (m) aulas.push({ num: parseInt(m[1], 10), key: "A" + parseInt(m[1], 10), texto: linha });
    else if (aulas.length) aulas[aulas.length - 1].texto += "\n" + linha;
  });
  return aulas;
}
function processarModeloSemana(rows, setCurrentWeeks, setCurrentSemanas, setCurrentAulaIdx, setCurrentModulos) {
  let headerRow = -1;
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    if ((rows[i] || []).some((c) => nh(c).startsWith("segunda"))) { headerRow = i; break; }
  }
  const col = {}, rc = {};
  const cabecalho = rows[headerRow] || [];
  const layoutLivroCapitulo = cabecalho.some((celula) => nh(celula).startsWith("livro/capitulo"))
    && cabecalho.some((celula) => nh(celula).startsWith("titulo do capitulo"));
  if (headerRow >= 0) {
    const r = rows[headerRow];
    r.forEach((c, j) => {
      const n = nh(c); if (!n) return;
      const set = (k, cond) => { if (cond && col[k] === undefined) col[k] = j; };
      set("per", n === "semana"); set("seg", n.startsWith("segunda"));
      set("ter", n.startsWith("terca")); set("qua", n.startsWith("quarta"));
      set("qui", n.startsWith("quinta")); set("sex", n.startsWith("sexta"));
      set("sab", n.startsWith("sabado")); set("ementas", n.startsWith("ementa"));
      set("obs", n.startsWith("observa"));
    });
    const lim = col.obs !== undefined ? col.obs : (col.ementas !== undefined ? col.ementas : (col.sab !== undefined ? col.sab : 0));
    r.forEach((c, j) => {
      if (j <= lim) return;
      const n = nh(c); if (!n) return;
      const set = (k, cond) => { if (cond && rc[k] === undefined) rc[k] = j; };
      set("sem", n.startsWith("semana") || n.startsWith("aula") || n === "sem" || n.startsWith("sem."));
      set("tema", n.startsWith("tema") || n.startsWith("titulo do capitulo"));
      set("mod", n.startsWith("modulo") || n.startsWith("livro/capitulo")); set("div", n.startsWith("divisao"));
      set("obj", n.startsWith("objetivo"));
      set("sala", n.startsWith("exercicio") && n.includes("sala"));
      set("casa", n.startsWith("exercicio") && n.includes("casa"));
      set("prat", n.includes("pratica"));
    });
  }
  const defEsq = { per: 0, seg: 1, ter: 2, qua: 3, qui: 4, sex: 5, sab: 6, ementas: 7, obs: 8 };
  const defDir = layoutLivroCapitulo
    ? { sem: 10, mod: 11, tema: 12, div: -1, obj: 13, sala: 14, casa: 15, prat: -1 }
    : { sem: 10, mod: 11, tema: 12, div: 13, obj: 14, sala: 15, casa: 16, prat: 17 };
  Object.keys(defEsq).forEach((k) => { if (col[k] === undefined) col[k] = defEsq[k]; });
  Object.keys(defDir).forEach((k) => { if (rc[k] === undefined) rc[k] = defDir[k]; });

  const semanas = [], semanasMap = {}, aulaIdx = {}, usadas = {};
  const reData = /\d{1,2}\s*[\/.-]\s*(?:[a-z]{3,}|\d{1,2})/;

  for (let i = headerRow + 1; i < rows.length; i++) {
    const r = rows[i]; if (!r) continue;
    const periodo = cel(r, col.per);
    const celSem = cel(r, rc.sem);
    let nums = resolverReferencia(celSem).nums;
    if (!nums.length) { const m = celSem.match(/\d+/); if (m) nums = [parseInt(m[0], 10)]; }
    if (reData.test(norm(periodo))) {
      semanas.push({
        key: uniqueKey(usadas, periodo), periodo,
        ementas: cel(r, col.ementas), obs: cel(r, col.obs),
        dias: {
          "Segunda": cel(r, col.seg), "Terça": cel(r, col.ter), "Quarta": cel(r, col.qua),
          "Quinta": cel(r, col.qui), "Sexta": cel(r, col.sex), "Sábado": cel(r, col.sab),
        },
      });
    }
    if (nums.length) {
      const d = {
        num: nums[0], modulo: cel(r, rc.mod), rotuloModulo: layoutLivroCapitulo ? "Livro/Capítulo" : "Módulo", tema: cel(r, rc.tema),
        divisao: cel(r, rc.div), objetivos: cel(r, rc.obj),
        sala: cel(r, rc.sala), casa: cel(r, rc.casa), prat: cel(r, rc.prat),
      };
      d.aulas = extrairAulasDaDivisao(d.divisao);
      const temConteudo = d.modulo || d.tema || d.divisao || d.objetivos || d.sala || d.casa || d.prat;
      if (temConteudo) {
        nums.forEach((num) => {
          if (semanasMap[num]) return;
          semanasMap[num] = d;
          if (!layoutLivroCapitulo) (aulaIdx[num] = aulaIdx[num] || []).push(num);
          d.aulas.forEach((a) => { (aulaIdx[a.num] = aulaIdx[a.num] || []).push(num); });
        });
      }
    }
  }
  setCurrentWeeks(semanas);
  setCurrentSemanas(semanasMap);
  setCurrentAulaIdx(aulaIdx);
  setCurrentModulos(extrairModulosTabela(rows));
}

function extrairModulosTabela(rows) {
  const modulosMap = {};
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i] || [];
    const indiceModulo = r.findIndex((celula) => ehCabecalhoModulo(celula));
    if (indiceModulo < 0) continue;

    const indiceTema = r.findIndex((celula, index) => index > indiceModulo && /^tema\b/.test(norm(celula)));
    const indiceConteudo = r.findIndex((celula, index) => index > indiceModulo && /^(conteudo|conteúdo|descricao|descrição|texto)\b/.test(norm(celula)));
    const temaCol = indiceTema >= 0 ? indiceTema : indiceModulo + 1;
    const conteudoCol = indiceConteudo >= 0 ? indiceConteudo : indiceModulo + 2;

    for (let j = i + 1; j < rows.length; j += 1) {
      const linha = rows[j] || [];
      if (!linha.some((celula) => String(celula || "").trim())) break;
      const numero = String(cel(linha, indiceModulo)).match(/\d+/)?.[0];
      if (!numero) continue;
      const tema = cel(linha, temaCol);
      const conteudo = cel(linha, conteudoCol);
      if (!tema && !conteudo) continue;
      (modulosMap[numero] = modulosMap[numero] || []).push({ tema, conteudo });
    }
    break;
  }
  return modulosMap;
}

function ehCabecalhoModulo(celula) {
  const valor = norm(celula).replace(/[^a-z0-9]+/g, "");
  return valor === "m" || valor === "mod" || valor === "mods" || valor === "modulo" || valor === "modulos";
}
