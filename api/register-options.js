import {
  firestoreListCollection,
  getFirebaseAdminConfig,
  runFirestoreTransaction,
} from "../server/firebaseAdminRest.js";

function enviar(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(status).json(body);
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return enviar(res, 405, { success: false, message: "Método não permitido." });
  }

  const config = getFirebaseAdminConfig(process.env);
  if (!config) {
    return enviar(res, 503, {
      success: false,
      message: "Serviço de opções de cadastro não configurado.",
    });
  }

  try {
    const anoLetivo = String(req.query?.anoLetivo || new Date().getFullYear()).trim();
    const anoAtual = String(req.query?.anoAtual || new Date().getFullYear()).trim();
    const filtrarAno = (lista) => {
      const doAno = lista.filter((item) => String(item.data?.anoLetivo || "").trim() === anoLetivo);
      if (doAno.length) return doAno;
      return anoLetivo === anoAtual
        ? lista.filter((item) => !String(item.data?.anoLetivo || "").trim())
        : [];
    };
    let [unidades, segmentos, turmas, materias] = await Promise.all([
      firestoreListCollection(config, "unidades_db"),
      firestoreListCollection(config, "segmentos_db"),
      firestoreListCollection(config, "turmas_escolares"),
      firestoreListCollection(config, "materias_db"),
    ]);
    const garantirAno = async (colecao, lista) => {
      const anoAnterior = String(Number(anoLetivo) - 1);
      const doAno = lista.filter((item) => String(item.data?.anoLetivo || "").trim() === anoLetivo);
      const idsDoAno = new Set(doAno.map((item) => item.id));
      const fonte = lista.filter((item) =>
        item.id !== "__catalog__"
        && String(item.data?.anoLetivo || "").trim() === anoAnterior
      );
      const origem = fonte.length
        ? fonte
        : anoLetivo === anoAtual
          ? lista.filter((item) =>
            item.id !== "__catalog__"
            && !String(item.data?.anoLetivo || "").trim()
          )
          : [];
      const faltantes = origem.filter((item) => {
        const base = String(item.id).replace(/__\d{4}$/, "");
        return !idsDoAno.has(`${base}__${anoLetivo}`);
      });
      if (!faltantes.length) return;
      await runFirestoreTransaction(config, async (tx) => {
        faltantes.forEach((item) => {
          const base = String(item.id).replace(/__\d{4}$/, "");
          const dados = { ...item.data, anoLetivo };
          delete dados.criadoEm;
          delete dados.atualizadoEm;
          tx.set(colecao, `${base}__${anoLetivo}`, dados);
        });
      });
    };
    await Promise.all([
      garantirAno("unidades_db", unidades),
      garantirAno("segmentos_db", segmentos),
      garantirAno("materias_db", materias),
    ]);
    [unidades, segmentos, turmas, materias] = await Promise.all([
      firestoreListCollection(config, "unidades_db"),
      firestoreListCollection(config, "segmentos_db"),
      firestoreListCollection(config, "turmas_escolares"),
      firestoreListCollection(config, "materias_db"),
    ]);
    const unidadesDoAno = filtrarAno(unidades);
    const segmentosDoAno = filtrarAno(segmentos);
    const turmasDoAno = filtrarAno(turmas);
    const materiasDoAno = filtrarAno(materias)
      .filter((item) => item.id !== "__catalog__");
    return enviar(res, 200, {
      success: true,
      unidades: unidadesDoAno
        .map((item) => String(item.data?.nome || "").trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, "pt-BR")),
      segmentos: segmentosDoAno
        .map((item) => ({ id: item.id, ...item.data }))
        .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR")),
      turmas: turmasDoAno
        .map((item) => ({ id: item.id, ...item.data })),
      materias: materiasDoAno
        .map((item) => ({
          key: item.data?.key || item.id,
          nome: item.data?.nome || "",
          ativa: item.data?.ativa !== false,
          anoLetivo: item.data?.anoLetivo,
        }))
        .filter((item) => item.nome && item.ativa)
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
      materiasCatalogoInicializado: materias.some((item) => item.id === "__catalog__"),
    });
  } catch (error) {
    console.error("Erro ao carregar opções públicas:", error);
    return enviar(res, 500, {
      success: false,
      message: "Não foi possível carregar as opções de cadastro.",
    });
  }
}
