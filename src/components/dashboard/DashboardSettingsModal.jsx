import { useEffect, useState } from "react";
import { collection, doc, getDocs, updateDoc } from "firebase/firestore";
import { Check, Settings, Search, UserRound, CalendarDays, Video, CalendarX, CreditCard, Layers3, Palette, Bell, Gift, Download, Sparkles, Building2, GraduationCap } from "lucide-react";
import { db } from "../../services/firebase";
import { DISCIPLINAS_POR_ANO } from "../../utils/disciplinas";
import { chaveTurma, parseTurmasPorUnidade, segmentoAbrangeTurma } from "../../utils/turmas";

function obterDisciplinas(perfil) {
  const disciplinas = Array.isArray(perfil?.disciplinas)
    ? perfil.disciplinas
    : String(perfil?.disciplinas || "").split(",");

  return disciplinas.map((valor) => {
    const key = String(valor || "").trim();
    if (!key) return null;
    for (const [ano, catalogo] of Object.entries(DISCIPLINAS_POR_ANO)) {
      if (catalogo[key]) return { key, ano, nome: catalogo[key].nome };
    }
    return null;
  }).filter(Boolean);
}

function normalizarBusca(valor) {
  return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");
}

function criarAtalhosDePerfil(perfil, sincronismos) {
  if (!perfil?.id) return [];
  const disciplinas = obterDisciplinas(perfil);
  if (!disciplinas.length) return [];
  const turmasPorUnidade = parseTurmasPorUnidade(perfil.turmas || "");
  const unidadesInativas = new Set(perfil.unidadesInativas || []);
  const turmasInativas = new Set(perfil.turmasInativas || []);
  const atalhos = [];
  Object.entries(turmasPorUnidade).forEach(([unidade, turmas]) => {
    if (unidadesInativas.has(unidade)) return;
    const unidadeNormalizada = normalizarBusca(unidade);
    const turmasAtivas = turmas.filter((turma) => !turmasInativas.has(chaveTurma(unidade, turma)));
    sincronismos.filter((sync) => {
      if (sync.ativo === false || !disciplinas.some((item) => item.key === sync.materia)) return false;
      const permitida = sync.todasUnidades !== false || (sync.unidades || []).some((item) => normalizarBusca(item) === unidadeNormalizada);
      const excluida = (sync.unidadesExcluidas || []).some((item) => normalizarBusca(item) === unidadeNormalizada);
      return permitida && !excluida;
    }).forEach((sync) => {
      const materia = disciplinas.find((item) => item.key === sync.materia);
      const nomeMateria = sync.materiaNome || materia.nome;
      const ano = String(sync.ano || materia.ano);
      const nomeSync = sync.nome || `${nomeMateria} · ${ano}`;
      const base = { key: sync.materia, ano, unidade, professorId: perfil.id, professorNome: perfil.nome || "Professor", materiaNome: nomeMateria, sincronismoId: sync.id, sincronismoNome: nomeSync };
      atalhos.push(
        { ...base, id: `${perfil.id}:unidade:${unidade}:${sync.id}`, tipo: "unidade", label: `${unidade} · ${nomeMateria} · ${ano}`, menuLabel: `${perfil.nome || "Professor"} · ${unidade} · ${nomeMateria} · ${ano}`, subtitulo: nomeSync, turma: "" },
        { ...base, id: `${perfil.id}:materia:${unidade}:${sync.id}`, tipo: "materia", label: `${nomeMateria} · ${ano}`, menuLabel: `${perfil.nome || "Professor"} · ${nomeMateria} · ${ano} · ${unidade}`, subtitulo: `${unidade} · ${nomeSync}`, turma: "" },
        { ...base, id: `${perfil.id}:sincronismo:${unidade}:${sync.id}`, tipo: "sincronismo", label: nomeSync, menuLabel: `${perfil.nome || "Professor"} · ${nomeSync} · ${unidade}`, subtitulo: `${unidade} · ${nomeMateria} · ${ano}`, turma: "" }
      );
      const segmentos = Array.isArray(sync.segmentos) ? sync.segmentos : [];
      turmasAtivas.forEach((turma) => {
        if (!segmentos.some((segmento) => segmentoAbrangeTurma(segmento, turma))) return;
        const turmaId = `${unidade}:${turma}:${sync.id}`;
        atalhos.push(
          { ...base, id: `${perfil.id}:turma:${turmaId}`, tipo: "turma", label: turma, menuLabel: `${perfil.nome || "Professor"} · ${turma} · ${unidade}`, subtitulo: `${nomeMateria} · ${ano} · ${nomeSync}`, turma },
          { ...base, id: `${perfil.id}:sincronismo:${turmaId}`, tipo: "sincronismo", label: nomeSync, menuLabel: `${perfil.nome || "Professor"} · ${nomeSync} · ${turma}`, subtitulo: `${turma} · ${unidade} · ${nomeMateria} · ${ano}`, turma }
        );
      });
    });
  });
  return atalhos;
}

function AtalhoCheckbox({ atalho, selecionado, onChange }) {
  return <label className={`flex cursor-pointer items-start gap-3 border-b border-gray-100 px-2 py-3 transition-colors hover:bg-gray-50 ${selecionado ? "bg-gray-50" : ""}`}>
    <input type="checkbox" checked={selecionado} onChange={onChange} className="mt-1 h-4 w-4 shrink-0 accent-black" />
    <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-gray-900">{atalho.label}</span>{atalho.subtitulo && <span className="mt-0.5 block text-xs text-gray-500">{atalho.subtitulo}</span>}</span>
    <span className="shrink-0 pt-0.5 text-[10px] font-semibold uppercase tracking-wide text-gray-400">{atalho.tipo}</span>
  </label>;
}
export default function DashboardSettingsModal({ user, navItems, roleKey = "professor", multipleRoles = false, onClose, onSave }) {
  const preferenciasDoPerfil = user?.navbarItensPorCargo?.[roleKey];
  const preferenciasLegadas = multipleRoles ? null : user?.navbarItens;
  const [itensNav, setItensNav] = useState(preferenciasDoPerfil || preferenciasLegadas || navItems.map((item) => item.key));
  const [atalhos, setAtalhos] = useState(user?.atalhosInicio || []);
  const [atalhosPessoa, setAtalhosPessoa] = useState(user?.atalhosPessoa || []);
  const [atalhosEntidade, setAtalhosEntidade] = useState(user?.atalhosEntidade || []);
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const cargos = [...(user?.cargos || []), user?.cargo].filter(Boolean).map((cargo) => String(cargo).toLowerCase());
  const isManager = cargos.some((cargo) => ["admin", "administrador", "nucleo", "regional", "diretor", "direcao", "coordenador"].includes(cargo));
  const [sincronismos, setSincronismos] = useState([]);
  const [carregandoSincronismos, setCarregandoSincronismos] = useState(true);
  const [erroSincronismos, setErroSincronismos] = useState("");
  useEffect(() => {
    let ativo = true;
    getDocs(collection(db, "sincronismos")).then((snapshot) => {
      if (ativo) setSincronismos(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
    }).catch((error) => {
      console.error("Erro ao carregar sincronismos para os atalhos:", error);
      if (ativo) setErroSincronismos("Não foi possível carregar os sincronismos disponíveis.");
    }).finally(() => { if (ativo) setCarregandoSincronismos(false); });
    return () => { ativo = false; };
  }, []);
  const perfisParaAtalhos = roleKey === "professor"
    ? [{ ...user, id: user?.uid }]
    : ["admin", "administrador", "nucleo", "regional", "diretor", "direcao", "coordenador"].includes(roleKey) ? atalhosPessoa : [];
  const opcoesGeradas = perfisParaAtalhos.flatMap((perfil) => criarAtalhosDePerfil(perfil, sincronismos));
  const idsGerados = new Set(opcoesGeradas.map((atalho) => atalho.id));
  const opcoesLegadas = atalhosEntidade.filter((atalho) => !idsGerados.has(atalho.id));
  const perfisComOpcoes = perfisParaAtalhos.map((perfil) => ({ perfil, opcoes: opcoesGeradas.filter((atalho) => atalho.professorId === perfil.id) }));
  const alternar = (list, setter, id) => setter((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  function alternarPerfil(pessoa) {
    if (atalhosPessoa.some((item) => item.id === pessoa.id)) {
      setAtalhosPessoa((items) => items.filter((item) => item.id !== pessoa.id));
      setAtalhosEntidade((items) => items.filter((item) => item.professorId !== pessoa.id && !item.id.startsWith(`${pessoa.id}:`)));
    } else setAtalhosPessoa((items) => [...items, pessoa]);
  }
  function alternarAtalhoEntidade(atalho) {
    setAtalhosEntidade((items) => items.some((item) => item.id === atalho.id) ? items.filter((item) => item.id !== atalho.id) : [...items, atalho]);
  }
  const acoesInicio = [
    { id: "feed", label: "Abrir o feed" },
    { id: "directs", label: "Meus directs" },
    { id: "profile", label: "Meu perfil" },
    ...(isManager ? [{ id: "relatorio-excel", label: "Baixar relatório Excel" }, { id: "relatorio-pdf", label: "Gerar relatório PDF" }] : []),
  ];
  const configuracoesCards = [
    { title: "Perfil", description: "Gerencie os detalhes do seu perfil ou exclua sua conta", icon: UserRound },
    { title: "Geral", description: "Gerencie idioma, fuso horário e outras preferências", icon: Settings },
    { title: "Calendários", description: "Conecte e gerencie seus calendários acadêmicos", icon: CalendarDays },
    { title: "Conferência", description: "Configure aplicativos de videoconferência", icon: Video },
    { title: "Ausente", description: "Defina datas de ausência e redirecione agendamentos", icon: CalendarX },
    { title: "Faturamento", description: "Visualize e gerencie sua assinatura e faturamento", icon: CreditCard },
    { title: "Planos", description: "Compare planos e faça upgrade da sua assinatura", icon: Layers3 },
    { title: "Aparência", description: "Personalize o tema e a identidade visual da página", icon: Palette },
    { title: "Notificações", description: "Gerencie como você recebe notificações", icon: Bell },
    { title: "Indicação", description: "Ganhe benefícios indicando outras pessoas", icon: Gift },
    { title: "Importar", description: "Traga seus dados de outras ferramentas", icon: Download },
    { title: "Recursos", description: "Participe de funcionalidades novas e experimentais", icon: Sparkles },
  ].filter((item) => `${item.title} ${item.description}`.toLocaleLowerCase("pt-BR").includes(busca.toLocaleLowerCase("pt-BR").trim()));



  async function salvar() {
    if (!user?.uid) return setErro("N\u00e3o foi poss\u00edvel identificar sua conta.");
    if (!itensNav.length) return setErro("Mantenha pelo menos uma op\u00e7\u00e3o no menu lateral.");
    setSaving(true);
    setErro("");
    try {
      const navbarItensPorCargo = {
        ...(user.navbarItensPorCargo || {}),
        [roleKey]: itensNav,
      };
      await updateDoc(doc(db, "users", user.uid), { navbarItensPorCargo, atalhosInicio: atalhos, atalhosPessoa, atalhosEntidade });
      onSave({ navbarItens: itensNav, navbarItensPorCargo, atalhosInicio: atalhos, atalhosPessoa, atalhosEntidade });
      onClose?.();
    } catch (error) {
      console.error("Erro ao salvar atalhos:", error);
      setErro("N\u00e3o foi poss\u00edvel salvar suas configura\u00e7\u00f5es.");
    } finally {
      setSaving(false);
    }
  }

  return (
      <section aria-label="Configurar atalhos" className="flex min-h-[740px] w-full flex-col p-5">
        <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-gray-950">Configurações</h2>
            <p className="mt-1 text-sm text-gray-500">Personalize sua conta e o conteúdo do painel.</p>
          </div>
          <label className="relative w-full sm:w-[320px]">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={busca} onChange={(event) => setBusca(event.target.value)} placeholder="Procurar" className="w-full rounded-xl border border-gray-200 py-2.5 pl-11 pr-4 text-sm outline-none transition focus:border-gray-400" />
          </label>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
        {configuracoesCards.length > 0 && (
          <div className="mb-8 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {configuracoesCards.map((item) => {
              const Icon = item.icon;
              return (
                <button key={item.title} type="button" className="flex min-h-[92px] items-start gap-3 rounded-2xl p-2 text-left transition hover:bg-gray-50">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-800"><Icon size={20} /></span>
                  <span className="min-w-0 pt-0.5">
                    <span className="block text-base font-semibold text-gray-950">{item.title}</span>
                    <span className="mt-1 block text-sm leading-relaxed text-gray-500">{item.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <div className="space-y-6">
          <fieldset>
            <legend className="mb-2 text-xs font-black uppercase tracking-wide text-gray-500">Menu lateral</legend>
            <div className="grid grid-cols-2 gap-2">
              {navItems.map(({ key, title }) => (
                <label key={key} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-bold ${itensNav.includes(key) ? "border-amber-300 bg-amber-50" : "border-gray-200"}`}>
                  <input type="checkbox" checked={itensNav.includes(key)} onChange={() => alternar(itensNav, setItensNav, key)} className="accent-black" />
                  {title}
                </label>
              ))}
            </div>
          </fieldset>
          {perfisComOpcoes.length > 0 && (
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-gray-800">{roleKey === "professor" ? "Acessos rápidos do seu perfil" : "Professores e acessos rápidos"}</legend>
              <p className="mb-4 text-sm text-gray-500">Escolha o perfil do professor, uma unidade, turma, matéria ou sincronismo para adicionar ao menu do celular.</p>
              {erroSincronismos && <p role="alert" className="mb-3 text-sm font-medium text-rose-700">{erroSincronismos}</p>}
              {carregandoSincronismos && <p className="mb-3 text-sm text-gray-500">Carregando sincronismos disponíveis...</p>}
              <div className="space-y-6">
                {perfisComOpcoes.map(({ perfil, opcoes }) => {
                  const unidades = [...new Set(opcoes.map((atalho) => atalho.unidade).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
                  return <section key={perfil.id} className="border-b border-gray-200 pb-5 last:border-0">
                    {roleKey !== "professor" ? (
                      <label className="flex cursor-pointer items-start gap-3 py-2">
                        <input type="checkbox" checked={atalhosPessoa.some((item) => item.id === perfil.id)} onChange={() => alternarPerfil(perfil)} className="mt-1 h-4 w-4 accent-black" />
                        <span><span className="block text-sm font-semibold text-gray-900">{perfil.nome || perfil.email || "Professor"}</span><span className="mt-0.5 block text-xs text-gray-500">Acesso rápido ao perfil do professor</span></span>
                      </label>
                    ) : <h3 className="py-2 text-sm font-semibold text-gray-900">{perfil.nome || "Meu perfil de professor"}</h3>}
                    {unidades.length > 0 ? (
                      <div className="ml-2 space-y-4 border-l border-gray-200 pl-4 sm:ml-7 sm:pl-5">
                        {unidades.map((unidade) => {
                          const opcoesUnidade = opcoes.filter((atalho) => atalho.unidade === unidade && !atalho.turma);
                          const turmasDaUnidade = [...new Set(opcoes.filter((atalho) => atalho.unidade === unidade && atalho.turma).map((atalho) => atalho.turma))].sort((a, b) => a.localeCompare(b, "pt-BR"));
                          return <section key={`${perfil.id}-${unidade}`}>
                            <h4 className="flex items-center gap-2 py-2 text-sm font-semibold text-gray-800"><Building2 size={16} className="text-gray-500" />{unidade}</h4>
                            {opcoesUnidade.length > 0 && <div className="ml-2 border-l border-gray-100 pl-3">{opcoesUnidade.map((atalho) => <AtalhoCheckbox key={atalho.id} atalho={atalho} selecionado={atalhosEntidade.some((item) => item.id === atalho.id)} onChange={() => alternarAtalhoEntidade(atalho)} />)}</div>}
                            {turmasDaUnidade.map((turma) => {
                              const opcoesTurma = opcoes.filter((atalho) => atalho.unidade === unidade && atalho.turma === turma);
                              return <details key={`${perfil.id}-${unidade}-${turma}`} className="ml-2 border-b border-gray-100 last:border-0">
                                <summary className="flex cursor-pointer list-none items-center gap-2 py-3 text-sm font-medium text-gray-800"><GraduationCap size={16} className="text-gray-500" />Turma: {turma}</summary>
                                <div className="ml-4 border-l border-gray-100 pl-3">{opcoesTurma.map((atalho) => <AtalhoCheckbox key={atalho.id} atalho={atalho} selecionado={atalhosEntidade.some((item) => item.id === atalho.id)} onChange={() => alternarAtalhoEntidade(atalho)} />)}</div>
                              </details>;
                            })}
                          </section>;
                        })}
                      </div>
                    ) : !carregandoSincronismos && !erroSincronismos && <p className="ml-7 py-2 text-sm text-gray-500">Nenhum sincronismo ativo corresponde aos vínculos deste perfil.</p>}
                  </section>;
                })}
              </div>
            </fieldset>
          )}
          {opcoesLegadas.length > 0 && (
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-gray-800">Outros atalhos salvos</legend>
              <div className="divide-y divide-gray-100">{opcoesLegadas.map((atalho) => <AtalhoCheckbox key={atalho.id} atalho={atalho} selecionado onChange={() => alternarAtalhoEntidade(atalho)} />)}</div>
            </fieldset>
          )}
          <fieldset>
            <legend className="mb-2 text-xs font-black uppercase tracking-wide text-gray-500">Atalhos na tela In\u00edcio</legend>
            <div className="space-y-2">
              {acoesInicio.map(({ id, label }) => (
                <label key={id} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-bold ${atalhos.includes(id) ? "border-amber-300 bg-amber-50" : "border-gray-200"}`}>
                  <input type="checkbox" checked={atalhos.includes(id)} onChange={() => alternar(atalhos, setAtalhos, id)} className="accent-black" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        {erro && <p role="alert" className="mt-4 text-xs font-semibold text-rose-600">{erro}</p>}
        </div>
        <footer className="flex shrink-0 justify-end gap-2 border-t border-gray-100 px-5 py-4 sm:px-7">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100">Cancelar</button>
          <button type="button" onClick={salvar} disabled={saving} className="flex items-center gap-2 rounded-full bg-black px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{saving ? "Salvando..." : <><Check size={16} /> Salvar</>}</button>
        </footer>
      </section>
  );
}
