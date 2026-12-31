
import { useState } from "react";

import {
  Lock,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  Loader2,
} from "lucide-react";

import { useAuth } from "../hooks/useAuth";
import AuthBackButton from "../components/auth/AuthBackButton";
import AuthCard from "../components/auth/AuthCard";
import AuthError from "../components/auth/AuthError";
import AuthFormField from "../components/auth/AuthFormField";
import AuthSidePanel from "../components/auth/AuthSidePanel";
import RegisterPasswordStrength from "../components/register/RegisterPasswordStrength";
import { validarSenha } from "../utils/validators";
import TurnstileChallenge from "../components/auth/TurnstileChallenge";

export default function PrimeiroAcesso() {
  const {
    user,
    concluirPrimeiroAcesso,
    logout,
  } = useAuth();

  const [senha, setSenha] = useState("");
  const [confirmarSenha, setConfirmarSenha] = useState("");

  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [mostrarConfirmacao, setMostrarConfirmacao] = useState(false);

  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  const handleSubmit = async (e) => {
    e.preventDefault();

    setErro("");

    const erroSenha = validarSenha(senha);
    if (erroSenha) {
      setErro(erroSenha);
      return;
    }

    if (senha !== confirmarSenha) {
      setErro("As senhas não coincidem.");
      return;
    }

    setLoading(true);

    try {
      const resultado = await concluirPrimeiroAcesso(senha, turnstileToken);

      if (!resultado.ok) {
        setErro(resultado.message);
        return;
      }

      setSucesso(true);
      setSenha("");
      setConfirmarSenha("");
    } catch (err) {
      console.error(err);
      setErro("Ocorreu um erro inesperado. Tente novamente.");
    } finally {
      setTurnstileToken("");
      setTurnstileResetKey((key) => key + 1);
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await logout();
  };

  return (
    <main className="relative min-h-screen flex items-center justify-center bg-white px-4 py-3 sm:bg-[#F1F2F4] sm:px-6 sm:py-4">
      <AuthBackButton onClick={handleLogout} label="Sair" />
      <AuthCard maxWidth="max-w-[900px]" compact>
        <div className="grid grid-cols-1 mt-2 md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] md:items-stretch md:gap-8">
          <div className="hidden md:block md:border-r md:border-gray-200 md:pr-8">
            <AuthSidePanel
              icon={KeyRound}
              title="Primeiro acesso"
              lower
              centerContent
              description="Defina uma senha pessoal para proteger sua conta e continuar."
            />
          </div>

          <section className="w-full max-w-[360px] mx-auto">
            <div className="mb-4 md:hidden">
              <h1 className="mb-1 text-xl font-bold tracking-tight text-[#111111]">Primeiro acesso</h1>
              <p className="text-xs leading-relaxed text-gray-500">Defina uma senha pessoal para proteger sua conta e continuar.</p>
            </div>

            <div className="mb-4 rounded-2xl border border-gray-200 bg-gray-50 px-3 py-2">
              <p className="text-[11px] font-bold text-[#111111]">Conta conectada</p>
              <p className="mt-0.5 break-all text-[11px] text-gray-600">{user?.email}</p>
            </div>

            <AuthError compact>{erro}</AuthError>

            {sucesso && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-green-200 bg-green-50 px-3 py-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                <p className="text-xs font-medium text-green-700">Senha atualizada com sucesso! Seu acesso está liberado.</p>
              </div>
            )}

            <TurnstileChallenge onToken={setTurnstileToken} resetKey={turnstileResetKey} compact />

            <form onSubmit={handleSubmit} className="space-y-3">
              <fieldset disabled={loading || sucesso} className="space-y-3">
                <AuthFormField
                  id="primeiro-acesso-senha"
                  label="Nova senha"
                  type={mostrarSenha ? "text" : "password"}
                  value={senha}
                  onChange={(event) => setSenha(event.target.value)}
                  placeholder="Digite sua nova senha"
                  icon={Lock}
                  required
                  compact
                  rightElement={(
                    <button
                      type="button"
                      onClick={() => setMostrarSenha((visivel) => !visivel)}
                      aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
                      className="text-gray-400 transition-colors hover:text-[#111111]"
                    >
                      {mostrarSenha ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  )}
                />

                <RegisterPasswordStrength senha={senha} />

                <AuthFormField
                  id="primeiro-acesso-confirmar-senha"
                  label="Confirmar nova senha"
                  type={mostrarConfirmacao ? "text" : "password"}
                  value={confirmarSenha}
                  onChange={(event) => setConfirmarSenha(event.target.value)}
                  placeholder="Digite novamente sua senha"
                  icon={ShieldCheck}
                  required
                  compact
                  rightElement={(
                    <button
                      type="button"
                      onClick={() => setMostrarConfirmacao((visivel) => !visivel)}
                      aria-label={mostrarConfirmacao ? "Ocultar confirmação" : "Mostrar confirmação"}
                      className="text-gray-400 transition-colors hover:text-[#111111]"
                    >
                      {mostrarConfirmacao ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  )}
                />

                {sucesso ? (
                  <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-green-200 bg-green-50 px-5 py-3 text-sm font-bold text-green-800">
                    <CheckCircle2 className="h-4 w-4" />
                    Acesso liberado!
                  </div>
                ) : (
                  <button
                    type="submit"
                    disabled={!senha || !confirmarSenha}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-pensi-yellow px-5 py-3 text-sm font-bold text-[#111111] transition-colors hover:bg-pensi-yellow-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Atualizando senha...
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-4 w-4" />
                        Salvar nova senha
                      </>
                    )}
                  </button>
                )}
              </fieldset>
            </form>
          </section>
        </div>
      </AuthCard>
    </main>
  );
}
