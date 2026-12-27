import type { Stock, Booking } from './supply.ts'

export const actions = ['领料', '完工', '退料'] as const
export type Action = (typeof actions)[number]
export type Counts = { issued: number; completed: number }
export type Move = {
  action: Action
  quantity: number
  revision: number
  created: number
  note: string
  stock: Stock
}
export type Work = Counts & { moves: Move[]; recipe: Stock; unit: string }

export function limit(action: Action, work: Counts, total: number, locked: boolean) {
  if (!locked && action !== '退料') return 0
  return action === '领料' ? total - work.issued : work.issued - work.completed
}

// Materials are specified for a whole purchase unit, including both cakes or all sachets.
export function portion(stock: Stock, amount: number, total: number): Stock {
  const scale = (input: Record<string, number>) =>
    Object.fromEntries(Object.entries(input).map(([key, n]) => [key, (n / total) * amount]))
  return { tea: scale(stock.tea), packs: scale(stock.packs) }
}

export function outstanding(plan: Booking, total: number, counts: Counts): Booking {
  if (!counts.issued) return plan
  let done = (plan.slots.reduce((n, s) => n + s.units, 0) / total) * counts.completed
  const slots = plan.slots.flatMap((s) => {
    const used = Math.min(done, s.units)
    done -= used
    return used === s.units ? [] : [{ ...s, units: s.units - used }]
  })
  return { ...plan, stock: portion(plan.stock, total - counts.issued, total), slots }
}
