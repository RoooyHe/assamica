import { z } from 'zod'
import { blankDesign, configSchema, type Art, type Config, type Draft } from './catalog.ts'

export const rateLabels = { cakeRate: '饼茶日产能（饼）', looseRate: '散茶日产能（包）' }
export const timeLabels = {
  queue: '排队',
  sample: '打样',
  setup: '生产准备',
  box: '礼盒组装',
  foil: '烫金',
  shipping: '运输',
}
export const stockLabels = {
  wrap: '棉纸',
  pouch: '散茶袋',
  single: '单饼礼盒',
  double: '双饼礼盒',
  looseBox: '散茶礼盒',
}
const count = z.number().int().min(0).max(1_000_000_000)
const days = count.max(365)
export const settingsSchema = z
  .object({
    cakeRate: count,
    looseRate: count,
    queue: days,
    sample: days,
    setup: days,
    box: days,
    foil: days,
    shipping: days,
    wrap: count,
    pouch: count,
    single: count,
    double: count,
    looseBox: count,
    tea: z.record(z.string().regex(/^LOT-[A-Z0-9-]{1,36}$/), count),
  })
  .strict()
export type Settings = z.infer<typeof settingsSchema>
export type Supply = { settings: Settings; revision: number; edition: string; demo?: boolean }
export type Stock = { tea: Record<string, number>; packs: Partial<Record<keyof typeof stockLabels, number>> }
export type Slot = { date: string; units: number }
export type Booking = {
  line: Config['form']
  slots: Slot[]
  stock: Stock
  eta: string | null
  late: number
  issues: string[]
  demo: boolean
  start: string
  revision: number
}
export type Overview = {
  locked: Stock
  orders: { id: string; line: Config['form']; first: string; last: string; eta: string; units: number }[]
  days: { date: string; cake: number; loose: number }[]
}
export type FactorySupply = Supply & { overview: Overview; costs: import('./costs.ts').Prices }
export const deliverySchema = z
  .object({
    config: configSchema,
    date: z.union([z.literal(''), z.iso.date()]),
    sample: z.boolean(),
    reviewDate: z.iso.date().optional(),
    edition: z.string().max(50),
  })
  .strict()
  .refine((v) => !v.reviewDate || (v.sample && (!v.date || v.reviewDate <= v.date)))
export type Demand = z.infer<typeof deliverySchema>

// Only attributes affecting price or lead time are needed for an estimate.
export function compact(c: Config): Config {
  const art = (a: Art) => ({ ...blankDesign().inner, foil: !!a.foil, material: a.material })
  return {
    ...c,
    inner: art(c.inner),
    gift: c.gift && art(c.gift),
    secondArt: c.secondArt && art(c.secondArt),
  }
}
export type Change = {
  lot?: string
  second?: string
  quantity?: number
  plain?: boolean
  unbox?: boolean
  perBox?: number
}
export function adjust(d: Draft, p: Change): Draft {
  const design = d[d.form]
  return {
    ...d,
    lot: p.lot ?? d.lot,
    quantity: p.quantity ?? d.quantity,
    [d.form]: {
      ...design,
      ...(p.lot && design.second === d.lot ? { second: '' } : {}),
      ...(p.second ? { second: p.second } : {}),
      ...(p.plain
        ? {
            inner: { ...design.inner, foil: false },
            box: design.boxed && !p.unbox ? { ...design.box, foil: false } : design.box,
            secondArt:
              design.pair && design.independent && design.secondArt
                ? { ...design.secondArt, foil: false }
                : design.secondArt,
          }
        : {}),
      ...(p.perBox ? { sachet: { ...d.loose.sachet, perBox: p.perBox } } : {}),
      ...(p.unbox ? { boxed: false } : {}),
    },
  }
}

export type Schedule = {
  start: string
  demo: boolean
  eta: string | null
  days: number | null
  late: number
  issues: string[]
  stages: { name: string; days: number }[]
  revision: number
}
export type Alternative = {
  change: Change
  label: string
  total: number
  eta: string
  late: number
  quantity: number
}
export type Delivery = Schedule & { alternatives: Alternative[] }
export function verdict(s: Schedule, date: string) {
  if (s.issues.length) return '供货待确认'
  if (s.late > 0) return '预计晚 ' + s.late + ' 天'
  return date ? '预计可按期' : '预计可供货'
}
export function deliverySummary(s: Schedule, date: string, sample: boolean) {
  return [
    s.demo ? '示例测算' : '供货预估',
    sample ? '含打样' : '不含打样',
    verdict(s, date),
    s.eta && s.eta + ' 到货',
    ...s.issues,
    '以厂家确认为准',
  ]
    .filter(Boolean)
    .join(' · ')
}
