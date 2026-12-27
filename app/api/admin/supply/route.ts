import { z } from 'zod'
import { handleAccess } from '../../../../server/admin.ts'
import { current } from '../../../../server/catalog.ts'
import { openStore } from '../../../../server/orders.ts'
import { readSettings, writeSupply } from '../../../../server/supply.ts'
import { ledger, overview, conflict } from '../../../../server/reservations.ts'
import { settingsSchema } from '../../../../lib/supply.ts'
import { defaults, factoryPrices, updateDefaults } from '../../../../server/costs.ts'

const schema = z
  .object({
    edition: z.string(),
    revision: z.number().int().nonnegative(),
    settings: settingsSchema,
    overview: z.unknown().optional(),
    demo: z.boolean().optional(),
    costs: factoryPrices.optional(),
  })
  .strict()
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
async function handle(req: Request) {
  const denied = handleAccess(req)
  if (denied) return denied
  const save = req.method === 'PUT'
  if (
    save &&
    (!req.headers.get('content-type')?.startsWith('application/json') ||
      Number(req.headers.get('content-length')) > 100000)
  )
    return json({ error: '请检查请求格式和大小。' }, 400)
  const input = save ? schema.safeParse(await req.json().catch(() => null)) : null
  if (input && !input.success) return json({ error: '请检查库存、日产能和周期。' }, 422)
  const db = openStore()
  try {
    db.exec(save ? 'BEGIN IMMEDIATE' : 'BEGIN')
    const book = current(db)
    const existing = ledger(db)
    if (input) {
      const s = input.data
      if (book.edition !== s.edition || readSettings(db, book).revision !== s.revision)
        return json({ error: '目录或供货设置已更新，请刷新后台重新核对。' }, 409)
      const tea = s.settings.tea
      if (Object.keys(tea).length !== book.lots.length || book.lots.some((l) => tea[l.id] === undefined))
        return json({ error: '请填写全部批次库存。' }, 422)
      const error = conflict(s, existing)
      if (error) return json({ error }, 409)
      if (s.costs && !updateDefaults(db, book, s.costs))
        return json({ error: '成本项目与商品批次不符。' }, 422)
      if (!writeSupply(db, s)) return json({ error: '设置已更新，请重新加载。' }, 409)
    }
    const result = { ...readSettings(db, book), overview: overview(existing), costs: defaults(db) }
    db.exec('COMMIT')
    return json(result)
  } finally {
    db.close()
  }
}
export { handle as GET, handle as PUT }
