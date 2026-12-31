import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { DISCIPLINAS_POR_ANO } from "../utils/disciplinas";
import { removerSincronismo } from "./sincronismos";
import { obterAnoLetivoAtual, filtrarRegistrosPorAno } from "../utils/anoLetivo";
import { invalidarCachePorPrefixo } from "./cache/cacheService";

export function baseMaterias() {
  const mapa = new Map();
  Object.values(DISCIPLINAS_POR_ANO).forEach((ano) => {
    Object.entries(ano).forEach(([key, materia]) => {
      if (!mapa.has(key)) mapa.set(key, { key, nome: materia.nome });
    });
  });
  return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export async function carregarMaterias(anoLetivo = obterAnoLetivoAtual()) {
  const snapshot = await getDocs(collection(db, "materias_db"));
  const lista = filtrarRegistrosPorAno(
    snapshot.docs.filter((item) => item.id !== "__catalog__"),
    anoLetivo,
    (item) => item.data(),
  )
    .map((item) => ({ id: item.id, key: item.data().key || item.id, ...item.data() }))
    .filter((item) => item.ativa !== false);
  const inicializado = snapshot.docs.some((item) => item.id === "__catalog__");
  return lista.length ? lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) : inicializado ? [] : baseMaterias();
}

export async function cadastrarMateria(nome, anoLetivo = obterAnoLetivoAtual()) {
  const nomeLimpo = String(nome || "").trim().replace(/\s+/g, " ");
  if (!nomeLimpo) throw new Error("Informe o nome da matéria.");
  const key = nomeLimpo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  if (!key) throw new Error("O nome da matéria não gerou uma chave válida.");
  const atual = await getDocs(collection(db, "materias_db"));
  if (filtrarRegistrosPorAno(atual.docs, anoLetivo, (item) => item.data()).some((item) =>
    item.data().key === key ||
    String(item.data().nome).toLocaleLowerCase("pt-BR") === nomeLimpo.toLocaleLowerCase("pt-BR")
  )) {
    throw new Error("Esta matéria já está cadastrada.");
  }
  await setDoc(doc(db, "materias_db", `${key}__${anoLetivo}`), {
    key,
    nome: nomeLimpo,
    ativa: true,
    anoLetivo,
    criadoEm: serverTimestamp(),
  });
  await invalidarCachePorPrefixo("materias_db:", "public");
}

export async function removerMateria(materia, anoLetivo = obterAnoLetivoAtual()) {
  const sincronismos = await getDocs(query(
    collection(db, "sincronismos"),
    where("materia", "==", materia.key),
    where("ano", "==", anoLetivo),
  ));
  for (const sincronismo of sincronismos.docs) await removerSincronismo(sincronismo.id);
  await deleteDoc(doc(db, "materias_db", materia.id || materia.key));
  await invalidarCachePorPrefixo("materias_db:", "public");
}

export async function popularBaseMaterias(anoLetivo = obterAnoLetivoAtual()) {
  const atual = await getDocs(collection(db, "materias_db"));
  if (!atual.empty) return;
  const batch = writeBatch(db);
  baseMaterias().forEach((materia) => {
    batch.set(doc(db, "materias_db", `${materia.key}__${anoLetivo}`), {
      ...materia,
      ativa: true,
      anoLetivo,
    });
  });
  batch.set(doc(db, "materias_db", "__catalog__"), { inicializado: true });
  await batch.commit();
  await invalidarCachePorPrefixo("materias_db:", "public");
}
