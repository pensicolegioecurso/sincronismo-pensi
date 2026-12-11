import {
  Building2, CalendarPlus, CalendarX, Eye, FileSpreadsheet, GraduationCap,
  Layers, UserMinus, UserPlus, UserCheck,
} from "lucide-react";

export const MAIS_MENU_OPTIONS = [
  { id: "materia", mode: "adicionar", icon: Layers, label: "Cadastrar matéria", desc: "Cadastre uma nova disciplina para organizar sincronismos e planejamentos.", permissao: "adminNucleo" },
  { id: "ver-sincronismo", mode: "adicionar", icon: Eye, label: "Conferir sincronismo", desc: "Consulte os sincronismos cadastrados e visualize o planejamento disponível.", permissao: "gerente" },
  { id: "sincronismo", mode: "adicionar", icon: FileSpreadsheet, label: "Novo sincronismo", desc: "Importe uma planilha e vincule o calendário aos segmentos e matérias.", permissao: "adminNucleo" },
  { id: "usuario", mode: "adicionar", icon: UserPlus, label: "Adicionar usuário", desc: "Crie o acesso de professores, diretores e coordenadores da sua equipe.", permissao: "gerente" },
  { id: "turma", mode: "adicionar", icon: GraduationCap, label: "Nova turma", desc: "Cadastre uma turma com unidade, série e turno para o ano letivo.", permissao: "podeTurma" },
  { id: "excecao", mode: "adicionar", icon: CalendarX, label: "Nova exceção", desc: "Inclua feriados, recessos e outros dias especiais no calendário escolar.", permissao: "gerente" },
  { id: "unidade", mode: "adicionar", icon: Building2, label: "Nova unidade", desc: "Adicione uma unidade escolar para vincular turmas e equipes.", permissao: "adminNucleo" },
  { id: "segmento", mode: "adicionar", icon: Layers, label: "Novo segmento", desc: "Cadastre uma série ou segmento para separar os níveis de ensino.", permissao: "adminNucleo" },
  { id: "turmas-excel", mode: "adicionar", icon: FileSpreadsheet, label: "Importar turmas por Excel", desc: "Envie uma planilha para cadastrar várias turmas de uma só vez.", permissao: "adminNucleo" },
  { id: "calendario", mode: "adicionar", icon: CalendarPlus, label: "Novo calendário", desc: "Crie o período acadêmico e defina suas datas de início e término.", permissao: "adminNucleo" },
  { id: "regional", mode: "adicionar", icon: UserCheck, label: "Atribuir unidades", desc: "Selecione as unidades que poderão ser gerenciadas por cada regional.", permissao: "adminNucleo" },
  { id: "r-materia", mode: "remover", icon: Layers, label: "Remover/Editar matéria", desc: "Edite nomes ou exclua disciplinas cadastradas no sistema.", permissao: "adminNucleo" },
  { id: "r-sincronismo", mode: "remover", icon: FileSpreadsheet, label: "Remover/Editar sincronismo", desc: "Gerencie os sincronismos existentes e seus respectivos dados.", permissao: "adminNucleo" },
  { id: "r-excecao", mode: "remover", icon: CalendarX, label: "Remover/Editar exceção", desc: "Altere ou exclua feriados, recessos e datas especiais.", permissao: "podeTurma" },
  { id: "r-turma", mode: "remover", icon: GraduationCap, label: "Remover/Editar turma", desc: "Atualize ou remova turmas cadastradas no seu escopo.", permissao: "podeTurma" },
  { id: "r-usuario", mode: "remover", icon: UserMinus, label: "Remover/Editar usuário", desc: "Consulte usuários do seu escopo e gerencie seus cadastros.", permissao: "podeTurma" },
  { id: "r-segmento", mode: "remover", icon: Layers, label: "Remover/Editar segmento", desc: "Atualize ou exclua séries e segmentos existentes.", permissao: "adminNucleo" },
  { id: "r-unidade", mode: "remover", icon: Building2, label: "Remover/Editar unidade", desc: "Gerencie unidades escolares e as turmas vinculadas a elas.", permissao: "adminNucleo" },
  { id: "r-calendario", mode: "remover", icon: CalendarX, label: "Remover/Editar calendário", desc: "Edite ou exclua calendários acadêmicos cadastrados.", permissao: "adminNucleo" },
];

export function obterMaisOpcoes(perfil) {
  const cargos = new Set([
    ...(Array.isArray(perfil?.cargos) ? perfil.cargos : []),
    perfil?.cargo,
  ].filter(Boolean).map((cargo) => String(cargo).toLowerCase()));
  const adminNucleo = cargos.has("admin") || cargos.has("administrador") || cargos.has("nucleo");
  const podeTurma = adminNucleo || cargos.has("regional");
  const gerente = podeTurma || ["diretor", "direcao", "coordenador"].some((cargo) => cargos.has(cargo));

  return MAIS_MENU_OPTIONS.filter((option) => (
    option.permissao === "adminNucleo" ? adminNucleo :
      option.permissao === "podeTurma" ? podeTurma : gerente
  ));
}
