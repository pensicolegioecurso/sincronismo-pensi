const MENU_CONTA = {
  dadosConta: {
    title: "O que você precisa ajustar na sua conta?",
    options: [
      {
        key: "1",
        label: "Nome, username ou e-mail",
        answer: "Abra seu perfil para alterar os dados que estão disponíveis. Se precisar corrigir outros dados, solicite suporte à gestão.",
      },
      {
        key: "2",
        label: "CPF",
        answer: "Consulte o CPF disponível no seu perfil. Se precisar corrigir esse dado, solicite suporte à gestão.",
      },
      {
        key: "3",
        label: "Senha",
        answer: "Abra seu perfil e use Segurança da conta para trocar ou criar uma senha.",
      },
      {
        key: "0",
        label: "Voltar ao início",
        next: "root",
      },
    ],
  },
  ajudaAgora: {
    title: "Qual problema está acontecendo com sua conta?",
    options: [
      {
        key: "1",
        label: "Esqueci minha senha",
        answer: "Use Esqueci minha senha na tela de entrada. Se sua conta usa só Google, entre com Google e configure uma senha no perfil.",
      },
      {
        key: "2",
        label: "Minha conta está bloqueada",
        answer: "Solicite suporte à gestão para verificar o acesso da sua conta.",
      },
      {
        key: "3",
        label: "Meus dados estão incorretos",
        answer: "Confira os dados disponíveis no seu perfil e solicite suporte à gestão para corrigir o que não puder alterar.",
      },
      {
        key: "0",
        label: "Voltar ao início",
        next: "root",
      },
    ],
  },
};

const MENU_PROFESSOR = {
  root: {
    title: "Olá! O que você precisa consultar?",
    options: [
      { key: "1", label: "Meus checks", next: "meusChecks" },
      { key: "2", label: "Como registrar um check", next: "check" },
      { key: "3", label: "Minha conta", next: "dadosConta" },
      { key: "4", label: "Ajuda com meu acesso", next: "ajudaAgora" },
    ],
  },
  meusChecks: {
    title: "O que você quer consultar nos seus checks?",
    options: [
      { key: "1", label: "Resumo dos meus checks", handler: "resumoChecks" },
      { key: "2", label: "Meus checks pendentes", handler: "checksPendentes" },
      { key: "3", label: "Meus checks justificados", handler: "checksJustificados" },
      { key: "0", label: "Voltar ao início", next: "root" },
    ],
  },
  check: {
    title: "Sobre seus checks, escolha uma opção:",
    options: [
      {
        key: "1",
        label: "Como faço um check?",
        answer: "Abra o calendário, escolha sua turma e a aula do dia, confira os dados e toque em Concluir check. Registre o check depois de realizar a aula.",
      },
      {
        key: "2",
        label: "Onde vejo meus checks pendentes?",
        answer: "Na tela Início, abra o resumo do período. Os seus pendentes aparecem em vermelho.",
      },
      {
        key: "3",
        label: "Como enviar uma justificativa?",
        answer: "Abra o seu check pendente, escolha Justificativa, escreva o motivo e envie. A justificativa ficará aguardando análise.",
      },
      {
        key: "4",
        label: "O que significa cada cor?",
        answer: "Verde: concluído. Vermelho: pendente. Amarelo: justificado.",
      },
      {
        key: "5",
        label: "Posso alterar um check já enviado?",
        answer: "Se houver erro em um check enviado, solicite suporte à coordenação.",
      },
      { key: "0", label: "Voltar ao início", next: "root" },
    ],
  },
  ...MENU_CONTA,
};

const MENU_OUTROS_PERFIS = {
  root: {
    title: "Olá! Posso orientar sobre o seu acesso.",
    options: [
      { key: "1", label: "Sobre as funções do meu perfil", next: "meuAcesso" },
      { key: "2", label: "Minha conta", next: "dadosConta" },
      { key: "3", label: "Ajuda com meu acesso", next: "ajudaAgora" },
    ],
  },
  meuAcesso: {
    title: "Sobre as funções do seu perfil:",
    options: [
      {
        key: "1",
        label: "Onde encontro as funções disponíveis?",
        answer: "As funções disponíveis para o seu acesso ficam nos menus do seu perfil. Se uma função necessária não aparecer, solicite suporte à gestão.",
      },
      {
        key: "0",
        label: "Voltar ao início",
        next: "root",
      },
    ],
  },
  ...MENU_CONTA,
};

function cargosDoUsuario(user) {
  return [
    ...(Array.isArray(user?.cargos) ? user.cargos : []),
    user?.cargo,
  ]
    .filter(Boolean)
    .map((cargo) => String(cargo).trim().toLowerCase());
}

export function getMenuTree(user) {
  const cargos = cargosDoUsuario(user);
  if (cargos.includes("professor")) return MENU_PROFESSOR;

  const acesso = cargos.some((cargo) => ["admin", "administrador", "nucleo"].includes(cargo))
    ? "administrativo"
    : cargos.includes("regional")
      ? "regional"
      : cargos.some((cargo) => ["diretor", "direcao", "coordenador"].includes(cargo))
        ? "à unidade"
        : "";

  if (!acesso) return MENU_OUTROS_PERFIS;

  return {
    ...MENU_OUTROS_PERFIS,
    root: {
      ...MENU_OUTROS_PERFIS.root,
      title: `Olá! Posso orientar sobre seu acesso ${acesso}.`,
    },
    meuAcesso: {
      ...MENU_OUTROS_PERFIS.meuAcesso,
      title: `Sobre seu acesso ${acesso}:`,
      options: MENU_OUTROS_PERFIS.meuAcesso.options.map((option) => (
        option.answer
          ? {
              ...option,
              answer: `As funções liberadas para seu acesso ${acesso} ficam nos menus do seu perfil. Se uma função necessária não aparecer, solicite suporte à gestão.`,
            }
          : option
      )),
    },
  };
}

export const MENU_TREE = MENU_OUTROS_PERFIS;
