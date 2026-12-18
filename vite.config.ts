/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

const DEV_API_ROUTES = ['generate-course', 'classes', 'teacher'] as const

/** Serves api/*.ts during `npm run dev`, the same handlers Vercel runs in production. */
function devApi(): Plugin {
  return {
    name: 'dev-api',
    configureServer(server) {
      for (const route of DEV_API_ROUTES) {
        server.middlewares.use(`/api/${route}`, async (req, res) => {
          const chunks: Buffer[] = []
          for await (const c of req) chunks.push(c as Buffer)
          const mod = await server.ssrLoadModule(`/api/${route}.ts`)
          const response: Response = await mod.POST(
            new Request(`http://localhost/api/${route}`, {
              method: req.method,
              headers: {
                'content-type': 'application/json',
                host: req.headers.host ?? 'localhost',
                ...(req.headers.origin ? { origin: req.headers.origin } : {}),
                // Vercel sets this from the real client address; pass it on so dev limits match production.
                ...(req.headers['x-forwarded-for'] ? { 'x-forwarded-for': String(req.headers['x-forwarded-for']) } : {}),
              },
              body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
            }),
          )
          res.statusCode = response.status
          for (const [k, v] of response.headers) res.setHeader(k, v)
          res.setHeader('content-type', 'application/json')
          res.end(await response.text())
        })
      }
    },
  }
}

export default defineConfig(({ mode }) => {
  // Expose GEMINI_* and BLOB_* from .env.local to the dev API (never to the browser bundle).
  const env = loadEnv(mode, process.cwd(), ['GEMINI_', 'BLOB_'])
  for (const [key, value] of Object.entries(env)) if (!process.env[key]) process.env[key] = value
  // audit-results holds Playwright end-to-end tests; they run with Playwright, not Vitest.
  return { plugins: [react(), devApi()], test: { exclude: ['**/node_modules/**', 'dist/**', 'audit-results/**'] } }
})
