import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { addDoc, arrayRemove, arrayUnion, collection, deleteDoc, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { ArrowLeft, MessageCircle, Send, X, Plus, Search, Trash2 } from "lucide-react";
import { db } from "../../services/firebase";
import { useCalendario } from "../../hooks/useCalendario";
import { obterDataAtual, obterLimiteDePendencias, dataLocalString } from "../../config/dataAtual";
import { parseTurmasPorUnidade } from "../../utils/turmas";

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

function Avatar({ pessoa, nome, tamanho = "h-10 w-10" }) {
  const [imagemQuebrou, setImagemQuebrou] = useState(false);
  const foto = pessoa?.photoURL || pessoa?.fotoURL || pessoa?.photoUrl || pessoa?.avatarURL || pessoa?.imagem || "";
  useEffect(() => setImagemQuebrou(false), [foto]);
  const iniciais = String(nome || pessoa?.nome || "?").trim().split(/\s+/).slice(0, 2).map((parte) => parte[0]).join("").toUpperCase();
  return <span className={`relative inline-flex ${tamanho} shrink-0 items-center justify-center overflow-hidden rounded-full bg-amber-100 text-xs font-black text-amber-900`} aria-hidden="true">{iniciais}{foto && !imagemQuebrou && <img src={foto} alt="" className="absolute inset-0 h-full w-full rounded-full object-cover" onError={() => setImagemQuebrou(true)} />}</span>;
}

export default function DirectMessagesModal({ user, perfilAtivo, initialContact, onClose }) {
  const [conversas, setConversas] = useState([]);
  const [conversaAtiva, setConversaAtiva] = useState(null);
  const [mensagens, setMensagens] = useState([]);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [contatos, setContatos] = useState([]);
  const [novoContato, setNovoContato] = useState(false);
  const [buscaContato, setBuscaContato] = useState("");
  const [selecionadosLembrete, setSelecionadosLembrete] = useState([]);
  const [textoLembrete, setTextoLembrete] = useState("Olá! Este é um lembrete para realizar o check das suas aulas pendentes.");
  const [checksPendentes, setChecksPendentes] = useState([]);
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
    getDocs(collection(db, "users")).then((snapshot) => {
      const meuEscopo = unidadesDe(user);
      const resultado = snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).filter((pessoa) => {
        if (pessoa.id === user.uid) return false;
        const cargos = cargosDe(pessoa);
        if (cargos.some((cargo) => ["admin", "administrador"].includes(cargo))) return false;
        if (["nucleo", "admin", "administrador"].includes(cargoAtual)) return true;
        if (cargoAtual === "regional") {
          if (cargos.includes("nucleo")) return true;
          if (!cargos.some((cargo) => ["diretor", "direcao", "coordenador", "professor"].includes(cargo))) return false;
          return unidadesDe(pessoa).some((unidade) => meuEscopo.includes(unidade));
        }
        if (cargoAtual === "professor") return true;
        return false;
      });
      setContatos(resultado);
    }).catch(() => setErro("N\u00e3o foi poss\u00edvel carregar a lista de contatos."));
  }, [user?.uid, user?.unidade, user?.unidadesComando, perfilAtivo, podeEnviar]);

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
              if (!ehValido || !check.dataReal || check.dataReal !== dia || normalizar(check.unidade) !== normalizar(unidade)) return false;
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
      return { ...professor, quantidadePendencias: quantidade };
    }).filter((professor) => professor.quantidadePendencias > 0).sort((a, b) => b.quantidadePendencias - a.quantidadePendencias || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  }, [ehAdmin, cargoAtual, contatos, calendarios, checksPendentes]);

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
    if (ehAdmin || !contatos.some((item) => item.id === contato?.id) || !user?.uid || !contato?.id || contato.id === user.uid) return;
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
  }, [user?.uid, user?.nome, user?.email, ehAdmin, contatos]);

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
    if (!user?.uid || !conversa?.id || !window.confirm("Apagar esta conversa e todas as mensagens para todos os participantes?")) return;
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
    const destinatarios = professoresPendentes.filter((pessoa) => selecionadosLembrete.includes(pessoa.id));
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
      setNovoContato(false);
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
    <div className="fixed inset-0 z-[1000000] flex items-center justify-center bg-black/50 p-0" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label="Meus directs" onClick={(event) => event.stopPropagation()} className="flex h-dvh w-screen max-w-none flex-col overflow-hidden rounded-none bg-white shadow-2xl sm:flex-row">
        <aside className={`${conversaAtiva ? "hidden sm:flex" : "flex"} w-full shrink-0 flex-col border-r border-gray-100 sm:w-72`}>
          <header className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
            <h2 className="flex items-center gap-2 font-black"><MessageCircle size={18} /> Meus directs {listaConversas.length > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-900">{listaConversas.length}</span>}</h2>
            <div className="flex items-center gap-1"><button type="button" onClick={() => { setNovoContato((v) => !v); setBuscaContato(""); }} aria-label="Nova conversa ou lembrete privado" title="Nova conversa ou lembrete privado" className="rounded-full p-2 text-gray-600 hover:bg-amber-50"><Plus size={18} /></button><button type="button" onClick={onClose} aria-label="Fechar directs" className="rounded-full p-2 text-gray-500 hover:bg-gray-100"><X size={18} /></button></div>
          </header>
          {novoContato && <div className="border-b border-gray-100 p-3"><label className="relative block"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/><input autoFocus value={buscaContato} onChange={(e) => setBuscaContato(e.target.value)} placeholder={ehAdmin || cargoAtual === "nucleo" ? "Professores com checks pendentes" : "Com quem você quer falar?"} className="w-full rounded-full bg-gray-100 py-2.5 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-amber-300"/></label><div className="mt-2 max-h-40 overflow-y-auto">{(ehAdmin || cargoAtual === "nucleo" ? professoresPendentes : contatos).filter((p) => normalizar(p.nome || p.email).includes(normalizar(buscaContato))).slice(0, 50).map((p) => <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-amber-50"><input type="checkbox" checked={selecionadosGrupo.includes(p.id)} onChange={() => setSelecionadosGrupo((atual) => atual.includes(p.id) ? atual.filter((id) => id !== p.id) : [...atual, p.id])}/><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{p.nome || p.email || "Pessoa"}</span><span className="text-xs text-gray-500">{p.email}</span></span>{(ehAdmin || cargoAtual === "nucleo") ? <span className="shrink-0 rounded-full bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700">{p.quantidadePendencias} pend.</span> : <button type="button" onClick={(event) => { event.preventDefault(); setNovoContato(false); abrirContato(p); }} className="text-[10px] font-bold">DM</button>}</label>)}{(ehAdmin || cargoAtual === "nucleo") && professoresPendentes.length === 0 && <p className="p-3 text-center text-xs text-gray-500">Nenhum professor com checks pendentes.</p>}{!contatos.length && <p className="p-3 text-center text-xs text-gray-500">Nenhum contato disponível.</p>}</div>{(ehAdmin || cargoAtual === "nucleo") && <><textarea value={textoGrupo} onChange={(e) => setTextoGrupo(e.target.value)} rows={2} className="mt-2 w-full rounded-xl border border-gray-200 p-2 text-xs" aria-label="Mensagem privada de lembrete"/><button type="button" disabled={!selecionadosGrupo.length || !textoGrupo.trim() || enviandoLembretes} onClick={criarGrupoLembrete} className="mt-2 w-full rounded-full bg-black px-3 py-2 text-xs font-bold text-white disabled:opacity-40">{enviandoLembretes ? "Enviando..." : `Enviar mensagens privadas (${selecionadosGrupo.length})`}</button></>}</div>}
          {erro && <p role="alert" className="px-4 pt-2 text-xs font-semibold text-rose-600">{erro}</p>}
          <div className="flex-1 overflow-y-auto p-2">
            {listaConversas.map((conversa) => (
              <div key={conversa.id} className={`flex items-center gap-2 rounded-2xl px-2 hover:bg-gray-50 ${conversaAtiva?.id === conversa.id ? "bg-amber-50" : ""}`}>
                <button type="button" onClick={() => setConversaAtiva(conversa)} className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left">
                  <Avatar pessoa={contatosPorId.get(conversa.otherUid)} nome={conversa.otherName}/>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{conversa.otherName}</span><span className="mt-1 block truncate text-xs text-gray-500">{conversa.lastMessage || "Comece a conversa"}</span></span>
                </button>
                <button type="button" onClick={(event) => removerConversa(conversa, event)} title="Ocultar conversa" aria-label={`Ocultar conversa com ${conversa.otherName}`} className="rounded-full p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700"><X size={16}/></button>
                <button type="button" onClick={(event) => deletarConversa(conversa, event)} title="Apagar para todos" aria-label={`Apagar conversa com ${conversa.otherName} para todos`} className="rounded-full p-2 text-gray-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16}/></button>
              </div>
            ))}
            {!listaConversas.length && <p className="px-4 py-8 text-center text-sm text-gray-500">Suas conversas diretas aparecerão aqui.</p>}
          </div>
        </aside>
        <div className={`${conversaAtiva ? "flex" : "hidden sm:flex"} min-w-0 flex-1 flex-col`}>
          {conversaAtiva ? (
            <>
              <header className="flex items-center gap-3 border-b border-gray-100 px-4 py-4">
                <button type="button" className="rounded-full p-2 text-gray-500 hover:bg-gray-100 sm:hidden" onClick={() => setConversaAtiva(null)} aria-label="Voltar"><ArrowLeft size={18} /></button>
                <Avatar pessoa={contatosPorId.get(conversaAtiva.otherUid)} nome={conversaAtiva.otherName}/>
                <h3 className="min-w-0 flex-1 truncate font-black">{conversaAtiva.otherName}</h3>
                <button type="button" onClick={onClose} aria-label="Fechar directs" className="rounded-full p-2 text-gray-500 hover:bg-gray-100"><X size={18} /></button>
              </header>
              <div className="flex-1 space-y-2 overflow-y-auto bg-gray-50 p-4">
                {mensagens.map((mensagem) => {
                  const minhaMensagem = mensagem.senderUid === user?.uid || mensagem.senderUid === "system";
                  const pessoa = minhaMensagem ? user : contatosPorId.get(conversaAtiva.otherUid);
                  const nome = conversaAtiva.isReminder ? "Alerta de aulas pendentes" : mensagem.senderName || (minhaMensagem ? user?.nome : conversaAtiva.otherName);
                  return <div key={mensagem.id} className={`flex items-end gap-2 ${minhaMensagem ? "justify-end" : "justify-start"}`}>
                    {!minhaMensagem && <Avatar pessoa={pessoa} nome={nome} tamanho="h-8 w-8"/>}
                    <div className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${minhaMensagem ? "bg-black text-white" : "bg-white text-gray-900 shadow-sm"}`}>{conversaAtiva.isReminder && <span className={`mb-1 block text-[10px] font-bold ${minhaMensagem ? "text-amber-200" : "text-amber-700"}`}>{nome}</span>}{mensagem.text}</div>
                    {minhaMensagem && <Avatar pessoa={pessoa} nome={nome} tamanho="h-8 w-8"/>}
                  </div>;
                })}
              </div>
              {erro && <p role="alert" className="px-4 pt-2 text-xs font-semibold text-rose-600">{erro}</p>}
              <form onSubmit={enviar} className="flex gap-2 border-t border-gray-100 p-3">
                <input value={texto} onChange={(event) => setTexto(event.target.value)} maxLength={2000} placeholder="Escreva uma mensagem..." className="min-w-0 flex-1 rounded-full bg-gray-100 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-amber-300" />
                <button type="submit" disabled={!texto.trim()} aria-label="Enviar mensagem" className="rounded-full bg-pensi-yellow p-3 text-black disabled:opacity-50"><Send size={17} /></button>
              </form>
            </>
          ) : <div className="m-auto p-8 text-center text-sm text-gray-500">Selecione uma conversa para começar.</div>}
        </div>
      </section>
    </div>,
    document.body
  );
}
