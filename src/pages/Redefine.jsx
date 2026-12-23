import { useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { Mail, ArrowRight } from "lucide-react";

import AuthBackButton from "../components/auth/AuthBackButton";
import AuthCard from "../components/auth/AuthCard";
import AuthError from "../components/auth/AuthError";
import AuthFormField from "../components/auth/AuthFormField";
import AuthSidePanel from "../components/auth/AuthSidePanel";
import RedefineSuccess from "../components/redefine/RedefineSuccess";
import TurnstileChallenge from "../components/auth/TurnstileChallenge";
import AuthLegalLinks from "../components/auth/AuthLegalLinks";

function estaNoModoPwa() {
  const previewPwa = new URLSearchParams(window.location.search).get("pwa") === "1";
  return previewPwa
    || window.matchMedia("(display-mode: standalone)").matches
    || window.navigator.standalone === true;
}

export default function Redefine({ onNavigate }) {
  const pwaMode = estaNoModoPwa();
  const { redefine } = useAuth();
  const [email, setEmail] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState("");
  const [loading, setLoading] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  async function handleSubmit(e) {
    e.preventDefault();
    setErro("");

    const emailLimpo = email.trim().toLowerCase();

    if (!emailLimpo) {
      setErro("Informe seu e-mail institucional.");
      return;
    }

    setLoading(true);
    try {
      const res = await redefine(emailLimpo, turnstileToken);
      if (res.ok) {
        setEnviado(true);
      } else if (res.bloqueado) {
        setErro(res.message);
      } else if (res.googleOnly) {
        setErro("Esta conta foi criada com o Google e não possui senha para redefinir. Volte e use o botão Entrar com o Google.");
      } else {
        setErro(res.message || "Não foi possível enviar o e-mail de recuperação.");
      }
    } catch {
      setErro("Ocorreu um erro ao enviar o e-mail. Tente novamente.");
    } finally {
      setTurnstileToken("");
      setTurnstileResetKey((key) => key + 1);
      setLoading(false);
    }
  }

  return (
    <main className={`relative isolate min-h-screen flex items-center justify-center ${pwaMode ? "bg-white px-0 py-0" : "bg-white px-4 py-3 sm:bg-[#F1F2F4] sm:px-6 sm:py-4"}`}>
      {!pwaMode && <AuthBackButton onClick={() => onNavigate("login")} label="Voltar" />}

      <AuthCard maxWidth="max-w-[900px]" pwaMode={pwaMode} compact>
        <div className={`grid grid-cols-1 ${pwaMode ? "" : "mt-2 md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] md:items-stretch md:gap-8"}`}>
          {!pwaMode && (
            <div className="hidden md:block md:border-r md:border-gray-200 md:pr-8">
              <AuthSidePanel
                icon={Mail}
                title={enviado ? "Confira seu e-mail" : "Recupere sua senha"}
                lower
                centerContent
                description={enviado
                  ? "Enviamos as instruções para o endereço informado. Siga o link para criar uma nova senha."
                  : "Informe seu e-mail institucional para receber um link seguro de redefinição."}
              />
            </div>
          )}
          <div className={`${pwaMode ? "w-full px-5 pb-8" : "w-full max-w-[360px] mx-auto"}`}>
            {pwaMode && (
              <header className="-mx-5 px-5 pt-[max(32px,env(safe-area-inset-top))]">
                <div className="mb-6 flex justify-center">
                  <img src="/image.png" alt="" className="h-8 w-8 object-contain" />
                </div>
                <div className="grid grid-cols-2 border-b border-gray-200">
                  <button type="button" onClick={() => onNavigate("login")} className="border-b-2 border-transparent pb-3 text-sm font-semibold text-gray-400">
                    Entrar
                  </button>
                  <button type="button" onClick={() => onNavigate("register")} className="border-b-2 border-transparent pb-3 text-sm font-semibold text-gray-400">
                    Criar conta
                  </button>
                </div>
              </header>
            )}
            {enviado ? (
              <RedefineSuccess
                email={email}
                onBackToLogin={() => onNavigate("login")}
              />
            ) : (
              <div className={pwaMode ? "mt-7" : ""}>
                <AuthError compact>{erro}</AuthError>
                <form onSubmit={handleSubmit} className="space-y-3">
                  <AuthFormField
                    id="redefine-email"
                    label="E-mail institucional"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nome@pensi.com.br"
                    icon={Mail}
                    required
                    compact
                  />

                  {pwaMode && (
                    <TurnstileChallenge onToken={setTurnstileToken} resetKey={turnstileResetKey} compact />
                  )}

                  <div className={pwaMode ? "" : "pt-2"}>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full flex items-center justify-center gap-2 bg-[#111111] text-white rounded-full px-5 py-3 text-[14px] font-bold hover:bg-black transition-colors disabled:opacity-60"
                    >
                      {loading ? (
                        <>
                          <span className="w-4 h-4 border-[2px] border-[#111111] border-t-transparent rounded-full animate-spin" />
                          Enviando...
                        </>
                      ) : (
                        <>
                          Enviar link
                          <ArrowRight className="w-4 h-4" strokeWidth={2.5} />
                        </>
                      )}
                    </button>
                  </div>
                </form>

                {!pwaMode && (
                  <TurnstileChallenge onToken={setTurnstileToken} resetKey={turnstileResetKey} compact />
                )}

                {!pwaMode && (
                  <div className="mt-4 text-center pt-3 border-t border-gray-100">
                    <p className="text-xs font-medium text-gray-500">
                      Lembrou sua senha?{" "}
                      <button
                        type="button"
                        onClick={() => onNavigate("login")}
                        className="font-bold text-[#111111] hover:text-pensi-yellow transition-colors"
                      >
                        Fazer login
                      </button>
                    </p>
                  </div>
                )}
              </div>
            )}
            <AuthLegalLinks compact />
          </div>
        </div>
      </AuthCard>
    </main>
  );
}
