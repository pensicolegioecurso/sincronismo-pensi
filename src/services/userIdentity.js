import { auth } from "./firebase";

export async function atualizarIdentidadeUsuario({ uid, nome, username, email, cpf }) {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/update-user-identity", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ uid, nome, username, email, cpf }),
  });
  const dados = await response.json().catch(() => null);
  if (!response.ok || !dados?.success) {
    throw new Error(dados?.message || "Não foi possível atualizar o usuário.");
  }

  return dados;
}

export async function obterIdentidadeUsuario(uid) {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/update-user-identity", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ uid, action: "get" }),
  });
  const dados = await response.json().catch(() => null);
  if (!response.ok || !dados?.success) {
    throw new Error(dados?.message || "Não foi possível carregar os dados do usuário.");
  }
  return dados.identidade;
}
