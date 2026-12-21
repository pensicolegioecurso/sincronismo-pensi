import { useState, useEffect } from "react";
import {
  X, ChevronLeft, Mail, LogOut, Link2, Unlink, CheckCircle2, AlertCircle, Loader2,
  Lock, Eye, EyeOff, KeyRound, AtSign, Save, CreditCard, Clock3,
} from "lucide-react";
import {
  GoogleAuthProvider, linkWithPopup, unlink,
  EmailAuthProvider, reauthenticateWithCredential, updatePassword,
} from "firebase/auth";
import { auth } from "../services/firebase";
import { useAuth } from "../hooks/useAuth";
import { useBottomSheet } from "../hooks/useBottomSheet";
import { clearAllCache, clearUserCache, getCacheSummary } from "../services/cache/cacheManager";
import TurnstileChallenge from "./auth/TurnstileChallenge";
import { validarTurnstile } from "../services/turnstile";
import { formatarCPF } from "../services/cpfService";
import TeacherAffiliationRequestModal from "./dashboard/TeacherAffiliationRequestModal";
import TeacherAffiliationRequestHistory from "./dashboard/TeacherAffiliationRequestHistory";
import BottomSheetHandle from "./dashboard/BottomSheetHandle";

export default function ProfileModal({
  open,
  onClose,
  inline = false,
  openRequestHistory = false,
  onRequestHistoryClose,
}) {
  const { closing, close: closeSheet } = useBottomSheet(onClose, 280, open && !inline);
  const close = inline ? () => onClose?.() : closeSheet;
  const { user, logout, atualizarUsername } = useAuth();
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");
  const [, setAtualizar] = useState(0); // força re-render após vincular/desvincular

  // --- ESTADO DA TROCA DE SENHA ---
  const [senhaAberta, setSenhaAberta] = useState(false);
  const [senhaAtual, setSenhaAtual] = useState("");
  const [novaSenha, setNovaSenha] = useState("");
  const [confirmarSenha, setConfirmarSenha] = useState("");
  const [mostrarAtual, setMostrarAtual] = useState(false);
  const [mostrarNova, setMostrarNova] = useState(false);
  const [mostrarConf, setMostrarConf] = useState(false);
  const [salvandoSenha, setSalvandoSenha] = useState(false);
  const [erroSenha, setErroSenha] = useState("");
  const [sucessoSenha, setSucessoSenha] = useState("");
  const [usernameDraft, setUsernameDraft] = useState("");
  const [salvandoUsername, setSalvandoUsername] = useState(false);
  const [cacheInfo, setCacheInfo] = useState(null);
  const [confirmarLimpeza, setConfirmarLimpeza] = useState(false);
  const [limpezaCompleta, setLimpezaCompleta] = useState(false);
  const [limpandoCache, setLimpandoCache] = useState(false);
  const [feedbackCache, setFeedbackCache] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [solicitacaoVinculoAberta, setSolicitacaoVinculoAberta] = useState(false);
  const [solicitacaoVinculoMontada, setSolicitacaoVinculoMontada] = useState(false);
  const [acompanharSolicitacoesLocal, setAcompanharSolicitacoesLocal] = useState(false);
  const acompanharSolicitacoesAberta = openRequestHistory || acompanharSolicitacoesLocal;
  const renovarTurnstile = () => { setTurnstileToken(""); setTurnstileResetKey((key) => key + 1); };

  useEffect(() => {
    if (open) setUsernameDraft(user?.username || "");
  }, [open, user?.username]);

  useEffect(() => {
    if (open && user?.uid) getCacheSummary(user.uid).then(setCacheInfo).catch(() => setCacheInfo(null));
  }, [open, user?.uid]);

  const fecharAcompanhamentoSolicitacoes = () => {
    setAcompanharSolicitacoesLocal(false);
    onRequestHistoryClose?.();
  };

  const limparCache = async () => {
    setLimpandoCache(true);
    try {
      if (limpezaCompleta) await clearAllCache();
      else await clearUserCache(user.uid);
      setFeedbackCache(limpezaCompleta ? "Todo o cache deste navegador foi limpo." : "O cache desta conta foi limpo.");
      setCacheInfo({ count: 0, bytes: 0, lastSync: null });
    } catch {
      setFeedbackCache("Não foi possível limpar o cache neste dispositivo.");
    } finally {
      setLimpandoCache(false);
      setConfirmarLimpeza(false);
    }
  };

  if (!open || !user) return null;

  // FONTE CONFIÁVEL: providerData do usuário autenticado
  const providers = auth.currentUser?.providerData?.map((p) => p.providerId) || [];
  const temSenha = providers.includes("password");
  const temGoogle = providers.includes("google.com");
  const cargos = [...(Array.isArray(user.cargos) ? user.cargos : []), user.cargo]
    .filter(Boolean)
    .map((cargo) => String(cargo).toLowerCase());
  const podeSolicitarVinculo = cargos.includes("professor");

  // ---- VINCULAR / DESVINCULAR GOOGLE ----
  const handleVincularGoogle = async () => {
    setErro(""); setSucesso(""); setCarregando(true);
    try {
      await validarTurnstile(turnstileToken);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      await linkWithPopup(auth.currentUser, provider);
      setSucesso("Conta do Google vinculada com sucesso!");
      setAtualizar((n) => n + 1);
    } catch (e) {
      console.error(e);
      if (String(e.code || "").startsWith("turnstile/")) {
        setErro(e.message);
      } else if (e.code === "auth/credential-already-in-use") {
        setErro("Esta conta do Google já está vinculada a outro usuário.");
      } else if (e.code === "auth/email-already-in-use") {
        setErro("Este e-mail já está em uso por outra conta.");
      } else if (e.code === "auth/popup-closed-by-user") {
        setErro("Vinculação cancelada.");
      } else if (e.code === "auth/provider-already-linked") {
        setErro("Conta do Google já está vinculada.");
        setAtualizar((n) => n + 1);
      } else {
        setErro("Erro ao vincular. Tente novamente.");
      }
    } finally {
      renovarTurnstile();
      setCarregando(false);
    }
  };

  const handleDesvincularGoogle = async () => {
    setErro(""); setSucesso(""); setCarregando(true);
    try {
      if (!temSenha) {
        setErro("Você precisa ter uma senha cadastrada antes de desvincular o Google.");
        return;
      }
      await validarTurnstile(turnstileToken);
      await unlink(auth.currentUser, "google.com");
      setSucesso("Conta do Google desvinculada.");
      setAtualizar((n) => n + 1);
    } catch (e) {
      console.error(e);
      setErro(String(e.code || "").startsWith("turnstile/") ? e.message : "Erro ao desvincular. Tente novamente.");
    } finally {
      renovarTurnstile();
      setCarregando(false);
    }
  };

  // ---- TROCAR SENHA ----
  const resetarFormSenha = () => {
    setSenhaAtual(""); setNovaSenha(""); setConfirmarSenha("");
    setErroSenha(""); setSucessoSenha("");
    setMostrarAtual(false); setMostrarNova(false); setMostrarConf(false);
  };

  const validarNovaSenha = (s) => {
    if (s.length < 6) return "A senha deve ter pelo menos 6 caracteres.";
    return null;
  };

  const handleTrocarSenha = async (e) => {
    e.preventDefault();
    setErroSenha(""); setSucessoSenha("");

    // Se já tem senha, precisa confirmar a atual. Se não tem (só Google),
    // vamos apenas definir a primeira senha sem reauth.
    if (temSenha && !senhaAtual) {
      return setErroSenha("Digite sua senha atual.");
    }
    const erroValid = validarNovaSenha(novaSenha);
    if (erroValid) return setErroSenha(erroValid);
    if (novaSenha !== confirmarSenha) {
      return setErroSenha("As senhas não coincidem.");
    }
    if (temSenha && novaSenha === senhaAtual) {
      return setErroSenha("A nova senha precisa ser diferente da atual.");
    }

    setSalvandoSenha(true);
    try {
      await validarTurnstile(turnstileToken);
      // 1) Se já tem senha: reautenticar
      if (temSenha) {
        const credential = EmailAuthProvider.credential(user.email, senhaAtual);
        await reauthenticateWithCredential(auth.currentUser, credential);
      }
      // 2) Atualizar a senha
      await updatePassword(auth.currentUser, novaSenha);

      setSucessoSenha(temSenha ? "Senha alterada com sucesso!" : "Senha criada com sucesso!");
      resetarFormSenha();
      // manter sucesso visível
      setSucessoSenha(temSenha ? "Senha alterada com sucesso!" : "Senha criada com sucesso!");
      setAtualizar((n) => n + 1);
    } catch (e) {
      console.error(e);
      if (String(e.code || "").startsWith("turnstile/")) {
        setErroSenha(e.message);
      } else if (e.code === "auth/wrong-password" || e.code === "auth/invalid-credential") {
        setErroSenha("Senha atual incorreta.");
      } else if (e.code === "auth/weak-password") {
        setErroSenha("A nova senha é muito fraca.");
      } else if (e.code === "auth/requires-recent-login") {
        setErroSenha("Sessão expirada. Faça login novamente para alterar a senha.");
      } else {
        setErroSenha("Erro ao alterar senha. Tente novamente.");
      }
    } finally {
      renovarTurnstile();
      setSalvandoSenha(false);
    }
  };

  const handleSalvarUsername = async (e) => {
    e.preventDefault();
    setErro("");
    setSucesso("");
    setSalvandoUsername(true);
    const resultado = await atualizarUsername(usernameDraft);
    if (resultado.ok) {
      setUsernameDraft(resultado.username);
      setSucesso("@username atualizado com sucesso!");
    } else {
      setErro(resultado.message);
    }
    setSalvandoUsername(false);
  };

  return (
    <>
    <div
      className={inline ? "w-full" : `bottom-sheet-backdrop fixed inset-0 z-[120] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${closing ? "is-closing" : ""}`}
      onClick={(event) => { if (!inline && event.target === event.currentTarget) close(); }}
    >
      <section
        role={inline ? "region" : "dialog"}
        aria-modal={inline ? undefined : "true"}
        aria-label={`Perfil de ${user.nome || user.email || "usuário"}`}
        className={inline ? "h-[740px] w-full overflow-y-auto p-5" : `bottom-sheet-panel flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] border border-gray-100 bg-white font-sans shadow-[0_-12px_40px_rgba(0,0,0,0.12)] ${closing ? "is-closing" : ""}`}
        onClick={(event) => { if (!inline) event.stopPropagation(); }}
      >
        {!inline && <BottomSheetHandle onClose={close} />}
        <header className={inline ? "mb-8 border-b border-gray-200 pb-6" : "flex shrink-0 items-center gap-4 border-b border-gray-100 px-5 py-5 sm:px-8"}>
          {inline ? (
            <>
              <button type="button" onClick={close} className="mb-4 flex min-h-9 items-center gap-2 text-sm font-medium text-gray-500 transition-colors hover:text-gray-900">
                <ChevronLeft size={17} /> Voltar às opções
              </button>
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gray-900 text-base font-semibold text-white">{(user.nome || user.email || "?").charAt(0).toUpperCase()}</div>
                <div className="min-w-0">
                  <h1 className="text-2xl font-bold leading-tight tracking-tight text-gray-950">Perfil</h1>
                  <p className="mt-1 truncate text-sm text-gray-600">{user.nome || "Meu perfil"} · @{user.username || "defina_seu_usuario"}</p>
                  <p className="mt-1 flex items-center gap-2 truncate text-sm text-gray-500"><Mail size={14} />{user.email}</p>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-black text-base font-semibold text-white">{(user.nome || user.email || "?").charAt(0).toUpperCase()}</div>
              <div className="min-w-0 flex-1"><h3 className="truncate text-base font-semibold text-gray-950">{user.nome || "Meu perfil"}</h3><p className="mt-0.5 truncate text-sm text-gray-500">@{user.username || "defina_seu_usuario"}</p><p className="mt-1 flex items-center gap-2 truncate text-sm text-gray-500"><Mail size={13} />{user.email}</p></div>
              <button type="button" onClick={close} aria-label="Fechar perfil" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-950"><X size={18} /></button>
            </>
          )}
        </header>

        <div className={inline ? "w-full space-y-6" : "flex-1 space-y-5 overflow-y-auto bg-gray-50/60 p-4 sm:p-7"}>
          {erro && (
            <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-3">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <p className="text-xs font-bold text-red-700">{erro}</p>
            </div>
          )}
          {sucesso && (
            <div className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3">
              <CheckCircle2 className="w-4 h-4 text-green-700 shrink-0 mt-0.5" />
              <p className="text-xs font-bold text-green-700">{sucesso}</p>
            </div>
          )}
          {/* Edição do perfil */}
          {user.cpf && (
            <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 text-gray-600">
                <CreditCard size={17} />
              </span>
              <div>
                <p className="text-xs font-semibold text-gray-500">CPF</p>
                <p className="text-sm font-semibold text-gray-900">{formatarCPF(user.cpf)}</p>
              </div>
            </div>
          )}
          <form onSubmit={handleSalvarUsername} className="space-y-3 border-b border-gray-200 pb-6">
            <div><h3 className="text-sm font-semibold text-gray-900">Editar perfil</h3><p className="mt-1 text-sm text-gray-500">Personalize como as pessoas encontram você.</p></div>
            <label htmlFor="profile-username" className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-gray-700">
              <AtSign size={13} /> Seu username
            </label>
            <div className="flex items-center gap-2">
              <span className="font-bold text-gray-400">@</span>
              <input id="profile-username" value={usernameDraft} onChange={(event) => setUsernameDraft(event.target.value.replace(/^@+/, ""))} maxLength={20} autoComplete="username" className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-900 outline-none transition focus:border-yellow-500 focus:bg-white" placeholder="seu.username" />
              <button type="submit" disabled={salvandoUsername || !usernameDraft.trim()} className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-black px-4 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50">
                {salvandoUsername ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Salvar
              </button>
            </div>
            <p className="mt-1.5 text-sm text-gray-500">De 3 a 20 caracteres: letras, números, ponto ou underline.</p>
          </form>

          {podeSolicitarVinculo && (
            <section className="space-y-3 border-b border-gray-200 pb-6">
              <div>
                <h3 className="text-sm font-semibold text-gray-900">Vínculos de professor</h3>
                <p className="mt-1 text-sm text-gray-500">Solicite novas turmas, unidades ou matérias para lecionar.</p>
              </div>
              <button type="button" onClick={() => { setSolicitacaoVinculoMontada(true); setSolicitacaoVinculoAberta(true); }} className="flex w-full items-center justify-center gap-2 rounded-xl bg-black px-4 py-3 text-sm font-medium text-white transition hover:bg-gray-800">
                Fazer solicitação
              </button>
              <button type="button" onClick={() => setAcompanharSolicitacoesLocal(true)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-800 transition hover:bg-gray-50">
                <Clock3 size={16} />
                Acompanhar minhas solicitações
              </button>
            </section>
          )}

          {/* Segurança da conta */}
          <div className="space-y-4 border-b border-gray-200 pb-6">
            <h3 className="text-sm font-semibold text-gray-900">
              Segurança da conta
            </h3>
            <TurnstileChallenge onToken={setTurnstileToken} resetKey={turnstileResetKey} />
            <div className="space-y-2">
              {/* Senha */}
              <div className={`flex items-center gap-2 border-b border-gray-100 py-3 `}>
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${temSenha ? "bg-emerald-100 text-emerald-700" : "bg-gray-200 text-gray-500"}`}>
                  <Mail className="w-3.5 h-3.5 text-black" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-semibold text-gray-900">E-mail e senha</p>
                  <p className="text-sm text-gray-500">{temSenha ? "Vinculado" : "Não vinculado"}</p>
                </div>
                {temSenha && <CheckCircle2 className="w-4 h-4 text-green-700" />}
              </div>

              {/* Google */}
              <div className={`flex items-center gap-2 border-b border-gray-100 py-3 `}>
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${temGoogle ? "bg-emerald-100" : "bg-gray-200"}`}>
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                </div>
                <div className="flex-1">
                  <p className="text-sm font-semibold text-gray-900">Google</p>
                  <p className="text-sm text-gray-500">{temGoogle ? "Vinculado" : "Não vinculado"}</p>
                </div>
                {temGoogle && <CheckCircle2 className="w-4 h-4 text-green-700" />}
              </div>
            </div>
          </div>

          {/* Ações */}
          <div className="space-y-2 pt-2">
            {!temGoogle && (
              <button onClick={handleVincularGoogle} disabled={carregando}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-black px-4 py-3 text-sm font-medium text-white transition hover:bg-gray-800 disabled:opacity-60">
                {carregando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
                Vincular conta do Google
              </button>
            )}
            {temGoogle && temSenha && (
              <button onClick={handleDesvincularGoogle} disabled={carregando}
                className="flex w-full items-center justify-center gap-2 rounded-full border border-gray-200 bg-white px-5 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-60">
                {carregando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Unlink className="w-3.5 h-3.5" />}
                Desvincular Google
              </button>
            )}
            {temGoogle && !temSenha && (
              <p className="text-sm text-gray-500 italic text-center">
                O Google é seu único método de login. Cadastre uma senha antes de desvincular.
              </p>
            )}
            {temSenha && !temGoogle && (
              <p className="text-sm text-gray-500 italic text-center">
                Você pode vincular o Google para entrar com um clique nas próximas vezes.
              </p>
            )}
          </div>

          {/* TROCAR / CRIAR SENHA */}
          <div className="border-t border-gray-100 pt-4">
            <button
              onClick={() => {
                setSenhaAberta((v) => !v);
                if (!senhaAberta) resetarFormSenha();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-gray-200 bg-white px-5 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {temSenha ? "Trocar senha" : "Criar senha"}
            </button>

            {senhaAberta && (
              <form onSubmit={handleTrocarSenha} className="mt-3 space-y-3 border-t border-gray-100 pt-4 animate-fade-in">
                {erroSenha && (
                  <div className="flex items-start gap-1.5 p-1.5 bg-red-100 border border-red-400 rounded">
                    <AlertCircle className="w-3 h-3 text-red-700 shrink-0 mt-0.5" />
                    <p className="text-sm font-bold text-red-700">{erroSenha}</p>
                  </div>
                )}
                {sucessoSenha && (
                  <div className="flex items-start gap-1.5 p-1.5 bg-green-100 border border-green-400 rounded">
                    <CheckCircle2 className="w-3 h-3 text-green-700 shrink-0 mt-0.5" />
                    <p className="text-sm font-bold text-green-700">{sucessoSenha}</p>
                  </div>
                )}

                {temSenha && (
                  <div>
                    <label className="block text-sm font-black uppercase tracking-widest text-gray-500 mb-1">
                      Senha atual
                    </label>
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={mostrarAtual ? "text" : "password"}
                        value={senhaAtual}
                        onChange={(e) => setSenhaAtual(e.target.value)}
                        className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-9 text-sm outline-none transition-colors focus:border-gray-400"
                        placeholder="••••••••"
                      />
                      <button type="button" onClick={() => setMostrarAtual((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-black">
                        {mostrarAtual ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-black uppercase tracking-widest text-gray-500 mb-1">
                    {temSenha ? "Nova senha" : "Senha"}
                  </label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={mostrarNova ? "text" : "password"}
                      value={novaSenha}
                      onChange={(e) => setNovaSenha(e.target.value)}
                      className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-9 text-sm outline-none transition-colors focus:border-gray-400"
                      placeholder="Mínimo 6 caracteres"
                    />
                    <button type="button" onClick={() => setMostrarNova((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-black">
                      {mostrarNova ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-black uppercase tracking-widest text-gray-500 mb-1">
                    Confirmar {temSenha ? "nova senha" : "senha"}
                  </label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={mostrarConf ? "text" : "password"}
                      value={confirmarSenha}
                      onChange={(e) => setConfirmarSenha(e.target.value)}
                      className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-9 text-sm outline-none transition-colors focus:border-gray-400"
                      placeholder="••••••••"
                    />
                    <button type="button" onClick={() => setMostrarConf((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-black">
                      {mostrarConf ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => { setSenhaAberta(false); resetarFormSenha(); }}
                    className="flex-1 rounded-xl border border-gray-200 bg-white py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={salvandoSenha}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-black py-2.5 text-sm font-medium text-white transition hover:bg-gray-800 disabled:opacity-60"
                  >
                    {salvandoSenha ? <Loader2 className="w-3 h-3 animate-spin" /> : <KeyRound className="w-3 h-3" />}
                    {temSenha ? "Salvar nova senha" : "Criar senha"}
                  </button>
                </div>
              </form>
            )}
          </div>

          <section className="space-y-3 border-b border-gray-200 pb-6">
            <h3 className="text-sm font-bold text-gray-900">Armazenamento e cache</h3>
            <p className="text-sm leading-relaxed text-gray-500">Seus dados são armazenados neste dispositivo para acelerar o carregamento do Sincronismo e reduzir consultas. Você pode limpar o cache quando quiser.</p>
            <p className="text-sm text-gray-600">Aproximadamente {(cacheInfo?.bytes || 0) < 1024 * 1024 ? `${Math.max(1, Math.round((cacheInfo?.bytes || 0) / 1024))} KB` : `${((cacheInfo.bytes / (1024 * 1024))).toFixed(1)} MB`} · {cacheInfo?.count || 0} registros</p>
            <p className="text-sm text-gray-600">Última sincronização: {cacheInfo?.lastSync ? new Date(cacheInfo.lastSync).toLocaleString("pt-BR") : "ainda não sincronizado"}</p>
            <p className="text-sm text-gray-500">O Feed antigo sai do cache após 90 dias; Checks históricos são preservados. A limpeza não exclui dados da nuvem.</p>
            {feedbackCache && <p role="status" className="text-sm font-semibold text-green-700">{feedbackCache}</p>}
            <button onClick={() => { setLimpezaCompleta(false); setConfirmarLimpeza(true); }} className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold hover:bg-gray-50">Limpar cache</button>
          </section>

          {confirmarLimpeza && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="cache-confirm-title">
            <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl space-y-4">
              <h3 id="cache-confirm-title" className="font-bold text-gray-900">Limpar armazenamento local?</h3>
              <p className="text-sm text-gray-600">Escolha quais dados locais remover. Nenhum dado na nuvem será apagado.</p>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={limpezaCompleta} onChange={(event) => setLimpezaCompleta(event.target.checked)} /> Incluir cache de outras contas neste navegador</label>
              <div className="flex justify-end gap-2"><button onClick={() => setConfirmarLimpeza(false)} className="rounded-lg border px-3 py-2 text-sm">Cancelar</button><button disabled={limpandoCache} onClick={limparCache} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">{limpandoCache ? "Limpando…" : "Confirmar limpeza"}</button></div>
            </div>
          </div>}

          {/* Logout */}
          <div className="border-t border-gray-100 pt-4">
            <button onClick={() => { close(); window.setTimeout(logout, 300); }}
              className="flex w-full items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-red-700 transition hover:bg-red-50">
              <LogOut className="w-3.5 h-3.5" /> Sair da conta
            </button>
          </div>
        </div>
      </section>
    </div>
    {solicitacaoVinculoMontada && (
      <TeacherAffiliationRequestModal
        open={solicitacaoVinculoAberta}
        onClose={() => setSolicitacaoVinculoAberta(false)}
        user={user}
      />
    )}
    <TeacherAffiliationRequestHistory
      open={acompanharSolicitacoesAberta}
      onClose={fecharAcompanhamentoSolicitacoes}
      user={user}
    />
    </>
  );
}
