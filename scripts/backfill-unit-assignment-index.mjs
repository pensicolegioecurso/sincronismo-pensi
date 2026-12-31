import {
  firestoreListCollection,
  getFirebaseAdminConfig,
  runFirestoreTransaction,
} from "../server/firebaseAdminRest.js";
import { obterDataAtual } from "../src/config/dataAtual.js";

function normalizarUnidade(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function obterUnidades(perfil, anoLetivo) {
  const valorAnual = perfil?.unidadesPorAno?.[anoLetivo];
  const valor = valorAnual === undefined ? perfil?.unidade : valorAnual;
  const lista = Array.isArray(valor) ? valor : String(valor || "").split(",");
  const unicas = new Map();
  lista.forEach((item) => {
    const unidade = String(item || "").trim();
    const chave = normalizarUnidade(unidade);
    if (chave && !unicas.has(chave)) unicas.set(chave, unidade);
  });
  return [...unicas.values()];
}

async function main() {
  const config = getFirebaseAdminConfig();
  if (!config) throw new Error("Configure as credenciais do Firebase Admin antes da migração.");
  const anoLetivo = String(process.env.ANO_LETIVO || obterDataAtual().getFullYear());
  const perfis = await firestoreListCollection(config, "users");
  const vinculos = perfis.flatMap(({ id, data }) =>
    obterUnidades(data, anoLetivo).map((unidade) => ({
      id: `${id}__${encodeURIComponent(normalizarUnidade(unidade))}`,
      uid: id,
      unidade,
      anoLetivo,
    }))
  );

  for (let inicio = 0; inicio < vinculos.length; inicio += 400) {
    const lote = vinculos.slice(inicio, inicio + 400);
    await runFirestoreTransaction(config, async (tx) => {
      lote.forEach(({ id, ...dados }) => tx.set("unit_assignments", id, dados));
    });
  }

  console.log(`Índice reconstruído para ${vinculos.length} vínculos no ano ${anoLetivo}.`);
}

main().catch((error) => {
  console.error("Falha ao reconstruir o índice de vínculos por unidade:", error);
  process.exitCode = 1;
});
