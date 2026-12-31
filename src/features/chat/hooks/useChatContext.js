import { useMemo } from "react";
import { useAuth } from "../../../hooks/useAuth";
import { useChecksDoProfessor } from "../../../hooks/useChecksDoProfessor";

export function useChatContext() {
  const { user } = useAuth();
  const cargos = [
    ...(Array.isArray(user?.cargos) ? user.cargos : []),
    user?.cargo,
  ].filter(Boolean).map((cargo) => String(cargo).toLowerCase());
  const professorOnly = cargos.includes("professor");
  const { checksDocumentos } = useChecksDoProfessor(
    user?.uid,
    null,
    professorOnly
  );
  const checks = useMemo(
    () => (professorOnly ? checksDocumentos : []),
    [professorOnly, checksDocumentos]
  );
  const professores = useMemo(
    () => (professorOnly && user?.email
      ? [{ nome: user.nome || user.email, email: user.email }]
      : []),
    [professorOnly, user?.email, user?.nome]
  );

  return {
    professores,
    checks,
    unidades: [],
    segmentos: [],
    calendario: [],
    professorOnly,
    user,
  };
}
