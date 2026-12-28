import { useState, useEffect } from "react";
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  getDocs,
  writeBatch,
} from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "./useAuth";
import { getCachedData } from "../services/cache/cacheService";
import { subscribeCachedSnapshot } from "../services/cache/cacheSync";
import { invalidarCachePorPrefixo } from "../services/cache/cacheService";
import { garantirAnoLetivo } from "../services/anoLetivo";
import { obterAnoLetivoAtual, filtrarRegistrosPorAno } from "../utils/anoLetivo";

function normalizarSegmento(nome) {
  return String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("pt-BR");
}

function substituirSegmento(lista, antigo, novo) {
  const antigoNormalizado = normalizarSegmento(antigo);
  const substituidos = (Array.isArray(lista) ? lista : [])
    .map((item) => normalizarSegmento(item) === antigoNormalizado ? novo : item);
  return [...new Map(substituidos.map((item) => [normalizarSegmento(item), item])).values()];
}

export function useSegmentos({ anoLetivo = obterAnoLetivoAtual() } = {}) {
  const { user } = useAuth();
  const [segmentos, setSegmentos] = useState([]);
  const [cacheUid, setCacheUid] = useState(null);
  const [cacheAno, setCacheAno] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);

  useEffect(() => {
    if (!user?.uid) { setSegmentos([]); setCacheUid(null); setCacheAno(""); setCarregando(false); return undefined; }
    let active = true;
    let receivedSnapshot = false;
    setCarregando(true);
    const cacheKey = `segmentos_db:${anoLetivo}`;
    getCachedData(user.uid, cacheKey).then((record) => {
      if (active && !receivedSnapshot && record) { setSegmentos(record.data); setCacheUid(user.uid); setCacheAno(anoLetivo); setCarregando(false); }
    }).catch(() => {});
    const unsub = subscribeCachedSnapshot(user.uid, cacheKey,
      collection(db, "segmentos_db"),
      (snap) => {
        if (!active) return;
        receivedSnapshot = true;
        const lista = filtrarRegistrosPorAno(snap.docs, anoLetivo, (d) => d.data())
          .map((d) => ({ id: d.id, ...d.data() }));
        lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
        setSegmentos(lista);
        setCacheUid(user.uid);
        setCacheAno(anoLetivo);
        setCarregando(false);
      },
      (e) => {
        if (!active) return;
        console.error("Erro ao carregar segmentos:", e);
        setErro("Não foi possível carregar os segmentos.");
        setCarregando(false);
      }
    );
    garantirAnoLetivo("segmentos_db", anoLetivo).catch((error) => {
      console.error("Erro ao preparar segmentos do ano letivo:", error);
    });
    return () => { active = false; unsub(); };
  }, [user?.uid, anoLetivo]);

  const segmentosVisiveis = cacheUid === user?.uid && cacheAno === anoLetivo ? segmentos : [];

  const criarSegmento = async (nome, unidades = []) => {
    if (!nome || !nome.trim()) throw new Error("Nome inválido");
    const nomeFormatado = nome.trim().replace(/\s+/g, " ");
    
    // Verifica duplicata localmente antes de enviar
    if (segmentosVisiveis.some((s) => s.nome.toLowerCase() === nomeFormatado.toLowerCase())) {
      throw new Error("Este segmento já está cadastrado.");
    }

    await addDoc(collection(db, "segmentos_db"), {
      nome: nomeFormatado,
      unidades: [...new Set(unidades)].filter(Boolean),
      anoLetivo,
      criadoEm: serverTimestamp(),
    });
  };

  const excluirSegmento = async (id) => {
    await garantirAnoLetivo("segmentos_db", anoLetivo);
    const segmento = segmentosVisiveis.find((item) => item.id === id);
    if (!segmento || segmento.anoLetivo !== anoLetivo) return;
    await deleteDoc(doc(db, "segmentos_db", id));
  };

  const renomearSegmento = async (id, nomeAntigo, nomeNovo) => {
    const novoNome = String(nomeNovo || "").trim().replace(/\s+/g, " ");
    if (!novoNome) throw new Error("Nome inválido");
    if (segmentosVisiveis.some((item) =>
      item.id !== id && normalizarSegmento(item.nome) === normalizarSegmento(novoNome)
    )) {
      throw new Error("Este segmento já está cadastrado.");
    }

    const atualizacaoTurmas = (await getDocs(collection(db, "turmas_escolares"))).docs
      .filter((item) => item.data().anoLetivo === anoLetivo
        && normalizarSegmento(item.data().serie) === normalizarSegmento(nomeAntigo))
      .map((item) => ({ referencia: item.ref, dados: { serie: novoNome } }));

    const sincronismosSnap = await getDocs(collection(db, "sincronismos"));
    const atualizacoes = [...atualizacaoTurmas];
    for (const sincronismoDoc of sincronismosSnap.docs) {
      const dados = sincronismoDoc.data();
      if (String(dados.ano || "") !== anoLetivo) continue;
      const segmentos = substituirSegmento(dados.segmentos, nomeAntigo, novoNome);
      if (segmentos.some((item) => item === novoNome)
        && dados.segmentos?.some((item) => normalizarSegmento(item) === normalizarSegmento(nomeAntigo))) {
        atualizacoes.push({
          referencia: sincronismoDoc.ref,
          dados: { segmentos },
        });
      }

      const guiasSnap = await getDocs(collection(db, "sincronismos", sincronismoDoc.id, "guias"));
      guiasSnap.docs.forEach((guiaDoc) => {
        const guia = guiaDoc.data();
        const segmentosGuia = substituirSegmento(guia.segmentos, nomeAntigo, novoNome);
        if (guia.segmentos?.some((item) => normalizarSegmento(item) === normalizarSegmento(nomeAntigo))) {
          atualizacoes.push({
            referencia: guiaDoc.ref,
            dados: {
              segmento: segmentosGuia[0] || "",
              segmentos: segmentosGuia,
            },
          });
        }
      });
    }

    atualizacoes.push({
      referencia: doc(db, "segmentos_db", id),
      dados: { nome: novoNome },
    });

    for (let inicio = 0; inicio < atualizacoes.length; inicio += 450) {
      const batch = writeBatch(db);
      atualizacoes.slice(inicio, inicio + 450).forEach(({ referencia, dados }) => {
        batch.update(referencia, dados);
      });
      await batch.commit();
    }
    await invalidarCachePorPrefixo("calplan:");
  };

  return {
    segmentos: segmentosVisiveis,
    carregando,
    erro,
    criarSegmento,
    excluirSegmento,
    renomearSegmento,
  };
}
