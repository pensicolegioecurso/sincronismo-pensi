import {
  GraduationCap, Building2, ClipboardList, Users, Globe, UserRound, BookOpen, Lock, LockOpen,
  SlidersHorizontal, Eye, Pencil, ShieldCheck, Trash2,
} from "lucide-react";
import { CARGOS } from "./ui";

const ICONE_CARGO = {
  professor: GraduationCap,
  diretor: Building2,
  coordenador: ClipboardList,
  nucleo: Users,
  regional: Globe,
};

const COR_STATUS = {
  Ativo: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Parcial: "bg-amber-50 text-amber-700 border-amber-200",
  Inativo: "bg-gray-100 text-gray-500 border-gray-200",
};

const acao =
  "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-500 transition hover:bg-gray-100 hover:text-black active:scale-95 shadow-sm";

export default function UserCard({
  user,
  podeGerenciar,
  podeEditarPerfil,
  ehDirecao,
  onOpenStatus,
  onOpenPermissions,
  onOpenProfile,
  onOpenHistory,
  onOpenSubjects,
  onDelete,
  onUnlockLogin,
  onToggleAccess,
}) {
  const unidades = (user.unidade || "").split(",").map((i) => i.trim()).filter(Boolean);
  const inativas = user.unidadesInativas || [];
  const cargos = user.cargos || [];

  const temAtiva = unidades.some((u) => !inativas.includes(u));
  const status = !inativas.length ? "Ativo" : temAtiva ? "Parcial" : "Inativo";
  const bloqueadoPorTentativas = user.loginBloqueado === true || Number(user.tentativasSenha || 0) >= 3;
  const acessoBloqueadoManualmente = user.acessoBloqueado === true;
  const acessoBloqueado = acessoBloqueadoManualmente || bloqueadoPorTentativas;
  const acaoBloqueio = bloqueadoPorTentativas && onUnlockLogin ? onUnlockLogin : onToggleAccess;
  
  const Icone = ICONE_CARGO[cargos[0]] || UserRound;
  const cargosTexto = cargos.map((c) => CARGOS[c]?.[0] || c).join(", ");
  const unidadesTexto = unidades.length ? unidades.join(", ") : "Sem unidade";

  return (
    <article className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm transition-all hover:shadow-md">
      
      {/* Info Principal */}
      <div className="flex items-start gap-3 min-w-0">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-gray-500">
          <Icone size={20} strokeWidth={2} />
        </div>
        
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-gray-900">{user.nome}</h3>
            <span className={`inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${COR_STATUS[status]}`}>
              {status}
            </span>
          </div>
          <p className="truncate text-[13px] font-medium text-gray-500 mt-1">
            {cargosTexto} · {unidadesTexto}
          </p>
          <p className="truncate text-xs text-gray-400 mt-0.5">{user.email}</p>
          {acessoBloqueado && <p className="mt-1 text-[11px] font-semibold text-rose-600">{bloqueadoPorTentativas ? "Login bloqueado após tentativas" : "Acesso bloqueado pela gestão"}</p>}
        </div>
      </div>

      {/* Ações */}
      <div className="flex flex-wrap items-center gap-2 shrink-0 sm:justify-end">
        {acaoBloqueio && (
          <button type="button" onClick={acaoBloqueio} aria-label={acessoBloqueado ? "Desbloquear acesso" : "Bloquear acesso"} title={acessoBloqueado ? "Desbloquear acesso" : "Bloquear acesso"} className={`${acao} ${acessoBloqueado ? "text-emerald-700 border-emerald-200 bg-emerald-50" : "text-rose-700 border-rose-200 bg-rose-50"}`}>
            {acessoBloqueado ? <LockOpen size={14} /> : <Lock size={14} />}
          </button>
        )}

        {!ehDirecao && onOpenStatus && (
          <button type="button" onClick={onOpenStatus} className={acao} title="Acessos"><SlidersHorizontal size={14} /></button>
        )}

        {cargos.includes("professor") && onOpenHistory && (
          <button type="button" onClick={onOpenHistory} className={acao} title="Histórico do professor"><Eye size={14} /></button>
        )}

        {cargos.includes("professor") && (
          <>
            {onOpenSubjects && <button type="button" onClick={onOpenSubjects} className={acao} title="Matérias"><BookOpen size={14}/></button>}
          </>
        )}

        {podeGerenciar && (
          <>
            <button type="button" onClick={onOpenPermissions} className={acao} title="Permissões"><ShieldCheck size={14} /></button>
            {podeEditarPerfil && onOpenProfile && (
              <button type="button" onClick={onOpenProfile} className={acao} title="Editar perfil"><Pencil size={14} /></button>
            )}
            <button type="button" onClick={onDelete} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-gray-400 transition hover:bg-rose-50 hover:text-rose-600 active:scale-95 shadow-sm" title="Excluir"><Trash2 size={14} /></button>
          </>
        )}

        {!podeGerenciar && podeEditarPerfil && onOpenProfile && (
          <button type="button" onClick={onOpenProfile} className={acao} title="Editar perfil"><Pencil size={14} /></button>
        )}
      </div>
    </article>
  );
}