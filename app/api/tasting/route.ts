import { openStore } from '../../../server/orders.ts'
import { allowed } from '../../../server/customer.ts'
import { manage, invite, tastingRequest, TastingError } from '../../../server/tasting.ts'

const send = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

async function handle(req: Request) {
  const params = new URL(req.url).searchParams
  const db = openStore()
  try {
    const body = await req.json().catch(() => null)
    const parsed = tastingRequest.safeParse(body)
    if (!parsed.success) return send({ error: '请检查品鉴请求。' }, 400)
    const action = parsed.data
    if (action.action === 'view' || action.action === 'vote') {
      const token = req.headers.get('x-tasting') || ''
      if (!/^[0-9a-f]{48}$/.test(token)) return send({ error: '邀请链接无效。' }, 403)
      return send(invite(db, token, action))
    }
    const id = req.headers.get('x-order') || '', auth = req.headers.get('authorization') || ''
    if (!auth.startsWith('Bearer ') || !allowed(db, id, auth.slice(7)))
      return send({ error: '请使用订单查询码。' }, 403)
    const result = await manage(db, id, action, AbortSignal.timeout(15000))
    const { progress } = await import('../../../server/customer.ts')
    return send({ ...(progress(db, id) || {}), tasting: (await import('../../../server/tasting.ts')).latestRound(db, id) })
  } catch (error) {
    return send({ error: error instanceof TastingError ? error.message : '品鉴请求未完成，请刷新重试。' }, 409)
  } finally {
    db.close()
  }
}
export { handle as POST }
