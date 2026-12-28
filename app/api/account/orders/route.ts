import { sessionUser } from '../../../../server/auth.ts'
import { openStore } from '../../../../server/orders.ts'
import { progress } from '../../../../server/customer.ts'

export function GET(req: Request) {
  const account = sessionUser(req)
  if (!account) return Response.json({ error: '请先登录。' }, { status: 401 })
  const db = openStore()
  try {
    const rows = db.prepare(`
      SELECT o.id,o.created,m.status,b.code
      FROM orders o JOIN mail m ON m.id=o.id JOIN buyerAccess b ON b.id=o.id
      WHERE o.userId=? ORDER BY o.created DESC LIMIT 100
    `).all(account.id) as any[]
    const orders = rows.map((row) => ({
      ticket: { id: String(row.id), tracking: String(row.code) },
      created: Number(row.created),
      status: String(row.status),
      summary: progress(db, String(row.id)),
    }))
    return Response.json({ orders }, { headers: { 'Cache-Control': 'private, no-store' } })
  } finally { db.close() }
}
