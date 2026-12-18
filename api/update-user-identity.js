import {
  firebaseUpdateAuthEmail,
  firestoreFindCpfByUid,
  firestoreGetDocument,
  getFirebaseAdminConfig,
  runFirestoreTransaction,
  verifyFirebaseIdToken,
} from "../server/firebaseAdminRest.js";

function enviar(res, status, body) {
  return res.status(status).json(body);
}

function normalizarCargos(perfil) {
  return [
    ...(Array.isArray(perfil?.cargos) ? perfil.cargos : []),
    perfil?.cargo,
  ].filter(Boolean).map((cargo) => String(cargo).toLowerCase());
}

function normalizarTexto(valor) {
  return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizarLista(valor) {
  if (Array.isArray(valor)) return valor.map((item) => String(item).trim()).filter(Boolean);
  return String(valor || "").split(",").map((item) => item.trim()).filter(Boolean);
}

function normalizarCPF(valor) {
  return String(valor || "").replace(/\D/g, "");
}

function validarCPF(valor) {
  const cpf = normalizarCPF(valor);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let soma = 0;
  for (let i = 0; i < 9; i++) soma += Number(cpf[i]) * (10 - i);
  let digito = (soma * 10) % 11;
  if (digito === 10) digito = 0;
  if (digito !== Number(cpf[9])) return false;
  soma = 0;
  for (let i = 0; i < 10; i++) soma += Number(cpf[i]) * (11 - i);
  digito = (soma * 10) % 11;
  if (digito === 10) digito = 0;
  return digito === Number(cpf[10]);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return enviar(res, 405, { success: false, message: "Método não permitido." });
  }

  const config = getFirebaseAdminConfig(process.env);
  if (!config) {
    return enviar(res, 503, { success: false, message: "Serviço de identidade não configurado." });
  }

  try {
    const authorization = String(req.headers.authorization || "");
    const idToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    const autenticado = await verifyFirebaseIdToken(idToken, config.projectId);
    const [managerSnap, targetSnap] = await Promise.all([
      firestoreGetDocument(config, "users", autenticado.uid),
      firestoreGetDocument(config, "users", String(req.body?.uid || "")),
    ]);
    if (!managerSnap.exists || !targetSnap.exists) {
      return enviar(res, 404, { success: false, message: "Usuário não encontrado." });
    }

    const manager = managerSnap.data;
    const target = targetSnap.data;
    const cargosManager = normalizarCargos(manager);
    const cargosTarget = normalizarCargos(target);
    const adminOuNucleo = cargosManager.some((cargo) => ["admin", "administrador", "nucleo"].includes(cargo));
    const direcao = cargosManager.some((cargo) => ["diretor", "direcao", "coordenador"].includes(cargo));
    const unidadesManager = normalizarLista(manager.unidade);
    const unidadesTarget = normalizarLista(target.unidade);
    const podeEditar = adminOuNucleo || (
      direcao &&
      cargosTarget.includes("professor") &&
      unidadesTarget.some((unidade) =>
        unidadesManager.some((item) => normalizarTexto(item) === normalizarTexto(unidade))
      )
    );
    if (!podeEditar) {
      return enviar(res, 403, { success: false, message: "Sem permissão para editar este usuário." });
    }

    if (req.body?.action === "get") {
      const cpfAtual = normalizarCPF(target.cpf);
      const cpfEncontrado = cpfAtual ? null : await firestoreFindCpfByUid(config, String(req.body.uid));
      return enviar(res, 200, {
        success: true,
        identidade: {
          nome: target.nome || "",
          username: target.username || "",
          email: target.email || "",
          cpf: cpfAtual || cpfEncontrado?.cpf || "",
        },
      });
    }

    const nome = req.body?.nome === undefined ? undefined : String(req.body.nome).trim();
    const username = req.body?.username === undefined
      ? undefined
      : String(req.body.username).trim().replace(/^@+/, "").toLowerCase();
    const email = req.body?.email === undefined
      ? undefined
      : String(req.body.email).trim().toLowerCase();
    const cpf = req.body?.cpf === undefined ? undefined : normalizarCPF(req.body.cpf);
    if (nome !== undefined && !nome) return enviar(res, 400, { success: false, message: "Informe o nome." });
    if (username !== undefined && (!/^[a-z0-9][a-z0-9._]{2,19}$/.test(username) || /[._]{2}|[._]$/.test(username))) {
      return enviar(res, 400, { success: false, message: "Username inválido." });
    }
    if (email !== undefined && !/^[^\s@]+@pensi\.com\.br$/i.test(email)) {
      return enviar(res, 400, { success: false, message: "Use um e-mail institucional @pensi.com.br." });
    }
    if (cpf !== undefined && !validarCPF(cpf)) {
      return enviar(res, 400, { success: false, message: "Informe um CPF válido." });
    }

    if (email !== undefined && email !== String(target.email || "").trim().toLowerCase()) {
      await firebaseUpdateAuthEmail(config, String(req.body.uid), email);
    }
    await runFirestoreTransaction(config, async (transaction) => {
      const dadosAtualizados = { atualizadoEm: { __timestampMs: Date.now() } };
      if (nome !== undefined) dadosAtualizados.nome = nome;
      if (username !== undefined) dadosAtualizados.username = username;
      if (email !== undefined) dadosAtualizados.email = email;
      if (cpf !== undefined) {
        const cpfAtual = normalizarCPF(target.cpf);
        const [novoCpfSnap, antigoCpfSnap] = await Promise.all([
          transaction.get("cpfs", cpf),
          cpfAtual && cpfAtual !== cpf ? transaction.get("cpfs", cpfAtual) : Promise.resolve(null),
        ]);
        if (novoCpfSnap.exists && novoCpfSnap.data?.uid && novoCpfSnap.data.uid !== String(req.body.uid)) {
          throw new Error("Este CPF já pertence a outro usuário.");
        }
        dadosAtualizados.cpf = cpf;
        dadosAtualizados.cpfVinculado = true;
        transaction.set("cpfs", cpf, {
          cpf,
          uid: String(req.body.uid),
          origem: "alterado-admin",
          criadoEm: novoCpfSnap.exists ? novoCpfSnap.data?.criadoEm || { __timestampMs: Date.now() } : { __timestampMs: Date.now() },
          atualizadoEm: { __timestampMs: Date.now() },
        });
        if (antigoCpfSnap?.exists && antigoCpfSnap.data?.uid === String(req.body.uid)) {
          transaction.update("cpfs", cpfAtual, {
            uid: "",
            origem: "cpf-removido-admin",
            atualizadoEm: { __timestampMs: Date.now() },
          });
        }
      }
      transaction.update("users", String(req.body.uid), dadosAtualizados);
    });
    return enviar(res, 200, { success: true });
  } catch (error) {
    console.error("Erro ao atualizar identidade:", error);
    return enviar(res, 500, {
      success: false,
      message: error?.message || "Não foi possível atualizar o usuário.",
    });
  }
}
