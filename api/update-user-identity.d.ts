interface UpdateIdentityRequest {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: Record<string, unknown>;
}

interface UpdateIdentityResponse {
  status(code: number): UpdateIdentityResponse;
  json(payload: Record<string, unknown>): UpdateIdentityResponse;
}

declare const handler: (
  req: UpdateIdentityRequest,
  res: UpdateIdentityResponse,
) => Promise<void>;

export default handler;
