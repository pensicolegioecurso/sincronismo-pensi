import { useState, useCallback, useEffect, useMemo } from "react";
import { getRelatorio } from "../services/api";
import { normalizarProfessor, normalizarCheck, nomeDisciplina, formatarDataHora } from "../utils/formatters";
import { DISCIPLINAS_POR_ANO } from "../utils/disciplinas";
import { useMaterias } from "./useMaterias";
import { useAuth } from "./useAuth";
import { getCachedData, saveCachedData } from "../services/cache/cacheService";

export function useReports() {
  const { materias } = useMaterias();
  const { user } = useAuth();
  const [professores, setProfessores] = useState([]);
  const [checks, setChecks] = useState([]);
  const [carregado, setCarregado] = useState(false);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState(null);

  const cacheKey = useMemo(() => `relatorios:${JSON.stringify({ cargos: [...(user?.cargos || [user?.cargo]).filter(Boolean)].sort(), unidades: [user?.unidade, ...(user?.unidadesComando || [])].filter(Boolean).sort() })}`, [user?.cargos, user?.cargo, user?.unidade, user?.unidadesComando]);

  const carregar = useCallback(async (forcar = true) => {
    setLoading(!carregado); setErro(null);
    try {
      const data = await getRelatorio();
      if (!data || !Array.isArray(data.professores) || !Array.isArray(data.checks)) {
        throw new Error("Resposta inválida do servidor");
      }
      const professoresNormalizados = data.professores.map(normalizarProfessor).filter((p) => p.email);
      const checksNormalizados = data.checks.map(normalizarCheck).filter((c) => c.professorEmail);
      setProfessores(professoresNormalizados);
      setChecks(checksNormalizados);
      setCarregado(true);
      if (user?.uid) await saveCachedData(user.uid, cacheKey, { professores: professoresNormalizados, checks: checksNormalizados });
    } catch (e) {
      setErro(e.message || "Erro ao carregar relatório.");
    } finally { setLoading(false); }
  }, [user?.uid, cacheKey, carregado]);

  useEffect(() => {
    let active = true;
    if (!user?.uid) { setProfessores([]); setChecks([]); setCarregado(false); return () => { active = false; }; }
    setCarregado(false);
    getCachedData(user.uid, cacheKey).then((record) => {
      if (!active) return;
      if (record?.data) {
        setProfessores(record.data.professores || []);
        setChecks(record.data.checks || []);
        setCarregado(true);
      } else carregar(false);
    }).catch(() => { if (active) carregar(false); });
    return () => { active = false; };
  }, [user?.uid, cacheKey]);

  return { professores, checks, carregado, loading, erro, carregar, nomeDisciplina: (k) => materias.find((item) => item.key === k)?.nome || nomeDisciplina(k, DISCIPLINAS_POR_ANO) || k, formatarDataHora };
}
