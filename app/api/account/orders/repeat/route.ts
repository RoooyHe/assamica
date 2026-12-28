import { sessionUser } from '../../../../../server/auth.ts'
import { openStore } from '../../../../../server/orders.ts'
import { createRepeatDraft } from '../../../../../server/crm.ts'

const send = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

export async function POST(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return send({ error: '请在本站操作。' }, 403)
  const account = sessionUser(req)
  if (!account) return send({ error: '请先登录。' }, 401)
  const input = await req.json().catch(() => null) as { sourceOrderId?: string; mode?: 'as-is' | 'refresh' | 'upgrade' | 'new-flavor' } | null
  if (!input?.sourceOrderId || !/^AS-[0-9A-F]{8}-[0-9A-F]{4}$/i.test(input.sourceOrderId)) return send({ error: '原采购单编号无效。' }, 422)
  const db = openStore()
  try {
    const owner = db.prepare('SELECT userId FROM orders WHERE id=?').get(input.sourceOrderId) as { userId?: string } | undefined
    if (!owner || String(owner.userId || '') !== account.id) return send({ error: '无权访问该采购单。' }, 403)
    const result = createRepeatDraft(db, { sourceOrderId: input.sourceOrderId, mode: input.mode })
    return send(result, result.code === 201 ? 201 : result.code)
  } finally { db.close() }
}

