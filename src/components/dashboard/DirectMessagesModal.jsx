import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { addDoc, arrayRemove, arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { ArrowLeft, MessageCircle, Send, X, Plus, Search, Trash2 } from "lucide-react";
import { db, functions } from "../../services/firebase";
import { useCalendario } from "../../hooks/useCalendario";
import { obterDataAtual, obterLimiteDePendencias, dataLocalString } from "../../config/dataAtual";
import { parseTurmasPorUnidade } from "../../utils/turmas";
import { useBottomSheet } from "../../hooks/useBottomSheet";
import { confirmarAcao } from "../ConfirmSheetProvider";

function idDaConversa(a, b) {
  return [a, b].sort().join("__");
}

function idDoLembrete(a, b) {
  return `lembrete__${idDaConversa(a, b)}`;
}

const CARGOS_GESTAO = ["regional", "diretor", "direcao", "coordenador", "nucleo"];
const normalizar = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const cargosDe = (u) => [...(Array.isArray(u?.cargos) ? u.cargos : []), u?.cargo].filter(Boolean).map(normalizar);
const unidadesDe = (u) => [...(Array.isArray(u?.unidadesComando) ? u.unidadesComando : []), ...String(u?.unidade || "").split(",")].map(normalizar).filter(Boolean);
const dataDaMensagem = (valor) => valor?.toDate?.() || (valor instanceof Date ? valor : null);
const horaDaMensagem = (valor) => {
  const data = dataDaMensagem(valor);
  return data && !Number.isNaN(data.getTime()) ? data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
};

function contatosPermitidosParaGestor(perfis, uid, perfilAtivo, meuPerfil) {
  const cargo = normalizar(perfilAtivo);
  const listaUnidades = (valor) => (Array.isArray(valor) ? valor : String(valor || "").split(",")).map(normalizar).filter(Boolean);
  const minhasUnidades = new Set(cargo === "regional" ? listaUnidades(meuPerfil?.unidadesComando) : unidadesDe(meuPerfil));
  return perfis.filter((perfil) => {
    if (perfil.id === uid) return false;
    const cargos = cargosDe(perfil);
    const unidadesContato = new Set(cargos.includes("regional") ? listaUnidades(perfil.unidadesComando) : unidadesDe(perfil));
    const mesmaUnidade = [...minhasUnidades].some((unidade) => unidadesContato.has(unidade));
    if (["admin", "administrador", "nucleo"].includes(cargo)) return true;
    if (cargo === "regional") return !cargos.some((item) => ["admin", "administrador", "regional"].includes(item))
      && (cargos.includes("nucleo") || (mesmaUnidade && cargos.some((item) => ["diretor", "direcao", "coordenador", "professor"].includes(item))));
    if (["diretor", "direcao", "coordenador"].includes(cargo)) return !cargos.some((item) => ["admin", "administrador"].includes(item))
      && (cargos.includes("nucleo") || (mesmaUnidade && cargos.some((item) => ["regional", "diretor", "direcao", "coordenador", "professor"].includes(item))));
    return false;
  }).map((perfil) => ({
    id: perfil.id, nome: perfil.nome || perfil.email || "Pessoa", email: perfil.email || "",
    cargos: cargosDe(perfil), unidade: perfil.unidade || "", unidadesComando: perfil.unidadesComando || [],
    disciplinas: perfil.disciplinas || [], turmas: perfil.turmas || "", unidadesInativas: perfil.unidadesInativas || [],
    criadoEm: perfil.criadoEm || null, photoURL: perfil.photoURL || perfil.fotoURL || perfil.photoUrl || perfil.avatarURL || perfil.imagem || "",
  }));
}

function Avatar({ pessoa, nome, tamanho = "h-10 w-10" }) {
  const [imagemQuebrou, setImagemQuebrou] = useState(false);
  const foto = pessoa?.photoURL || pessoa?.fotoURL || pessoa?.photoUrl || pessoa?.avatarURL || pessoa?.imagem || "";
  useEffect(() => setImagemQuebrou(false), [foto]);
  const iniciais = String(nome || pessoa?.nome || "?").trim().split(/\s+/).slice(0, 2).map((parte) => parte[0]).join("").toUpperCase();
  return <span className={`relative inline-flex ${tamanho} shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-100 text-xs font-semibold text-gray-700`} aria-hidden="true">{iniciais}{foto && !imagemQuebrou && <img src={foto} alt="" className="absolute inset-0 h-full w-full rounded-full object-cover" onError={() => setImagemQuebrou(true)} />}</span>;
}

export default function DirectMessagesModal({ user, perfilAtivo, initialContact, onClose }) {
  const { closing, close } = useBottomSheet(onClose);
  const [conversas, setConversas] = useState([]);
  const [conversaAtiva, setConversaAtiva] = useState(null);
  const [mensagens, setMensagens] = useState([]);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [contatos, setContatos] = useState([]);
  const [menuNovo, setMenuNovo] = useState(false);
  const [modoNovo, setModoNovo] = useState(null);
  const [buscaContato, setBuscaContato] = useState("");
  const [buscaConversas, setBuscaConversas] = useState("");
  const [selecionadosLembrete, setSelecionadosLembrete] = useState([]);
  const [textoLembrete, setTextoLembrete] = useState("Olá! Este é um lembrete para realizar o check das suas aulas pendentes.");
  const [checksPendentes, setChecksPendentes] = useState([]);
  const [unidadesAlerta, setUnidadesAlerta] = useState([]);
  const [enviandoLembretes, setEnviandoLembretes] = useState(false);
  const { calendarios } = useCalendario();
  const selecionadosGrupo = selecionadosLembrete;
  const setSelecionadosGrupo = setSelecionadosLembrete;
  const textoGrupo = textoLembrete;
  const setTextoGrupo = setTextoLembrete;
  const criarGrupoLembrete = enviarLembretesPrivados;
  const cargoAtual = normalizar(perfilAtivo);
  const ehAdmin = ["admin", "administrador"].includes(cargoAtual);
  const podeEnviar = true;
  const contatosPorId = useMemo(() => new Map(contatos.map((contato) => [contato.id, contato])), [contatos]);

  useEffect(() => {
    if (!podeEnviar || !user?.uid) return;
    httpsCallable(functions, "listarContatosDirect")({ perfilAtivo: cargoAtual })
      .then((resultado) => setContatos(resultado.data?.contacts || []))
      .catch(async (error) => {
        console.warn("A função de contatos não respondeu; usando a leitura autorizada pelo Firestore:", error);
        const perfisPermitidos = ["admin", "administrador", "nucleo", "regional", "diretor", "direcao", "coordenador"];
        if (!perfisPermitidos.includes(cargoAtual)) {
          setErro("Não foi possível carregar os contatos. A função de contatos precisa estar publicada para este perfil.");
          return;
        }
        try {
          const [perfisSnap, meuPerfilSnap] = await Promise.all([
            getDocs(collection(db, "users")),
            getDoc(doc(db, "users", user.uid)),
          ]);
          const perfis = perfisSnap.docs.map((item) => ({ id: item.id, ...item.data() }));
          const meuPerfil = meuPerfilSnap.exists() ? meuPerfilSnap.data() : user;
          setContatos(contatosPermitidosParaGestor(perfis, user.uid, cargoAtual, meuPerfil));
          setErro("");
        } catch (fallbackError) {
          console.error("Erro ao carregar contatos autorizados do Firestore:", fallbackError);
          setErro("Não foi possível carregar os contatos. Verifique as permissões e publique a função listarContatosDirect.");
        }
      });
  }, [user?.uid, perfilAtivo, cargoAtual, podeEnviar]);

  useEffect(() => {
    if (!ehAdmin && cargoAtual !== "nucleo") return undefined;
    return onSnapshot(collection(db, "checks"), (snapshot) => {
      setChecksPendentes(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
    }, () => setErro("Não foi possível carregar os checks para identificar pendências."));
  }, [ehAdmin, cargoAtual]);

  const professoresPendentes = useMemo(() => {
    if ((!ehAdmin && cargoAtual !== "nucleo") || !calendarios.length) return [];
    const calendario = calendarios[0];
    if (!calendario?.inicio || !calendario?.fim) return [];
    const hoje = obterDataAtual();
    const limite = obterLimiteDePendencias(hoje);
    const inicio = new Date(`${String(calendario.inicio).slice(0, 10)}T12:00:00`);
    const fim = new Date(`${String(calendario.fim).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(inicio.getTime()) || Number.isNaN(fim.getTime())) return [];
    const usuarios = contatos.filter((pessoa) => cargosDe(pessoa).includes("professor") && (pessoa.disciplinas || []).length > 0);
    const excecoes = Array.isArray(calendario.excecoes) ? calendario.excecoes : [];
    return usuarios.map((professor) => {
      const unidades = [...new Set([
        ...String(professor.unidade || "").split(",").map((item) => item.trim()).filter(Boolean),
        ...Object.keys(parseTurmasPorUnidade(professor.turmas || {})),
      ])].filter((unidade) => !(professor.unidadesInativas || []).some((inativa) => normalizar(inativa) === normalizar(unidade)));
      const criadoEm = professor.criadoEm?.toDate?.() || new Date(professor.criadoEm || 0);
      const cadastro = Number.isNaN(criadoEm.getTime()) ? "1970-01-01" : dataLocalString(criadoEm);
      let quantidade = 0;
      const data = new Date(inicio);
      while (data <= fim) {
        const dia = dataLocalString(data);
        if (dia >= cadastro && dia <= limite && data.getDay() !== 0 && data.getDay() !== 6) {
          for (const unidade of unidades) {
            const temCheck = checksPendentes.some((check) => {
              const status = normalizar(check.status);
              const tipo = normalizar(check.tipo);
              const ehValido = status === "pendente" || status === "justificado" || tipo === "justificativa" || ["concluido", "concluida", "realizado", "realizada", "feito", "feita"].includes(status);
              if (!ehValido || (tipo === "justificativa" && check.decisaoJustificativa !== "aprovada") || !check.dataReal || check.dataReal !== dia || normalizar(check.unidade) !== normalizar(unidade)) return false;
              return check.professorUid ? check.professorUid === professor.id : normalizar(check.professorEmail) === normalizar(professor.email);
            });
            const ehExcecao = excecoes.some((excecao) => {
              const de = String(excecao.dataInicio || "").slice(0, 10);
              const ate = String(excecao.dataFim || excecao.dataInicio || "").slice(0, 10);
              return dia >= de && dia <= ate && (!excecao.unidade || normalizar(excecao.unidade) === normalizar(unidade));
            });
            if (!temCheck && !ehExcecao) quantidade++;
          }
        }
        data.setDate(data.getDate() + 1);
      }
      return { ...professor, unidadesPendentes: unidades, quantidadePendencias: quantidade };
    }).filter((professor) => professor.quantidadePendencias > 0).sort((a, b) => b.quantidadePendencias - a.quantidadePendencias || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  }, [ehAdmin, cargoAtual, contatos, calendarios, checksPendentes]);

  const unidadesDisponiveisAlerta = useMemo(() => [...new Set(professoresPendentes.flatMap((p) => p.unidadesPendentes || []))].sort((a, b) => a.localeCompare(b, "pt-BR")), [professoresPendentes]);
  const professoresAlertaFiltrados = useMemo(() => !unidadesAlerta.length ? professoresPendentes : professoresPendentes.filter((p) => (p.unidadesPendentes || []).some((u) => unidadesAlerta.includes(u))), [professoresPendentes, unidadesAlerta]);

  useEffect(() => {
    setSelecionadosLembrete(professoresPendentes.map((professor) => professor.id));
  }, [professoresPendentes]);

  useEffect(() => {
    if (!user?.uid) return undefined;
    return onSnapshot(
      query(collection(db, "direct_chats"), where("participants", "array-contains", user.uid)),
      (snapshot) => setConversas(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0))),
      () => setErro("N\u00e3o foi poss\u00edvel carregar suas conversas.")
    );
  }, [user?.uid]);

  const abrirContato = useCallback(async (contato) => {
    if (!contatos.some((item) => item.id === contato?.id) || !user?.uid || !contato?.id || contato.id === user.uid) return;
    const id = idDaConversa(user.uid, contato.id);
    try {
      await setDoc(doc(db, "direct_chats", id), {
        participants: [user.uid, contato.id].sort(),
        names: { [user.uid]: user.nome || user.email || "Voc\u00ea", [contato.id]: contato.nome || contato.email || "Pessoa" },
        updatedAt: serverTimestamp(),
        hiddenFor: arrayRemove(user.uid),
      }, { merge: true });
      setConversaAtiva({ id, otherUid: contato.id, otherName: contato.nome || contato.email || "Pessoa" });
      setErro("");
    } catch (error) {
      console.error("Erro ao abrir conversa direta:", error);
      setErro("N\u00e3o foi poss\u00edvel abrir esta conversa.");
    }
  }, [user?.uid, user?.nome, user?.email, contatos]);

  useEffect(() => {
    if (initialContact?.id) abrirContato(initialContact);
  }, [initialContact?.id, initialContact?.nome, initialContact?.email, abrirContato]);

  useEffect(() => {
    if (!conversaAtiva?.id) { setMensagens([]); return undefined; }
    return onSnapshot(
      query(collection(db, "direct_chats", conversaAtiva.id, "messages"), orderBy("createdAt", "asc")),
      (snapshot) => setMensagens(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))),
      () => setErro("N\u00e3o foi poss\u00edvel carregar as mensagens.")
    );
  }, [conversaAtiva?.id]);

  const listaConversas = useMemo(() => conversas.map((conversa) => {
    if (conversa.isReminder) {
      const otherUid = conversa.participants?.find((uid) => uid !== user?.uid);
      return { ...conversa, otherUid, otherName: "Alerta de aulas pendentes" };
    }
    if (conversa.isReminderGroup) return { ...conversa, otherUid: null, otherName: conversa.title || "Alerta de aulas pendentes" };
    const otherUid = conversa.participants?.find((uid) => uid !== user?.uid);
    return { ...conversa, otherUid, otherName: conversa.names?.[otherUid] || "Conversa direta" };
  }).filter((conversa) => !(conversa.hiddenFor || []).includes(user?.uid) && (conversa.isReminder || conversa.isReminderGroup || contatos.some((contato) => contato.id === conversa.otherUid))), [conversas, user?.uid, contatos]);
  const conversasFiltradas = useMemo(() => listaConversas.filter((conversa) => normalizar(`${conversa.otherName} ${conversa.lastMessage || ""}`).includes(normalizar(buscaConversas))), [listaConversas, buscaConversas]);

  async function removerConversa(conversa, event) {
    event?.stopPropagation();
    if (!user?.uid || !conversa?.id) return;
    try {
      await updateDoc(doc(db, "direct_chats", conversa.id), { hiddenFor: arrayUnion(user.uid) });
      if (conversaAtiva?.id === conversa.id) setConversaAtiva(null);
      setErro("");
    } catch (error) {
      console.error("Erro ao remover conversa direta:", error);
      setErro("N\u00e3o foi poss\u00edvel remover esta conversa.");
    }
  }

  async function deletarConversa(conversa, event) {
    event?.stopPropagation();
    if (!user?.uid || !conversa?.id || !(await confirmarAcao({ title: "Apagar conversa?", message: "Apagar esta conversa e todas as mensagens para todos os participantes?", danger: true, confirmLabel: "Apagar" }))) return;
    try {
      const mensagensSnap = await getDocs(collection(db, "direct_chats", conversa.id, "messages"));
      await Promise.all(mensagensSnap.docs.map((mensagem) => deleteDoc(mensagem.ref)));
      await deleteDoc(doc(db, "direct_chats", conversa.id));
      if (conversaAtiva?.id === conversa.id) setConversaAtiva(null);
      setErro("");
    } catch (error) {
      console.error("Erro ao apagar conversa direta:", error);
      setErro("Não foi possível apagar esta conversa.");
    }
  }

  async function enviarLembretesPrivados() {
    if ((!ehAdmin && cargoAtual !== "nucleo") || enviandoLembretes) return;
    const mensagem = textoLembrete.trim();
    const destinatarios = professoresAlertaFiltrados.filter((pessoa) => selecionadosLembrete.includes(pessoa.id));
    if (!destinatarios.length || !mensagem) return;
    setEnviandoLembretes(true);
    try {
      await Promise.all(destinatarios.map(async (destinatario) => {
        const id = idDoLembrete(user.uid, destinatario.id);
        const conversaRef = doc(db, "direct_chats", id);
        const participantes = [user.uid, destinatario.id].sort();
        await setDoc(conversaRef, {
          participants: participantes,
          names: { [user.uid]: user.nome || user.email || "Gestão", [destinatario.id]: destinatario.nome || destinatario.email || "Professor" },
          updatedAt: serverTimestamp(),
          lastMessage: mensagem,
          isReminder: true,
          persistent: true,
          hiddenFor: arrayRemove(user.uid),
        }, { merge: true });
        await addDoc(collection(conversaRef, "messages"), { senderUid: user.uid, text: mensagem, createdAt: serverTimestamp() });
      }));
      setModoNovo(null);
      setSelecionadosLembrete([]);
      setErro("");
    } catch (error) {
      console.error("Erro ao enviar lembretes privados:", error);
      setErro("Não foi possível enviar todos os lembretes. Verifique as regras do Firestore e tente novamente.");
    } finally {
      setEnviandoLembretes(false);
    }
  }

  async function enviar(event) {
    event.preventDefault();
    const mensagem = texto.trim();
    if (!mensagem || !conversaAtiva || !user?.uid || (!conversaAtiva.isReminderGroup && !contatos.some((contato) => contato.id === conversaAtiva.otherUid))) return;
    setTexto("");
    try {
      const conversaRef = doc(db, "direct_chats", conversaAtiva.id);
      await addDoc(collection(conversaRef, "messages"), { senderUid: user.uid, senderName: conversaAtiva.isReminderGroup ? "Alerta de aulas pendentes" : user.nome || user.email || "Você", text: mensagem, createdAt: serverTimestamp() });
      await updateDoc(conversaRef, { lastMessage: mensagem, updatedAt: serverTimestamp() });
    } catch (error) {
      console.error("Erro ao enviar mensagem direta:", error);
      setTexto(mensagem);
      setErro("N\u00e3o foi poss\u00edvel enviar a mensagem.");
    }
  }

  if (!podeEnviar || typeof document === "undefined") return null;
  return createPortal(
    <div className={`bottom-sheet-backdrop fixed inset-0 z-[1000000] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${closing ? "is-closing" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <section role="dialog" aria-modal="true" aria-label="Mensagens" onClick={(event) => event.stopPropagation()} className={`bottom-sheet-panel flex h-[94dvh] w-screen max-w-none flex-col overflow-hidden rounded-t-[28px] border border-gray-100 bg-white shadow-[0_-12px_40px_rgba(0,0,0,0.12)] sm:flex-row ${closing ? "is-closing" : ""}`}>
        <aside className={`${conversaAtiva || menuNovo || modoNovo ? "hidden sm:flex" : "flex"} w-full shrink-0 flex-col border-r border-gray-100 bg-white sm:w-[340px]`}>
          <header className="flex items-center justify-between px-5 pb-4 pt-5">
            <h2 className="text-lg font-bold tracking-tight text-gray-950">Mensagens <span className="ml-1 text-sm font-medium text-gray-400">{listaConversas.length || ""}</span></h2>
            <div className="flex items-center gap-1"><button type="button" onClick={() => setMenuNovo((aberto) => !aberto)} aria-label="Iniciar conversa ou enviar pendências" title="Iniciar conversa ou enviar pendências" className="flex h-9 items-center gap-2 rounded-lg bg-pensi-yellow px-3 text-sm font-semibold text-gray-950 transition hover:brightness-95"><Plus size={17} /> Nova</button><button type="button" onClick={close} aria-label="Fechar directs" className="ml-1 rounded-lg p-2 text-gray-500 transition hover:bg-gray-100"><X size={18} /></button></div>
          </header>
          <div className="px-4 pb-3"><label className="relative block"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/><input value={buscaConversas} onChange={(e) => setBuscaConversas(e.target.value)} placeholder="Buscar mensagens" aria-label="Buscar conversas" className="w-full rounded-lg border border-gray-200 bg-gray-50 py-2.5 pl-9 pr-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-gray-400 focus:bg-white"/></label></div>
          {erro && <p role="alert" className="px-4 pt-2 text-xs font-semibold text-rose-600">{erro}</p>}
          <div className="flex-1 overflow-y-auto px-2 pb-3">
            {conversasFiltradas.map((conversa) => (
              <div key={conversa.id} className={`group flex items-center gap-1 rounded-lg px-2 transition ${conversaAtiva?.id === conversa.id ? "bg-gray-100" : "hover:bg-gray-50"}`}>
                <button type="button" onClick={() => setConversaAtiva(conversa)} className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left">
                  <Avatar pessoa={contatosPorId.get(conversa.otherUid)} nome={conversa.otherName}/>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-gray-900">{conversa.otherName}</span><span className="mt-1 block truncate text-xs text-gray-500">{conversa.lastMessage || "Comece a conversa"}</span></span>
                  <span className="self-start pt-1 text-[10px] text-gray-400">{horaDaMensagem(conversa.updatedAt)}</span>
                </button>
                <button type="button" onClick={(event) => removerConversa(conversa, event)} title="Ocultar conversa" aria-label={`Ocultar conversa com ${conversa.otherName}`} className="rounded-full p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700"><X size={16}/></button>
                <button type="button" onClick={(event) => deletarConversa(conversa, event)} title="Apagar para todos" aria-label={`Apagar conversa com ${conversa.otherName} para todos`} className="rounded-full p-2 text-gray-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16}/></button>
              </div>
            ))}
            {!conversasFiltradas.length && <p className="px-4 py-8 text-center text-sm text-gray-500">{buscaConversas ? "Nenhuma conversa encontrada." : "Suas conversas diretas aparecerão aqui."}</p>}
          </div>
        </aside>
        <div className={`${conversaAtiva || menuNovo || modoNovo ? "flex" : "hidden sm:flex"} min-w-0 flex-1 flex-col`}>
          {menuNovo ? <div className="m-auto w-full max-w-2xl p-6 sm:p-10"><button type="button" onClick={() => setMenuNovo(false)} className="mb-8 flex items-center gap-2 text-sm font-medium text-gray-500 transition hover:text-gray-900"><ArrowLeft size={17}/> Voltar às mensagens</button><p className="text-xs font-semibold uppercase tracking-[0.14em] text-gray-500">Mensagens</p><h3 className="mt-2 text-2xl font-semibold tracking-tight text-gray-950">O que você gostaria de fazer?</h3><p className="mt-2 text-sm text-gray-500">Escolha como quer começar.</p><div className="mt-7 grid gap-3 sm:grid-cols-2"><button type="button" onClick={() => { setModoNovo("dm"); setMenuNovo(false); setBuscaContato(""); }} className="group flex min-h-28 items-center gap-4 rounded-2xl border border-gray-200 p-5 text-left transition hover:border-gray-400 hover:bg-gray-50"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-pensi-yellow text-gray-950"><MessageCircle size={20}/></span><span><span className="block text-base font-semibold text-gray-950">Nova mensagem</span><span className="mt-1 block text-sm text-gray-500">Encontre alguém para conversar</span></span><ArrowLeft size={16} className="ml-auto rotate-180 text-gray-400 transition group-hover:translate-x-1"/></button>{(ehAdmin || cargoAtual === "nucleo") && <button type="button" onClick={() => { setModoNovo("pendencias"); setMenuNovo(false); }} className="group flex min-h-28 items-center gap-4 rounded-2xl border border-gray-200 p-5 text-left transition hover:border-gray-400 hover:bg-gray-50"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gray-100 text-gray-800"><Send size={19}/></span><span><span className="block text-base font-semibold text-gray-950">Enviar lembretes</span><span className="mt-1 block text-sm text-gray-500">Avisar sobre aulas pendentes</span></span><ArrowLeft size={16} className="ml-auto rotate-180 text-gray-400 transition group-hover:translate-x-1"/></button>}</div></div>
          : modoNovo === "dm" ? <div className="m-auto flex w-full max-w-2xl flex-col p-5 sm:p-10"><button type="button" onClick={() => { setModoNovo(null); setMenuNovo(true); }} className="mb-8 flex items-center gap-2 text-sm font-medium text-gray-500 transition hover:text-gray-900"><ArrowLeft size={17}/> Voltar</button><h3 className="text-2xl font-semibold tracking-tight text-gray-950">Nova conversa</h3><p className="mt-2 text-sm text-gray-500">Busque pelo nome ou e-mail da pessoa.</p><label className="relative mt-6 block"><Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"/><input autoFocus value={buscaContato} onChange={(e) => setBuscaContato(e.target.value)} placeholder="Buscar pessoas" className="w-full rounded-xl border border-gray-200 bg-gray-50 py-3.5 pl-11 pr-4 text-sm outline-none transition focus:border-gray-400 focus:bg-white"/></label><div className="mt-4 max-h-[min(420px,50dvh)] overflow-y-auto">{contatos.filter((p) => normalizar(`${p.nome || p.email} ${p.email || ""}`).includes(normalizar(buscaContato))).slice(0, 50).map((p) => <button type="button" key={p.id} onClick={() => { setModoNovo(null); abrirContato(p); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-gray-50"><Avatar pessoa={p} nome={p.nome || p.email} tamanho="h-10 w-10"/><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-gray-900">{p.nome || p.email || "Pessoa"}</span><span className="block truncate text-xs text-gray-500">{p.email}</span></span><span className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700">Iniciar</span></button>)}{!contatos.length && <p className="p-4 text-sm text-gray-500">Nenhum contato disponível.</p>}</div></div>
          : modoNovo === "pendencias" && (ehAdmin || cargoAtual === "nucleo") ? <div className="m-auto w-full max-w-2xl p-5 sm:p-10"><button type="button" onClick={() => { setModoNovo(null); setMenuNovo(true); }} className="mb-6 flex items-center gap-2 text-sm font-medium text-gray-500"><ArrowLeft size={17}/> Voltar</button><h3 className="text-xl font-semibold text-gray-950">Enviar lembretes</h3><p className="mt-1 text-sm text-gray-500">Escolha as unidades e os professores que receberão o aviso.</p><div className="mt-5 flex flex-wrap gap-2"><button type="button" onClick={() => setUnidadesAlerta([])} className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${!unidadesAlerta.length ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"}`}>Todas</button>{unidadesDisponiveisAlerta.map((u) => <label key={u} className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition ${unidadesAlerta.includes(u) ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-700"}`}><input type="checkbox" className="accent-yellow-400" checked={unidadesAlerta.includes(u)} onChange={() => setUnidadesAlerta((atual) => atual.includes(u) ? atual.filter((v) => v !== u) : [...atual, u])}/>{u}</label>)}</div><div className="mt-4 max-h-52 overflow-y-auto rounded-xl border border-gray-100 px-3">{professoresAlertaFiltrados.map((p) => <label key={p.id} className="flex items-center gap-3 border-b border-gray-100 py-3 text-sm last:border-0"><input type="checkbox" checked={selecionadosGrupo.includes(p.id)} onChange={() => setSelecionadosGrupo((atual) => atual.includes(p.id) ? atual.filter((id) => id !== p.id) : [...atual, p.id])}/><span className="flex-1 font-medium text-gray-800">{p.nome || p.email}</span><span className="text-xs text-gray-500">{p.quantidadePendencias} pend.</span></label>)}</div><textarea value={textoGrupo} onChange={(e) => setTextoGrupo(e.target.value)} rows={3} className="mt-4 w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-gray-400" aria-label="Mensagem privada de lembrete"/><button type="button" disabled={!selecionadosGrupo.some((id) => professoresAlertaFiltrados.some((p) => p.id === id)) || !textoGrupo.trim() || enviandoLembretes} onClick={criarGrupoLembrete} className="mt-3 rounded-xl bg-pensi-yellow px-5 py-3 text-sm font-semibold text-gray-950 transition hover:brightness-95 disabled:opacity-40">{enviandoLembretes ? "Enviando..." : `Enviar alertas (${professoresAlertaFiltrados.filter((p) => selecionadosGrupo.includes(p.id)).length})`}</button></div>
          : conversaAtiva ? (
            <>
              <header className="flex items-center gap-3 border-b border-gray-100 px-4 py-3 sm:px-6">
                <button type="button" className="rounded-full p-2 text-gray-500 hover:bg-gray-100 sm:hidden" onClick={() => setConversaAtiva(null)} aria-label="Voltar"><ArrowLeft size={18} /></button>
                <Avatar pessoa={contatosPorId.get(conversaAtiva.otherUid)} nome={conversaAtiva.otherName}/>
                <div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold text-gray-950">{conversaAtiva.otherName}</h3><p className="mt-0.5 text-xs text-gray-500">{conversaAtiva.isReminder ? "Aviso" : "Mensagem direta"}</p></div>
                <button type="button" onClick={close} aria-label="Fechar directs" className="rounded-full p-2 text-gray-500 hover:bg-gray-100"><X size={18} /></button>
              </header>
              <div className="flex-1 space-y-3 overflow-y-auto bg-white px-4 py-6 sm:px-8">
                {!mensagens.length && <div className="flex h-full min-h-48 items-center justify-center text-center text-sm text-gray-500">Sua conversa começa aqui.</div>}
                {mensagens.map((mensagem) => {
                  const minhaMensagem = mensagem.senderUid === user?.uid || mensagem.senderUid === "system";
                  const pessoa = minhaMensagem ? user : contatosPorId.get(conversaAtiva.otherUid);
                  const nome = conversaAtiva.isReminder ? "Alerta de aulas pendentes" : mensagem.senderName || (minhaMensagem ? user?.nome : conversaAtiva.otherName);
                  return <div key={mensagem.id} className={`flex items-end gap-2 ${minhaMensagem ? "justify-end" : "justify-start"}`}>
                    {!minhaMensagem && <Avatar pessoa={pessoa} nome={nome} tamanho="h-7 w-7"/>}
                    <div className="flex max-w-[82%] flex-col"><div className={`whitespace-pre-wrap break-words rounded-3xl px-4 py-2.5 text-sm leading-6 ${minhaMensagem ? "rounded-br-lg bg-amber-100 text-gray-900" : "rounded-bl-lg bg-gray-100 text-gray-900"}`}>{conversaAtiva.isReminder && <span className="mb-1 block text-[10px] font-semibold text-gray-600">{nome}</span>}{mensagem.text}</div><span className={`mt-1 text-[10px] text-gray-400 ${minhaMensagem ? "text-right" : ""}`}>{horaDaMensagem(mensagem.createdAt)}</span></div>
                  </div>;
                })}
              </div>
              {erro && <p role="alert" className="px-4 pt-2 text-xs font-semibold text-rose-600">{erro}</p>}
              <form onSubmit={enviar} className="flex items-end gap-2 border-t border-gray-100 bg-white p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
                <textarea value={texto} onChange={(event) => setTexto(event.target.value)} maxLength={2000} rows={1} placeholder="Escreva uma mensagem..." aria-label="Escreva uma mensagem" className="max-h-32 min-h-11 min-w-0 flex-1 resize-y rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none transition placeholder:text-gray-400 focus:border-gray-400" />
                <button type="submit" disabled={!texto.trim()} aria-label="Enviar mensagem" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-pensi-yellow text-black transition hover:brightness-95 disabled:opacity-50"><Send size={17} /></button>
              </form>
            </>
          ) : <div className="m-auto max-w-sm p-8 text-center"><MessageCircle size={22} className="mx-auto mb-4 text-gray-400"/><h3 className="text-base font-semibold text-gray-900">Suas mensagens</h3><p className="mt-2 text-sm leading-6 text-gray-500">Selecione uma conversa ou inicie uma nova para falar com sua equipe.</p></div>}
        </div>
      </section>
    </div>,
    document.body
  );
}
