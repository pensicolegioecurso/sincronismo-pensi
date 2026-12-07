import { useState } from "react";
import { createPortal } from "react-dom";
import { doc, updateDoc } from "firebase/firestore";
import { Check, Settings, X } from "lucide-react";
import { db } from "../../services/firebase";
import { useBottomSheet } from "../../hooks/useBottomSheet";
import { DISCIPLINAS_POR_ANO } from "../../utils/disciplinas";
import { chaveTurma, parseTurmasPorUnidade } from "../../utils/turmas";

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

function criarAtalhosDePerfil(perfil, incluirNomeDoPerfil) {
  if (!perfil?.id) return [];
  const disciplinas = obterDisciplinas(perfil);
  if (!disciplinas.length) return [];

  const prefixo = incluirNomeDoPerfil ? `${perfil.nome || "Professor"} · ` : "";
  const turmasPorUnidade = parseTurmasPorUnidade(perfil.turmas || "");
  const unidadesInativas = new Set(perfil.unidadesInativas || []);
  const turmasInativas = new Set(perfil.turmasInativas || []);
  const primeiroComponente = disciplinas[0];
  const atalhos = [];

  Object.entries(turmasPorUnidade).forEach(([unidade, turmas]) => {
    if (unidadesInativas.has(unidade)) return;

    atalhos.push({
      id: `${perfil.id}:unidade:${unidade}`,
      tipo: "unidade",
      label: `${prefixo}${unidade}`,
      key: primeiroComponente.key,
      ano: primeiroComponente.ano,
      unidade,
      turma: "",
    });

    turmas.forEach((turma) => {
      if (turmasInativas.has(chaveTurma(unidade, turma))) return;
      atalhos.push({
        id: `${perfil.id}:turma:${unidade}:${turma}`,
        tipo: "turma",
        label: `${prefixo}${turma} · ${unidade}`,
        key: primeiroComponente.key,
        ano: primeiroComponente.ano,
        unidade,
        turma,
      });
    });
  });

  disciplinas.forEach((disciplina) => {
    const unidade = Object.keys(turmasPorUnidade).find((nome) => !unidadesInativas.has(nome)) || "";
    atalhos.push({
      id: `${perfil.id}:materia:${disciplina.key}`,
      tipo: "materia",
      label: `${prefixo}${disciplina.nome}`,
      key: disciplina.key,
      ano: disciplina.ano,
      unidade,
      turma: "",
    });
  });

  return atalhos;
}

export default function DashboardSettingsModal({ user, navItems, roleKey = "professor", multipleRoles = false, onClose, onSave }) {
  const { closing, close } = useBottomSheet(onClose);
  const preferenciasDoPerfil = user?.navbarItensPorCargo?.[roleKey];
  const preferenciasLegadas = multipleRoles ? null : user?.navbarItens;
  const [itensNav, setItensNav] = useState(preferenciasDoPerfil || preferenciasLegadas || navItems.map((item) => item.key));
  const [atalhos, setAtalhos] = useState(user?.atalhosInicio || []);
  const [atalhosPessoa, setAtalhosPessoa] = useState(user?.atalhosPessoa || []);
  const [atalhosEntidade, setAtalhosEntidade] = useState(user?.atalhosEntidade || []);
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState("");
  const cargos = [...(user?.cargos || []), user?.cargo].filter(Boolean).map((cargo) => String(cargo).toLowerCase());
  const isManager = cargos.some((cargo) => ["admin", "administrador", "nucleo", "regional", "diretor", "direcao", "coordenador"].includes(cargo));
  const perfisParaAtalhos = roleKey === "professor"
    ? [{ ...user, id: user?.uid }]
    : ["admin", "administrador", "nucleo", "regional"].includes(roleKey)
      ? atalhosPessoa
      : [];
  const opcoesAtalhosEntidade = [
    ...new Map([
      ...perfisParaAtalhos.flatMap((perfil) => criarAtalhosDePerfil(perfil, roleKey !== "professor")),
      ...atalhosEntidade,
    ].map((atalho) => [atalho.id, atalho])).values(),
  ];
  const acoesInicio = [
    { id: "feed", label: "Abrir o feed" },
    { id: "directs", label: "Meus directs" },
    { id: "profile", label: "Meu perfil" },
    ...(isManager ? [{ id: "relatorio-excel", label: "Baixar relatório Excel" }, { id: "relatorio-pdf", label: "Gerar relatório PDF" }] : []),
  ];

  const alternar = (list, setter, id) => setter((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);

  async function salvar() {
    if (!user?.uid) return setErro("N\u00e3o foi poss\u00edvel identificar sua conta.");
    if (!itensNav.length) return setErro("Mantenha pelo menos uma op\u00e7\u00e3o na barra inferior.");
    setSaving(true);
    setErro("");
    try {
      const navbarItensPorCargo = {
        ...(user.navbarItensPorCargo || {}),
        [roleKey]: itensNav,
      };
      await updateDoc(doc(db, "users", user.uid), { navbarItensPorCargo, atalhosInicio: atalhos, atalhosPessoa, atalhosEntidade });
      onSave({ navbarItens: itensNav, navbarItensPorCargo, atalhosInicio: atalhos, atalhosPessoa, atalhosEntidade });
      close();
    } catch (error) {
      console.error("Erro ao salvar atalhos:", error);
      setErro("N\u00e3o foi poss\u00edvel salvar suas configura\u00e7\u00f5es.");
    } finally {
      setSaving(false);
    }
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className={`bottom-sheet-backdrop fixed inset-0 z-[1000001] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${closing ? "is-closing" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <section role="dialog" aria-modal="true" aria-label="Configurar atalhos" onClick={(event) => event.stopPropagation()} className={`bottom-sheet-panel max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-t-[28px] border border-gray-100 bg-white p-5 pb-[max(24px,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.12)] sm:p-8 ${closing ? "is-closing" : ""}`}>
        <header className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-pensi-yellow"><Settings size={20} /></div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-black">Personalizar atalhos</h2>
            <p className="text-xs text-gray-500">Escolha o que aparece na navega\u00e7\u00e3o e no In\u00edcio.</p>
          </div>
          <button type="button" onClick={close} aria-label="Fechar" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"><X size={18} /></button>
        </header>

        <div className="space-y-6">
          <fieldset>
            <legend className="mb-2 text-xs font-black uppercase tracking-wide text-gray-500">Barra inferior</legend>
            <div className="grid grid-cols-2 gap-2">
              {navItems.map(({ key, title }) => (
                <label key={key} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-bold ${itensNav.includes(key) ? "border-amber-300 bg-amber-50" : "border-gray-200"}`}>
                  <input type="checkbox" checked={itensNav.includes(key)} onChange={() => alternar(itensNav, setItensNav, key)} className="accent-black" />
                  {title}
                </label>
              ))}
            </div>
          </fieldset>
          {user?.atalhosPessoa?.length > 0 && (
            <fieldset>
              <legend className="mb-2 text-xs font-black uppercase tracking-wide text-gray-500">Pessoas salvas na tela Início</legend>
              <div className="space-y-2">
                {user.atalhosPessoa.map((pessoa) => (
                  <label key={pessoa.id} className="flex cursor-pointer items-center gap-2 rounded-xl border border-gray-200 p-3 text-sm font-bold">
                    <input type="checkbox" checked={atalhosPessoa.some((item) => item.id === pessoa.id)} onChange={() => setAtalhosPessoa((items) => items.some((item) => item.id === pessoa.id) ? items.filter((item) => item.id !== pessoa.id) : [...items, pessoa])} className="accent-black" />
                    {pessoa.nome}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {opcoesAtalhosEntidade.length > 0 && (
            <fieldset>
              <legend className="mb-2 text-xs font-black uppercase tracking-wide text-gray-500">Atalhos de unidades, turmas e matérias</legend>
              <p className="mb-3 text-xs text-gray-500">
                {roleKey === "professor" ? "Acesse diretamente os itens vinculados ao seu perfil." : "Salve um perfil de professor para incluir os itens vinculados a ele."}
              </p>
              <div className="max-h-60 space-y-2 overflow-y-auto">
                {opcoesAtalhosEntidade.map((atalho) => (
                  <label key={atalho.id} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-bold ${atalhosEntidade.some((item) => item.id === atalho.id) ? "border-amber-300 bg-amber-50" : "border-gray-200"}`}>
                    <input type="checkbox" checked={atalhosEntidade.some((item) => item.id === atalho.id)} onChange={() => setAtalhosEntidade((items) => items.some((item) => item.id === atalho.id) ? items.filter((item) => item.id !== atalho.id) : [...items, atalho])} className="accent-black" />
                    <span className="min-w-0 flex-1 truncate">{atalho.label}</span>
                    <span className="shrink-0 text-[10px] font-semibold uppercase text-gray-400">{atalho.tipo}</span>
                  </label>
                ))}
              </div>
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
        <footer className="mt-6 flex justify-end gap-2 border-t border-gray-100 pt-4">
          <button type="button" onClick={close} className="rounded-xl px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100">Cancelar</button>
          <button type="button" onClick={salvar} disabled={saving} className="flex items-center gap-2 rounded-full bg-black px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{saving ? "Salvando..." : <><Check size={16} /> Salvar</>}</button>
        </footer>
      </section>
    </div>,
    document.body
  );
}
