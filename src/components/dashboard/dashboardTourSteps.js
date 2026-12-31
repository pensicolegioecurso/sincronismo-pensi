import {
  BookOpen, CalendarDays, Eye, MessageCircle, Rss,
  Settings, ShieldCheck, Sparkles, Users,
} from "lucide-react";

export function obterEtapasTour(role) {
  const professor = role === "professor";
  const direcao = ["diretor", "direcao", "coordenador"].includes(role);
  return [
    {
      view: "overview",
      Icon: BookOpen,
      titulo: "Olá, seja bem-vindo!",
      instrucao: "Este tour percorre as áreas disponíveis para o seu perfil, com exemplos simulados. Nenhum check, cadastro ou vínculo será criado.",
      alvo: null,
      acao: () => true,
    },
    {
      view: "overview",
      Icon: Eye,
      titulo: professor ? "Sua tela de Início" : `Visão geral do perfil ${role}`,
      instrucao: professor
        ? "Clique no olhinho para exibir os indicadores. Depois marque “Minhas turmas” e “Minhas unidades” para abrir as listas de exemplo."
        : "Confira os indicadores e unidades do painel. Marque “Exibir ranking de professores?” para mostrar o ranking.",
      alvo: professor
        ? (interacoes) => !interacoes.overview
          ? "overview-eye"
          : !interacoes.turmas
            ? "overview-my-classes"
            : !interacoes.unidades
              ? "overview-my-units"
              : null
        : "overview-ranking-toggle",
      acao: (interacoes) => professor
        ? Boolean(interacoes.overview && interacoes.turmas && interacoes.unidades)
        : Boolean(interacoes.overview),
    },
    {
      view: "calendar",
      Icon: CalendarDays,
      titulo: direcao ? "Calendário da unidade" : professor ? "Calendário de sincronismo" : "Calendário e acompanhamento",
      instrucao: professor
        ? "Consulte o calendário por unidade e turma. Selecione as opções fictícias destacadas."
        : "Confira o calendário e o recorte por unidade e turma. Selecione as opções fictícias destacadas.",
      alvo: (interacoes) => interacoes.unidade ? "calendar-class" : "calendar-unit",
      acao: (interacoes) => Boolean(interacoes.unidade && interacoes.turma),
    },
    {
      view: "agente",
      Icon: MessageCircle,
      titulo: "Assistente do seu perfil",
      instrucao: "Clique na sugestão destacada para ver uma conversa de exemplo. Ela não será enviada.",
      alvo: "chat-demo-button",
      acao: (interacoes) => Boolean(interacoes.chat),
    },
    {
      view: "features",
      Icon: Users,
      titulo: "Áreas e ferramentas do seu perfil",
      instrucao: "Veja o que cada área permite fazer e onde encontrar as ferramentas habilitadas para o seu cargo.",
      alvo: "tour-features",
      acao: () => true,
    },
    {
      view: "feed",
      Icon: Rss,
      titulo: "Feed",
      instrucao: "O feed reúne comunicados e publicações. Este exemplo é fictício e não publica nada.",
      alvo: "tour-feed",
      acao: () => true,
    },
    {
      view: "communication",
      Icon: MessageCircle,
      titulo: "Mensagens, notificações e solicitações",
      instrucao: "Conheça onde ficam directs, notificações, solicitações e avaliações, conforme as permissões do seu perfil.",
      alvo: "tour-communication",
      acao: () => true,
    },
    {
      view: "profile",
      Icon: ShieldCheck,
      titulo: "Perfil e vínculo com o Google",
      instrucao: "Abra Meu perfil pelo avatar no rodapé do menu ou por Configurações > Perfil. Em Segurança da conta, localize Vincular conta do Google. No tour, o botão fica desativado.",
      alvo: "google-link",
      acao: () => true,
    },
    {
      view: "settings",
      Icon: Settings,
      titulo: "Configurações",
      instrucao: "Aqui você ajusta o menu, os atalhos da tela Início, exporta seus dados e pode revisitar este tour.",
      alvo: "tour-settings",
      acao: () => true,
    },
    {
      view: "finish",
      Icon: Sparkles,
      titulo: "Tour completo",
      instrucao: "Você passou por todas as áreas e ferramentas disponíveis para o seu perfil. Os exemplos não alteraram seus dados; somente a conclusão deste tour será registrada.",
      alvo: null,
      acao: () => true,
    },
  ];
}
