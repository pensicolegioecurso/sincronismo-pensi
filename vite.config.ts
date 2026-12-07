import { defineConfig, loadEnv } from 'vite'
import type { Plugin, ViteDevServer } from 'vite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { enforceTurnstileRateLimit, validateTurnstileToken } from './server/turnstileValidation.js'
import { handleLinkCpf, handleVerifyCpf } from './server/cpfValidation.js'
import { handleLoginAttempt } from './server/loginAttempt.js'

function registerJsonPostRoute(
  server: ViteDevServer,
  path: string,
  handler: (ctx: { req: IncomingMessage; body: Record<string, unknown> }) => Promise<{
    status: number
    body: Record<string, unknown>
    headers?: Record<string, string>
  }>
) {
  server.middlewares.use(path, async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')

    const send = (status: number, body: Record<string, unknown>, extraHeaders: Record<string, string> = {}) => {
      for (const [k, v] of Object.entries(extraHeaders)) {
        res.setHeader(k, v)
      }
      res.statusCode = status
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(body))
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      send(405, { success: false, message: 'Método não permitido.' })
      return
    }

    const chunks: Buffer[] = []
    let bytes = 0
    try {
      for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        bytes += buf.length
        if (bytes > 8192) {
          send(413, { success: false, message: 'Requisição muito grande.' })
          return
        }
        chunks.push(buf)
      }

      let body: Record<string, unknown>
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      } catch {
        send(400, { success: false, message: 'Corpo JSON inválido.' })
        return
      }

      const result = await handler({ req, body })
      send(result.status, result.body, result.headers)
    } catch (error) {
      console.error(`Erro no endpoint ${path} de desenvolvimento:`, error)
      send(500, { success: false, message: 'Erro interno ao processar a solicitação.' })
    }
  })
}

function securityDevApis(env: Record<string, string>): Plugin {
  const mergedEnv = { ...env, ...process.env }
  return {
    name: 'security-dev-apis',
    apply: 'serve',
    configureServer(server: ViteDevServer) {
      registerJsonPostRoute(server, '/api/verify-turnstile', async ({ req, body }) => {
        const rate = enforceTurnstileRateLimit(req)
        if (!rate.allowed) {
          return {
            status: rate.status,
            body: rate.body,
            headers: { 'Retry-After': String(rate.retryAfterSeconds) },
          }
        }
        return validateTurnstileToken({
          token: body?.token,
          secret: mergedEnv.TURNSTILE_SECRET,
          allowedHostnames: mergedEnv.TURNSTILE_ALLOWED_HOSTNAMES,
          remoteIp: rate.ip,
        })
      })

      registerJsonPostRoute(server, '/api/verify-cpf', ({ req, body }) =>
        handleVerifyCpf({ req, body, env: mergedEnv })
      )

      registerJsonPostRoute(server, '/api/link-cpf', ({ req, body }) =>
        handleLinkCpf({ req, body, env: mergedEnv })
      )

      registerJsonPostRoute(server, '/api/login-attempt', ({ req, body }) =>
        handleLoginAttempt({ req, body, env: mergedEnv })
      )
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    server: {
      port: 5173,
      strictPort: true,
      headers: {
        "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
      },
    },
    plugins: [
      securityDevApis(env),
      react(),
      tailwindcss(),
    ],
  }
})
