import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/** Serves api/*.ts during `npm run dev`, the same handlers Vercel runs in production. */
function devApi(): Plugin {
  return {
    name: 'dev-api',
    configureServer(server) {
      server.middlewares.use('/api/generate-course', async (req, res) => {
        const chunks: Buffer[] = []
        for await (const c of req) chunks.push(c as Buffer)
        const mod = await server.ssrLoadModule('/api/generate-course.ts')
        const response: Response = await mod.POST(
          new Request('http://localhost/api/generate-course', {
            method: req.method,
            headers: {
              'content-type': 'application/json',
              host: req.headers.host ?? 'localhost',
              ...(req.headers.origin ? { origin: req.headers.origin } : {}),
            },
            body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
          }),
        )
        res.statusCode = response.status
        res.setHeader('content-type', 'application/json')
        res.end(await response.text())
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // Expose GEMINI_API_KEY and GEMINI_MODEL from .env.local to the dev API (never to the browser bundle).
  const env = loadEnv(mode, process.cwd(), 'GEMINI_')
  for (const key of ['GEMINI_API_KEY', 'GEMINI_MODEL'] as const)
    if (env[key] && !process.env[key]) process.env[key] = env[key]
  return { plugins: [react(), devApi()] }
})
