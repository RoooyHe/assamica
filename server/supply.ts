import type { DatabaseSync } from 'node:sqlite'
import { active, initial, purchaseUnit, quote, type Config, type Catalog, type Lot } from '../lib/catalog.ts'
import { today } from '../lib/advisorIntent.ts'
import { allocate, day, iso, ledger, materials, netSupply, type Available } from './reservations.ts'
import {
  adjust,
  settingsSchema,
  stockLabels,
  timeLabels,
  type Supply,
  type Schedule,
  type Demand,
  type Change,
  type Delivery,
  type Alternative,
  type Booking,
  type Slot,
} from '../lib/supply.ts'

export function readSettings(db: DatabaseSync, book: Catalog): Supply {
  const row = db.prepare('SELECT revision,settings FROM supply WHERE id=1').get()
  const { demo, ...stored } = row ? JSON.parse(String(row.settings)) : { demo: true }
  const settings = row
    ? settingsSchema.parse(stored)
    : {
        cakeRate: 100,
        looseRate: 1000,
        queue: 1,
        sample: 3,
        setup: 2,
        box: 1,
        foil: 2,
        shipping: 3,
        wrap: 2000,
        pouch: 10000,
        single: 400,
        double: 300,
        looseBox: 500,
        tea: Object.fromEntries(book.lots.map((l) => [l.id, 100000])),
      }
  return { settings, revision: Number(row?.revision ?? 0), edition: book.edition, demo: !!demo }
}

export function writeSupply(db: DatabaseSync, s: Supply, preserveDemo = false) {
  const result = db
    .prepare(
      'INSERT INTO supply(id,settings,revision) VALUES(1,?,1) ON CONFLICT(id) DO UPDATE SET settings=excluded.settings, revision=supply.revision+1 WHERE supply.revision=?',
    )
    .run(JSON.stringify(preserveDemo && s.demo ? { ...s.settings, demo: true } : s.settings), s.revision)
  return result.changes === 1
}

export function readSupply(db: DatabaseSync, book: Catalog): Available {
  return netSupply(readSettings(db, book), ledger(db))
}
export function schedule(
  book: Catalog,
  s: Available,
  c: Config,
  date: string,
  sample: boolean,
  start = today(),
  slots?: Slot[],
  reviewDate?: string,
): Schedule {
  const { settings: r, revision } = s
  const { units, pack } = quote(c, book)
  const issues: string[] = []
  const use = materials(c, units, pack.grams)
  for (const [id, n] of Object.entries(use.tea)) {
    const stock = r.tea[id]
    if (stock === undefined) issues.push(id + ' 库存未录入')
    else if (stock < n) issues.push(id + ' 原料不足（需 ' + n + ' g）')
  }
  for (const k of Object.keys(use.packs) as (keyof typeof stockLabels)[]) {
    const n = use.packs[k]!
    if (r[k] < n) issues.push(stockLabels[k] + '不足（需 ' + n + ' 件）')
  }
  const cake = c.form === 'cake'
  const rate = cake ? r.cakeRate : r.looseRate
  if (!rate) issues.push(pack.name + '暂停生产')
  const sampleDays = sample ? r.sample : 0
  const wait = sample && reviewDate
    ? Math.max(0, (Date.parse(reviewDate) - Date.parse(start)) / day - r.queue - sampleDays)
    : 0
  const ready = Date.parse(start) + (r.queue + sampleDays + wait + r.setup) * day
  const production = rate ? Math.ceil(units / rate) : 0
  const extra = issues.length ? 0 : allocate(s, c.form, ready, units, slots) - production
  const stages = [
    { name: timeLabels.queue, days: r.queue },
    { name: timeLabels.sample, days: sampleDays },
    { name: '等待约定看样', days: wait },
    { name: timeLabels.setup, days: r.setup },
    { name: '排期顺延', days: extra },
    { name: pack.name + '生产', days: production },
    { name: timeLabels.box, days: c.gift ? r.box : 0 },
    { name: timeLabels.foil, days: c.inner.foil || c.secondArt?.foil || c.gift?.foil ? r.foil : 0 },
    { name: timeLabels.shipping, days: r.shipping },
  ].filter((x) => x.days)
  const duration = stages.reduce((sum, x) => sum + x.days, 0)
  const arrival = Date.parse(start) + duration * day
  return {
    start,
    demo: s.demo ?? revision === 0,
    revision,
    issues,
    stages,
    days: issues.length ? null : duration,
    eta: issues.length ? null : iso(arrival),
    late: issues.length || !date ? 0 : Math.max(0, (arrival - Date.parse(date)) / day),
  }
}

export function previewBooking(db: DatabaseSync, book: Catalog, id: string): Booking | null {
  const row = db
    .prepare("SELECT json_extract(snapshot,'$.request') AS request FROM orders WHERE id=?")
    .get(id)
  if (!row) return null
  const { config: c, contact } = JSON.parse(String(row.request))
  const plan = db.prepare("SELECT json_extract(plan,'$.reviewDate') AS reviewDate FROM inquiryPlans WHERE id=? ORDER BY revision DESC LIMIT 1").get(id)
  const reviewDate = plan ? String(plan.reviewDate) : contact.inquiry?.reviewDate
  const s = readSupply(db, book)
  const slots: Slot[] = []
  const research = contact.inquiry?.mode === '开发新茶款'
  if (research || [c.lot, c.second].some((l) => l && !book.lots.some((b) => b.id === l && b.enabled))) {
    return {
      issues: [research ? '研发询价仅供核样，请定样后按实际批次另行建单。' : '所选批次已下架，请核对商品目录。'],
      eta: null,
      late: 0,
      line: c.form,
      slots,
      stock: { tea: {}, packs: {} },
      start: today(),
      revision: s.revision,
      demo: !!s.demo,
    }
  }
  const { units, pack } = quote(c, book)
  const { eta, late, issues, start, revision, demo } = schedule(
    book,
    s,
    c,
    contact.date,
    !!contact.sample || !!reviewDate,
    today(),
    slots,
    reviewDate,
  )
  return {
    eta,
    late,
    issues,
    start,
    revision,
    demo,
    line: c.form,
    slots,
    stock: materials(c, units, pack.grams),
  }
}

export function evaluate(
  book: Catalog,
  s: Available,
  { config: c, date, sample, reviewDate }: Demand,
  start = today(),
): Delivery {
  const base = schedule(book, s, c, date, sample, start, undefined, reviewDate)
  const alternatives: Alternative[] = []
  if (base.eta && !base.late) return { ...base, alternatives }
  const { lot, second, units, pack } = quote(c, book)
  const draft = initial(book)
  draft.form = c.form
  draft.lot = c.lot
  draft.quantity = c.quantity
  draft.loose.sachet = c.sachet
  Object.assign(draft[c.form], {
    inner: c.inner,
    box: c.gift ?? draft[c.form].box,
    boxed: !!c.gift,
    pair: !!c.pair,
    second: c.second ?? '',
    independent: !!c.secondArt,
    secondArt: c.secondArt,
  })
  const trial = (p: Change) => active(adjust(draft, p))
  const check = (p: Change) => schedule(book, s, trial(p), date, sample, start, undefined, reviewDate)
  const finishes: [Change, string][] = [[{}, '']]
  const foil = c.inner.foil || c.secondArt?.foil || c.gift?.foil
  if (foil) finishes.push([{ plain: true }, '烫金改彩印'])
  if (c.gift && !c.pair && units === c.quantity) {
    finishes.push([{ unbox: true }, '取消礼盒'])
    if (c.inner.foil) finishes.push([{ plain: true, unbox: true }, '取消礼盒并改彩印'])
  }
  function offer(change: Change, label: string) {
    const { eta, late } = check(change)
    if (!eta || (base.eta && eta >= base.eta)) return
    const config = trial(change)
    alternatives.push({
      change,
      label,
      eta,
      late,
      total: quote(config, book).total,
      quantity: config.quantity,
    })
  }
  for (const [p, label] of finishes.slice(1)) offer(p, label)
  // Keep the number of distinct teas and the process of each tea unchanged.
  const need = (second ? c.quantity : units) * pack.grams
  const enough = (l: Lot) => (s.settings.tea[l.id] ?? -1) >= need
  const choices = (l: Lot, other?: Lot) =>
    enough(l)
      ? [l]
      : book.lots
          .filter((x) => x.enabled && x.id !== other?.id && x.process === l.process && enough(x))
          .slice(0, 4)
  const name = (l: Lot) => l.origin + ' ' + l.year + ' ' + l.process + ' ' + l.id
  if (!enough(lot) || (second && !enough(second))) {
    const seconds = second ? choices(second, lot) : [undefined]
    for (const a of choices(lot, second))
      for (const b of seconds) {
        if (a.id === b?.id) continue
        const swap: Change = {}
        const labels: string[] = []
        if (a.id !== lot.id) {
          swap.lot = a.id
          labels.push((second ? '第一饼' : '茶品') + '换为 ' + name(a))
        }
        if (b && b.id !== second?.id) {
          swap.second = b.id
          labels.push('第二饼换为 ' + name(b))
        }
        for (const [p, label] of finishes)
          offer({ ...swap, ...p }, [...labels, label].filter(Boolean).join('，'))
      }
  }
  // Stock use and production days are monotone in both quantity and packs per box.
  function largest(min: number, max: number, patch: (n: number) => Change, label: (n: number) => string) {
    let best = 0
    while (min <= max) {
      const n = Math.floor((min + max) / 2)
      const test = check(patch(n))
      if (test.eta && !test.late) {
        best = n
        min = n + 1
      } else max = n - 1
    }
    if (best) offer(patch(best), label(best))
  }
  for (const [p, label] of finishes) {
    const full = check(p)
    if (full.eta && !full.late) continue
    const suffix = label ? '，' + label : ''
    if (c.sachet && c.gift && !p.unbox)
      largest(
        1,
        c.sachet.perBox - 1,
        (n) => ({ ...p, perBox: n }),
        (n) => '每盒减至 ' + n + ' 包' + suffix,
      )
    largest(
      10,
      c.quantity - 1,
      (n) => ({ ...p, quantity: n }),
      (n) => '数量减至 ' + n + ' ' + purchaseUnit(trial(p)) + suffix,
    )
  }
  alternatives.sort(
    (a, b) =>
      a.late - b.late ||
      b.quantity - a.quantity ||
      Object.keys(a.change).length - Object.keys(b.change).length ||
      a.eta.localeCompare(b.eta) ||
      a.total - b.total,
  )
  const unique = new Map<string, Alternative>()
  for (const a of alternatives) {
    const kind = a.change.quantity
      ? 'partial'
      : a.change.perBox
        ? 'packs'
        : a.change.lot || a.change.second
          ? 'swap'
          : a.label
    if (!unique.has(kind)) unique.set(kind, a)
  }
  return { ...base, alternatives: [...unique.values()].slice(0, 3) }
}
