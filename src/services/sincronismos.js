import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { getCachedData, invalidarCachePorPrefixo, loadCachedData, saveCachedData } from "./cache/cacheService";

const MAX_TEXTO_POR_DOCUMENTO = 500_000;
const MAX_OPERACOES_POR_LOTE = 450;
const CACHE_CONTEUDO_DIA_TTL_MS = 60_000;
const CACHE_CATALOGO_SINCRONISMOS = "calplan:sincronismos:catalogo:v1";
const CACHE_PUBLICO = "public";

export function ehAbaAuxiliarSincronismo(nome) {
  const nomeNormalizado = String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  return nomeNormalizado === "orientacoes gerais" || nomeNormalizado === "modelo efaf";
}

function dividirTexto(texto) {
  const partes = [];
  let parte = "";
  let bytes = 0;
  const encoder = new TextEncoder();

  for (const caractere of texto) {
    const tamanho = encoder.encode(caractere).length;
    if (parte && bytes + tamanho > MAX_TEXTO_POR_DOCUMENTO) {
      partes.push(parte);
      parte = "";
      bytes = 0;
    }
    parte += caractere;
    bytes += tamanho;
  }

  if (parte || partes.length === 0) partes.push(parte);
  return partes;
}

export async function salvarSincronismo(meta, guias) {
  const sincronismoRef = doc(collection(db, "sincronismos"));
  const segmentosAtribuidos = [...new Set(guias.flatMap((guia) => guia.segmentos || (guia.segmento ? [guia.segmento] : [])))];
  await setDoc(sincronismoRef, {
    ...meta,
    segmentos: segmentosAtribuidos,
  });

  let batch = writeBatch(db);
  let operacoes = 0;
  const adicionar = async (referencia, dados) => {
    batch.set(referencia, dados);
    operacoes += 1;
    if (operacoes >= MAX_OPERACOES_POR_LOTE) {
      await batch.commit();
      batch = writeBatch(db);
      operacoes = 0;
    }
  };

  try {
    for (let index = 0; index < guias.length; index += 1) {
      const guia = guias[index];
      const guiaId = `guia-${index}`;
      const texto = JSON.stringify(guia.rows || []);
      const partes = dividirTexto(texto);
      const segmentosDaGuia = [...new Set(guia.segmentos || (guia.segmento ? [guia.segmento] : []))];

      await adicionar(doc(db, "sincronismos", sincronismoRef.id, "guias", guiaId), {
        nome: guia.nome,
        segmento: segmentosDaGuia[0] || "",
        segmentos: segmentosDaGuia,
        ordem: index,
        quantidadePartes: partes.length,
      });

      for (let parteIndex = 0; parteIndex < partes.length; parteIndex += 1) {
        await adicionar(
          doc(db, "sincronismos", sincronismoRef.id, "guias", guiaId, "partes", `parte-${parteIndex}`),
          { ordem: parteIndex, texto: partes[parteIndex] }
        );
      }
    }

    if (operacoes > 0) await batch.commit();
    await invalidarCachePorPrefixo("calplan:");
    await saveCachedData(CACHE_PUBLICO, `calplan:guias:${sincronismoRef.id}`, guias.map((guia, index) => ({
      id: `guia-${index}`,
      nome: guia.nome,
      segmento: (guia.segmentos || (guia.segmento ? [guia.segmento] : []))[0] || "",
      segmentos: [...new Set(guia.segmentos || (guia.segmento ? [guia.segmento] : []))],
      ordem: index,
      quantidadePartes: dividirTexto(JSON.stringify(guia.rows || [])).length,
    })));
    await Promise.all(guias.map((guia, index) => saveCachedData(
      CACHE_PUBLICO,
      `calplan:linhas-guia:${sincronismoRef.id}:guia-${index}`,
      guia.rows || []
    )));
    return sincronismoRef.id;
  } catch (error) {
    if (operacoes > 0) {
      try { await batch.commit(); } catch { /* tenta limpar também os lotes parcialmente gravados */ }
    }
    try { await removerSincronismo(sincronismoRef.id); } catch { /* mantém o erro original */ }
    throw error;
  }
}

export async function atualizarSincronismo(sincronismoId, meta, guias) {
  const guiasNormalizadas = guias.map((guia) => {
    const segmentos = [...new Set((Array.isArray(guia.segmentos) ? guia.segmentos : []).filter(Boolean))];
    return {
      referencia: doc(db, "sincronismos", sincronismoId, "guias", guia.id),
      dados: { segmento: segmentos[0] || "", segmentos },
      segmentos,
    };
  });
  const segmentosAtribuidos = [...new Set(guiasNormalizadas.flatMap((guia) => guia.segmentos))];
  const atualizacoes = [
    ...guiasNormalizadas.map(({ referencia, dados }) => ({ referencia, dados })),
    {
      referencia: doc(db, "sincronismos", sincronismoId),
      dados: { ...meta, segmentos: segmentosAtribuidos },
    },
  ];

  for (let inicio = 0; inicio < atualizacoes.length; inicio += MAX_OPERACOES_POR_LOTE) {
    const batch = writeBatch(db);
    atualizacoes
      .slice(inicio, inicio + MAX_OPERACOES_POR_LOTE)
      .forEach(({ referencia, dados }) => batch.update(referencia, dados));
    await batch.commit();
  }

  await invalidarCachePorPrefixo("calplan:");
}

export async function carregarLinhasGuia(sincronismoId, guia) {
  if (Array.isArray(guia.rows)) return guia.rows;
  const cacheKey = `calplan:linhas-guia:${sincronismoId}:${guia.id}`;
  const { data } = await loadCachedData(CACHE_PUBLICO, cacheKey, async () => {
    const partesSnap = await getDocs(collection(db, "sincronismos", sincronismoId, "guias", guia.id, "partes"));
    const texto = partesSnap.docs
      .map((parte) => parte.data())
      .sort((a, b) => a.ordem - b.ordem)
      .map((parte) => parte.texto || "")
      .join("");
    return texto ? JSON.parse(texto) : [];
  });
  return data;
}

function chaveConteudoDia(sincronismoId, guiaId, data) {
  return `calplan:conteudo-dia:${sincronismoId}:${guiaId}:${data}`;
}

async function buscarConteudoDiaSincronismo(sincronismoId, guiaId, data) {
  const referencia = doc(db, "sincronismos", sincronismoId, "guias", guiaId, "conteudos_dias", data);
  const snapshot = await getDoc(referencia);
  if (!snapshot.exists()) return null;
  const conteudo = snapshot.data();
  return {
    titulo: String(conteudo.titulo ?? ""),
    ementa: String(conteudo.ementa ?? ""),
    observacao: String(conteudo.observacao ?? ""),
    campos: conteudo.campos && typeof conteudo.campos === "object" ? conteudo.campos : {},
    caixinhas: Array.isArray(conteudo.caixinhas) ? conteudo.caixinhas : [],
  };
}

export async function carregarConteudoDiaSincronismo(sincronismoId, guiaId, data, uid) {
  if (!uid) return buscarConteudoDiaSincronismo(sincronismoId, guiaId, data);

  const cacheKey = chaveConteudoDia(sincronismoId, guiaId, data);
  const cached = await getCachedData(uid, cacheKey);
  const syncedAt = cached ? Date.parse(cached.syncedAt) : NaN;
  const refresh = !Number.isFinite(syncedAt) || Date.now() - syncedAt >= CACHE_CONTEUDO_DIA_TTL_MS;
  const result = await loadCachedData(
    uid,
    cacheKey,
    () => buscarConteudoDiaSincronismo(sincronismoId, guiaId, data),
    { refresh }
  );
  return result.refresh ? result.refresh : result.data;
}

function montarConteudoDia(conteudo) {
  const payload = {
    titulo: String(conteudo.titulo ?? ""),
    ementa: String(conteudo.ementa ?? ""),
    observacao: String(conteudo.observacao ?? ""),
    campos: conteudo.campos && typeof conteudo.campos === "object" ? conteudo.campos : {},
    caixinhas: (Array.isArray(conteudo.caixinhas) ? conteudo.caixinhas : [])
      .filter((caixinha) => caixinha && (String(caixinha.titulo || "").trim() || String(caixinha.texto || "").trim()))
      .map((caixinha) => ({
        id: String(caixinha.id || ""),
        titulo: String(caixinha.titulo || "").trim(),
        texto: String(caixinha.texto || "").trim(),
      })),
  };
  if (new TextEncoder().encode(JSON.stringify(payload)).length > MAX_TEXTO_POR_DOCUMENTO) {
    throw new Error("O conteúdo deste dia excede o limite permitido.");
  }
  return payload;
}

export async function salvarConteudoDiaSincronismo(sincronismoId, guiaId, data, conteudo, uid) {
  const payload = montarConteudoDia(conteudo);
  const referencia = doc(db, "sincronismos", sincronismoId, "guias", guiaId, "conteudos_dias", data);
  try {
    await updateDoc(referencia, payload);
  } catch (error) {
    if (error?.code !== "not-found") throw error;
    await setDoc(referencia, payload);
  }
  if (uid) await saveCachedData(uid, chaveConteudoDia(sincronismoId, guiaId, data), payload);
  return payload;
}

export async function salvarConteudoSemanaSincronismo(sincronismoId, guiaId, datas, conteudo, uid) {
  const payload = montarConteudoDia(conteudo);
  const datasValidas = [...new Set((datas || []).map((data) => String(data || "").trim()).filter(Boolean))];
  if (!datasValidas.length) throw new Error("Não foi possível identificar os dias desta semana.");

  const batch = writeBatch(db);
  datasValidas.forEach((data) => {
    batch.set(doc(db, "sincronismos", sincronismoId, "guias", guiaId, "conteudos_dias", data), payload);
  });
  await batch.commit();
  if (uid) {
    await Promise.all(datasValidas.map((data) => saveCachedData(
      uid,
      chaveConteudoDia(sincronismoId, guiaId, data),
      payload
    )));
  }
  return payload;
}

export async function obterCatalogoSincronismos() {
  const { data } = await loadCachedData(CACHE_PUBLICO, CACHE_CATALOGO_SINCRONISMOS, async () => {
    const snapshot = await getDocs(collection(db, "sincronismos"));
    return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  });
  return data;
}

export async function obterSincronismosDasMaterias(materias) {
  const chaves = [...new Set((materias || []).map((materia) => String(materia || "").trim()).filter(Boolean))].sort();
  if (!chaves.length) return [];

  const cacheKey = `calplan:sincronismos:professor:${chaves.join("|")}`;
  const { data } = await loadCachedData(CACHE_PUBLICO, cacheKey, async () => {
    const grupos = [];
    for (let inicio = 0; inicio < chaves.length; inicio += 30) {
      grupos.push(chaves.slice(inicio, inicio + 30));
    }
    const snapshots = await Promise.all(grupos.map((grupo) => getDocs(query(
      collection(db, "sincronismos"),
      where("materia", "in", grupo)
    ))));
    const unicos = new Map();
    snapshots.forEach((snapshot) => snapshot.docs.forEach((item) => {
      unicos.set(item.id, { id: item.id, ...item.data() });
    }));
    return [...unicos.values()];
  });
  return data.filter((item) => item.ativo !== false);
}

export async function removerSincronismo(sincronismoId) {
  let batch = writeBatch(db);
  let operacoes = 0;
  const excluir = async (referencia) => {
    batch.delete(referencia);
    operacoes += 1;
    if (operacoes >= MAX_OPERACOES_POR_LOTE) {
      await batch.commit();
      batch = writeBatch(db);
      operacoes = 0;
    }
  };

  const guiasSnap = await getDocs(collection(db, "sincronismos", sincronismoId, "guias"));
  for (const guiaDoc of guiasSnap.docs) {
    const partesSnap = await getDocs(collection(db, "sincronismos", sincronismoId, "guias", guiaDoc.id, "partes"));
    for (const parteDoc of partesSnap.docs) await excluir(parteDoc.ref);
    await excluir(guiaDoc.ref);
  }
  await excluir(doc(db, "sincronismos", sincronismoId));
  if (operacoes > 0) await batch.commit();
  await invalidarCachePorPrefixo("calplan:");
}

export async function obterSincronismosDaMateria(ano, materia) {
  const sincronismos = await obterSincronismosDoAno(ano);
  return sincronismos
    .filter((item) => item.materia === materia)
    .filter((item) => item.ativo !== false);
}

export async function obterSincronismosDoAno(ano) {
  const catalogo = await getCachedData(CACHE_PUBLICO, CACHE_CATALOGO_SINCRONISMOS);
  if (catalogo) {
    return catalogo.data
      .filter((item) => item.ativo !== false && String(item.ano) === String(ano));
  }

  const cacheKey = `calplan:sincronismos:ano:${String(ano)}`;
  const { data } = await loadCachedData(CACHE_PUBLICO, cacheKey, async () => {
    const snapshot = await getDocs(query(
      collection(db, "sincronismos"),
      where("ano", "in", [String(ano), Number(ano)])
    ));
    return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  });
  return data
    .filter((item) => item.ativo !== false && String(item.ano) === String(ano));
}

export async function obterGuiasSincronismo(sincronismoId) {
  const cacheKey = `calplan:guias:${sincronismoId}`;
  const { data } = await loadCachedData(CACHE_PUBLICO, cacheKey, async () => {
    const snapshot = await getDocs(collection(db, "sincronismos", sincronismoId, "guias"));
    return snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .sort((a, b) => a.ordem - b.ordem);
  });
  return data;
}

export async function obterGuiasPorSegmento(sincronismoId, segmento) {
  const snapshot = await getDocs(query(
    collection(db, "sincronismos", sincronismoId, "guias"),
    where("segmentos", "array-contains", segmento)
  ));
  const compatibilidadeLegada = snapshot.empty
    ? await getDocs(query(collection(db, "sincronismos", sincronismoId, "guias"), where("segmento", "==", segmento)))
    : snapshot;
  return compatibilidadeLegada.docs
    .sort((a, b) => (a.data().ordem || 0) - (b.data().ordem || 0))
    .map((item) => ({ id: item.id, ...item.data() }));
}
