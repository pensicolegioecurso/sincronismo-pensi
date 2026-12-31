import {
  collection,
  doc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { normalizarAnoLetivo } from "../utils/anoLetivo";
import { getCachedData, saveCachedData } from "./cache/cacheService";

const COLECOES = new Set([
  "materias_db",
  "segmentos_db",
  "unidades_db",
]);

function idDoAno(id, ano) {
  const base = String(id || "").replace(/__\d{4}$/, "");
  return `${base}__${ano}`;
}

function dadosCopiados(nomeColecao, dados, ano) {
  const copia = { ...dados };
  delete copia.criadoEm;
  delete copia.atualizadoEm;
  if (nomeColecao === "unidades_db" && Array.isArray(copia.segmentos)) {
    copia.segmentos = copia.segmentos.map((id) => idDoAno(id, ano));
  }
  return {
    ...copia,
    anoLetivo: ano,
    criadoEm: serverTimestamp(),
  };
}

export async function garantirAnoLetivo(nomeColecao, anoLetivo, uid = null) {
  const ano = normalizarAnoLetivo(anoLetivo);
  if (!COLECOES.has(nomeColecao) || !ano) return;

  const cacheKey = `ano-letivo:${nomeColecao}:${ano}`;
  if (uid) {
    const cached = await getCachedData(uid, cacheKey);
    if (cached) return;
  }

  const snapshot = await getDocs(collection(db, nomeColecao));
  const documentos = snapshot.docs
    .filter((item) => item.id !== "__catalog__")
    .map((item) => ({ id: item.id, dados: item.data() }));
  const idsDoAno = new Set(
    documentos.filter((item) => item.dados?.anoLetivo === ano).map((item) => item.id)
  );

  const anoAnterior = String(Number(ano) - 1);
  const fonte = documentos.filter((item) => item.dados?.anoLetivo === anoAnterior);
  const legados = fonte.length
    ? []
    : documentos.filter((item) => !normalizarAnoLetivo(item.dados?.anoLetivo));
  const origem = fonte.length ? fonte : legados;
  if (!origem.length) {
    if (uid) await saveCachedData(uid, cacheKey, { pronto: true });
    return;
  }

  const faltantes = origem.filter((item) => !idsDoAno.has(idDoAno(item.id, ano)));
  if (!faltantes.length) {
    if (uid) await saveCachedData(uid, cacheKey, { pronto: true });
    return;
  }

  const batch = writeBatch(db);
  faltantes.forEach((item) => {
    batch.set(doc(db, nomeColecao, idDoAno(item.id, ano)), dadosCopiados(nomeColecao, item.dados, ano));
  });
  await batch.commit();
  if (uid) await saveCachedData(uid, cacheKey, { pronto: true });
}
