
import { createContext, useState, useEffect, useCallback } from "react";

import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  fetchSignInMethodsForEmail,
  updateProfile,
  updatePassword,
} from "firebase/auth";

import {
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore";

import { auth, db } from "../../services/firebase";
import { normalizarCPF, validarCPF, vincularCPFNoServidor } from "../../services/cpfService";
import { stopCachedSubscriptions } from "../../services/cache/cacheSync";
import { invalidarCachePorPrefixo, limparFeedVencido } from "../../services/cache/cacheService";
import { validarTurnstile } from "../../services/turnstile";
import { LEGAL_VERSION } from "../../components/privacy/legalVersion";

export const AuthContext = createContext(null);
const MAX_TENTATIVAS_LOGIN = 3;
const MENSAGEM_CONTA_BLOQUEADA = "Sua conta está bloqueada. Solicite ajuda ao Admin ou ao Núcleo para desbloqueá-la.";
const MENSAGEM_LIMITE_TENTATIVAS = "Conta bloqueada após 3 tentativas incorretas. Solicite ajuda ao Admin ou ao Núcleo para desbloqueá-la.";

function sincronizarContatoDirect(uid, perfil) {
  const cargos = Array.isArray(perfil.cargos) ? perfil.cargos : [];
  const cargo = perfil.cargo === undefined ? "" : perfil.cargo;
  const ehRegional = cargos.includes("regional") || cargo === "regional";
  const unidade = perfil.unidade === undefined ? "" : perfil.unidade;
  const unidadesComando = perfil.unidadesComando;
  const unidades = ehRegional
    ? Array.isArray(unidadesComando)
      ? unidadesComando
      : typeof unidadesComando === "string" ? unidadesComando.split(",") : []
    : Array.isArray(unidade)
      ? unidade
      : typeof unidade === "string" ? unidade.split(",") : [];

  return setDoc(doc(db, "direct_contacts", uid), {
    uid,
    nome: perfil.nome === undefined ? "" : perfil.nome,
    email: perfil.email === undefined ? "" : perfil.email,
    cargo,
    cargos,
    unidade,
    unidades,
    updatedAt: serverTimestamp(),
  });
}

async function chamarLoginAttempt(payload, idToken) {
  const resp = await fetch("/api/login-attempt", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  const dados = await resp.json().catch(() => null);
  if (!resp.ok || !dados?.success) {
    throw new Error(dados?.message || "Falha ao consultar tentativas de login.");
  }
  return dados;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const primeiroAcessoPendente =
    user?.origem === "cadastro-manual" &&
    user?.primeiroAcessoConcluido !== true;

  const cpfPendente =
    !!user &&
    user?.perfilIncompleto !== true &&
    user?.origem !== "cadastro-manual" &&
    user?.cpfVinculado !== true;

  useEffect(() => {
    let unsubscribePerfil = null;
    let uidAtivo = null;
    let perfilAnterior = null;
    let limparFeedInterval = null;
    const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (uidAtivo && uidAtivo !== firebaseUser?.uid) stopCachedSubscriptions(uidAtivo);
      if (limparFeedInterval) clearInterval(limparFeedInterval);
      uidAtivo = firebaseUser?.uid || null;
      perfilAnterior = null;
      if (uidAtivo) {
        const uidParaLimpeza = uidAtivo;
        const limpar = () => limparFeedVencido(uidParaLimpeza).catch((error) => console.warn("Não foi possível limpar o Feed antigo do cache:", error));
        limpar();
        limparFeedInterval = setInterval(limpar, 24 * 60 * 60 * 1000);
      }
      unsubscribePerfil?.();
      unsubscribePerfil = null;

      if (!firebaseUser) {
        setUser(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      unsubscribePerfil = onSnapshot(doc(db, "users", firebaseUser.uid), (snap) => {
        if (snap.exists()) {
          const perfil = snap.data();
          const assinaturaEscopo = (value) => JSON.stringify({
            cargos: [...(value?.cargos || []), value?.cargo].filter(Boolean).sort(),
            unidade: value?.unidade || "",
            unidadesComando: value?.unidadesComando || [],
            unidadesInativas: value?.unidadesInativas || [],
            turmasInativas: value?.turmasInativas || [],
            turmas: value?.turmas || "",
            disciplinas: value?.disciplinas || [],
            disciplinasPorAno: value?.disciplinasPorAno || {},
            turmasPorAno: value?.turmasPorAno || {},
            unidadesPorAno: value?.unidadesPorAno || {},
            unidadesInativasPorAno: value?.unidadesInativasPorAno || {},
            turmasInativasPorAno: value?.turmasInativasPorAno || {},
            disciplinasVinculadasEm: value?.disciplinasVinculadasEm || {},
            vinculosTurmaMateria: value?.vinculosTurmaMateria || [],
          });
          if (perfilAnterior && assinaturaEscopo(perfilAnterior) !== assinaturaEscopo(perfil)) {
            stopCachedSubscriptions(firebaseUser.uid);
            ["turmas_escolares:", "excecoes_calendario:", "users:admin:", "overview:", "feed:principal:", "relatorios:", "calplan:"].forEach((prefix) => {
              invalidarCachePorPrefixo(prefix, firebaseUser.uid).catch((error) => console.warn("Falha ao invalidar cache após mudança de escopo:", error));
            });
          }
          perfilAnterior = perfil;
          if (perfil.acessoBloqueado === true || perfil.loginBloqueado === true) {
            setUser(null);
            setLoading(false);
            signOut(auth).catch((error) => console.error("Erro ao encerrar sessão bloqueada:", error));
            return;
          }
          sincronizarContatoDirect(firebaseUser.uid, perfil).catch((error) => {
            console.warn("Não foi possível sincronizar o contato do Direct:", error);
          });
          setUser({ uid: firebaseUser.uid, email: firebaseUser.email, ...perfil });
        } else {
          setUser({
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            nome: firebaseUser.displayName || "",
            cargos: [],
            perfilIncompleto: true,
            cpfVinculado: false,
          });
        }
        setLoading(false);
      }, (err) => {
        console.error("Erro ao buscar dados do usuário:", err);
        setUser({ uid: firebaseUser.uid, email: firebaseUser.email, perfilIncompleto: true, cpfVinculado: false });
        setLoading(false);
      });
    });

    return () => {
      unsubscribePerfil?.();
      unsubscribeAuth();
      if (limparFeedInterval) clearInterval(limparFeedInterval);
    };
  }, []);

  const register = useCallback(async ({
    nome,
    email,
    senha,
    disciplinas,
    unidade,
    series,
    turmas,
    tokenTurnstile,
    termosAceitos,
  }) => {
    try {
      if (!termosAceitos) {
        return { ok: false, message: "É necessário aceitar os Termos de Uso e a Política de Privacidade." };
      }
      await validarTurnstile(tokenTurnstile);
      const cred = await createUserWithEmailAndPassword(auth, email, senha);
      const firebaseUser = cred.user;

      if (nome) {
        await updateProfile(firebaseUser, { displayName: nome });
      }

      const userData = {
        uid: firebaseUser.uid,
        nome: nome || "",
        email,
        disciplinas: disciplinas || [],
        unidade: unidade || "",
        series: series || "",
        turmas: turmas || "",
        cargos: ["professor"],
        origem: "cadastro-proprio",
        cpfVinculado: false,
        perfilIncompleto: false,
        primeiroAcessoConcluido: true,
        termosAceitosEm: serverTimestamp(),
        versaoTermosAceitos: LEGAL_VERSION,
        criadoEm: serverTimestamp(),
      };

      await setDoc(doc(db, "users", firebaseUser.uid), userData);

      setUser({
        ...userData,
        uid: firebaseUser.uid,
        email,
        versaoTermosAceitos: LEGAL_VERSION,
      });

      return { ok: true, user: firebaseUser, uid: firebaseUser.uid };
    } catch (err) {
      console.error("Erro no register:", err);

      let message = "Não foi possível criar a conta.";

      if (String(err.code || "").startsWith("turnstile/")) message = err.message;
      else if (err.code === "auth/email-already-in-use") {
        message = "Este e-mail já possui uma conta.";
      } else if (err.code === "auth/weak-password") {
        message = "A senha é muito fraca.";
      } else if (err.code === "auth/invalid-email") {
        message = "E-mail inválido.";
      }

      return { ok: false, message };
    }
  }, []);

  const atualizarPerfil = useCallback(async (dados) => {
    try {
      if (!auth.currentUser) {
        throw new Error("Sem usuário autenticado.");
      }

      const uid = auth.currentUser.uid;
      const userRef = doc(db, "users", uid);
      const existenteSnap = await getDoc(userRef);

      const userData = {
        uid,
        email: auth.currentUser.email,
        nome: dados.nome || auth.currentUser.displayName || "",
        disciplinas: dados.disciplinas || [],
        unidade: dados.unidade || "",
        series: dados.series || "",
        turmas: dados.turmas || "",
        cargos: dados.cargos || ["professor"],
        origem: "cadastro-proprio",
        perfilIncompleto: false,
        primeiroAcessoConcluido: true,
        ...(dados.termosAceitos ? {
          termosAceitosEm: serverTimestamp(),
          versaoTermosAceitos: LEGAL_VERSION,
        } : {}),
        ...(!existenteSnap.exists() ? { cpfVinculado: false } : {}),
      };

      await setDoc(userRef, userData, { merge: true });

      setUser((prev) => ({
        ...prev,
        ...userData,
      }));

      return { ok: true };
    } catch (err) {
      console.error("Erro ao atualizar perfil:", err);

      return {
        ok: false,
        message: "Não foi possível salvar os dados.",
      };
    }
  }, []);

  const aceitarTermos = useCallback(async () => {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser) return { ok: false, message: "Faça login novamente para registrar sua aceitação." };
    try {
      await updateDoc(doc(db, "users", firebaseUser.uid), {
        termosAceitosEm: serverTimestamp(),
        versaoTermosAceitos: LEGAL_VERSION,
      });
      setUser((prev) => prev ? {
        ...prev,
        termosAceitosEm: new Date().toISOString(),
        versaoTermosAceitos: LEGAL_VERSION,
      } : prev);
      return { ok: true };
    } catch (error) {
      console.error("Erro ao registrar aceitação dos termos:", error);
      return { ok: false, message: "Não foi possível registrar sua aceitação. Tente novamente." };
    }
  }, []);

  const atualizarUsername = useCallback(async (valor) => {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser) return { ok: false, message: "Faça login novamente para alterar seu @username." };

    const username = String(valor || "").trim().replace(/^@+/, "").toLowerCase();
    if (!/^[a-z0-9][a-z0-9._]{2,19}$/.test(username) || /[._]{2}|[._]$/.test(username)) {
      return { ok: false, message: "Use de 3 a 20 caracteres: letras, números, ponto ou underline. Não termine com pontuação." };
    }

    const userRef = doc(db, "users", firebaseUser.uid);
    try {
      await setDoc(userRef, { username, atualizadoEm: serverTimestamp() }, { merge: true });

      setUser((prev) => ({ ...prev, username }));
      return { ok: true, username };
    } catch (err) {
      console.error("Erro ao atualizar username:", err);
      return { ok: false, message: err.message || "Não foi possível atualizar seu @username." };
    }
  }, [user?.username]);

  const vincularCPF = useCallback(async (valor, { verificationTicket, turnstileToken } = {}) => {
    try {
      const firebaseUser = auth.currentUser;

      if (!firebaseUser) {
        throw new Error("Nenhum usuário autenticado.");
      }

      const cpf = normalizarCPF(valor);

      if (!validarCPF(cpf)) {
        throw new Error("O CPF informado é inválido.");
      }

      const idToken = await firebaseUser.getIdToken(true);
      await vincularCPFNoServidor({
        cpf,
        idToken,
        verificationTicket,
        turnstileToken,
      });

      setUser((prev) => ({
        ...prev,
        cpf,
        cpfVinculado: true,
      }));

      return { ok: true, cpf };
    } catch (err) {
      console.error("Erro ao vincular CPF:", err);

      return {
        ok: false,
        code: err.code || "cpf/link-failed",
        retryAfterSeconds: Number(err.retryAfterSeconds || 0) || 0,
        message: err.message || "Não foi possível vincular o CPF.",
      };
    }
  }, []);

  const login = useCallback(async (email, senha, tokenTurnstile, manterConectado = true) => {
    const emailNormalizado = String(email || "").trim().toLowerCase();
    try {
      await validarTurnstile(tokenTurnstile);
      let estado;
      try {
        estado = await chamarLoginAttempt({ action: "status", email: emailNormalizado });
      } catch (erroEstado) {
        console.warn("Não foi possível consultar o bloqueio de login:", erroEstado);
        return {
          ok: false,
          message: erroEstado.message || "Não foi possível verificar o bloqueio da conta. Procure o Admin ou o Núcleo.",
        };
      }
      if (estado.bloqueado) return { ok: false, bloqueado: true, tentativas: MAX_TENTATIVAS_LOGIN, message: MENSAGEM_CONTA_BLOQUEADA };
      await setPersistence(auth, manterConectado ? browserLocalPersistence : browserSessionPersistence);
      const credencial = await signInWithEmailAndPassword(auth, emailNormalizado, senha);
      const perfilSnap = await getDoc(doc(db, "users", credencial.user.uid));
      const perfil = perfilSnap.exists() ? perfilSnap.data() : null;
      if (!perfil || perfil.perfilIncompleto === true) {
        await signOut(auth);
        return {
          ok: false,
          message: "Conta não cadastrada. Cadastre-se para criar seu acesso.",
        };
      }
      if (
        perfil.acessoBloqueado === true
        || perfil.loginBloqueado === true
        || Number(perfil.tentativasSenha || 0) >= MAX_TENTATIVAS_LOGIN
      ) {
        await signOut(auth);
        return { ok: false, bloqueado: true, message: MENSAGEM_CONTA_BLOQUEADA };
      }
      credencial.user.getIdToken()
        .then((idToken) => chamarLoginAttempt({ action: "reset" }, idToken))
        .catch((erroReset) => console.warn("Não foi possível zerar as tentativas de login:", erroReset));
      return { ok: true };
    } catch (err) {
      console.error("Erro no login:", err);
      if (String(err.code || "").startsWith("turnstile/")) return { ok: false, message: err.message };
      if (err.code === "auth/user-not-found") {
        return {
          ok: false,
          message: "Conta não encontrada. Cadastre-se para criar seu acesso.",
        };
      }
      if (["auth/invalid-credential", "auth/invalid-login-credentials", "auth/wrong-password", "auth/user-not-found", "auth/too-many-requests"].includes(err.code)) {
        try {
          const resultado = await chamarLoginAttempt({ action: "fail", email: emailNormalizado });
          if (resultado?.tentativas > 0) {
            if (resultado.bloqueado) {
              return {
                ok: false,
                tentativas: resultado.tentativas,
                bloqueado: true,
                message: MENSAGEM_LIMITE_TENTATIVAS,
              };
            }
            if (err.code === "auth/too-many-requests") {
              return {
                ok: false,
                tentativas: resultado.tentativas,
                bloqueado: false,
                message: `Falha registrada (${resultado.tentativas}/${resultado.limiteTentativas || MAX_TENTATIVAS_LOGIN}). Ao atingir o limite, o acesso só poderá ser liberado pelo Admin ou Núcleo.`,
              };
            }
            const limiteTentativas = Number(resultado.limiteTentativas) || MAX_TENTATIVAS_LOGIN;
            const restantes = Math.max(0, limiteTentativas - resultado.tentativas);
            return {
              ok: false,
              tentativas: resultado.tentativas,
              bloqueado: false,
              message: `Senha incorreta. Você tem mais ${restantes} ${restantes === 1 ? "tentativa" : "tentativas"} antes que sua conta seja bloqueada.`,
            };
          }
          if (err.code === "auth/too-many-requests") {
            return {
              ok: false,
              message: "Não foi possível registrar o bloqueio desta conta no banco. Procure o Admin ou o Núcleo.",
            };
          }
        } catch (erroContagem) {
          console.error("Erro ao registrar tentativa de login:", erroContagem);
          return {
            ok: false,
            message: erroContagem.message || "Não foi possível salvar as tentativas de login. Procure o Admin ou o Núcleo.",
          };
        }
      }
      const mensagens = {
        "auth/invalid-credential": "E-mail ou senha incorretos.",
        "auth/user-not-found": "Não existe uma conta com este e-mail.",
        "auth/wrong-password": "E-mail ou senha incorretos.",
        "auth/too-many-requests": "Não foi possível registrar o bloqueio desta conta no banco. Procure o Admin ou o Núcleo.",
        "auth/user-disabled": MENSAGEM_CONTA_BLOQUEADA,
        "auth/network-request-failed": "Falha de conexão com o Firebase Auth. Verifique sua internet e tente novamente.",
        "auth/invalid-email": "O formato do e-mail é inválido.",
      };
      return { ok: false, message: mensagens[err.code] || "Não foi possível autenticar. Tente novamente." };
    }
  }, []);

  const concluirPrimeiroAcesso = useCallback(async (novaSenha, tokenTurnstile) => {
    try {
      await validarTurnstile(tokenTurnstile);
      const firebaseUser = auth.currentUser;

      if (!firebaseUser) {
        throw new Error("Nenhum usuário autenticado.");
      }

      const userRef = doc(db, "users", firebaseUser.uid);
      const snap = await getDoc(userRef);

      if (!snap.exists()) {
        throw new Error("Cadastro do usuário não encontrado.");
      }

      const dados = snap.data();

      if (
        dados.origem !== "cadastro-manual" ||
        dados.primeiroAcessoConcluido === true
      ) {
        throw new Error("Este usuário não possui primeiro acesso pendente.");
      }

      await updatePassword(firebaseUser, novaSenha);

      await updateDoc(userRef, {
        primeiroAcessoConcluido: true,
        atualizadoEm: serverTimestamp(),
      });

      setUser((prev) => ({
        ...prev,
        primeiroAcessoConcluido: true,
      }));

      return { ok: true };
    } catch (err) {
      console.error("Erro ao concluir primeiro acesso:", err);

      let message = "Não foi possível atualizar sua senha. Tente novamente.";

      if (err.code === "auth/weak-password") {
        message = "A senha deve possuir pelo menos 6 caracteres.";
      } else if (err.code === "auth/requires-recent-login") {
        message = "Sua sessão expirou. Entre novamente.";
      } else if (err.message) {
        message = err.message;
      }

      return { ok: false, message };
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await signOut(auth);
      return { ok: true };
    } catch (err) {
      console.error("Erro ao sair:", err);
      return { ok: false, message: "Erro ao sair." };
    }
  }, []);

  const redefine = useCallback(async (email, tokenTurnstile) => {
    try {
      await validarTurnstile(tokenTurnstile);
      const estado = await chamarLoginAttempt({ action: "status", email: String(email || "").trim().toLowerCase() });
      if (estado.bloqueado) {
        return { ok: false, bloqueado: true, message: MENSAGEM_CONTA_BLOQUEADA };
      }
      const metodos = await fetchSignInMethodsForEmail(auth, email);
      if (metodos.includes("google.com") && !metodos.includes("password")) {
        return { ok: false, googleOnly: true };
      }
      await sendPasswordResetEmail(auth, email);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        message: err?.message || "Não foi possível enviar o e-mail.",
      };
    }
  }, []);

  const value = {
    user,
    loading,
    register,
    atualizarPerfil,
    atualizarUsername,
    vincularCPF,
    login,
    logout,
    redefine,
    concluirPrimeiroAcesso,
    aceitarTermos,
    primeiroAcessoPendente,
    cpfPendente,
    isAuthenticated: !!user,
    perfilIncompleto: !!user?.perfilIncompleto,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
