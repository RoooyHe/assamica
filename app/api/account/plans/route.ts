import { randomUUID } from 'node:crypto'
import { active, configSchema, type Draft } from '../../../../lib/catalog.ts'
import { sessionUser } from '../../../../server/auth.ts'
import { openStore } from '../../../../server/orders.ts'

const send = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

function validDraft(value: unknown): value is Draft {
  try { return configSchema.safeParse(active(value as Draft)).success } catch { return false }
}

export function GET(req: Request) {
  const account = sessionUser(req)
  if (!account) return send({ error: '请先登录。' }, 401)
  const db = openStore()
  try {
    const plans = db.prepare('SELECT id,body,created,updated FROM userPlans WHERE userId=? ORDER BY updated DESC LIMIT 100').all(account.id)
      .map((row: any) => ({ id: String(row.id), draft: JSON.parse(String(row.body)), time: new Date(Number(row.updated || row.created)).toLocaleString('zh-CN') }))
    return send({ plans })
  } finally { db.close() }
}

export async function POST(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return send({ error: '请在本站操作。' }, 403)
  const account = sessionUser(req)
  if (!account) return send({ error: '请先登录。' }, 401)
  const body = await req.json().catch(() => null) as { draft?: unknown } | null
  if (!validDraft(body?.draft)) return send({ error: '方案格式无效或已损坏。' }, 422)
  const now = Date.now(), id = randomUUID(), db = openStore()
  try {
    db.prepare('INSERT INTO userPlans(id,userId,body,created,updated) VALUES(?,?,?,?,?)').run(id, account.id, JSON.stringify(body!.draft), now, now)
    return send({ id, time: new Date(now).toLocaleString('zh-CN') }, 201)
  } finally { db.close() }
}

export async function DELETE(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return send({ error: '请在本站操作。' }, 403)
  const account = sessionUser(req)
  if (!account) return send({ error: '请先登录。' }, 401)
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!/^[0-9a-f-]{36}$/i.test(id)) return send({ error: '方案编号无效。' }, 422)
  const db = openStore()
  try {
    const result = db.prepare('DELETE FROM userPlans WHERE id=? AND userId=?').run(id, account.id)
    return result.changes ? send({ ok: true }) : send({ error: '方案不存在。' }, 404)
  } finally { db.close() }
}
