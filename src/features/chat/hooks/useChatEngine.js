import { useState, useCallback, useLayoutEffect, useMemo } from "react";
import { HANDLERS, fallback } from "../engine/handlers";
import { getMenuTree } from "../data/menuTree";

function menuData(node) {
  return {
    tipo: "menu",
    itens: node.options.map((option) => ({
      key: option.key,
      label: option.label,
    })),
  };
}

function mensagemInicial(tree) {
  return {
    id: crypto.randomUUID(),
    role: "bot",
    text: tree.root.title,
    data: menuData(tree.root),
    ts: Date.now(),
  };
}

export function useChatEngine(ctx) {
  const cargos = [
    ...(Array.isArray(ctx.user?.cargos) ? ctx.user.cargos : []),
    ctx.user?.cargo,
  ].filter(Boolean).map((cargo) => String(cargo).trim().toLowerCase()).sort();
  const userKey = `${ctx.user?.uid || ""}:${cargos.join(",")}`;
  const tree = useMemo(() => getMenuTree(ctx.user), [ctx.user, userKey]);
  const [messages, setMessages] = useState(() => [mensagemInicial(tree)]);
  const [typing, setTyping] = useState(false);
  const [menuAtual, setMenuAtual] = useState("root");

  useLayoutEffect(() => {
    setMessages([mensagemInicial(tree)]);
    setMenuAtual("root");
  }, [tree, userKey]);

  const send = useCallback(
    async (textoBruto) => {
      const texto = String(textoBruto || "").trim();
      if (!texto) return;

      const userMsg = {
        id: crypto.randomUUID(),
        role: "user",
        text: texto,
        ts: Date.now(),
      };
      setMessages((m) => [...m, userMsg]);
      setTyping(true);

      await new Promise((r) => setTimeout(r, 350 + Math.random() * 450));

      let resposta;
      try {
        const comando = texto.toLocaleLowerCase("pt-BR");
        if (["inicio", "menu", "ola", "olá", "oi", "0"].includes(comando)) {
          setMenuAtual("root");
          resposta = { text: tree.root.title, data: menuData(tree.root) };
        } else {
          const node = tree[menuAtual] || tree.root;
          const option = node.options.find((item) => item.key === texto);
          if (!option) {
            resposta = {
              text: "Escolha uma opção pelo número ou digite “início” para voltar.",
              data: menuData(node),
            };
          } else if (option.next) {
            const nextNode = tree[option.next];
            setMenuAtual(option.next);
            resposta = { text: nextNode.title, data: menuData(nextNode) };
          } else if (option.handler && HANDLERS[option.handler]) {
            resposta = HANDLERS[option.handler]({ texto: option.label, ctx });
            resposta.data = {
              ...resposta.data,
              menu: menuData(tree.root),
            };
            setMenuAtual("root");
          } else {
            resposta = {
              text: option.answer,
              data: menuData(tree.root),
            };
            setMenuAtual("root");
          }
        }
      } catch (e) {
        console.error("Chat handler error:", e);
        resposta = fallback({ texto, ctx });
        resposta.data = menuData(tree.root);
        setMenuAtual("root");
      }

      setTyping(false);
      setMessages((m) => [
        ...m,
        {
          id: crypto.randomUUID(),
          role: "bot",
          text: resposta.text,
          data: resposta.data,
          ts: Date.now(),
        },
      ]);
    },
    [ctx, menuAtual, tree]
  );

  const reset = useCallback(() => {
    setMessages([mensagemInicial(tree)]);
    setMenuAtual("root");
  }, [tree]);

  return { messages, send, typing, reset };
}