import { sessionUser } from '../../../../server/auth.ts'
import { openStore } from '../../../../server/orders.ts'
import { exitMembership, joinMembership, membershipForUser, updateSelfService } from '../../../../server/crm.ts'

const send = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

export function GET(req: Request) {
  const account = sessionUser(req)
  if (!account) return send({ error: '请先登录。' }, 401)
  const db = openStore()
  try { return send({ membership: membershipForUser(db, account.id) }) } finally { db.close() }
}

export async function POST(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return send({ error: '请在本站操作。' }, 403)
  const account = sessionUser(req)
  if (!account) return send({ error: '请先登录。' }, 401)
  const input = await req.json().catch(() => null) as any
  if (!input || typeof input.action !== 'string') return send({ error: '缺少客户操作。' }, 400)
  const db = openStore()
  try {
    let result: any
    if (input.action === 'join') result = joinMembership(db, { userId: account.id, role: input.role, acceptedRules: input.acceptedRules === true })
    else if (input.action === 'update-profile') result = updateSelfService(db, { userId: account.id, address: input.address, deliveryPreference: input.deliveryPreference })
    else if (input.action === 'exit') result = exitMembership(db, { userId: account.id, role: input.role })
    else return send({ error: '客户操作无效。' }, 400)
    return send(result, result?.code && result.code !== 200 && result.code !== 201 ? result.code : 200)
  } finally { db.close() }
}
