import { useMemo } from "react";
import { obterTurmasAtivas } from "../utils/turmasAtivas";
import { extrairSerieTurma, segmentoCorrespondeATurma } from "../utils/turmas";

const chave = (valor) => String(valor || "").trim().toLocaleLowerCase("pt-BR");

/**
 * Usa as turmas vinculadas ao perfil como fonte da atribuição do professor.
 * Uma ausência na coleção de turmas escolares não remove a turma do perfil.
 */
export function useTurmasDoProfessor(user) {
  return useMemo(() => {
    const turmasAtivas = obterTurmasAtivas(user);
    const seriesPerfil = Array.isArray(user?.series)
      ? user.series.map((item) => String(item).trim()).filter(Boolean)
      : String(user?.series || "").split(",").map((item) => item.trim()).filter(Boolean);

    return Object.fromEntries(Object.entries(turmasAtivas).map(([unidade, nomes]) => [
      unidade,
      nomes.map((nome) => {
        const seriePerfil = seriesPerfil.find((serie) => segmentoCorrespondeATurma(serie, nome));
        return {
          nome,
          serie: seriePerfil || extrairSerieTurma(nome) || nome,
          unidade,
        };
      }),
    ]));
  }, [user]);
}

export function segmentosIguais(a, b) {
  return chave(a).replace(/\s+/g, " ") === chave(b).replace(/\s+/g, " ");
}
