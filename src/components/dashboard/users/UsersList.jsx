import { useMemo } from "react";
import { Loader2, Users } from "lucide-react";
import UserCard from "./UserCard";

function chaveDia(ms) {
  if (!ms) return "sem-data";
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function rotuloDia(ms) {
  if (!ms) return "Sem data de cadastro";
  const d = new Date(ms);
  const texto = d
    .toLocaleDateString("pt-BR", { day: "numeric", month: "long" })
    .replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  return d.getFullYear() === new Date().getFullYear() ? texto : `${texto} ${d.getFullYear()}`;
}

export default function UsersList({
  users, sentinelaRef, carregandoMais, temMais, erroUsuarios, onRetryLoadMore,
  filtrosAtivos, onLoadMore, carregando, totalFiltrado, totalGeral, ativos, inativos,
  podeGerenciar, podeEditarPerfil, ehDirecao, onOpenStatus, onOpenPermissions, onOpenProfile, onOpenHistory,
  onOpenSubjects, onDelete, onUnlockLogin, onToggleAccess,
}) {
  const ehAdminAlvo = (user) => user.cargos?.some((cargo) => ["admin", "administrador"].includes(String(cargo).toLowerCase()));
  
  const grupos = useMemo(() => {
    const mapa = new Map();
    users.forEach((u) => {
      const chave = chaveDia(u.criadoEmMs);
      if (!mapa.has(chave)) mapa.set(chave, { chave, rotulo: rotuloDia(u.criadoEmMs), itens: [] });
      mapa.get(chave).itens.push(u);
    });
    return [...mapa.values()];
  }, [users]);

  return (
    <div className="w-full">
      {/* Contadores */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-3">
        <div className="flex items-center gap-2 rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-600">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> {ativos} ativos
          <span className="mx-0.5 h-2 w-px bg-gray-300" />
          <span className="h-1.5 w-1.5 rounded-full bg-gray-400" /> {inativos} inativos
        </div>

        <div className="flex items-center gap-1.5 text-xs font-medium text-gray-500">
          <span>Exibindo</span>
          <span className="rounded-md border border-gray-200 bg-white px-2 py-0.5 text-gray-900">{totalFiltrado}</span>
          <span>de {totalGeral}</span>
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
        <div className="space-y-6">
          {grupos.map((grupo) => (
            <div key={grupo.chave}>
              <h3 className="mb-3 px-1 text-xs font-bold text-gray-400 uppercase tracking-wider">{grupo.rotulo}</h3>
              <div className="space-y-3">
                {grupo.itens.map((user) => (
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
            </div>
          ))}
        </div>
      )}

      {/* Sentinela / Carregar Mais */}
      <div ref={sentinelaRef} className="flex min-h-12 items-center justify-center py-6">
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
      </div>
    </div>
  );
}