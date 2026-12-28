import { sessionUser } from '../../../../../server/auth.ts'
import { allowed } from '../../../../../server/customer.ts'
import { openStore } from '../../../../../server/orders.ts'

export async function POST(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return Response.json({ error: '请在本站操作。' }, { status: 403 })
  const account = sessionUser(req)
  if (!account) return Response.json({ error: '请先登录。' }, { status: 401 })
  const body = await req.json().catch(() => null) as { id?: unknown; tracking?: unknown } | null
  const id = String(body?.id || '').trim().toUpperCase(), tracking = String(body?.tracking || '').trim().toLowerCase()
  const db = openStore()
  try {
    if (!allowed(db, id, tracking)) return Response.json({ error: '请检查采购单号与查询码。' }, { status: 403 })
    const row: any = db.prepare('SELECT userId FROM orders WHERE id=?').get(id)
    if (row?.userId && String(row.userId) !== account.id) return Response.json({ error: '该订单已绑定其他账号。' }, { status: 409 })
    db.prepare('UPDATE orders SET userId=? WHERE id=? AND userId IS NULL').run(account.id, id)
    return Response.json({ ok: true })
  } finally { db.close() }
}
