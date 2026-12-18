import {
  firestoreListCollection,
  getFirebaseAdminConfig,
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
    const [unidades, segmentos, turmas] = await Promise.all([
      firestoreListCollection(config, "unidades_db"),
      firestoreListCollection(config, "segmentos_db"),
      firestoreListCollection(config, "turmas_escolares"),
    ]);
    return enviar(res, 200, {
      success: true,
      unidades: unidades
        .map((item) => String(item.data?.nome || "").trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, "pt-BR")),
      segmentos: segmentos
        .map((item) => ({ id: item.id, ...item.data }))
        .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR")),
      turmas: turmas.map((item) => ({ id: item.id, ...item.data })),
    });
  } catch (error) {
    console.error("Erro ao carregar opções públicas:", error);
    return enviar(res, 500, {
      success: false,
      message: "Não foi possível carregar as opções de cadastro.",
    });
  }
}
