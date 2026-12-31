import { useState, useEffect, useCallback, useRef } from "react";
import { Lock, LogOut } from "lucide-react";

import { useAuth } from "./hooks/useAuth";
import AuthCard from "./components/auth/AuthCard";

import Home from "./pages/Home";
import CalendarPage from "./pages/Calendar";
import Reports from "./pages/Reports";
import Header from "./components/home/Header";
import ProfileModal from "./components/ProfileModal";
import DashboardPage from "./pages/DashboardPage";
import DashboardTour from "./components/dashboard/DashboardTour";
import { obterEtapasTour } from "./components/dashboard/dashboardTourSteps";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Redefine from "./pages/Redefine";
import PrimeiroAcesso from "./pages/PrimeiroAcesso";
import SeletorCargo from "./components/SeletorCargo";
import VincularCPF from "./pages/VincularCPF";
import NotFoundPage from "./pages/NotFound";
import ErrorSphere from "./components/ErrorSphere";
import TermsAcceptanceGate, { LegalDocumentPage } from "./components/privacy/LegalDocuments";
import { LEGAL_VERSION } from "./components/privacy/legalVersion";
import { validarTurnstile } from "./services/turnstile";
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  fetchSignInMethodsForEmail,
  setPersistence,
  signInWithCredential,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { auth, db } from "./services/firebase";
import {
  obterResultadoGoogleRedirect,
  temGoogleRedirectPendente,
} from "./services/googleRedirect";

import {
  parseTurmasPorUnidade,
  chaveTurma,
} from "./utils/turmas";
import { obterAnoLetivoAtual, obterValorPorAno } from "./utils/anoLetivo";

const CARGOS_VALIDOS = [
  "admin",
  "diretor",
  "direcao",
  "coordenador",
  "nucleo",
  "regional",
  "professor",
];

const CARGOS_DIRECAO = [
  "diretor",
  "direcao",
  "coordenador",
];

const CARGOS_ADMIN = ["admin"];
const CARGOS_REGIONAL = ["regional"];
const CARGOS_NUCLEO = ["nucleo"];
const CARGOS_PROF = ["professor"];

const TELAS_COM_MODAL = [
  "login",
  "register",
  "redefine",
  "auth",
  "auth-callback",
];

const TELAS_POS_LOGIN = ["home", ...TELAS_COM_MODAL];

const TELAS_VALIDAS = new Set([
  "home",
  ...TELAS_COM_MODAL,
  "admin",
  "direcao",
  "professor",
  "calendar",
  "reports",
  "termos",
  "privacidade",
]);

const HERO_IMAGE_LINKS = {
  salta: "https://id.gruposaltaedu.com/",
  atlas: "https://atlasedu.com.br/",
  agendaedu: "https://agendaedu.com/",
};

const DOMINIO_PERMITIDO = import.meta.env.VITE_DOMINIO_PERMITIDO || "@pensi.com.br";

function estaNoModoPwa() {
  return window.matchMedia("(display-mode: standalone)").matches
    || window.navigator.standalone === true;
}

function mensagemErroGoogleRedirect(error) {
  if (error?.code === "auth/unauthorized-domain") {
    return "Domínio não autorizado. Configure o domínio no Console do Firebase.";
  }
  if (error?.code === "auth/account-exists-with-different-credential") {
    return "Este e-mail já possui uma conta com senha. Entre com e-mail e senha e vincule o Google no seu perfil.";
  }
  if (error?.code === "auth/redirect-cancelled-by-user") {
    return "Login cancelado. Tente novamente.";
  }
  if (error?.code === "auth/network-request-failed") {
    return "Falha de conexão ao concluir o login com o Google. Verifique a internet e tente novamente.";
  }
  if (error?.code === "auth/operation-not-allowed") {
    return "O login com Google não está habilitado no Firebase.";
  }
  if (error?.code === "auth/web-storage-unsupported" || error?.code === "auth/operation-not-supported-in-this-environment") {
    return "Este ambiente não permite concluir o login com Google. Tente atualizar o PWA e entrar novamente.";
  }
  return "Não foi possível concluir o login com o Google. Tente novamente.";
}


function telaDoCargo(cargo) {
  if (CARGOS_ADMIN.includes(cargo)) return "admin";
  if (CARGOS_REGIONAL.includes(cargo)) return "admin";
  if (CARGOS_NUCLEO.includes(cargo)) return "admin";
  if (CARGOS_DIRECAO.includes(cargo)) return "direcao";

  return "professor";
}

function professorTemTurmaAtiva(user) {
  if (!user) return false;

  const anoLetivo = obterAnoLetivoAtual();
  const mapa = parseTurmasPorUnidade(
    obterValorPorAno(user.turmasPorAno, anoLetivo, user.turmas || "")
  );

  const inativasU = new Set(
    obterValorPorAno(user.unidadesInativasPorAno, anoLetivo, user.unidadesInativas || [])
  );
  const inativasT = new Set(
    obterValorPorAno(user.turmasInativasPorAno, anoLetivo, user.turmasInativas || [])
  );

  return Object.entries(mapa).some(([uni, turmas]) => {
    if (inativasU.has(uni)) return false;

    return turmas.some(
      (t) => !inativasT.has(chaveTurma(uni, t))
    );
  });
}

export default function App() {
  const {
    user,
    loading,
    logout,
    aceitarTermos,
    perfilIncompleto,
    primeiroAcessoPendente,
    cpfPendente,
  } = useAuth();

  const [screen, setScreen] = useState(() => {
    const path = window.location.pathname.replace(/^\/+|\/+$/g, "");
    return path || "home";
  });
  const [googleRedirectPendente, setGoogleRedirectPendente] = useState(() =>
    temGoogleRedirectPendente("login")
  );
  const [googleRedirectError, setGoogleRedirectError] = useState("");
  const [googleRedirectLink, setGoogleRedirectLink] = useState(null);
  const googleRedirectPromiseRef = useRef(null);

  const [profileOpen, setProfileOpen] = useState(false);
  const [transitioningRole, setTransitioningRole] = useState(false);
  const [tourActive, setTourActive] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [tourInteractions, setTourInteractions] = useState({});
  const [tourFinishedRoles, setTourFinishedRoles] = useState(() => new Set());

  useEffect(() => {
    if (!googleRedirectPendente) return undefined;

    let active = true;
    if (!googleRedirectPromiseRef.current) {
      googleRedirectPromiseRef.current = (async () => {
        try {
          const redirect = await obterResultadoGoogleRedirect();
          if (!redirect || redirect.source !== "login") {
            console.error("Retorno do login Google sem origem reconhecida.", {
              redirectRecebido: Boolean(redirect),
              fonteRecebida: redirect?.source || null,
            });
            return { error: "Não foi possível concluir o login com o Google. Tente novamente." };
          }
          if (redirect.error) {
            console.error("Firebase rejeitou o retorno do login Google:", {
              code: redirect.error.code || "",
              message: redirect.error.message || "",
            });
            if (redirect.error.code === "auth/account-exists-with-different-credential") {
              const email =
                redirect.error.customData?.email
                || GoogleAuthProvider.credentialFromError(redirect.error)?.email
                || "";
              if (email) {
                const methods = await fetchSignInMethodsForEmail(auth, email);
                if (methods.includes("password")) {
                  return {
                    error: "",
                    link: {
                      email,
                      credentialGoogle: GoogleAuthProvider.credentialFromError(redirect.error),
                    },
                  };
                }
              }
            }
            return { error: mensagemErroGoogleRedirect(redirect.error) };
          }
          await auth.authStateReady();
          const firebaseUser = redirect.result?.user || auth.currentUser;
          if (!firebaseUser) {
            console.error("O Firebase não retornou usuário após o redirecionamento Google.");
            return { error: "Não foi possível concluir o login com o Google. Tente novamente." };
          }

          if (!firebaseUser.email?.toLowerCase().endsWith(DOMINIO_PERMITIDO.toLowerCase())) {
            await signOut(auth);
            return { error: `Acesso negado. Use um e-mail ${DOMINIO_PERMITIDO}.` };
          }

          const perfilSnap = await getDoc(doc(db, "users", firebaseUser.uid));
          const perfil = perfilSnap.exists() ? perfilSnap.data() : null;
          if (!perfil || perfil.perfilIncompleto === true) {
            await signOut(auth);
            return { error: "Conta não cadastrada. Cadastre-se para criar seu acesso." };
          }
          if (perfil.acessoBloqueado === true || perfil.loginBloqueado === true) {
            await signOut(auth);
            return { error: "Conta bloqueada. Para acessar novamente, solicite o desbloqueio ao Admin ou ao Núcleo." };
          }
          return { error: "" };
        } catch (error) {
          console.error("Erro ao concluir login Google por redirecionamento:", error);
          await signOut(auth).catch((signOutError) => {
            console.error("Erro ao encerrar sessão após falha no login Google:", signOutError);
          });
          return { error: mensagemErroGoogleRedirect(error) };
        }
      })();
    }

    googleRedirectPromiseRef.current.then(({ error, link }) => {
      if (!active) return;
      setGoogleRedirectError(error);
      setGoogleRedirectLink(link || null);
      setGoogleRedirectPendente(false);
    });

    return () => { active = false; };
  }, [googleRedirectPendente]);

  const limparErroGoogleRedirect = useCallback(() => {
    setGoogleRedirectError("");
    setGoogleRedirectLink(null);
  }, []);

  const handleHomeGoogleLogin = useCallback(async (turnstileToken, pendingGoogle) => {
    try {
      if (!pendingGoogle) {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        const result = await signInWithPopup(auth, provider);
        const credential = GoogleAuthProvider.credentialFromResult(result);
        await setPersistence(auth, browserLocalPersistence);
        await signOut(auth);
        return {
          ok: true,
          pendingGoogle: {
            credential,
            email: result.user.email || "",
          },
        };
      }

      await validarTurnstile(turnstileToken);
      const credentialResult = await signInWithCredential(auth, pendingGoogle.credential);
      const firebaseUser = credentialResult.user;
      if (!firebaseUser.email?.toLowerCase().endsWith(DOMINIO_PERMITIDO.toLowerCase())) {
        await signOut(auth);
        return { ok: false, message: `Use um e-mail ${DOMINIO_PERMITIDO} para entrar.` };
      }
      const perfilSnap = await getDoc(doc(db, "users", firebaseUser.uid));
      const perfil = perfilSnap.exists() ? perfilSnap.data() : null;
      if (!perfil || perfil.perfilIncompleto === true) {
        await signOut(auth);
        return { ok: false, message: "Conta não cadastrada. Cadastre-se para criar seu acesso." };
      }
      if (perfil.acessoBloqueado === true || perfil.loginBloqueado === true) {
        await signOut(auth);
        return { ok: false, message: "Conta bloqueada. Solicite desbloqueio ao Admin ou ao Núcleo." };
      }
      return { ok: true };
    } catch (error) {
      console.error("Erro no login Google da home:", error);
      if (String(error?.code || "").startsWith("turnstile/")) {
        await signOut(auth);
        return { ok: false, message: error.message };
      }
      if (error?.code === "auth/popup-closed-by-user") {
        return { ok: false, message: "Login cancelado. Tente novamente." };
      }
      return { ok: false, message: "Não foi possível entrar com o Google. Tente novamente." };
    }
  }, []);

  const [calendarContext, setCalendarContext] = useState({
    disciplinaKey: null,
    ano: "2026",
    unidade: null,
    turma: null,
    perfil: null,
    syncId: null,
  });

  const [perfilAtivo, setPerfilAtivoState] = useState(null);

  const uidAtualRef = useRef(null);

  const setPerfilAtivo = useCallback(
    (cargo) => setPerfilAtivoState(cargo),
    []
  );

  const navigate = useCallback(
    (target, key, ano, unidade, turma, perfil, syncId) => {
      if (target === "calendar") {
        setCalendarContext({
          disciplinaKey: key,
          ano: ano || "2026",
          unidade: unidade || null,
          turma: turma || null,
          perfil: perfil || null,
          syncId: syncId || null,
        });
      }

      const pwaLogin = target === "login" && estaNoModoPwa();
      const path = target === "home"
        ? "/"
        : pwaLogin
          ? "/login?pwa=1"
          : `/${target}`;

      if (target === "login") {
        window.history.replaceState({}, "", path);
      } else {
        window.history.pushState({}, "", path);
      }
      setScreen(target);
    },
    []
  );

  const iniciarTour = () => {
    if (!perfilAtivo) return;
    setTourActive(true);
    setTourStep(0);
    setTourInteractions({});
    const telaInicial = telaDoCargo(perfilAtivo);
    if (screen !== telaInicial) navigate(telaInicial);
  };

  const registrarInteracaoTour = (interacao) => {
    setTourInteractions((atuais) => ({ ...atuais, [interacao]: true }));
  };

  const concluirTour = async () => {
    if (!user?.uid || !perfilAtivo) throw new Error("Não foi possível identificar sua conta e seu perfil.");
    const roleKey = String(perfilAtivo).toLowerCase();
    const toursConcluidosPorCargo = {
      ...(user.toursConcluidosPorCargo || {}),
      [roleKey]: true,
    };
    const cargos = [...new Set([
      ...(Array.isArray(user.cargos) ? user.cargos : []),
      user.cargo,
      roleKey,
    ].filter(Boolean).map((cargo) => String(cargo).toLowerCase()))];
    const todosOsPerfisVisitados = cargos.every((cargo) => toursConcluidosPorCargo[cargo]);
    const atualizacao = { toursConcluidosPorCargo };
    if (user.tourInicialPendente === true) {
      atualizacao.tourInicialPendente = !todosOsPerfisVisitados;
    }

    await updateDoc(doc(db, "users", user.uid), atualizacao);
    setTourFinishedRoles((finished) => new Set([...finished, `${user.uid}:${roleKey}`]));
    setTourActive(false);
    setTourStep(0);
    setTourInteractions({});
    const telaInicial = telaDoCargo(perfilAtivo);
    if (screen !== telaInicial) navigate(telaInicial);
  };

  const continuarTour = async () => {
    setTourActive(true);
    const etapas = obterEtapasTour(perfilAtivo);
    const proximoStep = tourStep + 1;
    if (proximoStep >= etapas.length) {
      await concluirTour();
      return;
    }

    setTourStep(proximoStep);
    if (etapas[proximoStep]?.view === "calendar") {
      navigate("calendar", "matematica", "2027", "Unidade Aurora", "7º ano A", perfilAtivo, "tour-demo");
      return;
    }
    const telaInicial = telaDoCargo(perfilAtivo);
    if (screen !== telaInicial) navigate(telaInicial);
  };

  const voltarInicioTour = () => {
    setTourStep(1);
    navigate(telaDoCargo(perfilAtivo));
  };

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname.replace(/^\/+|\/+$/g, "");
      setScreen(path || "home");
    };

    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  useEffect(() => {
    if (
      loading
      || user
      || !estaNoModoPwa()
      || ["login", "register", "redefine", "auth", "auth-callback"].includes(screen)
    ) {
      return;
    }

    navigate("login");
  }, [loading, user, screen, navigate]);

  useEffect(() => {
    if (!transitioningRole || !perfilAtivo || telaDoCargo(perfilAtivo) !== screen) return undefined;
    const timer = window.setTimeout(() => setTransitioningRole(false), 280);
    return () => window.clearTimeout(timer);
  }, [transitioningRole, perfilAtivo, screen]);

  useEffect(() => {
    const uid = user?.uid || null;

    if (uidAtualRef.current !== uid) {
      uidAtualRef.current = uid;
      setPerfilAtivoState(null);
    }
  }, [user?.uid]);

  const cargosValidos = [...new Set([
    ...(Array.isArray(user?.cargos) ? user.cargos : []),
    user?.cargo,
  ].filter(Boolean).map((c) => String(c).toLowerCase()))].filter((c) =>
    CARGOS_VALIDOS.includes(c)
  );
  const tourRoleKey = String(perfilAtivo || "").toLowerCase();
  const homeTourScreen = perfilAtivo ? telaDoCargo(perfilAtivo) : "";
  const tourAutoPending = Boolean(
    user?.uid
    && perfilAtivo
    && screen === homeTourScreen
    && user.tourInicialPendente === true
    && !user.toursConcluidosPorCargo?.[tourRoleKey]
    && !tourFinishedRoles.has(`${user.uid}:${tourRoleKey}`)
  );
  const tourVisible = tourActive || tourAutoPending;
  const tourEtapa = obterEtapasTour(perfilAtivo)[tourStep];

  const temMultiplosCargos = cargosValidos.length > 1;

  const precisaEscolherCargo =
    !!user && !perfilAtivo && temMultiplosCargos;

  const ehSomenteProfessor =
    cargosValidos.length === 1 &&
    cargosValidos[0] === "professor";

  const professorBloqueado =
    !!user &&
    ehSomenteProfessor &&
    !professorTemTurmaAtiva(user);

  const isGestorAdmin = () =>
    ["admin", "regional", "nucleo"].includes(perfilAtivo);

  const isDirecao = () =>
    CARGOS_DIRECAO.includes(perfilAtivo);

  const isProfessor = () =>
    CARGOS_PROF.includes(perfilAtivo);

  // PERFIL INCOMPLETO
  useEffect(() => {
    if (
      loading ||
      googleRedirectPendente ||
      !user ||
      !perfilIncompleto ||
      primeiroAcessoPendente
    ) {
      return;
    }

    if (precisaEscolherCargo) return;
    if (professorBloqueado) return;

    if (
      ["professor", "admin", "direcao", "calendar", "reports"].includes(
        screen
      )
    ) {
      navigate("register");
    }
  }, [
    loading,
    googleRedirectPendente,
    user,
    perfilIncompleto,
    primeiroAcessoPendente,
    screen,
    precisaEscolherCargo,
    professorBloqueado,
    navigate,
  ]);

  // REDIRECIONAMENTO POR CARGO
  useEffect(() => {
    if (
      loading ||
      googleRedirectPendente ||
      googleRedirectError ||
      !user ||
      perfilIncompleto ||
      primeiroAcessoPendente
    ) {
      return;
    }

    if (precisaEscolherCargo) return;
    if (professorBloqueado) return;

    if (!perfilAtivo && cargosValidos.length === 1) {
      setPerfilAtivo(cargosValidos[0]);
      return;
    }

    if (!perfilAtivo) return;
    if (!TELAS_POS_LOGIN.includes(screen)) return;

    navigate(telaDoCargo(perfilAtivo));
  }, [
    loading,
    googleRedirectPendente,
    googleRedirectError,
    user,
    perfilIncompleto,
    primeiroAcessoPendente,
    screen,
    perfilAtivo,
    cargosValidos.length,
    precisaEscolherCargo,
    professorBloqueado,
    navigate,
    setPerfilAtivo,
  ]);

  const handleSelecionarPerfil = (cargo) => {
    setTransitioningRole(true);
    setPerfilAtivo(cargo);
    navigate(telaDoCargo(cargo));
  };

  const sairDaSelecaoDePerfil = async () => {
    const resultado = await logout();
    if (!resultado?.ok) return resultado;
    setPerfilAtivoState(null);
    navigate("login");
    return resultado;
  };

  const showHeader = ![
    "login",
    "register",
    "redefine",
    "professor",
    "admin",
    "direcao",
    "calendar",
    "auth",
    "auth-callback",
    "termos",
    "privacidade",
  ].includes(screen);

  const aguardandoRedirecionamento =
    !!user &&
    !googleRedirectPendente &&
    !googleRedirectError &&
    !perfilIncompleto &&
    !primeiroAcessoPendente &&
    !professorBloqueado &&
    !precisaEscolherCargo &&
    cargosValidos.length > 0 &&
    TELAS_POS_LOGIN.includes(screen);

  // LOADING
  if (loading || googleRedirectPendente || aguardandoRedirecionamento || transitioningRole) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8f9fa]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-[3px] border-black border-t-pensi-yellow rounded-full animate-spin" />

          <span className="text-[12px] font-medium text-gray-500">
            Carregando...
          </span>
        </div>
      </div>
    );
  }

  if (
    !googleRedirectPendente &&
    !googleRedirectError &&
    user &&
    !perfilIncompleto &&
    user.versaoTermosAceitos !== LEGAL_VERSION &&
    !["termos", "privacidade"].includes(screen)
  ) {
    return (
      <TermsAcceptanceGate
        onAccept={aceitarTermos}
        onLogout={async () => {
          const result = await logout();
          if (!result?.ok) return result;
          navigate("login");
          return result;
        }}
      />
    );
  }

  // PRIMEIRO ACESSO
  if (!googleRedirectPendente && !googleRedirectError && primeiroAcessoPendente) {
    return <PrimeiroAcesso />;
  }

  // CONTA PÚBLICA SEM CPF VINCULADO
  if (
    !googleRedirectPendente &&
    !googleRedirectError &&
    user &&
    !perfilIncompleto &&
    cpfPendente
  ) {
    return <VincularCPF />;
  }

  // PROFESSOR SEM TURMAS ATIVAS
  if (!googleRedirectPendente && !googleRedirectError && professorBloqueado) {
    const sairDaConta = async () => {
      await logout();
      navigate("login");
    };

    return (
      <main className="relative isolate min-h-screen flex items-center justify-center bg-[#F1F2F4] px-4 sm:px-6 py-12">
        <AuthCard maxWidth="max-w-[540px]">
          <div className="flex flex-col items-center text-center mt-4">
            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 border border-red-100 text-red-600">
              <Lock className="w-7 h-7" strokeWidth={2.5} />
            </div>

            <div className="flex flex-col items-center mb-5">
              <div className="transform -rotate-2">
                <h1 className="text-[36px] sm:text-[42px] font-black tracking-[-0.04em] leading-[0.95] text-[#111111] uppercase">
                  Acesso
                </h1>
              </div>
              <h1 className="text-[36px] sm:text-[42px] font-black tracking-[-0.04em] leading-[0.95] uppercase transform rotate-2 mt-2">
                <span className="bg-pensi-yellow px-3 py-1 inline-block text-[#111111]">
                  desativado.
                </span>
              </h1>
            </div>

            <p className="text-[14px] sm:text-[15px] font-medium leading-relaxed text-gray-500 max-w-[380px]">
              Sua conta de professor está sem unidades ou turmas ativas
              no momento. Entre em contato com a coordenação para
              reativar seu acesso.
            </p>

            <button
              type="button"
              onClick={sairDaConta}
              className="w-full mt-8 flex items-center justify-center gap-2 bg-[#111111] text-white rounded-2xl px-5 py-4 text-[14px] font-bold hover:bg-black transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" strokeWidth={2.5} />
              Sair
            </button>
          </div>
        </AuthCard>
      </main>
    );
  }

  if (!TELAS_VALIDAS.has(screen)) {
    return <NotFoundPage />;
  }

  const handleNavigate = (card) => {
    if (!card) return;

    onNavigate(
      "calendar",
      card.key,
      card.ano || "2026",
      card.unidade,
      card.turma
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f8f9fa]">
      {precisaEscolherCargo && !["termos", "privacidade"].includes(screen) && (
        <SeletorCargo
          cargos={cargosValidos}
          onSelect={handleSelecionarPerfil}
          onBack={sairDaSelecaoDePerfil}
        />
      )}

      {showHeader && (
        <Header
          publicView={screen === "home"}
          onReports={() => navigate("reports")}
          onAdmin={() => navigate("admin")}
          onProfile={() => setProfileOpen(true)}
          onLogin={() => navigate("login")}
          onRegister={() => navigate("register")}
        />
      )}

      <main className="flex-1">
        {screen === "home" && (
          <Home
            onLogin={() => navigate("login")}
            onGoogleLogin={handleHomeGoogleLogin}
            onRegister={() => navigate("register")}
            heroImageLinks={HERO_IMAGE_LINKS}
          />
        )}

        {screen === "termos" && (
          <LegalDocumentPage type="termos" onBack={() => navigate("home")} />
        )}

        {screen === "privacidade" && (
          <LegalDocumentPage type="privacidade" onBack={() => navigate("home")} />
        )}

        {screen === "professor" && isProfessor() && (
          <DashboardPage
            onNavigate={navigate}
            perfilAtivo={perfilAtivo}
            perfisDisponiveis={cargosValidos}
            onSwitchProfile={() => setPerfilAtivoState(null)}
            tourActive={tourVisible}
            tourView={tourEtapa?.view}
            onStartTour={iniciarTour}
            onTourInteraction={registrarInteracaoTour}
          />
        )}

        {screen === "login" && (
          <Login
            onNavigate={navigate}
            googleRedirectError={googleRedirectError}
            googleRedirectLink={googleRedirectLink}
            onClearGoogleRedirectError={limparErroGoogleRedirect}
          />
        )}

        {screen === "register" && (
          <Register onNavigate={navigate} />
        )}

        {screen === "redefine" && (
          <Redefine onNavigate={navigate} />
        )}

        {screen === "calendar" && (
          <CalendarPage
            disciplinaKey={calendarContext.disciplinaKey}
            ano={calendarContext.ano}
            unidadePreSelecionada={calendarContext.unidade}
            turmaPreSelecionada={calendarContext.turma}
            perfilAtivo={calendarContext.perfil}
            sincronismoId={calendarContext.syncId}
            tourDemo={tourVisible && tourEtapa?.view === "calendar"}
            onTourInteraction={registrarInteracaoTour}
            onBack={tourVisible ? voltarInicioTour : () => navigate(user ? telaDoCargo(perfilAtivo || user.cargo || user.cargos?.[0]) : "home")}
          />
        )}

        {screen === "reports" && (
          <Reports onBack={() => navigate("home")} />
        )}

        {screen === "admin" && isGestorAdmin() && (
          <DashboardPage
            onNavigate={navigate}
            perfilAtivo={perfilAtivo}
            perfisDisponiveis={cargosValidos}
            onSwitchProfile={() => setPerfilAtivoState(null)}
            tourActive={tourVisible}
            tourView={tourEtapa?.view}
            onStartTour={iniciarTour}
            onTourInteraction={registrarInteracaoTour}
          />
        )}

        {screen === "direcao" && isDirecao() && (
          <DashboardPage
            onNavigate={navigate}
            perfilAtivo={perfilAtivo}
            perfisDisponiveis={cargosValidos}
            onSwitchProfile={() => setPerfilAtivoState(null)}
            tourActive={tourVisible}
            tourView={tourEtapa?.view}
            onStartTour={iniciarTour}
            onTourInteraction={registrarInteracaoTour}
          />
        )}

        {screen === "admin" && !isGestorAdmin() && (
          <AcessoNegado
            requiresLogin={!user}
            onLogin={() => navigate("login")}
            onVoltar={() => navigate("home")}
          />
        )}

        {screen === "direcao" && !isDirecao() && (
          <AcessoNegado
            requiresLogin={!user}
            onLogin={() => navigate("login")}
            onVoltar={() => navigate("home")}
          />
        )}

        {screen === "professor" && !isProfessor() && (
          <AcessoNegado
            requiresLogin={!user}
            onLogin={() => navigate("login")}
            onVoltar={() => navigate("home")}
          />
        )}
      </main>

      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
      />
      {tourVisible && (
        <DashboardTour
          role={perfilAtivo}
          step={tourStep}
          interactions={tourInteractions}
          onContinue={continuarTour}
          onSkip={concluirTour}
        />
      )}
    </div>
  );
}
function AcessoNegado({ requiresLogin, onLogin, onVoltar }) {
  return (
    <main className="not-found-page">
      <div className="not-found-content" role="alert">
        <ErrorSphere />
        <span className="not-found-badge">Acesso negado</span>
        <h1>
          {requiresLogin
            ? "Entre para acessar esta página."
            : "Você não tem acesso a esta página."}
        </h1>
        <p className="not-found-message">
          {requiresLogin
            ? "Faça login na sua conta para acessar os painéis de administrador ou professor."
            : "Seu perfil não tem permissão para acessar este conteúdo. Volte à página inicial e escolha uma área disponível para você."}
        </p>
        {requiresLogin && (
          <button
            type="button"
            onClick={onLogin}
            className="access-denied-login"
          >
            Entrar na plataforma <span aria-hidden="true">→</span>
          </button>
        )}
        <button
          type="button"
          onClick={onVoltar}
          className="not-found-home-link"
        >
          Voltar à página inicial
        </button>
      </div>
    </main>
  );
}
