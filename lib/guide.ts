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
] as const
export type Occasion = (typeof occasions)[number]
export type Brief = { scene: Occasion; quantity: number; process: string; total?: number; sample: boolean }

function makeDraft(book: Catalog, { scene, quantity }: Brief) {
  const d = initial(book)
  d.quantity = quantity
  const gift = scene.id === 'business',
    team = scene.id === 'team'
  d.form = gift || scene.id === 'brand' ? 'cake' : 'loose'
  const product = d[d.form]
  product.boxed = gift || team
  product.inner = {
    ...product.inner,
    color: 0,
    title: d.form === 'cake' ? '鲜普活茶' : '云南普洱',
    sign: '',
    pattern: 0,
  }
  product.box = { ...product.inner, color: team ? 2 : 1, material: gift ? 1 : 0, foil: gift }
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
  const levels = scene.id === 'team' ? [10, 8, 5] : scene.id === 'business' ? [1, 0] : [0]
  levels.forEach((value, level) => {
    const variant = { ...base }
    if (scene.id === 'team') variant.loose = { ...base.loose, sachet: { grams: 5, perBox: value } }
    if (scene.id === 'business') variant.cake = { ...base.cake, box: { ...base.cake.box, material: value } }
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
  const selection: Selection = {
    draft: pick.draft,
    needs,
    contact: syncInquiry({ name: '', address: '', date: '', note: '' }, {}, needs),
    view: scene.id === 'team' ? 'open' : config.gift ? 'all' : 'inner',
  }
  const adjustment = pick.level
    ? scene.id === 'business'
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
