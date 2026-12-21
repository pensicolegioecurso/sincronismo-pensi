import { useEffect, useRef, useState } from "react";
import { Bell, CheckCheck, Loader2, Smartphone, Trash2 } from "lucide-react";
import { collection, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "../../services/firebase";
import { confirmarAcao } from "../ConfirmSheetProvider";
import { ativarNotificacoesPush, desativarNotificacoesPush, obterEstadoNotificacoesPush } from "../../services/pushNotifications";

function dataNotificacao(timestamp) {
  const data = timestamp?.toDate?.() || (timestamp ? new Date(timestamp) : null);
  return data && !Number.isNaN(data.getTime())
    ? data.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
    : "";
}

function estaNoModoPwa() {
  return window.matchMedia("(display-mode: standalone)").matches
    || window.navigator.standalone === true;
}

export default function NotificationsBell({ user, open, onClose, onOpenNotification, onUnreadCountChange }) {
  const pwaMode = estaNoModoPwa();
  const [estadoNotificacoes, setEstadoNotificacoes] = useState({ uid: null, items: [] });
  const [erro, setErro] = useState("");
  const [notificacaoEmAtualizacao, setNotificacaoEmAtualizacao] = useState("");
  const [limpandoTodas, setLimpandoTodas] = useState(false);
  const [pushStatus, setPushStatus] = useState({ supported: false, permission: "loading", enabled: false });
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState("");
  const processandoRef = useRef(false);

  useEffect(() => {
    if (!user?.uid || !pwaMode) return undefined;
    let ativo = true;
    obterEstadoNotificacoesPush(user.uid).then((status) => {
      if (ativo) setPushStatus(status);
    }).catch((error) => {
      console.error("Erro ao consultar notificações push:", error);
      if (ativo) {
        setPushStatus({ supported: true, permission: "default", enabled: false });
        setPushError("Não foi possível consultar a configuração de notificações.");
      }
    });
    return () => { ativo = false; };
  }, [user?.uid, pwaMode]);

  useEffect(() => {
    if (!user?.uid) return undefined;

    return onSnapshot(
      query(collection(db, "users", user.uid, "notifications"), orderBy("createdAt", "desc"), limit(30)),
      (snapshot) => {
        setEstadoNotificacoes({ uid: user.uid, items: snapshot.docs.map((item) => ({ id: item.id, ...item.data() })) });
        setErro("");
      },
      (error) => {
        console.error("Erro ao carregar notificações:", error);
        setErro("Não foi possível carregar as notificações.");
      }
    );
  }, [user?.uid]);

  const notificacoes = estadoNotificacoes.uid === user?.uid ? estadoNotificacoes.items : [];
  const naoLidas = notificacoes.filter((item) => !item.readAt).length;

  useEffect(() => {
    onUnreadCountChange?.(naoLidas);
  }, [naoLidas, onUnreadCountChange]);

  const abrirNotificacao = async (item) => {
    if (processandoRef.current) return;
    processandoRef.current = true;
    setNotificacaoEmAtualizacao(item.id);
    setErro("");
    try {
      if (!item.readAt) {
        await updateDoc(doc(db, "users", user.uid, "notifications", item.id), {
          readAt: serverTimestamp(),
        });
      }
      onClose?.();
      onOpenNotification?.(item);
    } catch (error) {
      console.error("Erro ao marcar notificação como lida:", error);
      setErro("Não foi possível atualizar a notificação.");
    } finally {
      processandoRef.current = false;
      setNotificacaoEmAtualizacao("");
    }
  };

  const limparNotificacoes = async () => {
    if (limpandoTodas) return;
    const confirmado = await confirmarAcao({
      title: "Limpar notificações?",
      message: "Todas as notificações serão removidas. Esta ação não pode ser desfeita.",
      danger: true,
      confirmLabel: "Limpar todas",
    });
    if (!confirmado) return;

    setLimpandoTodas(true);
    setErro("");
    try {
      const snapshot = await getDocs(collection(db, "users", user.uid, "notifications"));
      for (let inicio = 0; inicio < snapshot.docs.length; inicio += 450) {
        const batch = writeBatch(db);
        snapshot.docs.slice(inicio, inicio + 450).forEach((item) => batch.delete(item.ref));
        await batch.commit();
      }
    } catch (error) {
      console.error("Erro ao limpar notificações:", error);
      setErro("Não foi possível limpar todas as notificações.");
    } finally {
      setLimpandoTodas(false);
    }
  };

  const alternarNotificacoesPush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    setPushError("");
    try {
      const status = pushStatus.enabled
        ? await desativarNotificacoesPush(user.uid)
        : await ativarNotificacoesPush(user.uid);
      setPushStatus(status);
    } catch (error) {
      console.error("Erro ao configurar notificações push:", error);
      setPushError(error.message || "Não foi possível configurar as notificações.");
    } finally {
      setPushBusy(false);
    }
  };

  if (!user?.uid || !open) return null;

  return (
    <section aria-label="Notificações" className="flex min-h-[740px] w-full flex-col p-5">
      <header className="flex shrink-0 items-center gap-3 pb-6">
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl font-bold tracking-tight text-gray-900">Notificações</h2>
          <p className="mt-1 text-sm text-gray-500">{naoLidas} não lidas</p>
        </div>
        {notificacoes.length > 0 && (
          <button
            type="button"
            onClick={limparNotificacoes}
            disabled={limpandoTodas || Boolean(notificacaoEmAtualizacao)}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2 size={15} />
            {limpandoTodas ? "Limpando..." : "Limpar todas"}
          </button>
        )}
      </header>
      {pwaMode && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-3">
          <div className="flex items-start gap-3">
            <Smartphone size={18} className="mt-0.5 shrink-0 text-gray-500" />
            <div>
              <p className="text-sm font-semibold text-gray-900">Notificações no celular</p>
              <p className="mt-0.5 text-xs text-gray-500">
                {!pushStatus.supported
                  ? "Este navegador não oferece suporte a notificações push."
                  : pushStatus.permission === "denied"
                    ? "Permissão bloqueada. Altere as permissões do navegador para ativar."
                    : pushStatus.enabled
                      ? "Este dispositivo está configurado para receber notificações."
                      : "Ative para receber avisos mesmo com o app fechado."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={alternarNotificacoesPush}
            disabled={!pushStatus.supported || pushStatus.permission === "denied" || pushStatus.permission === "loading" || pushBusy}
            className="inline-flex min-h-9 items-center gap-2 rounded-xl bg-gray-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pushBusy && <Loader2 size={14} className="animate-spin" />}
            {pushBusy ? "Aguarde..." : pushStatus.enabled ? "Desativar" : "Ativar"}
          </button>
        </div>
      )}
      {pushError && <p role="alert" className="mb-3 text-xs font-semibold text-rose-700">{pushError}</p>}
      {erro && <p role="alert" className="shrink-0 px-5 py-3 text-xs font-semibold text-rose-700">{erro}</p>}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {notificacoes.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-gray-500">Você ainda não tem notificações.</p>
        ) : notificacoes.map((item) => (
          <button
            type="button"
            key={item.id}
            onClick={() => abrirNotificacao(item)}
            disabled={Boolean(notificacaoEmAtualizacao) || limpandoTodas}
            className={`flex w-full items-start gap-3 border-b border-gray-50 px-5 py-4 text-left transition hover:bg-gray-50 disabled:opacity-60 ${item.readAt ? "" : "bg-amber-50/60"}`}
          >
            <span className={`mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${item.readAt ? "bg-gray-100 text-gray-500" : "bg-pensi-yellow text-gray-900"}`}>
              {item.readAt ? <Bell size={16} /> : <CheckCheck size={16} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-gray-900">{item.title || "Nova atividade"}</span>
              <span className="mt-1 block text-sm leading-relaxed text-gray-600">{item.message || item.actorName || "Há uma atualização na sua conta."}</span>
              <span className="mt-1.5 block text-[11px] text-gray-400">{dataNotificacao(item.createdAt)}</span>
            </span>
            {!item.readAt && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-rose-500" />}
          </button>
        ))}
      </div>
    </section>
  );
}
