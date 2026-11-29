import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../services/firebase";
import { obterTurmasAtivas } from "../utils/turmasAtivas";
import { segmentoCorrespondeATurma } from "../utils/turmas";

const chave = (valor) => String(valor || "").trim().toLocaleLowerCase("pt-BR");

export function useTurmasDoProfessor(user) {
  const [turmasBanco, setTurmasBanco] = useState([]);

  useEffect(() => onSnapshot(collection(db, "turmas_escolares"), (snapshot) => {
    setTurmasBanco(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
  }, (error) => console.error("Erro ao carregar séries das turmas do professor:", error)), []);

  return useMemo(() => {
    const turmasAtivas = obterTurmasAtivas(user);
    const seriesPerfil = Array.isArray(user?.series)
      ? user.series.map((item) => String(item).trim()).filter(Boolean)
      : String(user?.series || "").split(",").map((item) => item.trim()).filter(Boolean);
    return Object.fromEntries(Object.entries(turmasAtivas).map(([unidade, nomes]) => [
      unidade,
      nomes.map((nome) => {
        const registro = turmasBanco.find((item) => chave(item.unidade) === chave(unidade) && chave(item.turma) === chave(nome));
        const seriePerfil = seriesPerfil.find((serie) => segmentoCorrespondeATurma(serie, nome));
        return { nome, serie: registro?.serie || seriePerfil || "", id: registro?.id || "", unidade };
      }),
    ]));
  }, [user, turmasBanco]);
}

export function segmentosIguais(a, b) {
  return chave(a).replace(/\s+/g, " ") === chave(b).replace(/\s+/g, " ");
}
