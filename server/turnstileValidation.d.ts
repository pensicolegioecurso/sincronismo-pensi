import type { IncomingMessage } from "node:http";

export function enforceTurnstileRateLimit(req: IncomingMessage):
  | { allowed: true; ip: string }
  | {
      allowed: false;
      retryAfterSeconds: number;
      status: number;
      body: {
        success: boolean;
        code: string;
        retryAfterSeconds: number;
        message: string;
      };
    };

export function validateTurnstileToken(options: {
  token: unknown;
  secret: string | undefined;
  allowedHostnames: string | undefined;
  remoteIp?: string;
}): Promise<{
  status: number;
  body: { success: boolean; message?: string };
}>;
