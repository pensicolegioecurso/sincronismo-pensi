import { collection, deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { getMessaging, getToken, isSupported } from "firebase/messaging";
import { db } from "./firebase";

const DEVICE_ID_STORAGE_KEY = "sincronismo-push-device-id";

function obterIdDispositivo(uid) {
  const chave = `${DEVICE_ID_STORAGE_KEY}:${uid}`;
  let id = localStorage.getItem(chave);
  if (!id) {
    id = doc(collection(db, "users", uid, "notificationDevices")).id;
    localStorage.setItem(chave, id);
  }
  return id;
}

export async function obterEstadoNotificacoesPush(uid) {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) {
    return { supported: false, permission: "unsupported", enabled: false };
  }

  if (!(await isSupported())) {
    return { supported: false, permission: "unsupported", enabled: false };
  }

  const deviceId = obterIdDispositivo(uid);
  const deviceRef = doc(db, "users", uid, "notificationDevices", deviceId);
  const device = await getDoc(deviceRef);
  if (device.exists() && device.data().pwaInstalled !== true) {
    await updateDoc(deviceRef, {
      pwaInstalled: true,
      updatedAt: serverTimestamp(),
    });
  }

  return {
    supported: true,
    permission: Notification.permission,
    enabled: device.exists(),
  };
}

export async function ativarNotificacoesPush(uid) {
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !(await isSupported())) {
    throw new Error("Este navegador não oferece suporte a notificações push.");
  }

  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
  if (!vapidKey) {
    throw new Error("A chave VAPID do Firebase não está configurada.");
  }

  const permission = Notification.permission === "granted"
    ? "granted"
    : Notification.permission === "denied"
      ? "denied"
      : await Notification.requestPermission();
  if (permission !== "granted") {
    return { supported: true, permission, enabled: false };
  }

  const registration = await navigator.serviceWorker.ready;
  const token = await getToken(getMessaging(), {
    vapidKey,
    serviceWorkerRegistration: registration,
  });
  if (!token) {
    throw new Error("Não foi possível registrar este dispositivo para notificações.");
  }

  const deviceId = obterIdDispositivo(uid);
  await setDoc(doc(db, "users", uid, "notificationDevices", deviceId), {
    token,
    userAgent: navigator.userAgent.slice(0, 500),
    pwaInstalled: true,
    updatedAt: serverTimestamp(),
  });

  return { supported: true, permission, enabled: true };
}

export async function desativarNotificacoesPush(uid) {
  const deviceId = obterIdDispositivo(uid);
  await deleteDoc(doc(db, "users", uid, "notificationDevices", deviceId));
  return { supported: true, permission: Notification.permission, enabled: false };
}

export async function limparNotificacoesPushDeMensagens() {
  if (!("serviceWorker" in navigator)) return;

  const registration = await navigator.serviceWorker.ready;
  const notifications = await registration.getNotifications();
  notifications
    .filter((notification) => notification.data?.type === "direct_message")
    .forEach((notification) => notification.close());
}
