import {
  active,
  configSchema,
  defaultSachet,
  fonts,
  materials,
  maxPerBox,
  money,
  palettes,
  patterns,
  purchaseUnit,
  quote,
  type Art,
  type Catalog,
  type Contact,
  type Draft,
  type Lot,
} from './catalog.ts'
import { intentSchema, today, type Intent } from './advisorIntent.ts'
import type { View } from './scene.ts'

export type Needs = Pick<
  Intent,
  | 'purpose'
  | 'city'
  | 'sample'
  | 'brand'
  | 'total'
  | 'unit'
  | 'quantity'
  | 'form'
  | 'origin'
  | 'year'
  | 'process'
  | 'perBox'
  | 'grams'
>
export type Selection = { draft: Draft; needs: Needs; contact: Contact; view: View }

export function budget(needs: Needs, n: number) {
  return Math.min(
    needs.total === undefined ? Infinity : Math.round(needs.total * 100),
    needs.unit === undefined ? Infinity : Math.round(needs.unit * 100) * n,
  )
}

export function notes(n: Needs, includeBudget = true) {
  return [
    n.purpose,
    n.brand,
    n.city && '送至' + n.city,
    n.sample === undefined ? '' : n.sample ? '需打样' : '无需打样',
    includeBudget && n.total && '总预算' + money(Math.round(n.total * 100)),
    includeBudget && n.unit && '单价上限' + money(Math.round(n.unit * 100)),
  ]
    .filter(Boolean)
    .join(' · ')
}

export function question({ needs: n, contact, draft }: Selection) {
  if (!n.quantity)
    return (
      '计划采购多少？当前按 ' + draft.quantity + ' ' + purchaseUnit(active(draft)) + ' 估算，可选 10–500。'
    )
  if (!n.total && !n.unit) return '总预算或单价上限是多少？'
  if (!n.purpose) return '主要用于商务送礼、员工福利还是自用？'
  if (!n.brand) return '要用自有品牌贴牌吗？'
  if (n.sample === undefined) return '需要先打样吗？'
  if (!contact.date || !n.city)
    return (!n.city ? '送到哪个城市？' : '') + (!contact.date ? '希望哪天到货？' : '')
  return '需求已整理到确认采购页。交期、税运与最终报价需厂家确认。'
}

const keys = ['origin', 'process', 'year'] as const
function matches(l: Lot, n: Needs) {
  return l.enabled && keys.every((k) => n[k] === undefined || l[k] === n[k])
}

function paint(a: Art, p: Intent) {
  const next = { ...a }
  if (p.color) next.color = palettes.findIndex((c) => c.name === p.color)
  if (p.foil !== undefined) next.foil = p.foil
  if (p.font) next.font = fonts.indexOf(p.font)
  if (p.pattern) {
    if (a.background) throw Error('这里已有自定义背景，请先在手动选配中恢复图案。')
    next.pattern = patterns.indexOf(p.pattern)
  }
  if (p.title) next.title = p.title
  if (p.sign) next.sign = p.sign
  if (p.logo && a.logo) {
    const logo = a.layout?.logo ?? { x: 0.5, y: 0.15, scale: 1 }
    next.layout = {
      ...a.layout,
      logo: { ...logo, scale: Math.min(1.6, Math.max(0.5, logo.scale + (p.logo === 'larger' ? 0.2 : -0.2))) },
    }
  }
  return next
}

// Apply a turn atomically. The language model can only propose intent fields.
export function applyIntent(prev: Selection, input: Intent, book: Catalog, now = today()): Selection {
  const parsed = intentSchema.safeParse(input)
  if (!parsed.success) throw Error('请检查日期、数量或预算格式，原方案已保留。')
  const p = parsed.data
  if (!Object.keys(p).some((k) => k !== 'surface'))
    throw Error('还没识别到可调整的选项。可以说“换成易武熟茶，礼盒改成朱砂红”。')
  if (p.date && p.date < now) throw Error('交期已经过去，请告诉我新的到货日期。')
  if (p.quantity !== undefined && (p.quantity < 10 || p.quantity > 500))
    throw Error('当前可选 10–500 份，请调整数量。')
  const n = { ...prev.needs }
  if (p.clearBudget) {
    delete n.total
    delete n.unit
  }
  for (const k of ['purpose', 'city', 'sample', 'brand', 'total', 'unit', 'quantity', ...keys] as const)
    if (p[k] !== undefined) Object.assign(n, { [k]: p[k] })
  const form =
    p.form ??
    (p.pair !== undefined || p.grams === 357
      ? 'cake'
      : p.grams !== undefined || p.perBox !== undefined
        ? 'loose'
        : prev.draft.form)
  if (form !== prev.draft.form) {
    delete n.grams
    delete n.perBox
  }
  if (p.form || p.pair !== undefined || p.grams !== undefined || p.perBox !== undefined) n.form = form
  const d = { ...prev.draft, form, quantity: p.quantity ?? prev.draft.quantity }
  const current = book.lots.find((l) => l.id === d.lot)!
  const score = (l: Lot) =>
    keys.reduce((v, k) => 2 * v + Number(l[k] === current[k]), 0) + Number(l.age === current.age) * 0.5
  if (keys.some((k) => p[k] !== undefined)) {
    const lot = book.lots.filter((l) => matches(l, n)).sort((a, b) => score(b) - score(a))[0]
    if (!lot) throw Error('在售批次中找不到这个产地、工艺和年份组合，请换一个条件。')
    d.lot = lot.id
  }
  if (
    (form === 'cake' && (p.perBox !== undefined || (p.grams !== undefined && p.grams !== 357))) ||
    (form === 'loose' && p.pair)
  )
    throw Error('茶饼为 357 g，散茶小袋支持 5、6、7 g。请核对规格。')
  if (form === 'loose' && (p.perBox !== undefined || p.grams !== undefined)) {
    const sachet = { ...(d.loose.sachet ?? defaultSachet) }
    if (p.grams !== undefined) {
      if (p.grams !== 5 && p.grams !== 6 && p.grams !== 7)
        throw Error('独立小袋支持 5、6 或 7 克，请重新选择。')
      n.grams = sachet.grams = p.grams
    }
    if (p.perBox !== undefined) {
      if (p.perBox < 1 || p.perBox > maxPerBox) throw Error('每盒可装 1–' + maxPerBox + ' 包。')
      n.perBox = sachet.perBox = p.perBox
    }
    d.loose = { ...d.loose, sachet }
  }
  const chosen = { ...d[form] }
  chosen.boxed = p.boxed ?? (p.material || p.pair || p.perBox || p.surface === 'box' ? true : chosen.boxed)
  if (!chosen.boxed && (p.pair || p.material || p.perBox || p.view === 'open' || p.view === 'box'))
    throw Error('这项操作需要礼盒，请先加上礼盒。')
  if (p.pair !== undefined) chosen.pair = p.pair
  if (p.material) chosen.box = { ...chosen.box, material: materials.indexOf(p.material) }
  const target = chosen.boxed ? (p.surface ?? 'both') : 'inner'
  if (p.logo && !((target !== 'inner' && chosen.box.logo) || (target !== 'box' && chosen.inner.logo)))
    throw Error('请先在对应包装的「Logo、背景与排版」上传标志，再调整大小。')
  if (target !== 'box') {
    chosen.inner = paint(chosen.inner, p)
    if (chosen.independent && chosen.secondArt) chosen.secondArt = paint(chosen.secondArt, p)
  }
  if (target !== 'inner') chosen.box = paint(chosen.box, p)
  if (form === 'cake') d.cake = chosen
  else d.loose = { ...d.loose, ...chosen }
  if (!configSchema.safeParse(active(d)).success)
    throw Error('请检查包装文字，标题限 1–6 字，落款限 8 字，可用汉字、字母、数字、空格和间隔号。')
  const contact = { ...prev.contact }
  if (n.sample !== undefined) contact.sample = n.sample
  if (p.date) contact.date = p.date
  // A buyer's spending limit is private. Only fulfilment requirements go to the factory.
  const prior = notes(prev.needs, false)
  const manual =
    prior && contact.note.endsWith(prior)
      ? contact.note.slice(0, -prior.length).replace(/；$/, '')
      : contact.note
  contact.note = [manual, notes(n, false)].filter(Boolean).join('；')
  if (contact.note.length > 300) throw Error('采购备注超过 300 字，请在确认采购页精简后重试。')
  const previewChange =
    p.color ||
    p.foil !== undefined ||
    p.title ||
    p.sign ||
    p.pattern ||
    p.font ||
    p.logo ||
    p.material ||
    p.boxed !== undefined ||
    p.form ||
    p.pair !== undefined ||
    p.grams ||
    p.perBox
  let view = prev.view
  if (previewChange) {
    if (!chosen.boxed || target === 'inner') view = 'inner'
    else if (target === 'box' || p.material) view = 'box'
    else if (p.perBox || p.pair) view = 'open'
    else view = 'all'
  }
  if (p.view) view = p.view
  return { draft: d, needs: n, contact, view }
}

export function describePlan(d: Draft, book: Catalog) {
  const c = active(d),
    { lot, pack, total } = quote(c, book)
  const art = c.gift ?? c.inner
  const spec = c.sachet
    ? c.sachet.grams + 'g × ' + c.sachet.perBox + ' 包'
    : c.pair
      ? '双饼'
      : pack.name + ' ' + pack.grams + 'g'
  return {
    total,
    unit: purchaseUnit(c),
    label: [lot.origin + lot.year + lot.process, spec, c.gift ? materials[art.material ?? 0] : '无盒'].join(
      ' · ',
    ),
    finish: [palettes[art.color].name, art.foil ? '烫金' : '彩印', art.title].join(' · '),
    id: lot.id,
  }
}

export function recommend({ draft: d, needs: n }: Selection, book: Catalog) {
  const cap = budget(n, d.quantity)
  const current = active(d)
  const candidates: { draft: Draft; total: number }[] = []
  const forms = [d.form]
  if (
    !n.form &&
    d.form === 'cake' &&
    current.gift &&
    !current.pair &&
    ![current.inner, current.gift, d.loose.inner, d.loose.box].some((a) => a.logo || a.background)
  )
    forms.push('loose')
  // Keep custom artwork and explicitly requested specifications. Vary only available lots and unpinned pack counts.
  for (const form of forms) {
    const base = { ...d, form }
    if (form !== d.form) base.loose = { ...d.loose, boxed: true, inner: d.cake.inner, box: d.cake.box }
    const c = active(base)
    const counts =
      c.sachet && c.gift && !n.perBox ? Array.from({ length: maxPerBox }, (_, i) => i + 1) : [undefined]
    for (const l of book.lots) {
      if (!matches(l, n) || (current.second && l.id !== d.lot)) continue
      for (const count of counts) {
        const draft = { ...base, lot: l.id }
        if (count && c.sachet) draft.loose = { ...base.loose, sachet: { ...c.sachet, perBox: count } }
        const total = quote(active(draft), book).total
        candidates.push({ draft, total })
      }
    }
  }
  candidates.sort((a, b) => a.total - b.total)
  const fits = candidates.filter((r) => r.total <= cap)
  const alternatives = fits.filter(
    ({ draft: v }) =>
      v.lot !== d.lot || v.form !== d.form || v.loose.sachet?.perBox !== d.loose.sachet?.perBox,
  )
  // Prefer a useful gift size when the budget permits, but keep smaller options for tight budgets.
  const standard = alternatives.filter(
    ({ draft }) =>
      draft.form === 'cake' || !draft.loose.boxed || (draft.loose.sachet?.perBox ?? 5) >= 5 || !!n.perBox,
  )
  const different = standard.length >= 3 ? standard : alternatives
  const options: typeof fits = []
  for (const r of [
    different[0],
    different[Math.floor(different.length / 2)],
    different.at(-1),
    ...different,
  ]) {
    if (r && !options.some((x) => x.total === r.total)) options.push(r)
    if (options.length === 3) break
  }
  return { options: options.sort((a, b) => a.total - b.total), minimum: candidates[0]?.total }
}
