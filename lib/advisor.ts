import {
  active,
  configSchema,
  defaultSachet,
  defaultSignFont,
  fonts,
  initial,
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
import { inquiryFields, inquirySchema, specQuestion, timingIssue, type Inquiry, type InquiryTimelineEvent } from './inquiry.ts'
import { applyLayout } from './advisorLayout.ts'
import { hasOverlap, placement, size, type Surface } from './placement.ts'
import type { View } from './scene.ts'

export type Needs = Inquiry & Pick<
  Intent,
  | 'sample'
  | 'total'
  | 'unit'
  | 'origin'
  | 'year'
  | 'process'
>
export type Selection = { draft: Draft; needs: Needs; contact: Contact; view: View; focusSecond?: boolean }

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

export function freshInquiry(book: Catalog): Selection {
  return {
    draft: initial(book), needs: {}, view: 'all',
    contact: { name: '', address: '', note: '', date: '', inquiry: {} },
  }
}

// Keep budget, UI state and catalog filters out of the order snapshot.
export function syncInquiry(contact: Contact, previous: Needs, next: Needs): Contact {
  const prior = notes(previous, false)
  const manual = prior && contact.note.endsWith(prior)
    ? contact.note.slice(0, -prior.length).replace(/；$/, '')
    : contact.note
  const note = [manual, notes(next, false)].filter(Boolean).join('；')
  const inquiry = Object.fromEntries(Object.keys(inquirySchema.shape)
    .filter((key) => next[key as keyof Inquiry] !== undefined)
    .map((key) => [key, next[key as keyof Inquiry]]))
  return { ...contact, sample: next.sample, note, inquiry }
}

const timelineKeys = [
  'purpose', 'quantity', 'mode', 'scope', 'flavor', 'city',
  'total', 'unit', 'perBox', 'grams', 'sample', 'sampleKind', 'reviewDate',
  'brand', 'labelStatus',
] as const

function timelineValue(value: unknown) {
  if (value === undefined || value === null || value === '') return '未填写'
  if (typeof value === 'boolean') return value ? '是' : '否'
  return String(value).replace(/\s+/g, ' ').slice(0, 160)
}

/** Add a provenance-bearing row when a live buyer turn changes procurement needs. */
export function appendInquiryChange(previous: Needs, next: Needs, raw: string, at = new Date().toISOString()): Needs {
  const changed = timelineKeys.filter((key) => JSON.stringify(previous[key]) !== JSON.stringify(next[key]))
  if (!changed.length) return next
  const prior = Array.isArray(previous.timeline) ? previous.timeline : []
  const before = changed.map((key) => `${key}=${timelineValue(previous[key])}`).join('，')
  const after = changed.map((key) => `${key}=${timelineValue(next[key])}`).join('，')
  const value = raw.replace(/\s+/g, ' ').trim().slice(0, 180).trim() || '采购需求更新'
  const invalidates = changed.some((key) => ['mode', 'flavor', 'quantity', 'perBox', 'grams', 'total', 'unit'].includes(key))
    ? ['报价', '起订量与排期']
    : []
  const event: InquiryTimelineEvent = {
    stage: Math.min(20, Math.max(0, ...prior.map((event) => event.stage)) + 1),
    source: '采购商',
    field: '需求变更',
    value,
    unit: changed.join('、').slice(0, 180),
    raw: value,
    before: before.slice(0, 180).trim(),
    after: after.slice(0, 180).trim(),
    reason: '采购商在当前询价中明确修改了需求',
    invalidates,
    at,
  }
  return {
    ...next,
    // Every row must fit inquirySchema's timeline bounds, otherwise a valid
    // contact would fail validation after someone chats with the advisor.
    timeline: [...prior, event].slice(-50),
  }
}

export function question({ needs: n, contact, draft }: Selection) {
  if (timingIssue(contact)) return timingIssue(contact)
  if (!n.quantity)
    return '计划采购多少？可选 10–500 份。'
  const spec = specQuestion(active(draft), n)
  if (!n.mode && n.brand && n.purpose) return '沿用现有茶款换包装，还是开发新茶款？'
  if (n.mode === '开发新茶款' && !n.flavor) return '有什么口味或研发要求？例如花香、低涩、回甘明显。'
  if (spec) return spec
  if (!n.purpose) return '主要用于商务送礼、员工福利还是自用？'
  if (!n.brand) return '要用自有品牌贴牌吗？'
  if (n.mode === '现款换包装' && !n.scope && active(draft).gift)
    return '包装范围是只换外盒、只换内包装，还是内外包装都换？'
  if (n.sample === undefined) return '需要先打样吗？可选包装样、茶样或成品样。'
  if (n.sample && !n.sampleKind) return '需要哪种样品？包装样、茶样还是成品样？'
  if (!contact.date || !n.city)
    return (!n.city ? '送到哪个城市？' : '') + (!contact.date ? '希望哪天到货？' : '')
  return '需求已整理到确认采购页。交期、起订量和打样周期待厂家确认。'
}

const keys = ['origin', 'process', 'year'] as const
function matches(l: Lot, n: Needs) {
  return l.enabled && keys.every((k) => n[k] === undefined || l[k] === n[k])
}

function paint(a: Art, p: Intent, surface: Surface) {
  const next = { ...a }
  if (p.color) next.color = palettes.findIndex((c) => c.name === p.color)
  if (p.foil !== undefined) next.foil = p.foil
  if (p.font) next.font = fonts.indexOf(p.font)
  if (p.signFont) next.signFont = fonts.indexOf(p.signFont)
  if (p.pattern) {
    if (a.background) throw Error('这里已有自定义背景，请先在手动选配中恢复图案。')
    next.pattern = patterns.indexOf(p.pattern)
  }
  if (p.title) next.title = p.title
  if (p.sign !== undefined) next.sign = p.sign
  return p.layout ? applyLayout(surface, next, p.layout) : next
}

// Apply a turn atomically. The language model can only propose intent fields.
export function applyIntent(prev: Selection, input: Intent, book: Catalog, now = today(), raw = ''): Selection {
  const parsed = intentSchema.safeParse(input)
  if (!parsed.success) {
    if (parsed.error.issues.some((i) => i.path[0] === 'layout'))
      throw Error('大小可设为 50%–160%，水平和垂直位置可设为 0%–100%。原方案已保留。')
    throw Error('请检查日期、数量或预算格式，原方案已保留。')
  }
  const p = parsed.data
  if (p.newInquiry) prev = freshInquiry(book)
  if (p.logo && !p.layout?.logo) p.layout = { ...p.layout, logo: { dScale: p.logo === 'larger' ? 20 : -20 } }
  if (!Object.keys(p).some((k) => k !== 'surface'))
    throw Error('还没识别到可调整的选项。可以说“换成易武熟茶，礼盒改成朱砂红”。')
  if (p.date && p.date < now) throw Error('交期已经过去，请告诉我新的到货日期。')
  if (p.reviewDate && p.reviewDate < now) throw Error('看样日已经过去，请重新选择看样日。')
  if (p.quantity !== undefined && (p.quantity < 10 || p.quantity > 500))
    throw Error('当前可选 10–500 份，请调整数量。')
  const n = { ...prev.needs, sample: prev.contact.sample ?? prev.needs.sample }
  if (p.clearBudget) {
    delete n.total
    delete n.unit
  }
  for (const k of [...Object.keys(inquiryFields) as (keyof typeof inquiryFields)[], 'sample', 'total', 'unit', 'quantity', ...keys] as const)
    if (p[k] !== undefined) Object.assign(n, { [k]: p[k] })
  if (p.flavor && !p.mode) n.mode = '开发新茶款'
  if (p.mode === '现款换包装') delete n.flavor
  if (p.mode === '开发新茶款' && !p.scope) delete n.scope
  if (p.brand === '无需贴牌') delete n.labelStatus
  if (p.sampleKind || p.reviewDate) n.sample = true
  if (p.sample === false) {
    n.sample = false
    delete n.sampleKind
  }
  if (p.clearReview || n.sample === false) delete n.reviewDate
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
  const pair = form === 'cake' && chosen.boxed && chosen.pair
  const independent = pair && chosen.independent && !!chosen.secondArt
  if ((p.surface === 'first' || p.surface === 'second') && !independent)
    throw Error('请先在双饼礼盒中选择「独立设计」，再单独调整其中一饼。')
  const target = chosen.boxed ? (p.surface ?? 'both') : 'inner'
  const inner = target === 'inner' || target === 'both' || target === 'first'
  const second = independent && target !== 'box' && target !== 'first'
  const box = target === 'box' || target === 'both'
  if (
    p.layout?.logo &&
    !((inner && chosen.inner.logo) || (second && chosen.secondArt?.logo) || (box && chosen.box.logo))
  )
    throw Error('请先在下方「排版与图片」中给对应包装上传 Logo，再调整位置或大小。')
  if (inner) chosen.inner = paint(chosen.inner, p, form)
  if (second && chosen.secondArt) chosen.secondArt = paint(chosen.secondArt, p, 'cake')
  if (box) chosen.box = paint(chosen.box, p, pair ? 'pair' : 'box')
  if (form === 'cake') d.cake = chosen
  else d.loose = { ...d.loose, ...chosen }
  if (!configSchema.safeParse(active(d)).success)
    throw Error('请检查包装文字，标题限 1–6 字，落款限 8 字，可用汉字、字母、数字、空格和间隔号。')
  // Design-only edits in the manual configurator do not start a new procurement brief.
  const collecting = prev.contact.inquiry || p.quantity !== undefined || p.date || p.sample !== undefined ||
    p.perBox !== undefined || p.grams !== undefined || p.total || p.unit ||
    Object.keys(inquiryFields).some((key) => p[key as keyof typeof inquiryFields] !== undefined)
  const nextNeeds = collecting && raw.trim() ? appendInquiryChange(prev.needs, n, raw) : n
  const contact = collecting ? syncInquiry(prev.contact, prev.needs, nextNeeds) : { ...prev.contact }
  if (p.date) contact.date = p.date
  if (contact.note.length > 300) throw Error('采购备注超过 300 字，请在确认采购页精简后重试。')
  const previewChange =
    p.color ||
    p.foil !== undefined ||
    p.title ||
    p.sign !== undefined ||
    p.pattern ||
    p.font ||
    p.signFont ||
    p.layout ||
    p.material ||
    p.boxed !== undefined ||
    p.form ||
    p.pair !== undefined ||
    p.grams ||
    p.perBox
  let view = prev.view
  if (previewChange) {
    if (!box) view = 'inner'
    else if (target === 'box' || p.material) view = 'box'
    else if (p.perBox || p.pair) view = 'open'
    else view = 'all'
  }
  if (p.view) view = p.view
  return { draft: d, needs: nextNeeds, contact, view, focusSecond: target === 'second' }
}

export function designFeedback(draft: Draft, p: Intent) {
  if (!p.layout && !p.logo && !p.font && !p.signFont && !p.title && p.sign === undefined) return ''
  const c = active(draft)
  const lines: string[] = []
  function describe(name: string, surface: Surface, art: Art) {
    const { w, h } = size(surface)
    const parts: string[] = []
    if (p.layout?.reset) parts.push('已重置排版')
    if (p.title || p.font || p.layout?.horizontal !== undefined)
      parts.push('「' + art.title + '」' + fonts[art.font] + (art.layout?.horizontal ? '横排' : '竖排'))
    if (p.sign !== undefined) parts.push(art.sign ? '落款「' + art.sign + '」' : '已清空落款')
    if (p.signFont) parts.push('落款字体为' + fonts[art.signFont ?? defaultSignFont])
    if (p.layout?.signHorizontal !== undefined)
      parts.push(art.layout?.signHorizontal ? '落款横排' : '落款竖排')
    if (!art.sign && (p.signFont || p.layout?.signHorizontal !== undefined)) parts.push('填写落款后可见')
    for (const layer of ['title', 'sign', 'logo'] as const) {
      if (!(p.layout?.[layer] || (layer === 'logo' && p.logo)) || (layer === 'logo' && !art.logo)) continue
      const pos = placement(surface, art, layer)
      const label = { title: '标题', sign: '落款', logo: 'Logo' }[layer]
      parts.push(
        label +
          Math.round(pos.scale * 100) +
          '%（水平 ' +
          Math.round((pos.x / w) * 100) +
          '%，垂直 ' +
          Math.round((pos.y / h) * 100) +
          '%）',
      )
    }
    if (!parts.length) return
    if (hasOverlap(surface, art)) parts.push('元素有重叠，请检查排版')
    lines.push(name + ' · ' + parts.join('，') + '。')
  }
  if (p.surface !== 'box') {
    if (p.surface !== 'second')
      describe(c.secondArt ? '第一饼' : c.form === 'cake' ? '棉纸' : '独立袋', c.form, c.inner)
    if (c.secondArt && p.surface !== 'first') describe('第二饼', 'cake', c.secondArt)
  }
  if (c.gift && (!p.surface || p.surface === 'box' || p.surface === 'both'))
    describe('盒面', c.pair ? 'pair' : 'box', c.gift)
  return lines.join('\n')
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
