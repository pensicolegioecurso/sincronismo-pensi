export function extrairUnidades(valor) {
  if (Array.isArray(valor)) {
    valor = valor.flatMap((item) => extrairUnidades(item));
  } else if (typeof valor === "string") {
    valor = valor.split(",").map((item) => item.trim()).filter(Boolean);
  } else if (valor && typeof valor === "object") {
    const nome = valor.nome ?? valor.unidade ?? valor.label ?? valor.value ?? valor.name;
    valor = nome === undefined ? [] : extrairUnidades(nome);
  } else {
    return [];
  }

  const vistos = new Set();
  return valor.filter((unidade) => {
    const chave = normalizarNomeUnidade(unidade);
    if (!chave || vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
}

export function normalizarNomeUnidade(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function unidadeDentroDoEscopo(unidade, escopo = []) {
  const chave = normalizarNomeUnidade(unidade);
  return Boolean(chave && escopo.some((item) => normalizarNomeUnidade(item) === chave));
}

export function agruparUnidades(unidades, tamanho = 30) {
  const grupos = [];
  for (let indice = 0; indice < unidades.length; indice += tamanho) {
    grupos.push(unidades.slice(indice, indice + tamanho));
  }
  return grupos;
}
