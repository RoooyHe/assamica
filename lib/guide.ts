import { active, initial, money, quote, type Catalog, type Draft } from './catalog.ts'
import { syncInquiry, type Needs, type Selection } from './advisor.ts'

export const occasions = [
  {
    id: 'business',
    name: '商务送礼',
    spec: '单饼礼盒',
    quantity: 50,
    reason: '一盒一饼，松石绿盒面配烫金标题，适合客户答谢和重要拜访。',
  },
  {
    id: 'team',
    name: '员工福利',
    spec: '独立小袋礼盒',
    quantity: 200,
    reason: '一人一盒，独立分装便于分享。朱砂红盒面适合节日祝福。',
  },
  {
    id: 'hotel',
    name: '酒店民宿',
    spec: '客房独立装',
    quantity: 300,
    reason: '按包采购，不配外盒。小袋可印酒店标志，方便客房按需补充。',
  },
  {
    id: 'brand',
    name: '品牌代工',
    spec: '自有品牌茶饼',
    quantity: 100,
    reason: '保留整张棉纸做品牌设计，适合自有品牌上架，礼盒可在选配时加上。',
  },
  {
    id: 'event',
    name: '年会及大型活动',
    spec: '统一视觉茶礼',
    quantity: 300,
    reason: '按活动人数核算统一包装，先锁定目标日期，再由厂家核实打样和排期。',
  },
  {
    id: 'research',
    name: '新茶款联合研发',
    spec: '口味与品牌共创',
    quantity: 100,
    reason: '先记录口味、目标人群和使用场景，茶样、配方、费用和周期由厂家确认。',
  },
] as const
export type Occasion = (typeof occasions)[number]
export type Brief = { scene: Occasion; quantity: number; process: string; total?: number; sample: boolean }

function makeDraft(book: Catalog, { scene, quantity }: Brief) {
  const d = initial(book)
  d.quantity = quantity
  const gift = scene.id === 'business',
    team = scene.id === 'team',
    event = scene.id === 'event',
    research = scene.id === 'research'
  d.form = gift || event || scene.id === 'brand' || research ? 'cake' : 'loose'
  const product = d[d.form]
  product.boxed = gift || team || event || research
  product.inner = {
    ...product.inner,
    color: 0,
    title: d.form === 'cake' ? '鲜普活茶' : '云南普洱',
    sign: '',
    pattern: 0,
  }
  product.box = { ...product.inner, color: team ? 2 : event ? 0 : 1, material: gift ? 1 : 0, foil: gift || event }
  return d
}

export function guide(book: Catalog, brief: Brief) {
  const { scene, quantity, total, process, sample } = brief
  if (
    !Number.isInteger(quantity) ||
    quantity < 10 ||
    quantity > 500 ||
    (total !== undefined && (!Number.isFinite(total) || total < 0.01 || total > 100000000))
  )
    return null
  const base = makeDraft(book, brief)
  const cap = total === undefined ? Infinity : Math.round(total * 100)
  const batches = book.lots.filter((l) => l.enabled && (!process || l.process === process))
  if (!batches.length) return null
  const candidates: { draft: Draft; cost: number; level: number }[] = []
  // Keep the scene's preferred presentation first. Offer a simpler version if needed.
  const levels = scene.id === 'team' ? [10, 8, 5] : scene.id === 'business' || scene.id === 'event' ? [1, 0] : [0]
  levels.forEach((value, level) => {
    const variant = { ...base }
    if (scene.id === 'team') variant.loose = { ...base.loose, sachet: { grams: 5, perBox: value } }
    if (scene.id === 'business' || scene.id === 'event') variant.cake = { ...base.cake, box: { ...base.cake.box, material: value } }
    for (const batch of batches) {
      const draft = { ...variant, lot: batch.id }
      candidates.push({ draft, cost: quote(active(draft), book).total, level })
    }
  })
  const fits = candidates.filter((c) => c.cost <= cap)
  const pick =
    fits.sort((a, b) => a.level - b.level || a.cost - b.cost)[0] ??
    candidates.sort((a, b) => a.cost - b.cost)[0]
  const config = active(pick.draft)
  const needs: Needs = { purpose: scene.name, quantity, form: config.form, ...config.sachet }
  if (process === '生茶' || process === '熟茶') needs.process = process
  if (sample) needs.sample = true
  if (total !== undefined) needs.total = total
  if (scene.id === 'brand') needs.brand = '自有品牌'
  if (scene.id === 'research') {
    needs.mode = '开发新茶款'
    needs.scope = '内外包装'
  }
  const selection: Selection = {
    draft: pick.draft,
    needs,
    contact: syncInquiry({ name: '', address: '', date: '', note: '' }, {}, needs),
    view: scene.id === 'team' ? 'open' : config.gift ? 'all' : 'inner',
  }
  const adjustment = pick.level
    ? scene.id === 'business' || scene.id === 'event'
      ? '改用哑光纸，保留烫金标题。'
      : '每盒调整为 ' + config.sachet!.perBox + ' 包。'
    : ''
  return {
    selection,
    config,
    lot: quote(config, book).lot,
    cost: pick.cost,
    over: Math.max(0, pick.cost - cap),
    adjustment,
    unitPrice: money(Math.round(pick.cost / quantity)),
  }
}

export type EnterprisePlan = NonNullable<ReturnType<typeof guide>> & { label: string; positioning: string }

/** Build three priced, selectable positions from the same buyer brief. */
export function enterprisePlans(book: Catalog, brief: Brief, source = guide(book, brief)): EnterprisePlan[] {
  if (!source) return []
  const base = source.selection.draft
  const variants: { label: string; positioning: string; draft: Draft }[] = []
  const cost = structuredClone(base) as Draft
  if (cost.form === 'cake') cost.cake.boxed = false
  else {
    cost.loose.boxed = false
    if (cost.loose.sachet) cost.loose.sachet = { ...cost.loose.sachet, perBox: Math.min(cost.loose.sachet.perBox, 5) }
  }
  variants.push({ label: '成本优先', positioning: '减少礼盒与包装工艺，保留茶品和品牌询价字段。', draft: cost })

  const brand = structuredClone(base) as Draft
  brand[brand.form].boxed = true
  brand[brand.form].box = { ...brand[brand.form].box, material: 1, foil: true }
  variants.push({ label: '品牌形象优先', positioning: '保留礼盒、品牌色和烫金效果，适合正式商务送礼。', draft: brand })

  const experience = structuredClone(base) as Draft
  if (experience.form === 'cake') {
    const second = book.lots.find((lot) => lot.enabled && lot.id !== experience.lot)
    experience.cake.boxed = true
    experience.cake.pair = !!second
    if (second) experience.cake.second = second.id
  } else {
    experience.loose.boxed = true
    if (experience.loose.sachet) experience.loose.sachet = { ...experience.loose.sachet, perBox: Math.max(experience.loose.sachet.perBox, 10) }
  }
  variants.push({ label: '茶品体验优先', positioning: '增加组合品饮或更完整的独立分装，突出茶品体验。', draft: experience })

  return variants.flatMap((variant) => {
    try {
      const config = active(variant.draft), estimate = quote(config, book)
      const selection: Selection = { ...source.selection, draft: variant.draft, view: config.gift ? 'all' : 'inner' }
      return [{ ...source, selection, config, lot: estimate.lot, cost: estimate.total, over: 0, unitPrice: money(Math.round(estimate.total / config.quantity)), label: variant.label, positioning: variant.positioning }]
    } catch {
      return []
    }
  })
}
