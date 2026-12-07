import type { IncomingMessage } from "node:http";

export interface CpfHandlerResult {
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
}

export function normalizarCPF(valor: unknown): string;
export function validarCPF(valor: unknown): boolean;

export function handleVerifyCpf(options: {
  body: Record<string, unknown>;
  req: IncomingMessage;
  env?: Record<string, string | undefined>;
}): Promise<CpfHandlerResult>;

export function handleLinkCpf(options: {
  body: Record<string, unknown>;
  req: IncomingMessage;
  env?: Record<string, string | undefined>;
}): Promise<CpfHandlerResult>;
