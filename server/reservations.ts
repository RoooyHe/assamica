import type { DatabaseSync } from 'node:sqlite'
import type { Config } from '../lib/catalog.ts'
import { today } from '../lib/advisorIntent.ts'
import { outstanding } from '../lib/production.ts'
import {
  stockLabels,
  type Booking,
  type Supply,
  type Overview,
  type Stock,
  type Slot,
} from '../lib/supply.ts'

export const day = 86400000
export function iso(ms: number) {
  return new Date(ms).toISOString().slice(0, 10)
}
type Calendar = Map<number, { cake: number; loose: number }>
export type Available = Supply & { calendar?: Calendar; demo?: boolean }

export function reserved(db: DatabaseSync, id: string): Booking | null {
  const row = db.prepare('SELECT plan FROM reservations WHERE id=? AND released IS NULL').get(id)
  return row ? JSON.parse(String(row.plan)) : null
}

// Issues and returns change the stock revision. Completion changes the remaining calendar.
export function ledger(db: DatabaseSync) {
  const locked: Stock = { tea: {}, packs: {} }
  const calendar: Calendar = new Map()
  const orders: Overview['orders'] = []
  const changes = Number(
    db
      .prepare(
        "SELECT count(*) + count(released) + (SELECT count(*) FROM productionMoves WHERE action='完工') AS n FROM reservations",
      )
      .get()!.n,
  )
  for (const row of db
    .prepare(
      `SELECT id,plan,issued,completed,json_extract(snapshot,'$.request.config.quantity') AS quantity
    FROM reservations JOIN orders USING(id) LEFT JOIN productionTotals USING(id) WHERE released IS NULL`,
    )
    .iterate()) {
    const { line, slots, stock, eta } = outstanding(JSON.parse(String(row.plan)), Number(row.quantity), {
      issued: Number(row.issued),
      completed: Number(row.completed),
    })
    for (const [id, n] of Object.entries(stock.tea)) locked.tea[id] = (locked.tea[id] ?? 0) + n
    for (const k of Object.keys(stock.packs) as (keyof typeof stockLabels)[])
      locked.packs[k] = (locked.packs[k] ?? 0) + stock.packs[k]!
    let units = 0
    for (const slot of slots) {
      const key = Date.parse(slot.date)
      const used = calendar.get(key) ?? { cake: 0, loose: 0 }
      used[line] += slot.units
      units += slot.units
      calendar.set(key, used)
    }
    orders.push({
      id: String(row.id),
      line,
      first: slots[0].date,
      last: slots.at(-1)!.date,
      eta: eta!,
      units,
    })
  }
  return { changes, calendar, orders, locked }
}
type Ledger = ReturnType<typeof ledger>
export function overview({ calendar, locked, orders }: Ledger): Overview {
  const start = Date.parse(today())
  const days = Array.from(calendar)
    .filter(([ms]) => ms >= start)
    .sort(([a], [b]) => a - b)
    .map(([ms, v]) => ({ date: iso(ms), ...v }))
  return { days, locked, orders: orders.sort((a, b) => a.first.localeCompare(b.first)) }
}
export function netSupply(s: Supply, { changes, calendar, locked }: Ledger): Available {
  const r = { ...s.settings, tea: { ...s.settings.tea } }
  for (const [id, n] of Object.entries(locked.tea)) if (r.tea[id] !== undefined) r.tea[id] -= n
  for (const k of Object.keys(locked.packs) as (keyof typeof stockLabels)[]) r[k] -= locked.packs[k]!
  return { ...s, settings: r, calendar, demo: s.demo ?? s.revision === 0, revision: s.revision + changes }
}
export function conflict(s: Supply, existing: Ledger) {
  const { settings: r } = netSupply(s, existing)
  for (const [id, n] of Object.entries(r.tea))
    if (n < 0) return id + ' 库存不能低于已锁定的 ' + existing.locked.tea[id] + ' 克。'
  for (const k of Object.keys(stockLabels) as (keyof typeof stockLabels)[])
    if (r[k] < 0) return stockLabels[k] + '库存不能低于已锁定的 ' + existing.locked.packs[k] + ' 件。'
  const start = Date.parse(today())
  for (const [ms, used] of existing.calendar) {
    if (ms < start) continue
    if (used.cake > r.cakeRate || used.loose > r.looseRate)
      return iso(ms) + ' 已排产 ' + used.cake + ' 饼、' + used.loose + ' 包，请先调整相关订单再降低日产能。'
  }
}

export function materials(c: Config, units: number, grams: number): Stock {
  const tea: Stock['tea'] = { [c.lot]: (c.second ? c.quantity : units) * grams }
  if (c.second) tea[c.second] = (tea[c.second] ?? 0) + c.quantity * grams
  const cake = c.form === 'cake'
  const packs: Stock['packs'] = { [cake ? 'wrap' : 'pouch']: units }
  if (c.gift) packs[!cake ? 'looseBox' : c.pair ? 'double' : 'single'] = c.quantity
  return { tea, packs }
}

// Production dates denote completed production days. Preparation ends on the preceding date.
export function allocate(s: Available, line: Config['form'], ready: number, units: number, slots?: Slot[]) {
  const rate = s.settings[line === 'cake' ? 'cakeRate' : 'looseRate']
  if (!rate) return 0
  if (!slots && !s.calendar?.size) return Math.ceil(units / rate)
  let elapsed = 0
  while (units > 0) {
    const ms = ready + ++elapsed * day
    const free = rate - (s.calendar?.get(ms)?.[line] ?? 0)
    if (free <= 0) continue
    const count = Math.min(units, free)
    slots?.push({ date: iso(ms), units: count })
    units -= count
  }
  return elapsed
}
