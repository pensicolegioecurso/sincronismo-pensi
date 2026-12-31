import { useState, useMemo, useEffect } from "react";
import { salvarUsuarioComCPF, verificarCPFDisponivel } from "../../../services/cpfService";
import { criarUsuarioSecundario } from "../../../services/criarUsuarioSecundario";
import { useMaterias } from "../../../hooks/useMaterias";
import { useDadosCadastroPublicos } from "../../../hooks/useDadosCadastroPublicos";
import { Mail, Lock, User, MapPin, CreditCard, CheckCircle2 } from "lucide-react";
import TurnstileChallenge from "../../auth/TurnstileChallenge";
import { validarTurnstile } from "../../../services/turnstile";
import { inputClass, labelClass, btnPrimary, btnSecondary, optionClass, chipClass, panelClass } from "./ui";
import { obterAnoLetivoAtual } from "../../../utils/anoLetivo";

const CARGOS_ATRIBUIVEIS = [
  { id: "diretor", label: "Diretor" },
  { id: "coordenador", label: "Coordenador" },
  { id: "nucleo", label: "Núcleo" },
  { id: "regional", label: "Regional" },
  { id: "professor", label: "Professor" },
];

const DOMINIO_PERMITIDO = import.meta.env.VITE_DOMINIO_PERMITIDO || "@pensi.com.br";

function validarEmail(email) {
  const dominio = DOMINIO_PERMITIDO.replace(/^@/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^[^\\s@]+@${dominio}$`, "i").test(email.trim());
}

function validarCPF(valor) {
  const cpf = valor.replace(/\D/g, "");
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;

  let soma = 0;
  for (let i = 0; i < 9; i++) soma += Number(cpf[i]) * (10 - i);
  let digito = (soma * 10) % 11;
  if (digito === 10) digito = 0;
  if (digito !== Number(cpf[9])) return false;

  soma = 0;
  for (let i = 0; i < 10; i++) soma += Number(cpf[i]) * (11 - i);
  digito = (soma * 10) % 11;
  if (digito === 10) digito = 0;
  return digito === Number(cpf[10]);
}

function formatarCPF(valor) {
  return valor
    .replace(/\D/g, "")
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

export default function ManualForm({ onClose, onSuccess, perfilAtivo, unidadesEscopo, setErro }) {
  const anoLetivo = obterAnoLetivoAtual();

  const [step, setStep] = useState(1);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [cpf, setCpf] = useState("");
  const [cargos, setCargos] = useState(["professor"]);
  const [disciplinasPorUnidade, setDisciplinasPorUnidade] = useState({});
  const [unidades, setUnidades] = useState([]);
  const [selecoesPorPar, setSelecoesPorPar] = useState({});
  const [loading, setLoading] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const { materias, carregandoMaterias } = useMaterias({ enabled: step === 4 || step === 5, anoLetivo });
  const {
    unidades: todasUnidades,
    carregarUnidades,
    carregarSegmentos,
    carregarMateriasSegmentos,
    carregarTurmas,
    getMateriasSegmentosPorUnidade,
    getSegmentosPorMateriaEUnidade,
    getTurmasPorUnidadesESeries,
    carregandoUnidades,
    unidadesCarregadas,
    carregandoSegmentosDaUnidade,
    carregandoMateriasSegmentosDaUnidade,
    temSegmentosCarregadosDaUnidade,
    temMateriasSegmentosCarregadasDaUnidade,
    carregandoTurmasDaUnidade,
    temTurmasCarregadasDaUnidade,
    obterErro: obterErroDadosCadastro,
  } = useDadosCadastroPublicos({ anoLetivo, turmasDiretoDoFirestore: true });

  useEffect(() => {
    if (step === 3) void carregarUnidades();
  }, [step, carregarUnidades]);

  const cargosLogado = [
    ...(Array.isArray(perfilAtivo?.cargos) ? perfilAtivo.cargos : []),
    perfilAtivo?.cargo,
    ...(typeof perfilAtivo === "string" ? [perfilAtivo] : []),
  ].filter(Boolean).map((cargo) => String(cargo).toLowerCase().trim());
  const ehRegionalLogado = cargosLogado.includes("regional");
  const ehDiretorOuCoordenadorLogado = cargosLogado.some((cargo) => ["diretor", "direcao", "coordenador"].includes(cargo));

  const unidadesDoEscopo = useMemo(() => {
    if (Array.isArray(unidadesEscopo)) return unidadesEscopo;
    if (typeof unidadesEscopo === "string") {
      return unidadesEscopo.split(",").map((u) => u.trim()).filter(Boolean);
    }
    return [];
  }, [unidadesEscopo]);

  const unidadesDisponiveis = ehRegionalLogado
    ? todasUnidades.filter((u) => unidadesDoEscopo.includes(u))
    : todasUnidades;

  const cargosPermitidos = ehDiretorOuCoordenadorLogado
    ? [{ id: "professor", label: "Professor" }]
    : ehRegionalLogado
      ? CARGOS_ATRIBUIVEIS.filter((cargo) => ["diretor", "coordenador", "professor"].includes(cargo.id))
      : CARGOS_ATRIBUIVEIS;

  const disciplinasLista = useMemo(() => materias.map((item) => [item.key, item.nome]), [materias]);
  const nomesMaterias = useMemo(
    () => new Map(materias.map((item) => [String(item.key), item.nome])),
    [materias]
  );

  const precisaDisciplinas = cargos.includes("professor");
  const senhaEfetiva = precisaDisciplinas
    ? cpf.replace(/\D/g, "").slice(0, 6)
    : senha;
  const ehRegional = cargos.includes("regional");
  const ehNucleo = cargos.includes("nucleo");

  // Diretor e coordenador usam automaticamente a própria unidade.
  const unidadesEfetivas = ehDiretorOuCoordenadorLogado ? unidadesDoEscopo : ehNucleo ? [] : unidades;

  // Núcleo não precisa atribuir unidade ao usuário cadastrado.
  const precisaSelecionarUnidade = !ehDiretorOuCoordenadorLogado && !ehNucleo;
  const unidadesParaDisciplinas = unidadesEfetivas.length ? unidadesEfetivas : [""];
  const disciplinas = useMemo(() => [...new Set(
    unidadesParaDisciplinas.flatMap((unidade) => disciplinasPorUnidade[unidade] || [])
  )], [disciplinasPorUnidade, unidadesParaDisciplinas]);

  const pares = useMemo(() => {
    if (!precisaDisciplinas) return [];
    const lista = [];
    unidadesEfetivas.forEach((unidade) => {
      (disciplinasPorUnidade[unidade] || []).forEach((disciplina) => {
        lista.push({ disciplina, unidade });
      });
    });
    return lista;
  }, [disciplinasPorUnidade, unidadesEfetivas, precisaDisciplinas]);

  // Ordem real das etapas conforme o perfil (corrige "Etapa 4 de 3" e o botão Voltar)
  const ordem = ehDiretorOuCoordenadorLogado
    ? [1, 4, ...(pares.length > 0 ? [5] : [])]
    : ehNucleo
      ? [1, 2, ...(precisaDisciplinas ? [4] : [])]
      : [1, 2, 3, ...(precisaDisciplinas ? [4, 5] : [])];

  const totalEtapas = ordem.length;
  const etapaAtual = Math.max(1, ordem.indexOf(step) + 1);
  const ehUltimaEtapa = step === ordem[ordem.length - 1];

  const toggleItem = (setList, item) =>
    setList((prev) => (prev.includes(item) ? prev.filter((v) => v !== item) : [...prev, item]));

  const setSelecao = (chave, valor) => setSelecoesPorPar((prev) => ({ ...prev, [chave]: valor }));

  const voltar = () => {
    const idx = ordem.indexOf(step);
    if (idx > 0) setStep(ordem[idx - 1]);
    else onClose();
  };

  const handleSubmitManual = async () => {
    setLoading(true);
    setErro("");

    try {
      const emailNormalizado = email.trim().toLowerCase();
      const cpfNormalizado = cpf.replace(/\D/g, "");

      if (ehDiretorOuCoordenadorLogado && unidadesEfetivas.length === 0) {
        throw new Error("Não foi possível identificar a unidade do Diretor/Coordenador.");
      }

      await verificarCPFDisponivel(cpfNormalizado, { permitirPreCadastro: true });

      await validarTurnstile(turnstileToken);
      const novoUid = await criarUsuarioSecundario(emailNormalizado, senhaEfetiva);

      const turmasPorUnidade = {};
      const todasSeries = new Set();

      Object.entries(selecoesPorPar).forEach(([chave, selecao]) => {
        const partes = chave.split("|");
        const unidade = partes.slice(1).join("|");

        if (!turmasPorUnidade[unidade]) turmasPorUnidade[unidade] = [];

        (selecao.turmas || []).forEach((turma) => {
          if (!turmasPorUnidade[unidade].includes(turma)) turmasPorUnidade[unidade].push(turma);
        });

        (selecao.series || []).forEach((serie) => todasSeries.add(serie));
      });

      const turmasString = Object.entries(turmasPorUnidade)
        .filter(([, turmas]) => turmas.length > 0)
        .map(([unidade, turmas]) => `${unidade}: ${turmas.join(", ")}`)
        .join(" | ");

      const payload = {
        nome: nome.trim(),
        email: emailNormalizado,
        cpf: cpfNormalizado,
        cargos: ehDiretorOuCoordenadorLogado ? ["professor"] : cargos,
        disciplinas: precisaDisciplinas ? disciplinas : [],
        unidade: unidadesEfetivas.join(","),
        series: precisaDisciplinas ? [...todasSeries].join(",") : "",
        turmas: precisaDisciplinas ? turmasString : "",
        disciplinasPorAno: { [anoLetivo]: precisaDisciplinas ? disciplinas : [] },
        unidadesPorAno: { [anoLetivo]: unidadesEfetivas.join(",") },
        turmasPorAno: { [anoLetivo]: precisaDisciplinas ? turmasString : "" },
        unidadesInativasPorAno: { [anoLetivo]: [] },
        turmasInativasPorAno: { [anoLetivo]: [] },
        unidadesComando: ehRegional ? unidadesEfetivas : [],
        unidadesInativas: [],
        turmasInativas: [],
        origem: "cadastro-manual",
        primeiroAcessoConcluido: false,
        tourInicialPendente: true,
        criadoEm: new Date(),
        status: "Ativo",
      };

      await salvarUsuarioComCPF(novoUid, payload, "cadastro-manual");

      onSuccess?.();
    } catch (err) {
      console.error("Erro ao cadastrar usuário:", err);

      if (err.code === "cpf/ja-vinculado") setErro("Este CPF já está vinculado a outro usuário.");
      else if (err.code === "cpf/ja-cadastrado") setErro("Este CPF já está cadastrado.");
      else if (err.code === "cpf/invalido") setErro("O CPF informado é inválido.");
      else if (err.code === "auth/email-already-in-use") setErro("Este e-mail já está cadastrado.");
      else if (err.code === "auth/weak-password") setErro("A senha deve ter pelo menos 6 caracteres.");
      else if (err.code === "permission-denied") setErro("Você não tem permissão para cadastrar este usuário.");
      else setErro(err.message || "Não foi possível cadastrar. Verifique os dados e tente novamente.");
    } finally {
      setTurnstileToken("");
      setTurnstileResetKey((key) => key + 1);
      setLoading(false);
    }
  };

  const avancar = () => {
    setErro("");

    if (step === 1) {
      if (!nome.trim() || !email.trim() || !cpf.trim() || (!precisaDisciplinas && !senha)) {
        return setErro("Preencha todos os campos obrigatórios.");
      }
      if (!validarEmail(email)) return setErro(`Use um e-mail válido com o domínio ${DOMINIO_PERMITIDO}.`);
      if (!precisaDisciplinas && senha.length < 6) return setErro("A senha deve ter no mínimo 6 caracteres.");
      if (!validarCPF(cpf)) return setErro("O CPF informado é inválido. Confira os números.");

      if (ehDiretorOuCoordenadorLogado) {
        if (unidadesDoEscopo.length === 0) return setErro("Não foi possível identificar a unidade do seu perfil.");
        setCargos(["professor"]);
        setUnidades(unidadesDoEscopo);
        setStep(4);
        return;
      }

      setStep(2);
      return;
    }

    if (step === 2) {
      if (cargos.length === 0) return setErro("Selecione ao menos um cargo.");
      if (!precisaDisciplinas && !senha) return setErro("Informe a senha inicial do usuário.");

      if (ehNucleo) {
        if (precisaDisciplinas) setStep(4);
        else handleSubmitManual();
        return;
      }

      setStep(3);
      return;
    }

    if (step === 3) {
      if (unidades.length === 0) return setErro("Selecione ao menos uma unidade.");

      if (precisaDisciplinas) setStep(4);
      else handleSubmitManual();
      return;
    }

    if (step === 4) {
      const unidadeSemMateria = unidadesParaDisciplinas.find((unidade) =>
        !(disciplinasPorUnidade[unidade] || []).length
      );
      if (unidadeSemMateria !== undefined) {
        return setErro(unidadeSemMateria
          ? `Selecione ao menos uma matéria aplicável em ${unidade}.`
          : "Selecione ao menos uma disciplina.");
      }

      if (pares.length === 0) {
        handleSubmitManual();
        return;
      }

      setStep(5);
      return;
    }

    if (step === 5) {
      for (const par of pares) {
        const chave = `${par.disciplina}|${par.unidade}`;
        const selecao = selecoesPorPar[chave];

        if (!selecao || !selecao.series?.length || !selecao.turmas?.length) {
          return setErro(`Preencha séries e turmas de ${par.disciplina} em ${par.unidade}.`);
        }
      }

      handleSubmitManual();
    }
  };

  const titulos = { 1: "Dados pessoais", 2: "Cargos e acessos", 3: "Unidade(s) de atuação", 4: "Matérias por unidade", 5: "Séries e turmas" };
  const descricoes = {
    1: "Informe os dados de identificação e acesso do usuário.",
    2: "Selecione os cargos que serão atribuídos ao usuário.",
    3: "Selecione ao menos uma unidade para vincular ao usuário.",
    4: "Selecione as matérias que possuem segmento disponível em cada unidade.",
    5: "Configure as séries e turmas de cada disciplina e unidade.",
  };

  return (
    <div className="space-y-5">
      {/* Progresso */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-gray-500">
            Etapa {etapaAtual} de {totalEtapas}
          </p>
          <div className="mt-2 flex gap-1">
            {Array.from({ length: totalEtapas }).map((_, index) => (
              <span
                key={index}
                className={`h-1.5 w-8 rounded-full ${index < etapaAtual ? "bg-pensi-yellow" : "bg-gray-200"}`}
              />
            ))}
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-base font-semibold text-gray-900">{titulos[step]}</h3>
        <p className="mt-1 text-sm leading-6 text-gray-500">{descricoes[step]}</p>
      </div>
      <TurnstileChallenge onToken={setTurnstileToken} resetKey={turnstileResetKey} />

      {step === 1 && (
        <div className="animate-fade-in space-y-4">
          <div>
            <label className={labelClass}>Nome completo *</label>
            <div className="relative">
              <User className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                className={`${inputClass} pl-10`}
                placeholder="Nome completo do usuário"
                autoComplete="name"
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>E-mail institucional *</label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={`${inputClass} pl-10`}
                placeholder="nome@pensi.com.br"
                autoComplete="email"
              />
            </div>
            <p className="mt-2 text-xs font-medium text-gray-500">
              Apenas e-mails institucionais {DOMINIO_PERMITIDO}.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>CPF *</label>
              <div className="relative">
                <CreditCard className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  value={cpf}
                  onChange={(e) => setCpf(formatarCPF(e.target.value))}
                  className={`${inputClass} pl-10`}
                  placeholder="000.000.000-00"
                  inputMode="numeric"
                  maxLength={14}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Senha inicial *</label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  value={senhaEfetiva}
                  onChange={(e) => setSenha(e.target.value)}
                  type="password"
                  disabled={precisaDisciplinas}
                  className={`${inputClass} pl-10`}
                  placeholder={precisaDisciplinas ? "6 primeiros dígitos do CPF" : "Mínimo 6 caracteres"}
                  autoComplete="new-password"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-sky-100 bg-sky-50 p-3">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-700" />
            <p className="text-sm font-medium text-sky-900">
              O CPF será validado antes de avançar e salvo no cadastro do usuário.
            </p>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="animate-fade-in space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {cargosPermitidos.map((cargo) => (
              <label key={cargo.id} className={optionClass(cargos.includes(cargo.id))}>
                <input
                  type="checkbox"
                  checked={cargos.includes(cargo.id)}
                  onChange={() => toggleItem(setCargos, cargo.id)}
                  className="h-4 w-4 accent-black"
                />
                <span className="text-sm font-bold text-gray-900">{cargo.label}</span>
              </label>
            ))}
          </div>
          {!precisaDisciplinas && (
            <div>
              <label className={labelClass}>Senha inicial *</label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  type="password"
                  className={`${inputClass} pl-10`}
                  placeholder="Mínimo 6 caracteres"
                  autoComplete="new-password"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {step === 3 && precisaSelecionarUnidade && (
        <div className="animate-fade-in space-y-3">
          {obterErroDadosCadastro("unidades") ? (
            <p role="alert" className="text-sm text-rose-700">
              {obterErroDadosCadastro("unidades")}{" "}
              <button type="button" onClick={() => void carregarUnidades()} className="font-semibold underline">Tentar novamente</button>
            </p>
          ) : carregandoUnidades || !unidadesCarregadas ? (
            <p className="text-sm text-gray-500">Carregando unidades...</p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {unidadesDisponiveis.map((unidade) => (
                <label key={unidade} className={optionClass(unidades.includes(unidade))}>
                  <input
                    type="checkbox"
                    checked={unidades.includes(unidade)}
                    onChange={() => toggleItem(setUnidades, unidade)}
                    className="h-4 w-4 accent-black"
                  />
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                  <span className="text-sm font-medium text-gray-900">{unidade}</span>
                </label>
              ))}
            </div>
          )}

          {unidadesCarregadas && !carregandoUnidades
            && !obterErroDadosCadastro("unidades")
            && unidadesDisponiveis.length === 0 && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
              Nenhuma unidade disponível para seleção.
            </p>
          )}

          <p className="text-sm text-gray-500">{unidades.length} unidade(s) selecionada(s).</p>
        </div>
      )}

      {step === 4 && (
        <div className="animate-fade-in space-y-4">
          {carregandoMaterias ? (
            <p className="text-sm text-gray-500">Carregando matérias...</p>
          ) : unidadesParaDisciplinas.map((unidade) => {
            const materiaKeys = unidade
              ? getMateriasSegmentosPorUnidade(unidade).map((item) => item.materia)
              : disciplinasLista.map(([key]) => key);
            const materiasDaUnidade = disciplinasLista.filter(([key]) => materiaKeys.includes(key));
            const carregandoOpcoes = Boolean(unidade) && carregandoMateriasSegmentosDaUnidade(unidade);
            const erroOpcoes = unidade ? obterErroDadosCadastro("materias", unidade) : "";

            return (
              <section key={unidade || "sem-unidade"} className={panelClass}>
                {unidade && <p className="mb-3 text-sm font-semibold text-gray-900">{unidade}</p>}
                {erroOpcoes ? (
                  <p role="alert" className="text-sm text-rose-700">
                    {erroOpcoes}{" "}
                    <button type="button" onClick={() => void carregarMateriasSegmentos(unidade)} className="font-semibold underline">
                      Tentar novamente
                    </button>
                  </p>
                ) : carregandoOpcoes ? (
                  <p className="text-sm text-gray-500">Carregando matérias aplicáveis...</p>
                ) : unidade && !temMateriasSegmentosCarregadasDaUnidade(unidade) ? (
                  <button
                    type="button"
                    onClick={() => void carregarMateriasSegmentos(unidade)}
                    className="min-h-11 w-full rounded-xl border border-gray-300 px-4 py-3 text-sm font-semibold text-gray-800 hover:bg-gray-50"
                  >
                    Carregar matérias desta unidade
                  </button>
                ) : materiasDaUnidade.length ? (
                  <div className="grid max-h-[320px] grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-3">
                    {materiasDaUnidade.map(([key, nomeDisciplina]) => {
                      const selecionadas = disciplinasPorUnidade[unidade] || [];
                      return (
                        <label key={key} className={optionClass(selecionadas.includes(key))}>
                          <input
                            type="checkbox"
                            checked={selecionadas.includes(key)}
                            onChange={() => setDisciplinasPorUnidade((atual) => {
                              const atuais = atual[unidade] || [];
                              return {
                                ...atual,
                                [unidade]: atuais.includes(key)
                                  ? atuais.filter((item) => item !== key)
                                  : [...atuais, key],
                              };
                            })}
                            className="h-3.5 w-3.5 accent-black"
                          />
                          <span className="truncate text-sm font-medium text-gray-900">{nomeDisciplina}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">
                    {unidade
                      ? "Nenhuma matéria possui sincronismo com segmento disponível nesta unidade."
                      : "Nenhuma matéria cadastrada."}
                  </p>
                )}
              </section>
            );
          })}
        </div>
      )}

      {step === 5 && (
        <div className="animate-fade-in space-y-3">
          {pares.map(({ disciplina, unidade }) => {
            const chave = `${disciplina}|${unidade}`;
            const selecao = selecoesPorPar[chave] || { series: [], turmas: [] };
            const seriesDisponiveis = getSegmentosPorMateriaEUnidade(disciplina, unidade);
            const turmasDisponiveis = getTurmasPorUnidadesESeries([unidade], selecao.series);
            const carregandoSeries = carregandoSegmentosDaUnidade(unidade)
              || !temSegmentosCarregadosDaUnidade(unidade);
            const carregandoTurmas = carregandoTurmasDaUnidade(unidade, selecao.series)
              || (selecao.series.length > 0 && !temTurmasCarregadasDaUnidade(unidade, selecao.series));

            return (
              <div key={chave} className={panelClass}>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-gray-900">{nomesMaterias.get(disciplina) || disciplina}</p>
                    <p className="truncate text-xs text-gray-500">{unidade}</p>
                  </div>
                  <MapPin className="h-4 w-4 shrink-0 text-gray-300" />
                </div>

                <p className="mb-2 text-sm font-medium text-gray-700">Séries</p>
                <div className="mb-4 flex flex-wrap gap-1.5">
                  {obterErroDadosCadastro("segmentos", unidade) ? (
                    <span role="alert" className="text-sm text-rose-700">
                      {obterErroDadosCadastro("segmentos", unidade)}{" "}
                      <button type="button" onClick={() => void carregarSegmentos(unidade)} className="font-semibold underline">Tentar novamente</button>
                    </span>
                  ) : !temSegmentosCarregadosDaUnidade(unidade) && !carregandoSegmentosDaUnidade(unidade) ? (
                    <button
                      type="button"
                      onClick={() => void carregarSegmentos(unidade)}
                      className="min-h-10 rounded-xl border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50"
                    >
                      Carregar séries desta unidade
                    </button>
                  ) : carregandoSeries ? (
                    <span className="text-sm text-gray-500">Carregando segmentos desta unidade...</span>
                  ) : seriesDisponiveis.length ? seriesDisponiveis.map((serie) => (
                    <button
                      key={serie}
                      type="button"
                      onClick={() => {
                        const novasSeries = selecao.series.includes(serie)
                          ? selecao.series.filter((i) => i !== serie)
                          : [...selecao.series, serie];

                        const seriesMantidas = novasSeries.filter((item) => selecao.series.includes(item));
                        const turmasValidas = getTurmasPorUnidadesESeries([unidade], seriesMantidas).map((t) => t.turma);
                        const novasTurmas = selecao.turmas.filter((t) => turmasValidas.includes(t));

                        setSelecao(chave, { series: novasSeries, turmas: novasTurmas });
                        if (novasSeries.length) void carregarTurmas(unidade, novasSeries);
                      }}
                      className={chipClass(selecao.series.includes(serie))}
                    >
                      {serie}
                    </button>
                  )) : <span className="text-sm text-gray-500">Nenhum segmento está vinculado a esta matéria nesta unidade.</span>}
                </div>

                <p className="mb-2 text-sm font-medium text-gray-700">Turmas</p>
                <div className="flex flex-wrap gap-1.5">
                  {obterErroDadosCadastro("turmas", unidade, selecao.series) ? (
                    <span role="alert" className="text-sm text-rose-700">
                      {obterErroDadosCadastro("turmas", unidade, selecao.series)}{" "}
                      <button type="button" onClick={() => void carregarTurmas(unidade, selecao.series)} className="font-semibold underline">Tentar novamente</button>
                    </span>
                  ) : carregandoTurmas ? (
                    <span className="text-sm text-gray-500">Carregando turmas dos segmentos selecionados...</span>
                  ) : turmasDisponiveis.length === 0 ? (
                    <span className="text-sm text-gray-500">
                      {selecao.series.length
                        ? "Nenhuma turma cadastrada para as séries selecionadas nesta unidade."
                        : "Selecione as séries primeiro."}
                    </span>
                  ) : (
                    turmasDisponiveis.map((turma) => (
                      <button
                        key={turma.turma}
                        type="button"
                        onClick={() => {
                          const novasTurmas = selecao.turmas.includes(turma.turma)
                            ? selecao.turmas.filter((i) => i !== turma.turma)
                            : [...selecao.turmas, turma.turma];
                          setSelecao(chave, { ...selecao, turmas: novasTurmas });
                        }}
                        className={chipClass(selecao.turmas.includes(turma.turma))}
                      >
                        {turma.turma}
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex gap-3 border-t border-gray-100 pt-4">
        <button type="button" onClick={voltar} disabled={loading} className={`${btnSecondary} flex-1`}>
          {step > 1 ? "Voltar" : "Cancelar"}
        </button>

        <button type="button" onClick={avancar} disabled={loading} className={`${btnPrimary} flex-1`}>
          {loading ? "Processando..." : ehUltimaEtapa ? "Finalizar cadastro" : "Próximo"}
        </button>
      </div>
    </div>
  );
}
