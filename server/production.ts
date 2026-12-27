import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { actions, limit, portion, type Counts, type Work, type Move } from '../lib/production.ts'
import { settingsSchema, type Booking } from '../lib/supply.ts'
import { current } from './catalog.ts'
import { readSettings, readSupply, writeSupply } from './supply.ts'
import { usage, settle } from './costs.ts'
import { extras, materialName, unit, onFloor } from '../lib/costs.ts'
import { reserved } from './reservations.ts'

export function counts(db: DatabaseSync, id: string): Counts {
  const row = db.prepare('SELECT issued,completed FROM productionTotals WHERE id=?').get(id)
  return { issued: Number(row?.issued ?? 0), completed: Number(row?.completed ?? 0) }
}

export function lastBooking(db: DatabaseSync, id: string): Booking | null {
  const row = db.prepare('SELECT plan FROM reservations WHERE id=? ORDER BY revision DESC LIMIT 1').get(id)
  return row ? JSON.parse(String(row.plan)) : null
}

export function workDetail(
  db: DatabaseSync,
  id: string,
  total: number,
  unit: string,
  plan: Booking | null,
): Work | null {
  if (!plan) return null
  const moves = db
    .prepare(
      'SELECT revision,action,quantity,note,stock,created FROM productionMoves WHERE id=? ORDER BY revision DESC',
    )
    .all(id)
  return {
    ...counts(db, id),
    unit,
    recipe: portion(plan.stock, 1, total),
    moves: moves.map((row) => ({ ...row, stock: JSON.parse(String(row.stock)) })) as Move[],
  }
}

const base = z
  .object({
    id: z.string().min(1).max(60),
    revision: z.number().int().nonnegative(),
    note: z.string().trim().max(200).default(''),
  })
  .strict()
const schema = z.union([
  base.extend({ action: z.enum(actions), quantity: z.number().int().min(1).max(500) }),
  base.extend({
    action: z.enum(extras),
    material: z.string().max(40),
    quantity: z.number().int().min(1).max(1000000),
  }),
])

export function batch(db: DatabaseSync, input: unknown) {
  const parsed = schema.safeParse(input)
  if (!parsed.success) return { code: 422, error: '请检查操作、批次数量与备注。' }
  const { id, quantity, action, revision, note } = parsed.data
  db.exec('BEGIN IMMEDIATE')
  try {
    const row = db
      .prepare(
        `SELECT state,revision,json_extract(snapshot,'$.request.config.quantity') AS quantity
     FROM followup JOIN orders USING(id) WHERE id=? ORDER BY revision DESC LIMIT 1`,
      )
      .get(id)
    if (!row || row.revision !== revision) return { code: 409, error: '订单已更新或尚未确认，请重新读取。' }
    const total = Number(row.quantity)
    const lock = reserved(db, id)
    const plan = lock ?? lastBooking(db, id)
    const work = counts(db, id)
    if (!plan) return { code: 409, error: '请先确认订单。' }
    const lines = usage(db, id, plan)
    const usable = (line: (typeof lines)[number]) => onFloor(line, work.completed, total)
    const next = revision + 1
    if ('material' in parsed.data) {
      const key = parsed.data.material
      const line = lines.find((l) => l.key === key)
      if (!lock || !line || work.issued <= work.completed)
        return { code: 409, error: '只能调整本单在制物料。' }
      const max = action === '损耗' ? usable(line) : line.missing
      if (quantity > max)
        return { code: 409, error: '当前最多可' + action + ' ' + max + ' ' + unit(key) + '。' }
      if (action === '补领') {
        const book = current(db)
        const supply = readSettings(db, book)
        const free = readSupply(db, book).settings
        const pack = key as keyof typeof plan.stock.packs
        const available = key.startsWith('LOT-') ? free.tea[key] : free[pack]
        if (available == null || available < quantity)
          return { code: 409, error: '可用库存不足，不能占用其他订单或本单待领物料。' }
        if (key.startsWith('LOT-')) supply.settings.tea[key] -= quantity
        else supply.settings[pack] -= quantity
        if (!writeSupply(db, supply, true)) return { code: 409, error: '库存已变更，请重新核对。' }
      }
      const now = Date.now()
      db.prepare(
        'INSERT INTO materialMoves(id,revision,action,material,quantity,note,created) VALUES(?,?,?,?,?,?,?)',
      ).run(id, next, action, key, quantity, note, now)
      db.prepare('INSERT INTO followup(id,revision,state,memo,updated) VALUES(?,?,?,?,?)').run(
        id,
        next,
        String(row.state),
        action + ' · ' + materialName(key) + ' ' + quantity + ' ' + unit(key) + (note ? ' · ' + note : ''),
        now,
      )
      db.exec('COMMIT')
      return { code: 200, id }
    }
    const regular = parsed.data.action
    const max = limit(regular, work, total, !!lock)
    if (!plan || quantity > max)
      return { code: 409, error: action + '数量超出范围，当前最多可' + action + ' ' + max + ' 份。' }
    const stock = portion(plan.stock, quantity, total)
    if (regular !== '领料')
      for (const line of lines) {
        const needed = (line.planned / total) * quantity
        const left = usable(line)
        if (needed <= left) continue
        if (lock)
          return {
            code: 409,
            error:
              materialName(line.key) +
              '尚缺 ' +
              (needed - left) +
              ' ' +
              unit(line.key) +
              '，请先补领或减少本批数量。',
          }
        // Cancelled orders return only intact quantities; lost units never re-enter inventory.
        if (line.key.startsWith('LOT-')) stock.tea[line.key] = left
        else stock.packs[line.key as keyof typeof stock.packs] = left
      }
    if (action !== '完工') {
      const supply = readSettings(db, current(db))
      const sign = action === '领料' ? -1 : 1
      for (const [lot, n] of Object.entries(stock.tea)) supply.settings.tea[lot] += n * sign
      for (const k of Object.keys(stock.packs) as (keyof typeof stock.packs)[])
        supply.settings[k] += stock.packs[k]! * sign
      if (!settingsSchema.safeParse(supply.settings).success || !writeSupply(db, supply, true))
        return { code: 409, error: '库存不足或退库后超过上限，请核对供货设置。' }
      work.issued -= quantity * sign
    } else {
      work.completed += quantity
      if (work.completed === total)
        db.prepare('UPDATE reservations SET released=? WHERE id=? AND released IS NULL').run(next, id)
    }
    const state = !lock
      ? String(row.state)
      : work.completed === total
        ? '已完工'
        : work.issued
          ? '生产中'
          : '已确认'
    const now = Date.now()
    db.prepare(
      'INSERT INTO productionMoves(id,revision,action,quantity,stock,note,created) VALUES(?,?,?,?,?,?,?)',
    ).run(id, next, action, quantity, JSON.stringify(stock), note, now)
    if (work.completed === total) settle(db, id, plan)
    db.prepare('INSERT INTO followup(id,revision,state,memo,updated) VALUES(?,?,?,?,?)').run(
      id,
      next,
      state,
      action + ' ' + quantity + ' 份' + (note ? ' · ' + note : ''),
      now,
    )
    db.exec('COMMIT')
    return { code: 200, id }
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK')
  }
}
