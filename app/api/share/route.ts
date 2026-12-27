import { openStore } from '../../../server/orders'
import { configSchema } from '../../../lib/catalog'
import { randomUUID } from 'node:crypto'

export const runtime = 'nodejs'
export async function POST(req: Request) {
  if (
    !req.headers.get('content-type')?.startsWith('application/json') ||
    req.headers.get('sec-fetch-site') === 'cross-site'
  )
    return Response.json({ error: '请在本站提交。' }, { status: 403 })
  const limit = 1700000
  const tooLarge = () => Response.json({ error: '图稿过大，请缩小 Logo 后重试。' }, { status: 413 })
  if (Number(req.headers.get('content-length')) > limit) return tooLarge()
  const reader = req.body?.getReader()
  let input: unknown = null
  if (reader) {
    const parts: Uint8Array[] = []
    let bytes = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > limit) {
        await reader.cancel()
        return tooLarge()
      }
      parts.push(value)
    }
    try {
      input = JSON.parse(Buffer.concat(parts).toString())
    } catch {
      return Response.json({ error: '方案格式错误。' }, { status: 400 })
    }
  }

  const parsed = configSchema.safeParse(input)
  if (!parsed.success) return Response.json(null, { status: 422 })
  const db = storage()
  try {
    const id = randomUUID()
    const row = db
      .prepare('INSERT INTO shares SELECT ?,?,? WHERE (SELECT COUNT(*) FROM shares)<500')
      .run(id, Date.now() + 604800000, JSON.stringify(parsed.data))
    return row.changes ? Response.json({ id }) : Response.json(null, { status: 429 })
  } finally {
    db.close()
  }
}
function storage() {
  const db = openStore()
  db.exec('CREATE TABLE IF NOT EXISTS shares(id TEXT PRIMARY KEY,expires INTEGER,body TEXT)')
  db.prepare('DELETE FROM shares WHERE expires<=?').run(Date.now())
  return db
}
export function GET(req: Request) {
  const db = storage()
  try {
    const row = db
      .prepare('SELECT body FROM shares WHERE id=?')
      .get(new URL(req.url).searchParams.get('id') || '')
    return new Response(row ? String(row.body) : 'null', {
      status: row ? 200 : 404,
      headers: { 'Cache-Control': 'private,no-store', 'Content-Type': 'application/json' },
    })
  } finally {
    db.close()
  }
}
