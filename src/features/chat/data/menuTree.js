const MENU_BASE = {
  root: {
    title: "Olá! O que você quer ver?",
    options: [
      { key: "1", label: "Dados e desempenho", next: "dados" },
      { key: "2", label: "Como dar check", next: "check" },
      { key: "3", label: "Permissões e cargos", next: "permissoes" },
      { key: "4", label: "Mudar meus dados", next: "dadosConta" },
      { key: "5", label: "Preciso de ajuda agora", next: "ajudaAgora" },
    ],
  },
  dados: {
    title: "O que você quer consultar?",
    options: [
      { key: "1", label: "Resumo geral dos checks", handler: "resumoChecks" },
      { key: "2", label: "Melhor unidade", handler: "melhorUnidade" },
      { key: "3", label: "Ranking das unidades", handler: "rankingUnidades" },
      { key: "4", label: "Ranking dos professores", handler: "rankingProfessores" },
      { key: "5", label: "Checks pendentes", handler: "checksPendentes" },
      { key: "6", label: "Professores sem check", handler: "professoresSemCheck" },
      { key: "0", label: "Voltar ao início", next: "root" },
    ],
  },
  check: {
    title: "Sobre checks, escolha uma opção:",
    options: [
      { key: "1", label: "Como faço um check?", answer: "Abra o calendário, escolha a turma e a aula do dia, confira os dados e toque em Concluir check. Só registre depois de realizar a aula." },
      { key: "2", label: "Onde vejo meus checks pendentes?", answer: "Na tela Início, abra o resumo do período. Os pendentes aparecem em vermelho. Você também pode consultar a lista de pendências no seu perfil." },
      { key: "3", label: "Como enviar uma justificativa?", answer: "Abra o check pendente, escolha Justificativa, escreva o motivo e envie. A justificativa ficará aguardando análise." },
      { key: "4", label: "O que significa cada cor?", answer: "Verde: concluído. Vermelho: pendente. Amarelo: justificado." },
      { key: "5", label: "Posso alterar um check já enviado?", answer: "Um check concluído não deve ser alterado livremente. Se houver erro, peça apoio ao Admin ou ao Núcleo." },
      { key: "0", label: "Voltar ao início", next: "root" },
    ],
  },
  permissoes: {
    title: "Sobre permissões, escolha uma opção:",
    options: [
      { key: "1", label: "Quem pode dar check?", answer: "Professores podem registrar checks nas turmas vinculadas ao próprio perfil." },
      { key: "2", label: "Quem pode aprovar solicitações?", answer: "Admin e Núcleo podem aprovar ou rejeitar solicitações. A pessoa que fez a solicitação nunca pode analisá-la." },
      { key: "3", label: "O que Diretor/Coordenador pode fazer?", answer: "Diretor e Coordenador podem gerenciar os usuários e unidades do próprio escopo, além de consultar os dados vinculados." },
      { key: "4", label: "O que Regional pode fazer?", answer: "Regional administra as unidades atribuídas ao seu perfil e pode acompanhar os professores dessas unidades." },
      { key: "5", label: "O que Admin/Núcleo pode fazer?", answer: "Admin e Núcleo têm acesso à gestão geral, incluindo usuários, unidades, turmas, matérias e solicitações." },
      { key: "0", label: "Voltar ao início", next: "root" },
    ],
  },
  dadosConta: {
    title: "O que você precisa mudar?",
    options: [
      { key: "1", label: "Nome, username ou e-mail", answer: "Abra seu perfil. Você pode alterar o username. Para nome ou e-mail, peça ao Admin/Núcleo; a alteração precisa ser feita pela gestão." },
      { key: "2", label: "CPF", answer: "O próprio usuário pode consultar o CPF no perfil, mas não pode alterá-lo. Admin, Núcleo, Diretor ou Coordenador podem editar o CPF pelo perfil do usuário." },
      { key: "3", label: "Senha", answer: "Abra seu perfil e use Segurança da conta para trocar ou criar uma senha." },
      { key: "4", label: "Unidades ou turmas", answer: "Solicite uma nova unidade ou turma pelo botão Fazer solicitação no seu perfil. Outra pessoa precisa aprovar." },
      { key: "0", label: "Voltar ao início", next: "root" },
    ],
  },
  ajudaAgora: {
    title: "Qual problema está acontecendo?",
    options: [
      { key: "1", label: "Esqueci minha senha", answer: "Use Esqueci minha senha na tela de entrada. Se sua conta usa só Google, entre com Google e configure uma senha no perfil." },
      { key: "2", label: "Minha conta está bloqueada", answer: "Peça ao Admin ou ao Núcleo para desbloquear sua conta. Não tente criar outra conta com o mesmo e-mail." },
      { key: "3", label: "Meu CPF não é aceito", answer: "Confirme os 11 dígitos e fale com o Admin/Núcleo para verificar se o CPF está pré-cadastrado e ainda não vinculado." },
      { key: "4", label: "Minha solicitação está pendente", answer: "A solicitação fica aguardando outra pessoa analisar. A pessoa que criou o pedido não pode aprová-lo." },
      { key: "5", label: "Não encontro uma unidade ou turma", answer: "Confira se a unidade/turma está cadastrada e ativa. Se não estiver, peça ao Admin/Núcleo para cadastrar ou ativar." },
      { key: "0", label: "Voltar ao início", next: "root" },
    ],
  },
};

function cargosDoUsuario(user) {
  return [
    ...(Array.isArray(user?.cargos) ? user.cargos : []),
    user?.cargo,
  ].filter(Boolean).map((cargo) => String(cargo).toLowerCase());
}

export function getMenuTree(user) {
  const cargos = cargosDoUsuario(user);
  const adminOuNucleo = cargos.some((cargo) => ["admin", "administrador", "nucleo"].includes(cargo));
  const regional = cargos.includes("regional");
  const direcao = cargos.some((cargo) => ["diretor", "direcao", "coordenador"].includes(cargo));
  const professor = cargos.includes("professor");

  if (professor && !adminOuNucleo && !regional && !direcao) {
    return {
      root: {
        title: "Olá! O que você quer ver?",
        options: [
          { key: "1", label: "Meus dados e desempenho", next: "dadosProfessor" },
          { key: "2", label: "Como dar check", next: "check" },
          { key: "3", label: "Mudar meus dados", next: "dadosConta" },
          { key: "4", label: "Preciso de ajuda agora", next: "ajudaAgora" },
        ],
      },
      dadosProfessor: {
        title: "O que você quer consultar?",
        options: [
          { key: "1", label: "Resumo dos meus checks", handler: "resumoChecks" },
          { key: "2", label: "Meus checks pendentes", handler: "checksPendentes" },
          { key: "3", label: "Meus checks justificados", handler: "checksJustificados" },
          { key: "0", label: "Voltar ao início", next: "root" },
        ],
      },
      check: MENU_BASE.check,
      dadosConta: MENU_BASE.dadosConta,
      ajudaAgora: MENU_BASE.ajudaAgora,
    };
  }

  const dados = adminOuNucleo
    ? MENU_BASE.dados
    : {
        title: "O que você quer consultar?",
        options: [
          { key: "1", label: "Resumo dos checks", handler: "resumoChecks" },
          { key: "2", label: "Ranking das unidades", handler: "rankingUnidades" },
          { key: "3", label: "Ranking dos professores", handler: "rankingProfessores" },
          { key: "4", label: "Checks pendentes", handler: "checksPendentes" },
          { key: "5", label: "Professores sem check", handler: "professoresSemCheck" },
          { key: "0", label: "Voltar ao início", next: "root" },
        ],
      };

  const permissoes = adminOuNucleo
    ? MENU_BASE.permissoes
    : regional
      ? {
          title: "Sobre permissões, escolha uma opção:",
          options: [
            { key: "1", label: "Quem pode dar check?", answer: "Professores podem registrar checks nas turmas vinculadas ao próprio perfil." },
            { key: "2", label: "O que Diretor/Coordenador pode fazer?", answer: "Diretor e Coordenador gerenciam os usuários e unidades do próprio escopo." },
            { key: "3", label: "O que Regional pode fazer?", answer: "Regional administra as unidades atribuídas ao seu perfil." },
            { key: "4", label: "Quem pode aprovar solicitações?", answer: "Admin e Núcleo podem aprovar ou rejeitar solicitações. A pessoa que fez o pedido não pode analisá-lo." },
            { key: "0", label: "Voltar ao início", next: "root" },
          ],
        }
      : {
          title: "Sobre permissões, escolha uma opção:",
          options: [
            { key: "1", label: "Quem pode dar check?", answer: "Professores podem registrar checks nas turmas vinculadas ao próprio perfil." },
            { key: "2", label: "O que Diretor/Coordenador pode fazer?", answer: "Diretor e Coordenador gerenciam os usuários e unidades do próprio escopo." },
            { key: "0", label: "Voltar ao início", next: "root" },
          ],
        };

  return {
    root: {
      title: "Olá! O que você quer ver?",
      options: [
        { key: "1", label: "Dados e desempenho", next: "dados" },
        { key: "2", label: "Como dar check", next: "check" },
        { key: "3", label: "Permissões e cargos", next: "permissoes" },
        { key: "4", label: "Mudar dados", next: "dadosConta" },
        { key: "5", label: "Preciso de ajuda agora", next: "ajudaAgora" },
      ],
    },
    dados,
    check: MENU_BASE.check,
    permissoes,
    dadosConta: MENU_BASE.dadosConta,
    ajudaAgora: MENU_BASE.ajudaAgora,
  };
}

export const MENU_TREE = MENU_BASE;
