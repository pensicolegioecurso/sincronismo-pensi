
import { createContext, useState, useEffect, useCallback } from "react";

import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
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
import { httpsCallable } from "firebase/functions";
import { functions } from "../../services/firebase";
import { ouvirChecksDoProfessor } from "../../services/firestoreChecks";
import { normalizarCPF, validarCPF } from "../../services/cpfService";

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [checksSet, setChecksSet] = useState(new Set());

  const primeiroAcessoPendente =
    user?.origem === "cadastro-manual" &&
    user?.primeiroAcessoConcluido !== true;

  const cpfPendente =
    !!user &&
    user?.perfilIncompleto !== true &&
    user?.origem !== "cadastro-manual" &&
    user?.cpfVinculado !== true;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setUser(null);
        setChecksSet(new Set());
        setLoading(false);
        return;
      }

      setLoading(true);

      try {
        const userRef = doc(db, "users", firebaseUser.uid);
        const snap = await getDoc(userRef);

        if (snap.exists()) {
          setUser({
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            ...snap.data(),
          });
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
      } catch (err) {
        console.error("Erro ao buscar dados do usuário:", err);

        setUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          perfilIncompleto: true,
          cpfVinculado: false,
        });
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user?.uid) {
      setChecksSet(new Set());
      return;
    }

    const unsubscribe = ouvirChecksDoProfessor(user.uid, (checks) => {
      setChecksSet(checks);
    });

    return () => unsubscribe();
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) return undefined;
    return onSnapshot(doc(db, "users", user.uid), (snapshot) => {
      if (!snapshot.exists()) return;
      setUser((atual) => atual?.uid === user.uid
        ? { ...atual, ...snapshot.data(), uid: user.uid, email: atual.email }
        : atual);
    }, (error) => console.error("Erro ao atualizar o perfil em tempo real:", error));
  }, [user?.uid]);

  const register = useCallback(async ({
    nome,
    email,
    senha,
    disciplinas,
    unidade,
    series,
    turmas,
  }) => {
    try {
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
        criadoEm: serverTimestamp(),
      };

      await setDoc(doc(db, "users", firebaseUser.uid), userData);

      setUser({
        ...userData,
        uid: firebaseUser.uid,
        email,
      });

      return { ok: true, user: firebaseUser, uid: firebaseUser.uid };
    } catch (err) {
      console.error("Erro no register:", err);

      let message = "Não foi possível criar a conta.";

      if (err.code === "auth/email-already-in-use") {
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
        cpfVinculado: false,
        perfilIncompleto: false,
        primeiroAcessoConcluido: true,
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

  const vincularCPF = useCallback(async (valor) => {
    try {
      const firebaseUser = auth.currentUser;

      if (!firebaseUser) {
        throw new Error("Nenhum usuário autenticado.");
      }

      const cpf = normalizarCPF(valor);

      if (!validarCPF(cpf)) {
        throw new Error("O CPF informado é inválido.");
      }

      const cpfRef = doc(db, "cpfs", cpf);
      const userRef = doc(db, "users", firebaseUser.uid);

      const { runTransaction } = await import("firebase/firestore");

      await runTransaction(db, async (transaction) => {
        const [cpfSnap, userSnap] = await Promise.all([
          transaction.get(cpfRef),
          transaction.get(userRef),
        ]);

        if (!userSnap.exists()) {
          throw new Error("Perfil do usuário não encontrado.");
        }

        if (!cpfSnap.exists()) {
          throw new Error(
            "CPF não autorizado. Solicite à administração o pré-cadastro do seu CPF."
          );
        }

        const dadosCPF = cpfSnap.data();

        if (dadosCPF.origem !== "cadastro-cpf") {
          throw new Error("Este CPF não está liberado para cadastro público.");
        }

        if (dadosCPF.uid) {
          throw new Error("Este CPF já está vinculado a uma conta.");
        }

        transaction.update(userRef, {
          cpf,
          cpfVinculado: true,
          atualizadoEm: serverTimestamp(),
        });

        transaction.update(cpfRef, {
          uid: firebaseUser.uid,
          origem: "pre-cadastro-vinculado",
          atualizadoEm: serverTimestamp(),
        });
      });

      setUser((prev) => ({
        ...prev,
        cpf,
        cpfVinculado: true,
      }));

      return { ok: true };
    } catch (err) {
      console.error("Erro ao vincular CPF:", err);

      return {
        ok: false,
        message: err.message || "Não foi possível vincular o CPF.",
      };
    }
  }, []);

  const login = useCallback(async (email, senha) => {
    const emailNormalizado = String(email || "").trim().toLowerCase();
    const consultarEstado = httpsCallable(functions, "consultarEstadoLogin");
    const registrarFalha = httpsCallable(functions, "registrarFalhaLogin");
    try {
      // A consulta do bloqueio é complementar: indisponibilidade/CORS da Function
      // não pode impedir a autenticação normal do Firebase Auth.
      let estado = null;
      try {
        estado = (await consultarEstado({ email: emailNormalizado })).data;
      } catch (erroEstado) {
        console.warn("Não foi possível consultar o bloqueio de login:", erroEstado);
      }
      if (estado?.bloqueado) return { ok: false, bloqueado: true, tentativas: 5, message: "Acesso bloqueado após 5 tentativas. Peça à direção, coordenação, ao Núcleo ou ao Admin para desbloquear." };
      await signInWithEmailAndPassword(auth, emailNormalizado, senha);
      httpsCallable(functions, "limparTentativasLogin")({}).catch((erroReset) => console.warn("Não foi possível zerar as tentativas de login:", erroReset));
      return { ok: true };
    } catch (err) {
      console.error("Erro no login:", err);
      if (["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found"].includes(err.code)) {
        try {
          const resultado = (await registrarFalha({ email: emailNormalizado })).data;
          if (resultado?.tentativas > 0) {
            const bloqueio = resultado.bloqueado ? " Acesso bloqueado; procure a direção, coordenação, o Núcleo ou o Admin." : "";
            return { ok: false, tentativas: resultado.tentativas, bloqueado: resultado.bloqueado, message: `Senha incorreta. Tentativa ${resultado.tentativas} de 5.${bloqueio}` };
          }
        } catch (erroContagem) { console.error("Erro ao registrar tentativa de login:", erroContagem); }
      }
      const mensagens = {
        "auth/invalid-credential": "E-mail ou senha incorretos.",
        "auth/user-not-found": "Não existe uma conta com este e-mail.",
        "auth/wrong-password": "E-mail ou senha incorretos.",
        "auth/too-many-requests": "Muitas tentativas. Aguarde alguns minutos ou solicite o desbloqueio à gestão.",
        "auth/user-disabled": "Acesso bloqueado após 5 tentativas. Peça à direção, coordenação, ao Núcleo ou ao Admin para desbloquear.",
        "auth/network-request-failed": "Falha de conexão com o Firebase Auth. Verifique sua internet e tente novamente.",
        "auth/invalid-email": "O formato do e-mail é inválido.",
      };
      return { ok: false, message: mensagens[err.code] || "Não foi possível autenticar. Tente novamente." };
    }
  }, []);

  const concluirPrimeiroAcesso = useCallback(async (novaSenha) => {
    try {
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

  const redefine = useCallback(async (email) => {
    try {
      await sendPasswordResetEmail(auth, email);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        message: "Não foi possível enviar o e-mail.",
      };
    }
  }, []);

  const value = {
    user,
    loading,
    checksSet,
    setChecksSet,
    register,
    atualizarPerfil,
    atualizarUsername,
    vincularCPF,
    login,
    logout,
    redefine,
    concluirPrimeiroAcesso,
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
