import { get, list, put } from '@vercel/blob'

export interface ClassMeta {
  name: string
  course: string
  keyHash: string
  createdAt: string
}

export interface Submission {
  name: string
  studentCode: string
  at: string
}

export interface ClassStore {
  getMeta(code: string): Promise<ClassMeta | null>
  /** false if a class with this code already exists */
  createMeta(code: string, meta: ClassMeta): Promise<boolean>
  addSubmission(code: string, sub: Submission): Promise<void>
  /** newest first, at most 200 */
  listSubmissions(code: string): Promise<Submission[]>
}

const SUBMISSION_LIMIT = 200
const RETENTION_DAYS = 180

/** In-memory store for `npm run dev` and tests. Data is lost on restart and not shared between instances. */
export function createMemoryStore(): ClassStore {
  // ponytail: no size cap, fine for a dev server; blob store is the real one
  const classes = new Map<string, { meta: ClassMeta; subs: Submission[] }>()
  return {
    async getMeta(code) {
      return classes.get(code)?.meta ?? null
    },
    async createMeta(code, meta) {
      if (classes.has(code)) return false
      classes.set(code, { meta, subs: [] })
      return true
    },
    async addSubmission(code, sub) {
      classes.get(code)?.subs.push(sub)
    },
    async listSubmissions(code) {
      return [...(classes.get(code)?.subs ?? [])].reverse().slice(0, SUBMISSION_LIMIT)
    },
  }
}

async function readJson<T>(pathname: string): Promise<T | null> {
  const result = await get(pathname, { access: 'private', useCache: false })
  if (!result) return null
  return JSON.parse(await new Response(result.stream).text()) as T
}

/** Vercel Blob store. Each submission is its own file, so writes never race. */
export function createBlobStore(): ClassStore {
  return {
    getMeta(code) {
      return readJson<ClassMeta>(`classes/${code}/meta.json`)
    },
    async createMeta(code, meta) {
      // ponytail: check-then-put, two teachers hitting the same code in the same instant could both win; odds are negligible at 6 chars
      if (await readJson(`classes/${code}/meta.json`)) return false
      await put(`classes/${code}/meta.json`, JSON.stringify(meta), {
        access: 'private',
        contentType: 'application/json',
        addRandomSuffix: false,
        allowOverwrite: false,
      })
      return true
    },
    async addSubmission(code, sub) {
      const suffix = randomHex(4)
      await put(`classes/${code}/s/${Date.now()}-${suffix}.json`, JSON.stringify(sub), {
        access: 'private',
        contentType: 'application/json',
        addRandomSuffix: false,
        allowOverwrite: false,
        ttlDays: RETENTION_DAYS,
      })
    },
    async listSubmissions(code) {
      // Names start with a ms timestamp, so sorting by pathname sorts by time. list() pages oldest-first, so read every page.
      const paths: string[] = []
      let cursor: string | undefined
      do {
        const page = await list({ prefix: `classes/${code}/s/`, limit: 1000, cursor })
        paths.push(...page.blobs.map((b) => b.pathname))
        cursor = page.hasMore ? page.cursor : undefined
      } while (cursor)
      const newest = paths.sort().reverse().slice(0, SUBMISSION_LIMIT)
      const subs = await Promise.all(newest.map((p) => readJson<Submission>(p)))
      return subs.filter((s): s is Submission => s !== null)
    },
  }
}

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('')
}

let memory: ClassStore | undefined

export function getClassStore(): ClassStore {
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) return createBlobStore()
  return (memory ??= createMemoryStore())
}
