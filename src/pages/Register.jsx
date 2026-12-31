import { useState, useMemo, useEffect } from "react";
import { useAuth } from "../hooks/useAuth";
import { useMaterias } from "../hooks/useMaterias";
import { useDadosCadastroPublicos } from "../hooks/useDadosCadastroPublicos";
import { obterAnoLetivoAtual } from "../utils/anoLetivo";
import { validarEmailInstitucional } from "../utils/validators";
import {
  formatarCPF,
  mascararCPF,
  normalizarCPF,
  validarCPF,
  verificarCPFPreCadastradoPublico,
} from "../services/cpfService";
import {
  definirCooldownLocal,
  limparFalhaLocal,
  obterCooldownRestanteMs,
  permitirAcaoLocal,
  registrarFalhaLocal,
} from "../utils/actionRateLimit";

import { signOut } from "firebase/auth";
import { auth, db } from "../services/firebase";
import { doc, getDoc } from "firebase/firestore";

import {
  Mail, Lock, User, ArrowRight, Eye, EyeOff, BookOpen, MapPin, Users,
  ShieldCheck, CheckCircle2, GraduationCap,
} from "lucide-react";

import AuthBackButton from "../components/auth/AuthBackButton";
import AuthCard from "../components/auth/AuthCard";
import AuthError from "../components/auth/AuthError";
import AuthFormField from "../components/auth/AuthFormField";
import AuthSidePanel from "../components/auth/AuthSidePanel";
import AuthGoogleButton from "../components/auth/AuthGoogleButton";
import AuthDivider from "../components/auth/AuthDivider";
import RegisterProgress from "../components/register/RegisterProgress";
import RegisterPasswordStrength from "../components/register/RegisterPasswordStrength";
import RegisterSelectionGroup from "../components/register/RegisterSelectionGroup";
import RegisterCountBadge from "../components/register/RegisterCountBadge";
import RegisterGoogleBanner from "../components/register/RegisterGoogleBanner";
import TurnstileChallenge from "../components/auth/TurnstileChallenge";
import AuthLegalLinks from "../components/auth/AuthLegalLinks";
import { validarTurnstile } from "../services/turnstile";
import {
  iniciarGoogleRedirect,
  obterResultadoGoogleRedirect,
} from "../services/googleRedirect";
import { TermsConsentCheckbox } from "../components/privacy/LegalDocuments";
import { LEGAL_VERSION } from "../components/privacy/legalVersion";

const DOMINIO_PERMITIDO = import.meta.env.VITE_DOMINIO_PERMITIDO || "@pensi.com.br";
const GOOGLE_REGISTRATION_PENDING_KEY = "sincronismo-google-registration-pending";
const RATE_LIMIT_KEY = "register-cpf-check";

function estaNoModoPwa() {
  const previewPwa = new URLSearchParams(window.location.search).get("pwa") === "1";
  return previewPwa
    || window.matchMedia("(display-mode: standalone)").matches
    || window.navigator.standalone === true;
}

function traduzirErro(error, padrao) {
  if (error?.code === "permission-denied") {
    return "Sem permissão para validar o CPF. Verifique os dados e tente novamente.";
  }
  return error?.message || padrao;
}

export default function Register({ onNavigate }) {
  const anoLetivo = obterAnoLetivoAtual();
  const pwaMode = estaNoModoPwa();
  const { register, atualizarPerfil, vincularCPF, aceitarTermos, user } = useAuth();
  const {
    unidades: unidadesDisponiveis,
    carregandoUnidades,
    unidadesCarregadas,
    carregarUnidades,
    carregarSegmentos,
    carregarMateriasSegmentos,
    carregarTurmas,
    getMateriasSegmentosPorUnidade,
    getSegmentosPorMateriaEUnidade,
    getTurmasPorUnidadesESeries,
    carregandoSegmentosDaUnidade,
    temSegmentosCarregadosDaUnidade,
    carregandoMateriasSegmentosDaUnidade,
    temMateriasSegmentosCarregadasDaUnidade,
    carregandoTurmasDaUnidade,
    temTurmasCarregadasDaUnidade,
    obterErro: obterErroDadosCadastro,
  } = useDadosCadastroPublicos();

  // Passo 0 = Validação obrigatória de CPF; 1 = Dados/Google; 2 = Unidades; 3 = Matérias; 4 = Séries/Turmas
  const [baseStep, setBaseStep] = useState(0);
  const [parIdx, setParIdx] = useState(0);
  const [subStep, setSubStep] = useState(null);
  const { materias, carregandoMaterias } = useMaterias({ enabled: baseStep === 3, anoLetivo });

  const [cpf, setCpf] = useState("");
  const [cpfTicket, setCpfTicket] = useState(null);
  const [cooldownSegundos, setCooldownSegundos] = useState(() =>
    Math.ceil(obterCooldownRestanteMs(RATE_LIMIT_KEY) / 1000)
  );

  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [senha2, setSenha2] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [mostrarSenha2, setMostrarSenha2] = useState(false);

  const [disciplinasPorUnidade, setDisciplinasPorUnidade] = useState({});
  const [unidades, setUnidades] = useState([]);
  const [selecoesPorPar, setSelecoesPorPar] = useState({});

  const [googleUser, setGoogleUser] = useState(null);
  const [termosAceitos, setTermosAceitos] = useState(false);
  const [erro, setErro] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const renovarTurnstile = () => { setTurnstileToken(""); setTurnstileResetKey((key) => key + 1); };

  useEffect(() => {
    let active = true;
    obterResultadoGoogleRedirect().then(async (redirect) => {
      if (!active || !redirect || redirect.source !== "register") return;
      if (redirect.error) {
        setErro("Não foi possível entrar com o Google. Tente novamente.");
        return;
      }
      if (!redirect.result) {
        setErro("Não foi possível concluir o login com o Google. Tente novamente.");
        return;
      }

      let pending = null;
      try {
        pending = JSON.parse(window.sessionStorage.getItem(GOOGLE_REGISTRATION_PENDING_KEY) || "null");
      } catch {
        pending = null;
      }
      window.sessionStorage.removeItem(GOOGLE_REGISTRATION_PENDING_KEY);

      if (!pending) {
        setErro("Não foi possível recuperar os dados do cadastro. Tente novamente.");
        return;
      }

      setCpf(pending.cpf || "");
      setCpfTicket(pending.cpfTicket || null);

      const gUser = redirect.result.user;
      if (!gUser.email || !gUser.email.toLowerCase().endsWith(DOMINIO_PERMITIDO.toLowerCase())) {
        await signOut(auth);
        setErro(`Acesso negado. Use um e-mail ${DOMINIO_PERMITIDO}.`);
        return;
      }

      const perfilExistente = await getDoc(doc(db, "users", gUser.uid));
      if (perfilExistente.exists() && perfilExistente.data().perfilIncompleto !== true && perfilExistente.data().cpfVinculado === true) {
        if (perfilExistente.data().versaoTermosAceitos !== LEGAL_VERSION) {
          const resultadoAceite = await aceitarTermos();
          if (!resultadoAceite?.ok) throw new Error(resultadoAceite?.message || "Não foi possível registrar sua aceitação.");
        }
        onNavigate("home");
        return;
      }

      setGoogleUser(gUser);
      setNome(gUser.displayName || "");
      setEmail(gUser.email || "");
      setBaseStep(2);
    }).catch((error) => {
      if (!active) return;
      setErro(traduzirErro(error, "Não foi possível entrar com Google."));
    });

    return () => {
      active = false;
    };
  }, [aceitarTermos, onNavigate]);

  const cpfVerificado = Boolean(
    cpfTicket?.verificationTicket &&
    cpfTicket.cpfNormalizado === normalizarCPF(cpf)
  );

  useEffect(() => {
    if (cooldownSegundos <= 0) return undefined;
    const timer = setInterval(() => {
      const restante = Math.ceil(obterCooldownRestanteMs(RATE_LIMIT_KEY) / 1000);
      setCooldownSegundos(restante);
    }, 500);
    return () => clearInterval(timer);
  }, [cooldownSegundos]);

  useEffect(() => {
    if (googleLoading) return;
    if (user?.perfilIncompleto && !googleUser) {
      setGoogleUser({
        uid: user.uid,
        email: user.email,
        displayName: user.nome || "",
      });
      setNome(user.nome || "");
      setEmail(user.email || "");
      setBaseStep((prev) => (prev === 0 ? 0 : 2));
    }
  }, [user, googleUser, googleLoading]);

  const disciplinasLista = useMemo(() => materias.map((item) => [item.key, item.nome]), [materias]);

  const nomeDisciplina = useMemo(() => {
    const mapa = {};
    disciplinasLista.forEach(([key, nomeItem]) => {
      mapa[key] = nomeItem;
    });
    return mapa;
  }, [disciplinasLista]);

  const pares = useMemo(() => {
    const lista = [];
    unidades.forEach((unidade) => {
      (disciplinasPorUnidade[unidade] || []).forEach((disciplina) => {
        lista.push({ disciplina, unidade });
      });
    });
    return lista;
  }, [disciplinasPorUnidade, unidades]);

  const disciplinas = useMemo(() => [...new Set(
    unidades.flatMap((unidade) => disciplinasPorUnidade[unidade] || [])
  )], [disciplinasPorUnidade, unidades]);

  useEffect(() => {
    setSelecoesPorPar((prev) => {
      const novo = {};
      pares.forEach(({ disciplina, unidade }) => {
        const chave = `${disciplina}|${unidade}`;
        novo[chave] = prev[chave] || { series: [], turmas: [] };
      });
      return novo;
    });
  }, [pares]);

  const toggleItem = (setList, item) => {
    setList((prev) =>
      prev.includes(item) ? prev.filter((v) => v !== item) : [...prev, item]
    );
  };

  const toggleDisciplina = (unidade, disciplina) => {
    setDisciplinasPorUnidade((atual) => {
      const disciplinasDaUnidade = atual[unidade] || [];
      return {
        ...atual,
        [unidade]: disciplinasDaUnidade.includes(disciplina)
          ? disciplinasDaUnidade.filter((item) => item !== disciplina)
          : [...disciplinasDaUnidade, disciplina],
      };
    });
  };

  const currentStepNumber = (() => {
    if (baseStep === 0) return 1;
    if (baseStep === 1) return 2;
    if (baseStep === 2) return googleUser ? 2 : 3;
    if (baseStep === 3) return googleUser ? 3 : 4;
    const offset = googleUser ? 3 : 4;
    return offset + parIdx * 2 + (subStep === "turma" ? 2 : 1);
  })();

  const totalSteps = Math.max(
    currentStepNumber,
    baseStep === 4
      ? (googleUser ? 3 : 4) + 2 * pares.length
      : (googleUser ? 4 : 5)
  );

  const parAtual = pares[parIdx] || null;
  const chaveParAtual = parAtual ? `${parAtual.disciplina}|${parAtual.unidade}` : null;
  const selecaoAtual = chaveParAtual
    ? selecoesPorPar[chaveParAtual] || { series: [], turmas: [] }
    : { series: [], turmas: [] };

  useEffect(() => {
    if (baseStep === 2) void carregarUnidades();
  }, [baseStep, carregarUnidades]);

  useEffect(() => {
    if (baseStep === 4 && subStep === "turma" && parAtual) {
      void carregarTurmas(parAtual.unidade, selecaoAtual.series);
    }
  }, [baseStep, subStep, parAtual, selecaoAtual.series, carregarTurmas]);

  const seriesDoParAtual = useMemo(() => {
    if (!parAtual) return [];
    return getSegmentosPorMateriaEUnidade(parAtual.disciplina, parAtual.unidade);
  }, [parAtual, getSegmentosPorMateriaEUnidade]);

  const turmasDoParAtual = useMemo(() => {
    if (!parAtual) return [];
    return getTurmasPorUnidadesESeries([parAtual.unidade], selecaoAtual.series);
  }, [parAtual, selecaoAtual.series, getTurmasPorUnidadesESeries]);

  const toggleSerieDoPar = (serie) => {
    if (!chaveParAtual) return;
    setSelecoesPorPar((prev) => {
      const atual = prev[chaveParAtual] || { series: [], turmas: [] };
      const novasSeries = atual.series.includes(serie)
        ? atual.series.filter((s) => s !== serie)
        : [...atual.series, serie];
      return { ...prev, [chaveParAtual]: { series: novasSeries, turmas: atual.turmas } };
    });
  };

  const toggleTurmaDoPar = (turma) => {
    if (!chaveParAtual) return;
    setSelecoesPorPar((prev) => {
      const atual = prev[chaveParAtual] || { series: [], turmas: [] };
      const novasTurmas = atual.turmas.includes(turma)
        ? atual.turmas.filter((t) => t !== turma)
        : [...atual.turmas, turma];
      return { ...prev, [chaveParAtual]: { ...atual, turmas: novasTurmas } };
    });
  };

  const tituloEtapa = (() => {
    if (baseStep === 0) return "Validação de CPF";
    if (baseStep === 1) return "Seus dados";
    if (baseStep === 2) return "Unidades";
    if (baseStep === 3) return "Disciplinas por unidade";
    if (subStep === "serie") return `Séries — ${parAtual?.unidade || ""}`;
    return `Turmas — ${parAtual?.unidade || ""}`;
  })();

  const reiniciarValidacaoCPF = (mensagem = "") => {
    setCpfTicket(null);
    setBaseStep(0);
    setSubStep(null);
    setErro(mensagem);
    renovarTurnstile();
  };

  const validarEtapaCPF = async () => {
    const restanteMs = obterCooldownRestanteMs(RATE_LIMIT_KEY);
    if (restanteMs > 0) {
      const segs = Math.ceil(restanteMs / 1000);
      setCooldownSegundos(segs);
      setErro(`Muitas tentativas. Aguarde ${segs}s antes de tentar novamente.`);
      return;
    }

    if (!permitirAcaoLocal(RATE_LIMIT_KEY, 2500)) {
      setErro("Aguarde alguns segundos antes de tentar novamente.");
      return;
    }

    if (!validarCPF(cpf)) {
      const esperaMs = registrarFalhaLocal(RATE_LIMIT_KEY, { baseMs: 2500, maxMs: 60000 });
      setCooldownSegundos(Math.ceil(esperaMs / 1000));
      setErro("Informe um CPF válido.");
      return;
    }

    if (!turnstileToken) {
      setErro("Resolva a verificação de segurança antes de continuar.");
      return;
    }

    setLoading(true);
    try {
      const resultado = await verificarCPFPreCadastradoPublico({ cpf, turnstileToken });
      limparFalhaLocal(RATE_LIMIT_KEY);
      setCooldownSegundos(0);
      setCpfTicket({
        verificationTicket: resultado.verificationTicket,
        expiresAt: resultado.expiresAt,
        cpfNormalizado: resultado.cpf,
      });
      renovarTurnstile();
      setBaseStep(googleUser ? 2 : 1);
    } catch (error) {
      if (Number(error?.retryAfterSeconds || 0) > 0) {
        definirCooldownLocal(RATE_LIMIT_KEY, error.retryAfterSeconds * 1000);
        setCooldownSegundos(error.retryAfterSeconds);
      } else if (error?.code !== "turnstile/missing-token") {
        const esperaMs = registrarFalhaLocal(RATE_LIMIT_KEY, { baseMs: 3000, maxMs: 120000 });
        setCooldownSegundos(Math.ceil(esperaMs / 1000));
      }
      setCpfTicket(null);
      setErro(traduzirErro(error, "CPF não autorizado para cadastro."));
      renovarTurnstile();
    } finally {
      setLoading(false);
    }
  };

  const avancar = async () => {
    setErro("");
    if (baseStep === 0) {
      await validarEtapaCPF();
      return;
    }

    if (!cpfVerificado || Date.now() >= Number(cpfTicket?.expiresAt || 0)) {
      reiniciarValidacaoCPF("Valide seu CPF pré-cadastrado antes de continuar.");
      return;
    }

    if (baseStep === 1) {
      if (!googleUser) {
        if (!nome.trim() || !email.trim() || !senha || !senha2) {
          setErro("Preencha todos os campos.");
          return;
        }
        const emailNormalizado = email.trim().toLowerCase();
        if (
          !validarEmailInstitucional(emailNormalizado) ||
          !emailNormalizado.endsWith(DOMINIO_PERMITIDO.toLowerCase())
        ) {
          setErro(`E-mail institucional inválido. Use ${DOMINIO_PERMITIDO}.`);
          return;
        }
        if (senha !== senha2) { setErro("As senhas não coincidem."); return; }
        const requisitos = [
          senha.length >= 8,
          /[A-Z]/.test(senha),
          /[a-z]/.test(senha),
          /[0-9]/.test(senha),
          /[^A-Za-z0-9]/.test(senha),
        ].filter(Boolean).length;
        if (requisitos < 5) { setErro("A senha não atende a todos os requisitos."); return; }
        setBaseStep(2);
        return;
      }
      setBaseStep(2);
      return;
    }
    if (baseStep === 2) {
      if (unidades.length === 0) { setErro("Selecione ao menos uma unidade."); return; }
      setBaseStep(3);
      return;
    }
    if (baseStep === 3) {
      const unidadeSemDisciplina = unidades.find((unidade) =>
        !(disciplinasPorUnidade[unidade] || []).length
      );
      if (unidadeSemDisciplina) {
        setErro(`Selecione ao menos uma matéria aplicável em ${unidadeSemDisciplina}.`);
        return;
      }
      setParIdx(0); setSubStep("serie"); setBaseStep(4);
      return;
    }
    if (!parAtual) return;
    if (subStep === "serie") {
      if (selecaoAtual.series.length === 0) { setErro(`Selecione ao menos uma série em ${parAtual.unidade}.`); return; }
      setSubStep("turma");
      return;
    }
    if (subStep === "turma") {
      if (selecaoAtual.turmas.length === 0) { setErro(`Selecione ao menos uma turma em ${parAtual.unidade}.`); return; }
      if (parIdx + 1 < pares.length) {
        setParIdx(parIdx + 1); setSubStep("serie");
      } else {
        handleSubmitFinal();
      }
    }
  };

  const voltar = () => {
    setErro("");
    if (baseStep === 0) { onNavigate("home"); return; }
    if (baseStep === 1) { setBaseStep(0); renovarTurnstile(); return; }
    if (baseStep === 2) {
      if (googleUser) { setBaseStep(0); renovarTurnstile(); }
      else { setBaseStep(1); }
      return;
    }
    if (baseStep === 3) { setBaseStep(2); return; }
    if (subStep === "turma") { setSubStep("serie"); return; }
    if (subStep === "serie") {
      if (parIdx === 0) { setBaseStep(3); setSubStep(null); }
      else { setParIdx(parIdx - 1); setSubStep("turma"); }
    }
  };

  const handleSubmitFinal = async () => {
    setErro("");
    if (!termosAceitos) {
      setErro("Aceite os Termos de Uso e a Política de Privacidade para criar sua conta.");
      return;
    }
    if (!cpfVerificado || Date.now() >= Number(cpfTicket?.expiresAt || 0) - 5000) {
      reiniciarValidacaoCPF("Sua validação de CPF expirou. Valide seu CPF novamente para concluir.");
      return;
    }

    const turmasPorUnidade = {};
    const todasSeries = new Set();
    Object.entries(selecoesPorPar).forEach(([chave, sel]) => {
      const unidade = chave.split("|")[1];
      if (!turmasPorUnidade[unidade]) turmasPorUnidade[unidade] = [];
      sel.turmas.forEach((t) => {
        if (!turmasPorUnidade[unidade].includes(t)) turmasPorUnidade[unidade].push(t);
      });
      sel.series.forEach((s) => todasSeries.add(s));
    });
    const turmasString = Object.entries(turmasPorUnidade)
      .filter(([, turmas]) => turmas.length > 0)
      .map(([unidade, turmas]) => `${unidade}: ${turmas.join(", ")}`)
      .join(" | ");
    if (!turmasString) { setErro("Selecione ao menos uma turma."); return; }

    setLoading(true);
    try {
      const payload = {
        nome: nome.trim() || googleUser?.displayName || "",
        email: (googleUser?.email || email).trim().toLowerCase(),
        disciplinas,
        unidade: unidades.join(","),
        series: [...todasSeries].join(","),
        turmas: turmasString,
        disciplinasPorAno: { [anoLetivo]: disciplinas },
        unidadesPorAno: { [anoLetivo]: unidades.join(",") },
        turmasPorAno: { [anoLetivo]: turmasString },
        unidadesInativasPorAno: { [anoLetivo]: [] },
        turmasInativasPorAno: { [anoLetivo]: [] },
      };
      if (googleUser) {
        await validarTurnstile(turnstileToken);
        const res = await atualizarPerfil({ ...payload, termosAceitos: true });
        if (!res?.ok) throw new Error(res?.message || "Não foi possível salvar os dados.");
        const cpfResult = await vincularCPF(cpf, {
          verificationTicket: cpfTicket.verificationTicket,
        });
        if (!cpfResult?.ok) {
          throw new Error(cpfResult?.message || "Não foi possível vincular o CPF.");
        }
        onNavigate("home");
      } else {
        const res = await register({ ...payload, senha, tokenTurnstile: turnstileToken, termosAceitos: true });
        if (!res?.ok) throw new Error(res?.message || "Não foi possível criar a conta.");
        const cpfResult = await vincularCPF(cpf, {
          verificationTicket: cpfTicket.verificationTicket,
        });
        if (!cpfResult?.ok) {
          throw new Error(cpfResult?.message || "Não foi possível vincular o CPF à conta.");
        }
        onNavigate("home");
      }
    } catch (error) {
      console.error("Erro ao finalizar cadastro:", error);
      setErro(traduzirErro(error, "Ocorreu um erro ao finalizar o cadastro. Tente novamente."));
    } finally {
      renovarTurnstile();
      setLoading(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    avancar();
  };

  const handleGoogleLogin = async () => {
    setErro("");
    if (!cpfVerificado || Date.now() >= Number(cpfTicket?.expiresAt || 0)) {
      reiniciarValidacaoCPF("Valide seu CPF pré-cadastrado antes de continuar com o Google.");
      return;
    }

    setGoogleLoading(true);
    try {
      await validarTurnstile(turnstileToken);
      window.sessionStorage.setItem(GOOGLE_REGISTRATION_PENDING_KEY, JSON.stringify({
        cpf,
        cpfTicket,
      }));
      await iniciarGoogleRedirect("register");
    } catch (error) {
      console.error("Erro no login com Google:", error);
      if (String(error.code || "").startsWith("turnstile/")) {
        setErro(error.message);
      } else if (error.code === "auth/popup-closed-by-user") {
        setErro("Login cancelado. Tente novamente.");
      } else if (error.code === "account-exists-with-different-credential") {
        setErro("Já existe uma conta com este e-mail usando outro método de login.");
      } else if (error.code === "auth/unauthorized-domain") {
        setErro("Domínio não autorizado. Configure o domínio no Console do Firebase.");
      } else {
        setErro(traduzirErro(error, "Não foi possível entrar com Google."));
      }
    } finally {
      renovarTurnstile();
      setGoogleLoading(false);
    }
  };

  const precisaTurnstileVisivel = baseStep === 0 || baseStep === 1 || (baseStep === 4 && subStep === "turma" && parIdx === pares.length - 1);

  return (
    <main className={`relative min-h-screen flex items-center justify-center ${pwaMode ? "bg-white px-0 py-0" : "bg-white px-4 py-3 sm:bg-[#F1F2F4] sm:px-6 sm:py-4"}`}>
      {!pwaMode && <AuthBackButton
        onClick={voltar}
        label={currentStepNumber === 1 ? "Voltar" : "Voltar Etapa"}
      />}

      <AuthCard maxWidth="max-w-[900px]" pwaMode={pwaMode} compact>
        <div className={`grid grid-cols-1 ${pwaMode ? "" : "mt-2 md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] md:items-stretch md:gap-8"}`}>
          {!pwaMode && (
            <div className="hidden md:block md:border-r md:border-gray-200 md:pr-8">
              <AuthSidePanel
                icon={ShieldCheck}
                title="Crie sua conta"
                lower
                centerContent
                description={baseStep === 0
                  ? "Confirme seu CPF pré-cadastrado para liberar o acesso."
                  : "Informe seus dados e selecione suas disciplinas e turmas."}
              >
                <RegisterProgress
                  step={currentStepNumber}
                  totalSteps={totalSteps}
                  title={tituloEtapa}
                />
              </AuthSidePanel>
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
                  <button type="button" className="border-b-2 border-[#111111] pb-3 text-sm font-bold text-[#111111]">
                    Criar conta
                  </button>
                </div>
              </header>
            )}
            <div className={pwaMode ? "mt-6" : "mb-4 md:hidden"}>
              {!pwaMode && (
                <h1 className="mb-1 text-xl font-bold tracking-tight text-[#111111]">Crie sua conta</h1>
              )}
              <p className="mb-3 text-xs leading-relaxed text-gray-500">
                {baseStep === 0
                  ? "Confirme seu CPF pré-cadastrado para liberar o acesso."
                  : "Informe seus dados e selecione suas disciplinas e turmas."}
              </p>
              <RegisterProgress
                step={currentStepNumber}
                totalSteps={totalSteps}
                title={tituloEtapa}
              />
            </div>
            <div className={pwaMode ? "mt-5" : ""}>
              <AuthError compact>{erro}</AuthError>
            </div>

            {precisaTurnstileVisivel && !pwaMode && (
              <TurnstileChallenge onToken={setTurnstileToken} resetKey={turnstileResetKey} compact />
            )}

            {baseStep > 0 && cpfVerificado && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="text-[12px] font-bold text-emerald-900 truncate">
                    CPF validado: {mascararCPF(cpf)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => reiniciarValidacaoCPF("")}
                  className="text-[11px] font-bold text-emerald-800 hover:underline shrink-0"
                >
                  Alterar
                </button>
              </div>
            )}

            {baseStep === 1 && !googleUser && (
              <>
                <AuthGoogleButton
                  onClick={handleGoogleLogin}
                  loading={googleLoading}
                  label="Cadastrar com o Google"
                  compact
                />
                <AuthDivider label="ou use seu e-mail" compact />
              </>
            )}

            {googleUser && baseStep >= 1 && baseStep <= 3 && (
              <RegisterGoogleBanner email={googleUser.email} />
            )}

            <form onSubmit={handleFormSubmit} className="space-y-3">
              {baseStep === 0 && (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-gray-300 bg-gray-100 px-3 py-2">
                    <p className="text-[11px] font-bold text-[#111111]">
                      Etapa obrigatória de segurança
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-gray-600">
                      Apenas CPFs pré-cadastrados pela administração podem avançar para a criação de conta.
                    </p>
                  </div>

                  <AuthFormField
                    id="register-cpf"
                    label="CPF pré-cadastrado"
                    value={cpf}
                    onChange={(e) => {
                      setCpf(formatarCPF(e.target.value));
                      setCpfTicket(null);
                      setErro("");
                    }}
                    placeholder="000.000.000-00"
                    icon={ShieldCheck}
                    inputMode="numeric"
                    maxLength={14}
                    autoComplete="off"
                    required
                    compact
                  />
                </div>
              )}

              {baseStep === 1 && !googleUser && (
                <div className="space-y-3">
                  <AuthFormField id="register-nome" label="Nome completo" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Seu nome" icon={User} compact />
                  <AuthFormField id="register-email" label="E-mail institucional" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@pensi.com.br" icon={Mail} compact />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <AuthFormField id="register-senha" label="Senha" type={mostrarSenha ? "text" : "password"} value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="••••••••" icon={Lock} rightElement={<button type="button" onClick={() => setMostrarSenha(!mostrarSenha)} className="text-gray-400 hover:text-[#111111] transition-colors">{mostrarSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>} compact />
                    <AuthFormField id="register-senha2" label="Repetir" type={mostrarSenha2 ? "text" : "password"} value={senha2} onChange={(e) => setSenha2(e.target.value)} placeholder="••••••••" icon={ShieldCheck} rightElement={<button type="button" onClick={() => setMostrarSenha2(!mostrarSenha2)} className="text-gray-400 hover:text-[#111111] transition-colors">{mostrarSenha2 ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>} compact />
                  </div>
                  <RegisterPasswordStrength senha={senha} />
                </div>
              )}

              {baseStep === 2 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <p className="text-[13px] text-gray-500 font-medium">Marque as unidades em que você leciona.</p>
                    <RegisterCountBadge count={unidades.length} singular="selecionada" plural="selecionadas" />
                  </div>
                  {obterErroDadosCadastro("unidades") ? (
                    <p role="alert" className="text-sm text-rose-700">
                      {obterErroDadosCadastro("unidades")}{" "}
                      <button type="button" onClick={() => void carregarUnidades()} className="font-semibold underline">Tentar novamente</button>
                    </p>
                  ) : carregandoUnidades || !unidadesCarregadas ? (
                    <p className="text-sm text-gray-500">Carregando unidades...</p>
                  ) : (
                    <RegisterSelectionGroup
                      titulo="Unidades"
                      icon={MapPin}
                      items={unidadesDisponiveis.map((unidade) => ({ value: unidade, label: unidade }))}
                      selecionados={unidades}
                      onToggle={(item) => toggleItem(setUnidades, item)}
                      altura="max-h-[320px]"
                    />
                  )}
                </div>
              )}

              {baseStep === 3 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <p className="text-[13px] text-gray-500 font-medium">Escolha as matérias aplicáveis a cada unidade.</p>
                    <RegisterCountBadge
                      count={unidades.reduce((total, unidade) => total + (disciplinasPorUnidade[unidade]?.length || 0), 0)}
                      singular="selecionada"
                      plural="selecionadas"
                    />
                  </div>
                  {carregandoMaterias ? (
                    <p className="text-sm text-gray-500">Carregando matérias...</p>
                  ) : (
                    unidades.map((unidade) => {
                      const opcoes = getMateriasSegmentosPorUnidade(unidade)
                        .map((item) => item.materia)
                        .filter((key) => Object.prototype.hasOwnProperty.call(nomeDisciplina, key))
                        .map((key) => ({ value: key, label: nomeDisciplina[key] }));
                      const erroMaterias = obterErroDadosCadastro("materias", unidade);
                      const carregandoOpcoes = carregandoMateriasSegmentosDaUnidade(unidade);

                      return (
                        <section key={unidade} className="space-y-3 rounded-2xl border border-gray-200 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-gray-900">{unidade}</p>
                            <RegisterCountBadge
                              count={(disciplinasPorUnidade[unidade] || []).length}
                              singular="matéria"
                              plural="matérias"
                            />
                          </div>
                          {erroMaterias ? (
                            <p role="alert" className="text-sm text-rose-700">
                              {erroMaterias}{" "}
                              <button type="button" onClick={() => void carregarMateriasSegmentos(unidade)} className="font-semibold underline">Tentar novamente</button>
                            </p>
                          ) : carregandoOpcoes ? (
                            <p className="text-sm text-gray-500">Carregando matérias aplicáveis...</p>
                          ) : !temMateriasSegmentosCarregadasDaUnidade(unidade) ? (
                            <button
                              type="button"
                              onClick={() => void carregarMateriasSegmentos(unidade)}
                              className="min-h-11 w-full rounded-xl border border-gray-300 px-4 py-3 text-sm font-semibold text-gray-800 hover:bg-gray-50"
                            >
                              Carregar matérias desta unidade
                            </button>
                          ) : opcoes.length ? (
                            <RegisterSelectionGroup
                              titulo="Matérias"
                              icon={BookOpen}
                              items={opcoes}
                              selecionados={disciplinasPorUnidade[unidade] || []}
                              onToggle={(materia) => toggleDisciplina(unidade, materia)}
                            />
                          ) : (
                            <p className="text-sm text-gray-500">
                              Nenhuma matéria possui segmento disponível nesta unidade.
                            </p>
                          )}
                        </section>
                      );
                    })
                  )}
                </div>
              )}

              {baseStep === 4 && subStep === "serie" && parAtual && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <p className="text-[13px] text-gray-500 font-medium">
                      Séries de <strong>{nomeDisciplina[parAtual.disciplina] || parAtual.disciplina}</strong> em <strong>{parAtual.unidade}</strong>.
                    </p>
                    <RegisterCountBadge count={selecaoAtual.series.length} singular="selecionada" plural="selecionadas" />
                  </div>
                    {obterErroDadosCadastro("segmentos", parAtual.unidade) ? (
                      <p role="alert" className="text-sm text-rose-700">
                        {obterErroDadosCadastro("segmentos", parAtual.unidade)}{" "}
                        <button type="button" onClick={() => void carregarSegmentos(parAtual.unidade)} className="font-semibold underline">Tentar novamente</button>
                      </p>
                    ) : !temSegmentosCarregadosDaUnidade(parAtual.unidade) && !carregandoSegmentosDaUnidade(parAtual.unidade) ? (
                      <button
                        type="button"
                        onClick={() => void carregarSegmentos(parAtual.unidade)}
                        className="min-h-11 w-full rounded-xl border border-gray-300 px-4 py-3 text-sm font-semibold text-gray-800 hover:bg-gray-50"
                      >
                        Carregar séries desta unidade
                      </button>
                    ) : carregandoSegmentosDaUnidade(parAtual.unidade) || !temSegmentosCarregadosDaUnidade(parAtual.unidade) ? (
                      <p className="text-sm text-gray-500">Carregando segmentos desta unidade...</p>
                    ) : seriesDoParAtual.length ? (
                      <RegisterSelectionGroup titulo="Séries" icon={GraduationCap} items={seriesDoParAtual.map((s) => ({ value: s, label: s }))} selecionados={selecaoAtual.series} onToggle={toggleSerieDoPar} altura="max-h-[320px]" />
                    ) : (
                      <p className="text-sm text-gray-500">Nenhum segmento está vinculado a esta matéria nesta unidade.</p>
                    )}
                </div>
              )}

              {baseStep === 4 && subStep === "turma" && parAtual && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <p className="text-[13px] text-gray-500 font-medium">
                      Turmas de <strong>{nomeDisciplina[parAtual.disciplina] || parAtual.disciplina}</strong> em <strong>{parAtual.unidade}</strong>.
                    </p>
                    <RegisterCountBadge count={selecaoAtual.turmas.length} singular="selecionada" plural="selecionadas" />
                  </div>
                  {obterErroDadosCadastro("turmas", parAtual.unidade, selecaoAtual.series) ? (
                    <p role="alert" className="text-sm text-rose-700">
                      {obterErroDadosCadastro("turmas", parAtual.unidade, selecaoAtual.series)}{" "}
                      <button type="button" onClick={() => void carregarTurmas(parAtual.unidade, selecaoAtual.series)} className="font-semibold underline">Tentar novamente</button>
                    </p>
                  ) : carregandoTurmasDaUnidade(parAtual.unidade, selecaoAtual.series)
                    || !temTurmasCarregadasDaUnidade(parAtual.unidade, selecaoAtual.series) ? (
                    <p className="text-sm text-gray-500">Carregando todas as turmas desta unidade...</p>
                  ) : turmasDoParAtual.length === 0 ? (
                    <p className="text-sm text-gray-500 italic">Nenhuma turma encontrada. Volte e ajuste as séries.</p>
                  ) : (
                    <RegisterSelectionGroup titulo="Turmas" icon={Users} items={turmasDoParAtual.map((t) => ({ value: t.turma, label: t.turma }))} selecionados={selecaoAtual.turmas} onToggle={toggleTurmaDoPar} altura="max-h-[320px]" />
                  )}
                </div>
              )}

              {pwaMode && precisaTurnstileVisivel && (
                <TurnstileChallenge onToken={setTurnstileToken} resetKey={turnstileResetKey} compact />
              )}

              <div className="pt-3 space-y-2">
                {baseStep === 4 && subStep === "turma" && parIdx === pares.length - 1 ? (
                  <>
                    <TermsConsentCheckbox checked={termosAceitos} onChange={setTermosAceitos} id="register-legal-consent" />
                    <button type="submit" disabled={loading || !termosAceitos} className="w-full flex items-center justify-center gap-2 bg-[#111111] text-white rounded-full px-5 py-3 text-[14px] font-bold hover:bg-black transition-colors disabled:opacity-60">
                      {loading ? <><span className="w-4 h-4 border-[2px] border-white border-t-transparent rounded-full animate-spin" /> Salvando...</> : <>Finalizar Cadastro <CheckCircle2 className="w-4 h-4" strokeWidth={2.5} /></>}
                    </button>
                  </>
                ) : (
                  <button
                    type="submit"
                    disabled={loading || (baseStep === 0 && cooldownSegundos > 0)}
                    className="w-full flex items-center justify-center gap-2 bg-[#111111] text-white rounded-full px-5 py-3 text-[14px] font-bold hover:bg-black transition-colors disabled:opacity-60"
                  >
                    {loading ? (
                      <>
                        <span className="w-4 h-4 border-[2px] border-[#111111] border-t-transparent rounded-full animate-spin" />
                        Validando...
                      </>
                    ) : baseStep === 0 && cooldownSegundos > 0 ? (
                      <>Aguarde {cooldownSegundos}s...</>
                    ) : baseStep === 0 ? (
                      <>
                        Validar CPF e continuar <ArrowRight className="w-4 h-4" strokeWidth={2.5} />
                      </>
                    ) : (
                      <>
                        Próximo passo <ArrowRight className="w-4 h-4" strokeWidth={2.5} />
                      </>
                    )}
                  </button>
                )}
                {currentStepNumber > 1 && (
                  <button type="button" onClick={voltar} className="w-full py-2 text-[12px] font-medium text-gray-500 hover:text-[#111111] transition-colors">
                    Voltar para o passo anterior
                  </button>
                )}
              </div>
            </form>

            {baseStep === 0 && !googleUser && !pwaMode && (
              <div className="mt-4 text-center pt-3 border-t border-gray-100">
                <p className="text-xs font-medium text-gray-500">
                  Já tem uma conta?{" "}
                  <button type="button" onClick={() => onNavigate("login")} className="font-bold text-[#111111] hover:text-pensi-yellow transition-colors">
                    Fazer login
                  </button>
                </p>
              </div>
            )}
            <AuthLegalLinks compact />
          </div>
        </div>
      </AuthCard>
    </main>
  );
}
