import { useMemo } from "react";
import { useAuth } from "../../../hooks/useAuth";
import { useReports } from "../../../hooks/useReports";
import { useUnidades } from "../../../hooks/useUnidades";
import { useSegmentos } from "../../../hooks/useSegmentos";
import { obterTurmasAtivas } from "../../../utils/turmasAtivas";

export function useChatContext() {
  const { user } = useAuth();
  const { professores, checks } = useReports();
  const { unidadesDb } = useUnidades();
  const { segmentos } = useSegmentos();

  // Se você já tem hook de calendário, troque essa linha depois
  const calendario = useMemo(() => [], []);

  const turmasAtivas = useMemo(() => obterTurmasAtivas(user), [user]);
  const cargos = [
    ...(Array.isArray(user?.cargos) ? user.cargos : []),
    user?.cargo,
  ].filter(Boolean).map((cargo) => String(cargo).toLowerCase());
  const superior = cargos.some((cargo) => ["admin", "administrador", "nucleo", "regional", "diretor", "direcao", "coordenador"].includes(cargo));
  const professorOnly = cargos.includes("professor") && !superior;
  const emailUsuario = String(user?.email || "").trim().toLowerCase();
  const professoresVisiveis = professorOnly
    ? professores.filter((professor) => String(professor.email || "").trim().toLowerCase() === emailUsuario)
    : professores;
  const checksVisiveis = professorOnly
    ? checks.filter((check) => String(check.professorEmail || "").trim().toLowerCase() === emailUsuario)
    : checks;

  return {
    professores: professoresVisiveis || [],
    checks: checksVisiveis || [],
    unidades: unidadesDb || [],
    segmentos: segmentos || [],
    calendario,
    turmasAtivas,
    user,
  };
}