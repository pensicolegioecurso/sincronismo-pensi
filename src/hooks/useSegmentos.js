import { useState, useEffect } from "react";
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  getDocs,
  writeBatch,
  updateDoc,
} from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "./useAuth";
import { invalidarCachePorPrefixo, subscribeCacheInvalidation } from "../services/cache/cacheService";
import { loadCachedQueryOnce } from "../services/cache/cacheSync";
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

export function useSegmentos({ enabled = true, anoLetivo = obterAnoLetivoAtual() } = {}) {
  const { user } = useAuth();
  const [segmentos, setSegmentos] = useState([]);
  const [cacheUid, setCacheUid] = useState(null);
  const [cacheAno, setCacheAno] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => subscribeCacheInvalidation(({ prefix }) => {
    if (prefix === "segmentos_db:") setRefreshVersion((value) => value + 1);
  }), []);

  useEffect(() => {
    if (!enabled) return undefined;
    if (!user?.uid) { setSegmentos([]); setCacheUid(null); setCacheAno(""); setCarregando(false); return undefined; }
    let active = true;
    setCarregando(true);
    const cacheKey = `segmentos_db:${anoLetivo}`;
    loadCachedQueryOnce("public", cacheKey,
      collection(db, "segmentos_db"),
      (snap) => {
        const lista = filtrarRegistrosPorAno(snap.docs, anoLetivo, (d) => d.data())
          .map((d) => ({ id: d.id, ...d.data() }));
        lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
        return lista;
      },
      (lista) => {
        if (!active) return;
        setSegmentos(lista);
        setCacheUid(user.uid);
        setCacheAno(anoLetivo);
        setCarregando(false);
        if (!lista.length) garantirAnoLetivo("segmentos_db", anoLetivo, user.uid).catch((error) => {
          console.error("Erro ao preparar segmentos do ano letivo:", error);
        });
      },
      (e) => {
        if (!active) return;
        console.error("Erro ao carregar segmentos:", e);
        setErro("Não foi possível carregar os segmentos.");
        setCarregando(false);
      },
    );
    return () => { active = false; };
  }, [enabled, user?.uid, anoLetivo, refreshVersion]);

  const segmentosVisiveis = cacheUid === user?.uid && cacheAno === anoLetivo ? segmentos : [];

  const criarSegmento = async (nome, configuracaoUnidades = {}) => {
    if (!nome || !nome.trim()) throw new Error("Nome inválido");
    const nomeFormatado = nome.trim().replace(/\s+/g, " ");
    const config = Array.isArray(configuracaoUnidades)
      ? { unidades: configuracaoUnidades, todasUnidades: false }
      : configuracaoUnidades;
    const unidades = [...new Set(config.unidades || [])].filter(Boolean);
    const todasUnidades = config.todasUnidades === true;
    const unidadesExcluidas = [...new Set(config.unidadesExcluidas || [])].filter(Boolean);
    
    // Verifica duplicata localmente antes de enviar
    if (segmentosVisiveis.some((s) => s.nome.toLowerCase() === nomeFormatado.toLowerCase())) {
      throw new Error("Este segmento já está cadastrado.");
    }

    const referencia = await addDoc(collection(db, "segmentos_db"), {
      nome: nomeFormatado,
      unidades,
      todasUnidades,
      unidadesExcluidas,
      anoLetivo,
      criadoEm: serverTimestamp(),
    });
    setSegmentos((atuais) => [...atuais, {
      id: referencia.id,
      nome: nomeFormatado,
      unidades,
      todasUnidades,
      unidadesExcluidas,
      anoLetivo,
    }].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
    await invalidarCachePorPrefixo("segmentos_db:", "public");
  };

  const excluirSegmento = async (id) => {
    await garantirAnoLetivo("segmentos_db", anoLetivo, user?.uid);
    const segmento = segmentosVisiveis.find((item) => item.id === id);
    if (!segmento || segmento.anoLetivo !== anoLetivo) return;
    await deleteDoc(doc(db, "segmentos_db", id));
    setSegmentos((atuais) => atuais.filter((item) => item.id !== id));
    await invalidarCachePorPrefixo("segmentos_db:", "public");
  };

  const renomearSegmento = async (id, nomeAntigo, nomeNovo, configuracaoUnidades = null) => {
    const novoNome = String(nomeNovo || "").trim().replace(/\s+/g, " ");
    if (!novoNome) throw new Error("Nome inválido");
    if (segmentosVisiveis.some((item) =>
      item.id !== id && normalizarSegmento(item.nome) === normalizarSegmento(novoNome)
    )) {
      throw new Error("Este segmento já está cadastrado.");
    }

    const config = Array.isArray(configuracaoUnidades)
      ? { unidades: configuracaoUnidades, todasUnidades: configuracaoUnidades.length === 0 }
      : configuracaoUnidades;
    const dadosSegmento = {
      nome: novoNome,
      ...(config ? {
        unidades: [...new Set(config.unidades || [])].filter(Boolean),
        todasUnidades: config.todasUnidades === true,
        unidadesExcluidas: [...new Set(config.unidadesExcluidas || [])].filter(Boolean),
      } : {}),
    };

    if (String(nomeAntigo || "").trim() === novoNome) {
      await updateDoc(doc(db, "segmentos_db", id), dadosSegmento);
      setSegmentos((atuais) => atuais.map((item) => item.id === id
        ? { ...item, ...dadosSegmento }
        : item));
      await invalidarCachePorPrefixo("segmentos_db:", "public");
      return;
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
      dados: dadosSegmento,
    });

    for (let inicio = 0; inicio < atualizacoes.length; inicio += 450) {
      const batch = writeBatch(db);
      atualizacoes.slice(inicio, inicio + 450).forEach(({ referencia, dados }) => {
        batch.update(referencia, dados);
      });
      await batch.commit();
    }
    setSegmentos((atuais) => atuais.map((item) => item.id === id
      ? { ...item, ...dadosSegmento }
      : item).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
    await invalidarCachePorPrefixo("segmentos_db:", "public");
    await invalidarCachePorPrefixo("calplan:", user?.uid);
    await invalidarCachePorPrefixo("calplan:", "public");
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
