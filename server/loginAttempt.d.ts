export interface LoginAttemptResult {
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
}

export function handleLoginAttempt(input: {
  body: Record<string, unknown>;
  req: unknown;
  env?: Record<string, string | undefined>;
}): Promise<LoginAttemptResult>;
