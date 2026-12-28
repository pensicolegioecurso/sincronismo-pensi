import {
  collection,
  doc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { normalizarAnoLetivo } from "../utils/anoLetivo";

const COLECOES = new Set([
  "materias_db",
  "segmentos_db",
  "unidades_db",
]);

function idDoAno(id, ano) {
  const base = String(id || "").replace(/__\d{4}$/, "");
  return `${base}__${ano}`;
}

function dadosCopiados(dados, ano) {
  const copia = { ...dados };
  delete copia.criadoEm;
  delete copia.atualizadoEm;
  return {
    ...copia,
    anoLetivo: ano,
    criadoEm: serverTimestamp(),
  };
}

export async function garantirAnoLetivo(nomeColecao, anoLetivo) {
  const ano = normalizarAnoLetivo(anoLetivo);
  if (!COLECOES.has(nomeColecao) || !ano) return;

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
  if (!origem.length) return;

  const faltantes = origem.filter((item) => !idsDoAno.has(idDoAno(item.id, ano)));
  if (!faltantes.length) return;

  const batch = writeBatch(db);
  faltantes.forEach((item) => {
    batch.set(doc(db, nomeColecao, idDoAno(item.id, ano)), dadosCopiados(item.dados, ano));
  });
  await batch.commit();
}
