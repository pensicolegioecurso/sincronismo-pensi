import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { getCachedData, invalidarCachePorPrefixo, saveCachedData } from "./cache/cacheService";

const MAX_TEXTO_POR_DOCUMENTO = 500_000;
const MAX_OPERACOES_POR_LOTE = 450;
const CACHE_CATALOGO_SINCRONISMOS = "calplan:sincronismos:catalogo:v1";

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
  const partesSnap = await getDocs(collection(db, "sincronismos", sincronismoId, "guias", guia.id, "partes"));
  const texto = partesSnap.docs
    .map((parte) => parte.data())
    .sort((a, b) => a.ordem - b.ordem)
    .map((parte) => parte.texto || "")
    .join("");
  return texto ? JSON.parse(texto) : [];
}

export async function carregarConteudoDiaSincronismo(sincronismoId, guiaId, data) {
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

export async function salvarConteudoDiaSincronismo(sincronismoId, guiaId, data, conteudo) {
  const payload = montarConteudoDia(conteudo);
  await setDoc(doc(db, "sincronismos", sincronismoId, "guias", guiaId, "conteudos_dias", data), payload);
  return payload;
}

export async function salvarConteudoSemanaSincronismo(sincronismoId, guiaId, datas, conteudo) {
  const payload = montarConteudoDia(conteudo);
  const datasValidas = [...new Set((datas || []).map((data) => String(data || "").trim()).filter(Boolean))];
  if (!datasValidas.length) throw new Error("Não foi possível identificar os dias desta semana.");

  const batch = writeBatch(db);
  datasValidas.forEach((data) => {
    batch.set(doc(db, "sincronismos", sincronismoId, "guias", guiaId, "conteudos_dias", data), payload);
  });
  await batch.commit();
  return payload;
}

export async function obterCatalogoSincronismos(uid) {
  const cached = uid ? await getCachedData(uid, CACHE_CATALOGO_SINCRONISMOS) : null;
  if (cached) return cached.data;

  const snapshot = await getDocs(collection(db, "sincronismos"));
  const sincronismos = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  if (uid) await saveCachedData(uid, CACHE_CATALOGO_SINCRONISMOS, sincronismos);
  return sincronismos;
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
  const snapshot = await getDocs(query(collection(db, "sincronismos"), where("materia", "==", materia)));
  return snapshot.docs
    .map((item) => ({ id: item.id, ...item.data() }))
    .filter((item) => item.ativo !== false && String(item.ano) === String(ano));
}

export async function obterSincronismosDoAno(ano, uid = null) {
  const sincronismos = uid
    ? await obterCatalogoSincronismos(uid)
    : (await getDocs(query(
      collection(db, "sincronismos"),
      where("ano", "in", [String(ano), Number(ano)])
    ))).docs.map((item) => ({ id: item.id, ...item.data() }));
  return sincronismos
    .filter((item) => item.ativo !== false && String(item.ano) === String(ano));
}

export async function obterGuiasSincronismo(sincronismoId) {
  const snapshot = await getDocs(collection(db, "sincronismos", sincronismoId, "guias"));
  return snapshot.docs
    .map((item) => ({ id: item.id, ...item.data() }))
    .sort((a, b) => a.ordem - b.ordem);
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
