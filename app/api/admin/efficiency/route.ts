import { handleAccess } from '../../../../server/admin.ts'
import { openStore } from '../../../../server/orders.ts'
import { listTrials, recordTrial } from '../../../../server/efficiency.ts'

const send = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private,no-store' } })

export function GET(req: Request) {
  const denied = handleAccess(req)
  if (denied) return denied
  const db = openStore()
  try { return send({ trials: listTrials(db) }) } finally { db.close() }
}

export async function POST(req: Request) {
  const denied = handleAccess(req)
  if (denied) return denied
  const input = await req.json().catch(() => null)
  const db = openStore()
  try {
    const result = recordTrial(db, input)
    return send(result, result.code === 201 ? 201 : result.code)
  } finally { db.close() }
}
