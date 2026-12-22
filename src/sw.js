import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL("/index.html"), {
  denylist: [/^\/api\//, /^\/__\/auth\//],
}));

async function conversaDiretaEstaAberta(chatId) {
  if (!chatId) return false;
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const clientsVisiveis = clients.filter((client) => client.focused && client.visibilityState === "visible");
  const conversasAtivas = await Promise.all(clientsVisiveis.map((client) => new Promise((resolve) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => {
      channel.port1.close();
      resolve(null);
    }, 500);
    channel.port1.onmessage = (event) => {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(event.data?.chatId || null);
    };
    try {
      client.postMessage({ type: "QUERY_ACTIVE_DIRECT_CHAT" }, [channel.port2]);
    } catch {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(null);
    }
  })));
  return conversasAtivas.includes(chatId);
}

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    const payload = event.data ? event.data.json() : {};
    const data = payload.data || payload;
    if (data.type === "direct_message" && await conversaDiretaEstaAberta(data.chatId)) return;

    const title = data.title || "Sincronismo";
    await self.registration.showNotification(title, {
      body: data.body || "Você recebeu uma nova notificação.",
      icon: "/pwa-icon-192.png",
      badge: "/pwa-icon-192.png",
      tag: data.type === "direct_message" && data.chatId ? `direct-message-${data.chatId}` : undefined,
      data: {
        url: data.url || "/login",
        type: data.type,
        chatId: data.chatId,
        messageId: data.messageId,
      },
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = new URL(event.notification.data?.url || "/login", self.location.origin).href;

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const appWindow = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (appWindow) {
      await appWindow.navigate(targetUrl);
      await appWindow.focus();
      return;
    }
    await self.clients.openWindow(targetUrl);
  })());
});
