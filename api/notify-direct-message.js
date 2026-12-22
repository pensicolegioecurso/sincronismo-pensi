import {
  firestoreGetDocument,
  firestoreListSubcollection,
  getFirebaseAdminAccessToken,
  getFirebaseAdminConfig,
  runFirestoreTransaction,
  verifyFirebaseIdToken,
} from "../server/firebaseAdminRest.js";

const PUSH_CLAIM_TTL_MS = 60_000;

function enviar(res, status, body) {
  return res.status(status).json(body);
}

function idFirestoreValido(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 256 && !value.includes("/");
}

async function finalizarClaim(config, notificationsPath, notificationId, claimAt, sent) {
  return runFirestoreTransaction(config, async (transaction) => {
    const notification = await transaction.get(notificationsPath, notificationId);
    if (!notification.exists || notification.data.pushClaimedAt !== claimAt) return false;

    transaction.update(notificationsPath, notificationId, {
      pushClaimedAt: null,
      ...(sent ? { pushSentAt: Date.now() } : {}),
    });
    return true;
  });
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return enviar(res, 405, { success: false, message: "Método não permitido." });
  }

  const config = getFirebaseAdminConfig(process.env);
  if (!config) {
    return enviar(res, 503, { success: false, message: "Notificações push não estão configuradas no servidor." });
  }

  try {
    const authorization = String(req.headers.authorization || "");
    const idToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    let autenticado;
    try {
      autenticado = await verifyFirebaseIdToken(idToken, config.projectId);
    } catch (error) {
      console.warn("Unauthorized direct message push request:", error?.message || error);
      return enviar(res, 401, { success: false, message: "Sessão inválida ou expirada." });
    }

    const chatId = req.body?.chatId;
    const messageId = req.body?.messageId;
    if (
      !idFirestoreValido(chatId)
      || !idFirestoreValido(messageId)
    ) {
      return enviar(res, 400, { success: false, message: "Mensagem ou conversa inválida." });
    }

    const chatSnapshot = await firestoreGetDocument(config, "direct_chats", chatId);
    if (!chatSnapshot.exists) {
      return enviar(res, 404, { success: false, message: "Conversa não encontrada." });
    }
    const participants = chatSnapshot.data.participants;
    if (
      !Array.isArray(participants)
      || participants.length !== 2
      || !participants.includes(autenticado.uid)
    ) {
      return enviar(res, 400, { success: false, message: "Conversa inválida." });
    }
    const recipientUid = participants.find((participantUid) => participantUid !== autenticado.uid);
    if (!idFirestoreValido(recipientUid)) {
      return enviar(res, 400, { success: false, message: "Destinatário da conversa inválido." });
    }

    const notificationsPath = `users/${recipientUid}/notifications`;
    const notificationSnapshot = await firestoreGetDocument(config, notificationsPath, messageId);
    const notification = notificationSnapshot.data;
    if (!notificationSnapshot.exists) {
      return enviar(res, 404, { success: false, message: "Notificação da mensagem não encontrada." });
    }
    if (
      notification.type !== "direct_message"
      || notification.actorUid !== autenticado.uid
      || notification.sourceId !== chatId
      || notification.sourceItemId !== messageId
    ) {
      return enviar(res, 403, { success: false, message: "Sem permissão para enviar esta notificação." });
    }

    const devices = await firestoreListSubcollection(config, `users/${recipientUid}`, "notificationDevices");
    const tokens = [...new Set(devices
      .filter((device) => device.data.pwaInstalled === true)
      .map((device) => device.data.token)
      .filter((token) => typeof token === "string" && token.length > 0))];
    if (tokens.length === 0) {
      return enviar(res, 200, { success: true, delivered: false });
    }

    const claimAt = Date.now();
    const claimed = await runFirestoreTransaction(config, async (transaction) => {
      const currentNotification = await transaction.get(notificationsPath, messageId);
      if (!currentNotification.exists || currentNotification.data.pushSentAt) return false;
      if (Number(currentNotification.data.pushClaimedAt || 0) > claimAt - PUSH_CLAIM_TTL_MS) return false;

      transaction.update(notificationsPath, messageId, { pushClaimedAt: claimAt });
      return true;
    });
    if (!claimed) {
      return enviar(res, 200, { success: true, delivered: false, duplicate: true });
    }

    let claimAcquired = true;
    try {
      const accessToken = await getFirebaseAdminAccessToken(config);
      const url = `https://fcm.googleapis.com/v1/projects/${config.projectId}/messages:send`;
      const title = "Nova mensagem";
      const body = `Você recebeu uma nova mensagem de ${String(notification.actorName || "Alguém").slice(0, 100)}.`;
      const results = await Promise.all(tokens.map(async (token) => {
        try {
          const response = await fetch(url, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              message: {
                token,
                data: {
                  title,
                  body,
                  url: "/login",
                  type: "direct_message",
                  chatId,
                  messageId,
                },
                webpush: { headers: { Urgency: "high", TTL: "60" } },
              },
            }),
          });
          return { ok: response.ok, status: response.status };
        } catch (error) {
          console.error("FCM direct message request failed:", error?.message || error);
          return { ok: false, status: 0 };
        }
      }));

      const delivered = results.some((result) => result.ok);
      if (!delivered) {
        console.error("FCM could not deliver direct message push:", results.map((result) => result.status));
        await finalizarClaim(config, notificationsPath, messageId, claimAt, false);
        claimAcquired = false;
        return enviar(res, 502, { success: false, message: "Não foi possível enviar a notificação push." });
      }

      await finalizarClaim(config, notificationsPath, messageId, claimAt, true);
      claimAcquired = false;
      return enviar(res, 200, { success: true, delivered: true });
    } catch (error) {
      if (claimAcquired) {
        await finalizarClaim(config, notificationsPath, messageId, claimAt, false);
      }
      throw error;
    }
  } catch (error) {
    console.error("Erro ao enviar notificação push de mensagem direta:", error?.message || error);
    return enviar(res, 500, { success: false, message: "Não foi possível enviar a notificação push." });
  }
}
