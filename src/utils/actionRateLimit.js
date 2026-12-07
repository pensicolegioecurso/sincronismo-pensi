const ultimasAcoes = new Map();
const bloqueiosLocais = new Map();
const STORAGE_PREFIX = "sinc_rl_";

function lerEstadoStorage(chave) {
  try {
    const raw = window.sessionStorage?.getItem(`${STORAGE_PREFIX}${chave}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function salvarEstadoStorage(chave, estado) {
  try {
    if (!estado) {
      window.sessionStorage?.removeItem(`${STORAGE_PREFIX}${chave}`);
    } else {
      window.sessionStorage?.setItem(`${STORAGE_PREFIX}${chave}`, JSON.stringify(estado));
    }
  } catch {
    // sessionStorage indisponível (navegação privada/SSR)
  }
}

// Proteção de UX/consumo no navegador; ações sensíveis também têm limite no servidor.
export function permitirAcaoLocal(chave, intervaloMs) {
  const agora = Date.now();
  const bloqueioAte = Math.max(
    bloqueiosLocais.get(chave)?.bloqueadoAte || 0,
    lerEstadoStorage(chave)?.bloqueadoAte || 0
  );
  if (agora < bloqueioAte) return false;

  const anterior = ultimasAcoes.get(chave) || 0;
  if (agora - anterior < intervaloMs) return false;
  ultimasAcoes.set(chave, agora);
  return true;
}

export function obterCooldownRestanteMs(chave) {
  const agora = Date.now();
  const emMemoria = bloqueiosLocais.get(chave)?.bloqueadoAte || 0;
  const emStorage = lerEstadoStorage(chave)?.bloqueadoAte || 0;
  return Math.max(0, Math.max(emMemoria, emStorage) - agora);
}

export function definirCooldownLocal(chave, duracaoMs) {
  const agora = Date.now();
  const bloqueadoAte = agora + Math.max(0, Number(duracaoMs) || 0);
  const atual = bloqueiosLocais.get(chave) || lerEstadoStorage(chave) || { falhas: 0 };
  const proximo = {
    falhas: atual.falhas || 0,
    bloqueadoAte,
  };
  bloqueiosLocais.set(chave, proximo);
  salvarEstadoStorage(chave, proximo);
  return proximo.bloqueadoAte;
}

export function registrarFalhaLocal(chave, { baseMs = 3000, maxMs = 120000 } = {}) {
  const atual = bloqueiosLocais.get(chave) || lerEstadoStorage(chave) || { falhas: 0, bloqueadoAte: 0 };
  const falhas = Number(atual.falhas || 0) + 1;
  const backoff = falhas >= 3
    ? Math.min(maxMs, baseMs * Math.pow(2, falhas - 3))
    : baseMs;
  const bloqueadoAte = Date.now() + backoff;
  const proximo = { falhas, bloqueadoAte };
  bloqueiosLocais.set(chave, proximo);
  salvarEstadoStorage(chave, proximo);
  return backoff;
}

export function limparFalhaLocal(chave) {
  bloqueiosLocais.delete(chave);
  salvarEstadoStorage(chave, null);
}
