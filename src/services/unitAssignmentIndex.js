import { collection, doc, getDocs, query, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { obterAnoLetivoAtual, obterValorPorAno } from "../utils/anoLetivo";
import { normalizarUnidade } from "../utils/turmas";
import { obterUnidadesUsuario } from "../utils/turmasAtivas";
import { db } from "./firebase";

export function idVinculoUnidade(uid, unidade) {
  return `${uid}__${encodeURIComponent(normalizarUnidade(unidade))}`;
}

export function obterUnidadesIndexadas(perfil, anoLetivo = obterAnoLetivoAtual()) {
  const valor = obterValorPorAno(perfil?.unidadesPorAno, anoLetivo, perfil?.unidade || "");
  const unidades = obterUnidadesUsuario(valor);
  const unicas = new Map();
  unidades.forEach((unidade) => {
    const nome = unidade.trim();
    const chave = normalizarUnidade(nome);
    if (chave && !unicas.has(chave)) unicas.set(chave, nome);
  });
  return [...unicas.values()];
}

export async function sincronizarIndiceAtribuicoes(uid, perfil) {
  if (!uid) throw new Error("UID obrigatório para sincronizar os vínculos por unidade.");
  const anoLetivo = obterAnoLetivoAtual();
  const unidades = obterUnidadesIndexadas(perfil, anoLetivo);
  const existentes = await getDocs(query(collection(db, "unit_assignments"), where("uid", "==", uid)));
  const idsEsperados = new Set(unidades.map((unidade) => idVinculoUnidade(uid, unidade)));
  const removidos = existentes.docs.filter((item) => !idsEsperados.has(item.id));
  const escritas = [
    ...removidos.map((item) => ({ id: item.id, remover: true })),
    ...unidades.map((unidade) => ({ id: idVinculoUnidade(uid, unidade), unidade })),
  ];

  for (let inicio = 0; inicio < escritas.length; inicio += 400) {
    const lote = writeBatch(db);
    escritas.slice(inicio, inicio + 400).forEach((item) => {
      const referencia = doc(db, "unit_assignments", item.id);
      if (item.remover) lote.delete(referencia);
      else lote.set(referencia, { uid, unidade: item.unidade, anoLetivo, atualizadoEm: serverTimestamp() });
    });
    await lote.commit();
  }
}

export async function removerIndiceAtribuicoes(uid) {
  if (!uid) return;
  const existentes = await getDocs(query(collection(db, "unit_assignments"), where("uid", "==", uid)));
  for (let inicio = 0; inicio < existentes.docs.length; inicio += 400) {
    const lote = writeBatch(db);
    existentes.docs.slice(inicio, inicio + 400).forEach((item) => lote.delete(item.ref));
    await lote.commit();
  }
}
