import { Loader2, Users } from "lucide-react";
import UserCard from "./UserCard";

export default function UsersList({
  users, carregandoMais, temMais, erroUsuarios, onRetryLoadMore,
  filtrosAtivos, onLoadMore, carregando, inicioPagina,
  paginaAtual, totalPaginas, onPageChange,
  podeGerenciar, podeEditarPerfil, ehDirecao, onOpenStatus, onOpenPermissions, onOpenProfile, onOpenHistory,
  onOpenSubjects, onDelete, onUnlockLogin, onToggleAccess,
}) {
  const ehAdminAlvo = (user) => user.cargos?.some((cargo) => ["admin", "administrador"].includes(String(cargo).toLowerCase()));

  return (
    <div className="w-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-3">
        <div className="flex items-center gap-1.5 text-xs font-medium text-gray-500">
          <span>Exibindo</span>
          <span className="rounded-md border border-gray-200 bg-white px-2 py-0.5 text-gray-900">
            {users.length ? `${inicioPagina + 1}–${inicioPagina + users.length}` : "0"}
          </span>
          <span>nesta página</span>
        </div>
      </div>

      {carregando && (
        <div className="flex flex-col gap-3">
          {[...Array(4)].map((_, i) => <div key={i} className="h-20 bg-gray-100 rounded-2xl animate-pulse" />)}
        </div>
      )}

      {!carregando && users.length === 0 && (
        <div className="mt-4 rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-gray-50">
            <Users className="h-6 w-6 text-gray-400" />
          </div>
          <h3 className="text-sm font-semibold text-gray-900">Nenhum usuário encontrado</h3>
          <p className="mt-1 text-xs text-gray-500">Não há usuários para exibir com esses filtros.</p>
        </div>
      )}

      {!carregando && (
        <div className="space-y-3">
          {users.map((user) => (
            <UserCard
              key={user.id}
              user={user}
              podeGerenciar={podeGerenciar && !ehAdminAlvo(user)}
              podeEditarPerfil={podeEditarPerfil}
              ehDirecao={ehDirecao}
              onOpenStatus={ehAdminAlvo(user) ? undefined : () => onOpenStatus(user)}
              onOpenPermissions={onOpenPermissions ? () => onOpenPermissions(user) : undefined}
              onOpenHistory={() => onOpenHistory(user)}
              onOpenProfile={() => onOpenProfile(user)}
              onOpenSubjects={onOpenSubjects ? () => onOpenSubjects(user) : undefined}
              onDelete={() => onDelete(user)}
              onUnlockLogin={onUnlockLogin ? () => onUnlockLogin(user) : undefined}
              onToggleAccess={onToggleAccess ? () => onToggleAccess(user) : undefined}
            />
          ))}
        </div>
      )}

      <div className="flex min-h-12 items-center justify-center gap-3 py-6">
        {carregandoMais && <Loader2 className="animate-spin text-gray-400" size={20} />}
        {!!erroUsuarios && (
          <div className="flex items-center gap-2 text-sm text-rose-600">
            <span>{erroUsuarios}</span>
            <button onClick={onRetryLoadMore} className="font-bold underline">Tentar novamente</button>
          </div>
        )}
        {!erroUsuarios && !carregandoMais && temMais && filtrosAtivos && (
          <button onClick={onLoadMore} className="text-sm font-semibold text-gray-600 hover:text-black transition-colors">Buscar mais usuários</button>
        )}
        {!erroUsuarios && !carregandoMais && totalPaginas > 1 && (
          <>
            <button
              type="button"
              disabled={paginaAtual <= 1}
              onClick={() => onPageChange(paginaAtual - 1)}
              className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Anterior
            </button>
            <span className="text-xs font-medium text-gray-500">Página {paginaAtual} de {totalPaginas}</span>
            <button
              type="button"
              disabled={paginaAtual >= totalPaginas}
              onClick={() => onPageChange(paginaAtual + 1)}
              className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Próxima
            </button>
          </>
        )}
      </div>
    </div>
  );
}