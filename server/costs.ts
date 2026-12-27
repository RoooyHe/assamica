import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import {
  rate,
  calculate,
  flatten,
  type Prices,
  type CostSheet,
  type MaterialMove,
  type Usage,
} from '../lib/costs.ts'
import { stockLabels, type Booking } from '../lib/supply.ts'
import type { Catalog } from '../lib/catalog.ts'

const fen = z.number().int().min(0).max(1000000000000).nullable()
export const factoryPrices = z.record(
  z.string().regex(/^(LOT-[A-Z0-9-]{1,36}|wrap|single|double|pouch|looseBox|cake|loose)$/),
  z.number().int().min(0).max(10000000).nullable(),
)
export function defaults(db: DatabaseSync): Prices {
  const row = db.prepare('SELECT rates FROM costDefaults WHERE id=1').get()
  return row ? JSON.parse(String(row.rates)) : {}
}
export function updateDefaults(db: DatabaseSync, book: Catalog, prices: Prices) {
  const keys = new Set([...book.lots.map((l) => l.id), ...Object.keys(stockLabels), 'cake', 'loose'])
  if (Object.keys(prices).some((k) => !keys.has(k))) return false
  db.prepare('INSERT OR REPLACE INTO costDefaults(id,rates) VALUES(1,?)').run(JSON.stringify(prices))
  return true
}

export function materialHistory(db: DatabaseSync, id: string) {
  return db
    .prepare(
      'SELECT action,material,quantity,note,created,revision FROM materialMoves WHERE id=? ORDER BY revision DESC',
    )
    .all(id) as unknown as MaterialMove[]
}

// Loss is a write-off of previously issued material. Only a replacement is a new withdrawal.
export function usage(
  db: DatabaseSync,
  id: string,
  plan: Booking,
  history = materialHistory(db, id),
): Usage[] {
  const rows = new Map<string, Usage>()
  for (const [key, planned] of Object.entries(flatten(plan.stock)))
    rows.set(key, { key, planned, net: 0, lost: 0, extra: 0, missing: 0 })
  for (const move of db
    .prepare("SELECT stock,action FROM productionMoves WHERE id=? AND action<>'完工'")
    .iterate(id)) {
    for (const [key, n] of Object.entries(flatten(JSON.parse(String(move.stock))))) {
      rows.get(key)!.net += move.action === '领料' ? n : -n
    }
  }
  for (const { material, quantity, action } of history) {
    const row = rows.get(material)!
    if (action === '损耗') row.lost += quantity
    else {
      row.extra += quantity
      row.net += quantity
    }
  }
  for (const item of rows.values()) item.missing = item.lost - item.extra
  return [...rows.values()]
}
function makeSheet(plan: Booking, rates: Prices): CostSheet {
  const standard: Prices = {}
  for (const key of Object.keys(flatten(plan.stock))) standard[key] = rates[key] ?? null
  const fee = rates[plan.line]
  standard.process = fee == null ? null : fee * plan.slots.reduce((sum, s) => sum + s.units, 0)
  return { standard, actual: {}, revenue: null }
}
function sheetFor(db: DatabaseSync, id: string): CostSheet | null {
  const row = db.prepare('SELECT sheet FROM costSheets WHERE id=? ORDER BY revision DESC LIMIT 1').get(id)
  return row ? JSON.parse(String(row.sheet)) : null
}
function store(db: DatabaseSync, id: string, revision: number, sheet: CostSheet) {
  db.prepare('INSERT INTO costSheets(id,revision,sheet) VALUES(?,?,?)').run(
    id,
    revision,
    JSON.stringify(sheet),
  )
}
export function snapshotCosts(db: DatabaseSync, id: string, revision: number, plan: Booking) {
  if (!sheetFor(db, id)) store(db, id, revision, makeSheet(plan, defaults(db)))
}
export function setDeal(db: DatabaseSync, id: string, revision: number, revenue: number | null) {
  const prior = sheetFor(db, id)
  if (!prior) return false
  store(db, id, revision, { ...prior, revenue })
  return true
}
export function costReport(
  db: DatabaseSync,
  id: string,
  plan: Booking,
  quote: number,
  finished: boolean,
  history?: MaterialMove[],
) {
  const report = calculate(
    sheetFor(db, id) ?? makeSheet(plan, {}),
    usage(db, id, plan, history),
    quote,
    finished,
  )
  if (!finished) return report
  const totals = db
    .prepare(
      'SELECT recovery,refunds,charges,completed FROM serviceTotals JOIN productionTotals USING(id) WHERE id=?',
    )
    .get(id)
  if (!totals || !(totals.recovery || totals.charges || totals.refunds)) return report
  const r = report.result,
    base = r.actual,
    refunds = Number(totals.refunds),
    charges = Number(totals.charges)
  // Allocate in aggregate to avoid per-unit rounding drift across partial returns.
  const credit =
    base === null ? null : Math.round((base * Number(totals.recovery)) / Number(totals.completed))
  report.service = { base, credit, refunds, charges }
  r.revenue -= refunds
  r.actual = base === null ? null : base - credit! + charges
  r.profit = r.actual === null ? null : r.revenue - r.actual
  r.rate = r.profit === null ? null : rate(r.profit, r.revenue)
  return report
}
export function settle(db: DatabaseSync, id: string, plan: Booking) {
  const quote = Number(
    db.prepare("SELECT json_extract(snapshot,'$.estimate.total') AS price FROM orders WHERE id=?").get(id)!
      .price,
  )
  const report = costReport(db, id, plan, quote, true)
  db.prepare('INSERT OR REPLACE INTO earnings(id,result) VALUES(?,?)').run(id, JSON.stringify(report.result))
}
const schema = z
  .object({
    id: z.string().max(60),
    revision: z.number().int().nonnegative(),
    standard: z.record(z.string(), fen),
    actual: z.record(z.string(), fen),
    revenue: fen,
  })
  .strict()
export function saveCosts(db: DatabaseSync, input: unknown) {
  const parsed = schema.safeParse(input)
  if (!parsed.success) return { code: 422, error: '请核对单价、加工费及成交金额。' }
  const { id, revision, ...sheet } = parsed.data
  db.exec('BEGIN IMMEDIATE')
  try {
    const row = db
      .prepare(
        "SELECT revision,state,completed,json_extract(snapshot,'$.request.config.quantity') AS quantity FROM followup JOIN orders USING(id) LEFT JOIN productionTotals USING(id) WHERE id=? ORDER BY revision DESC LIMIT 1",
      )
      .get(id)
    const reservation = db
      .prepare('SELECT plan FROM reservations WHERE id=? ORDER BY revision DESC LIMIT 1')
      .get(id)
    if (!row || !reservation || row.revision !== revision)
      return { code: 409, error: '订单已更新或未排产，请重新读取。' }
    const plan: Booking = JSON.parse(String(reservation.plan))
    const prior = sheetFor(db, id) ?? makeSheet(plan, {})
    const keys = Object.keys(prior.standard)
    if (
      [...Object.keys(sheet.standard), ...Object.keys(sheet.actual)].some((k) => !keys.includes(k)) ||
      keys.some(
        (k) =>
          sheet.standard[k] == null ||
          (k !== 'process' && (sheet.standard[k]! > 10000000 || (sheet.actual[k] ?? 0) > 10000000)),
      )
    )
      return { code: 422, error: '请完整填写此单的标准成本，物料单价不超过 10 万元。' }
    if (keys.some((k) => prior.standard[k] != null && prior.standard[k] !== sheet.standard[k]))
      return { code: 409, error: '已记录的预估成本不可更改，请填写实际价格。' }
    const amounts = db
      .prepare(
        "SELECT refunds,json_extract(snapshot,'$.estimate.total') AS quote FROM orders JOIN serviceTotals USING(id) WHERE id=?",
      )
      .get(id)
    if (amounts && (sheet.revenue ?? Number(amounts.quote)) < Number(amounts.refunds))
      return { code: 422, error: '成交金额不能低于累计退款。' }
    const balance = db
      .prepare(
        "SELECT collected,gross,verifying,json_extract(snapshot,'$.estimate.total') AS quote FROM orderBalances JOIN orders USING(id) WHERE id=?",
      )
      .get(id)!
    const nextGross = sheet.revenue ?? Number(balance.quote)
    if (nextGross < Number(balance.collected) || (balance.verifying && nextGross !== balance.gross))
      return { code: 409, error: '成交金额不能低于累计收款。修改金额前请处理待核凭证。' }
    store(db, id, revision + 1, sheet)
    if (row.completed === row.quantity) settle(db, id, plan)
    db.prepare(
      "INSERT INTO followup(id,revision,state,memo,updated) VALUES(?,?,?,'更新内部成本与成交金额',?)",
    ).run(id, revision + 1, String(row.state), Date.now())
    db.exec('COMMIT')
    return { code: 200, id }
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK')
  }
}
