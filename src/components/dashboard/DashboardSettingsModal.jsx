import { useState } from "react";
import { collection, doc, getDoc, getDocs, query, updateDoc, where } from "firebase/firestore";
import { Check, ChevronRight, Download, LayoutGrid, PanelLeft, Sparkles, UserRound } from "lucide-react";
import { db } from "../../services/firebase";
import BottomSheetShell from "./BottomSheetShell";

function normalizarDados(value) {
  if (value?.toDate instanceof Function) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(normalizarDados);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizarDados(item)]));
  }
  return value;
}

function documentosComoDados(snapshot) {
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

function OpcaoConfiguracao({ icon: Icon, title, description, onClick, trailing }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex min-h-[88px] w-full items-center gap-4 border-b border-gray-200 py-5 text-left transition-colors"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-gray-200 bg-white text-gray-700">
        <Icon size={21} strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-gray-950">{title}</span>
        <span className="mt-1 block text-sm leading-relaxed text-gray-500">{description}</span>
      </span>
      {trailing || <ChevronRight size={20} className="shrink-0 text-gray-400 transition group-hover:translate-x-0.5 group-hover:text-gray-800" />}
    </button>
  );
}

export default function DashboardSettingsModal({
  user,
  navItems = [],
  roleKey = "professor",
  multipleRoles = false,
  onClose,
  onSave,
  onOpenProfile,
  onReplayTour,
}) {
  const preferenciasDoPerfil = user?.navbarItensPorCargo?.[roleKey];
  const preferenciasLegadas = multipleRoles ? null : user?.navbarItens;
  const preferenciasMenu = preferenciasDoPerfil || preferenciasLegadas;
  const itensNavPadrao = navItems.map((item) => item.key);
  const itensSalvosFiltrados = Array.isArray(preferenciasMenu)
    ? preferenciasMenu.filter((key) => navItems.some((item) => item.key === key))
    : itensNavPadrao;
  const itensSalvosInicial = itensSalvosFiltrados.length ? itensSalvosFiltrados : itensNavPadrao;
  const [itensNavSalvos, setItensNavSalvos] = useState(itensSalvosInicial);
  const [itensNav, setItensNav] = useState(itensSalvosInicial);
  const [atalhosSalvos, setAtalhosSalvos] = useState(user?.atalhosInicio || []);
  const [atalhos, setAtalhos] = useState(user?.atalhosInicio || []);
  const [atalhosPessoa] = useState(user?.atalhosPessoa || []);
  const [atalhosEntidade] = useState(user?.atalhosEntidade || []);
  const [folhaAtiva, setFolhaAtiva] = useState("");
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState("");
  const [exportandoDados, setExportandoDados] = useState(false);
  const [erroExportacao, setErroExportacao] = useState("");
  const [exportacaoConcluida, setExportacaoConcluida] = useState(false);
  const cargos = [...(user?.cargos || []), user?.cargo].filter(Boolean).map((cargo) => String(cargo).toLowerCase());
  const isManager = cargos.some((cargo) => ["admin", "administrador", "nucleo", "regional", "diretor", "direcao", "coordenador"].includes(cargo));

  function fecharFolha() {
    setItensNav(itensNavSalvos);
    setAtalhos(atalhosSalvos);
    setErro("");
    setFolhaAtiva("");
  }

  async function salvarPreferencias() {
    if (!user?.uid) {
      setErro("Não foi possível identificar sua conta.");
      return;
    }
    if (folhaAtiva === "menu" && !itensNav.length) {
      setErro("Mantenha pelo menos uma opção no menu lateral.");
      return;
    }

    setSaving(true);
    setErro("");
    try {
      const navbarItensPorCargo = {
        ...(user.navbarItensPorCargo || {}),
        [roleKey]: itensNav,
      };
      await updateDoc(doc(db, "users", user.uid), {
        navbarItensPorCargo,
        atalhosInicio: atalhos,
        atalhosPessoa,
        atalhosEntidade,
      });
      setItensNavSalvos(itensNav);
      setAtalhosSalvos(atalhos);
      onSave?.({
        navbarItens: itensNav,
        navbarItensPorCargo,
        atalhosInicio: atalhos,
        atalhosPessoa,
        atalhosEntidade,
      });
      setFolhaAtiva("");
    } catch (error) {
      console.error("Erro ao salvar configurações:", error);
      setErro("Não foi possível salvar suas configurações.");
    } finally {
      setSaving(false);
    }
  }

  async function baixarDadosDaConta() {
    if (!user?.uid) {
      setErroExportacao("Não foi possível identificar sua conta.");
      return;
    }
    setExportandoDados(true);
    setErroExportacao("");
    setExportacaoConcluida(false);
    try {
      const [perfilSnapshot, notificacoesSnapshot, registrosSnapshot, solicitacoesSnapshot, contatoSnapshot, conversasSnapshot] = await Promise.all([
        getDoc(doc(db, "users", user.uid)),
        getDocs(collection(db, "users", user.uid, "notifications")),
        getDocs(query(collection(db, "checks"), where("professorUid", "==", user.uid))),
        getDocs(query(collection(db, "solicitacoes_vinculo_professor"), where("professorUid", "==", user.uid))),
        getDoc(doc(db, "direct_contacts", user.uid)),
        getDocs(query(collection(db, "direct_chats"), where("participants", "array-contains", user.uid))),
      ]);
      if (!perfilSnapshot.exists()) throw new Error("Os dados do perfil não foram encontrados.");

      const conversasDiretas = await Promise.all(conversasSnapshot.docs.map(async (conversa) => {
        const mensagensSnapshot = await getDocs(collection(db, "direct_chats", conversa.id, "messages"));
        return {
          id: conversa.id,
          participantes: conversa.data().participants || [],
          mensagens: documentosComoDados(mensagensSnapshot),
        };
      }));
      const dadosPerfil = Object.fromEntries(
        Object.entries(perfilSnapshot.data()).filter(([key]) => !["senha", "password"].includes(key.toLowerCase()))
      );
      const arquivo = {
        exportadoEm: new Date().toISOString(),
        dadosDaConta: normalizarDados({
          perfil: {
            ...dadosPerfil,
            uid: perfilSnapshot.id,
            email: user.email || dadosPerfil.email || "",
          },
          notificacoes: documentosComoDados(notificacoesSnapshot),
          registrosPedagogicos: documentosComoDados(registrosSnapshot),
          solicitacoesDeVinculo: documentosComoDados(solicitacoesSnapshot),
          contatoDaConta: contatoSnapshot.exists() ? { id: contatoSnapshot.id, ...contatoSnapshot.data() } : null,
          conversasDiretas,
        }),
      };
      const url = URL.createObjectURL(new Blob([JSON.stringify(arquivo, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "meus-dados.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportacaoConcluida(true);
    } catch (error) {
      console.error("Erro ao exportar os dados da conta:", error);
      setErroExportacao(error.message || "Não foi possível baixar os dados da conta.");
    } finally {
      setExportandoDados(false);
    }
  }

  const itensSelecionadosNoMenu = navItems.filter((item) => itensNav.includes(item.key)).map((item) => item.title);
  const quantidadeAtalhos = atalhos.length;
  const acoesInicio = [
    { id: "feed", label: "Abrir o feed" },
    { id: "directs", label: "Meus directs" },
    { id: "profile", label: "Meu perfil" },
    ...(isManager ? [{ id: "relatorio-excel", label: "Baixar relatório Excel" }, { id: "relatorio-pdf", label: "Gerar relatório PDF" }] : []),
  ];

  return (
    <section aria-label="Configurações" className="mx-auto flex min-h-[70dvh] w-full max-w-[1100px] flex-col p-5 font-sans">
      <header className="mb-6">
        <h2 className="text-2xl font-bold tracking-tight text-[#111]">Configurações</h2>
        <p className="mt-1 text-sm text-gray-500">Gerencie seu perfil, os menus e os dados da sua conta.</p>
      </header>

      <div className="flex-1">
        <OpcaoConfiguracao
          icon={UserRound}
          title="Perfil"
          description="Consulte e atualize as informações do seu perfil."
          onClick={onOpenProfile}
        />
        <OpcaoConfiguracao
          icon={PanelLeft}
          title="Menu lateral"
          description={itensSelecionadosNoMenu.length ? itensSelecionadosNoMenu.join(" · ") : "Escolha o que aparece no menu."}
          onClick={() => { setErro(""); setFolhaAtiva("menu"); }}
        />
        <OpcaoConfiguracao
          icon={LayoutGrid}
          title="Atalhos na tela Início"
          description={`${quantidadeAtalhos} ${quantidadeAtalhos === 1 ? "atalho selecionado" : "atalhos selecionados"}`}
          onClick={() => { setErro(""); setFolhaAtiva("atalhos"); }}
        />
        <OpcaoConfiguracao
          icon={Sparkles}
          title="Revisitar o tour"
          description="Veja novamente o passo a passo deste perfil, com dados simulados."
          onClick={onReplayTour}
        />
        <div className="border-b border-gray-200 py-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-gray-200 bg-white text-gray-700"><Download size={21} /></span>
              <span>
                <span className="block text-base font-semibold text-gray-950">Baixar meus dados</span>
                <span className="mt-1 block text-sm leading-relaxed text-gray-500">Baixe um arquivo com os dados associados à sua conta.</span>
              </span>
            </div>
            <button type="button" onClick={baixarDadosDaConta} disabled={exportandoDados} className="min-h-11 shrink-0 rounded-full bg-gray-950 px-5 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:cursor-wait disabled:opacity-50">
              {exportandoDados ? "Preparando..." : "Baixar JSON"}
            </button>
          </div>
          {erroExportacao && <p role="alert" className="mt-3 text-sm font-semibold text-rose-700">{erroExportacao}</p>}
          {exportacaoConcluida && <p role="status" className="mt-3 text-sm font-semibold text-emerald-700">Arquivo dos dados associados à sua conta baixado.</p>}
        </div>
      </div>

      {erro && !folhaAtiva && <p role="alert" className="mt-4 text-sm font-semibold text-rose-700">{erro}</p>}


      {folhaAtiva === "menu" && (
        <BottomSheetShell
          title="Menu lateral"
          description="Escolha quais opções devem aparecer no menu."
          icon={PanelLeft}
          onClose={fecharFolha}
          footer={(
            <div>
              {erro && <p role="alert" className="mb-3 text-sm font-semibold text-rose-700">{erro}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={fecharFolha} disabled={saving} className="min-h-11 rounded-full border border-gray-200 px-5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">Cancelar</button>
                <button type="button" onClick={salvarPreferencias} disabled={saving} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-gray-950 px-5 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-50">
                  <Check size={16} /> {saving ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </div>
          )}
        >
          <fieldset>
            <legend className="sr-only">Opções do menu lateral</legend>
            <div className="divide-y divide-gray-100">
              {navItems.map(({ key, title }) => (
                <label key={key} className="flex cursor-pointer items-center gap-3 py-4 text-sm font-medium text-gray-700">
                  <input type="checkbox" checked={itensNav.includes(key)} onChange={() => setItensNav((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key])} className="h-4 w-4 accent-black" />
                  {title}
                </label>
              ))}
            </div>
          </fieldset>
        </BottomSheetShell>
      )}

      {folhaAtiva === "atalhos" && (
        <BottomSheetShell
          title="Atalhos na tela Início"
          description="Marque os atalhos que deseja deixar disponíveis na tela inicial."
          icon={LayoutGrid}
          onClose={fecharFolha}
          footer={(
            <div>
              {erro && <p role="alert" className="mb-3 text-sm font-semibold text-rose-700">{erro}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={fecharFolha} disabled={saving} className="min-h-11 rounded-full border border-gray-200 px-5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">Cancelar</button>
                <button type="button" onClick={salvarPreferencias} disabled={saving} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-gray-950 px-5 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-50">
                  <Check size={16} /> {saving ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </div>
          )}
        >
          <fieldset>
            <legend className="sr-only">Atalhos disponíveis na tela Início</legend>
            <div className="divide-y divide-gray-100">
              {acoesInicio.map(({ id, label }) => (
                <label key={id} className="flex cursor-pointer items-center gap-3 py-4 text-sm font-medium text-gray-700">
                  <input type="checkbox" checked={atalhos.includes(id)} onChange={() => setAtalhos((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])} className="h-4 w-4 accent-black" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </BottomSheetShell>
      )}
    </section>
  );
}
