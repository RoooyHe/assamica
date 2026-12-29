import assert from 'node:assert/strict'
import { test } from 'node:test'
import { active, configSchema, contactSchema, defaultCatalog as book, initial, quote } from '../lib/catalog.ts'
import { applyIntent, budget, designFeedback, question, recommend, type Selection } from '../lib/advisor.ts'
import { intentSchema, mergeDesign, parseLocal } from '../lib/advisorIntent.ts'
import { inquirySchema } from '../lib/inquiry.ts'
import { hasOverlap, orientSign, orientTitle, placement, size } from '../lib/placement.ts'

const now = '2026-12-27'
function start(): Selection {
  return {
    draft: initial(book),
    needs: {},
    view: 'all',
    contact: { name: '', address: '', note: '分两批', date: '' },
  }
}
function say(s: Selection, message: string) {
  return applyIntent(s, parseLocal(message, book, now, question(s)), book, now)
}

test('导购区分文字、字体和版式，不把原文当成茶品、工艺或采购需求', () => {
  assert.deepEqual(parseLocal('把文字改成山海', book), { title: '山海' })
  assert.deepEqual(parseLocal('标题文字换成山海用楷体', book), { title: '山海', font: '毛笔楷书' })
  assert.deepEqual(parseLocal('标题改成宋体', book), { font: '经典宋体' })
  assert.deepEqual(parseLocal('标题改为“易武云海”，落款「上海年会」', book), {
    title: '易武云海',
    sign: '上海年会',
  })
  assert.deepEqual(parseLocal('标题改为“宋体”', book), { title: '宋体' })
  assert.equal(say(start(), '清空落款').draft.cake.inner.sign, '')
  assert.throws(() => say(start(), 'Logo改成横排'), /只有标题和落款/)
  assert.throws(() => say(start(), '棉纸标题横排，盒面标题竖排'), /不同包装面/)
})

test('采购需求变更保留原话、前后值和失效提示', () => {
  const next = applyIntent(start(), { quantity: 500, purpose: '活动伴手礼' }, book, now, '我们要 500 盒活动伴手礼')
  const event = next.needs.timeline?.[0]
  assert.equal(event?.source, '采购商')
  assert.equal(event?.raw, '我们要 500 盒活动伴手礼')
  assert.match(event?.before || '', /quantity=未填写/)
  assert.match(event?.after || '', /quantity=500/)
  assert.ok(event?.invalidates?.includes('报价'))
})

test('连续对话的需求变更时间线始终符合询价校验，联系人不会被误判', () => {
  const raw = '500盒伴手礼送昆明，自有品牌，9月10日到货，茶样，9月3日看样\n请尽快确认'
  let s = applyIntent(start(), parseLocal(raw, book, now, question(start())), book, now, raw)
  const contact = { ...s.contact, name: '坚', address: 'buyer@example.org' }
  assert.equal(inquirySchema.safeParse(contact.inquiry).success, true)
  assert.equal(contactSchema.safeParse(contact).success, true)
  const event = s.needs.timeline?.at(-1)
  assert.doesNotMatch(event?.value ?? '', /[\r\n]/)
  assert.doesNotMatch(event?.raw ?? '', /[\r\n]/)
  assert.equal(event?.unit, 'purpose、quantity、city、sample、sampleKind、reviewDate、brand')
  for (let i = 0; i < 60; i++) {
    s = applyIntent(s, { purpose: `第${i}批` }, book, now, `用途改为第${i}批`)
  }
  assert.equal(s.needs.timeline?.length, 50)
  assert.ok(s.needs.timeline?.every((row) => row.stage <= 20))
  assert.equal(s.needs.timeline?.at(-1)?.unit, 'purpose')
  assert.equal(inquirySchema.safeParse(s.contact.inquiry).success, true)
  assert.equal(contactSchema.safeParse({ ...s.contact, name: '坚', address: 'buyer@example.org' }).success, true)
})

test('落款方向可单独切换、连续修改或与标题组合，不误改文字和其他包装面', () => {
  const s = start()
  const p = parseLocal('盒面落款改成横排', book)
  assert.deepEqual(p, { surface: 'box', layout: { signHorizontal: true } })
  assert.deepEqual(mergeDesign(p, { sign: '横排', layout: { horizontal: true } }), p)
  const a = applyIntent(s, p, book)
  assert.equal(a.view, 'box')
  assert.deepEqual(a.draft.cake.inner, s.draft.cake.inner)
  assert.deepEqual(a.draft.cake.box, orientSign('box', s.draft.cake.box, true))
  assert.equal(a.draft.cake.box.layout?.horizontal, undefined)
  assert.match(designFeedback(a.draft, p), /盒面.*落款横排/)
  const b = say(a, '盒面标题横排，落款改回竖排')
  assert.equal(b.draft.cake.box.layout?.horizontal, true)
  assert.equal(b.draft.cake.box.layout?.signHorizontal, false)
  const c = say(b, '盒面落款改为春茶，换黑体，横排，右移5%，缩小到80%')
  const art = c.draft.cake.box
  assert.equal(art.sign, '春茶')
  assert.equal(art.signFont, 2)
  assert.equal(art.layout?.horizontal, true)
  assert.equal(art.layout?.signHorizontal, true)
  assert.deepEqual(art.layout?.sign, { x: 0.55, y: 0.59, scale: 0.8 })
  assert.deepEqual(say(c, '盒面落款竖排').draft.cake.box.layout?.sign, art.layout?.sign)
  assert.equal(say(c, '盒面重置排版').draft.cake.box.layout, undefined)
  assert.deepEqual(parseLocal('换回竖排', book, now, '', 'sign'), { layout: { signHorizontal: false } })
  assert.deepEqual(parseLocal('标题和落款都改成横排', book), {
    layout: { horizontal: true, signHorizontal: true },
  })
  assert.deepEqual(parseLocal('标题竖排，落款横着写', book), {
    layout: { horizontal: false, signHorizontal: true },
  })
  assert.deepEqual(parseLocal('落款改成“横排”', book), { sign: '横排' })
  assert.equal(quote(active(c.draft), book).total, quote(active(s.draft), book).total)
})

test('横排落款的边框容纳八字和印章，默认不压标题，拖到边缘也在安全区内', () => {
  const art = { ...initial(book).cake.inner, sign: '春日茶会特别纪念' }
  for (const surface of ['cake', 'loose', 'box', 'pair'] as const) {
    const { w, h } = size(surface)
    const horizontal = orientSign(surface, art, true)
    assert.equal(hasOverlap(surface, horizontal), false)
    assert.equal(hasOverlap(surface, orientTitle(surface, horizontal, true)), false)
    const sign = { x: 1, y: 1, scale: 1.6 }
    const edge = placement(surface, { ...horizontal, layout: { ...horizontal.layout, sign } }, 'sign')
    assert.ok(edge.width > edge.height && edge.width >= (8 * 40 + 48) * edge.scale)
    assert.ok(edge.x + edge.width / 2 <= w - 65)
    assert.ok(edge.y + edge.height / 2 <= h - (surface === 'loose' ? 375 : 70))
    if (surface === 'cake')
      assert.ok(Math.hypot(edge.x - 600 + edge.width / 2, edge.y - 600 + edge.height / 2) <= 513)
  }
})

test('落款字体与标题互相独立，支持分别指定、连续调整和引用字体名称作为原文', () => {
  const s = start()
  const p = parseLocal('盒面落款字体改成黑体', book)
  assert.deepEqual(p, { surface: 'box', signFont: '简约黑体' })
  assert.deepEqual(mergeDesign(p, { sign: '黑体', font: '简约黑体' }), p)
  const a = applyIntent(s, p, book)
  assert.equal(a.view, 'box')
  assert.deepEqual(a.draft.cake.box, { ...s.draft.cake.box, signFont: 2 })
  assert.deepEqual(a.draft.cake.inner, s.draft.cake.inner)
  assert.match(designFeedback(a.draft, p), /盒面.*落款字体为简约黑体/)
  const b = say(a, '棉纸标题用宋体，落款改为春茶，用楷体，缩小到80%')
  assert.equal(b.draft.cake.inner.font, 1)
  assert.equal(b.draft.cake.inner.signFont, 0)
  assert.equal(b.draft.cake.inner.sign, '春茶')
  assert.equal(b.draft.cake.inner.layout?.sign?.scale, 0.8)
  assert.equal(say(b, '棉纸标题改成黑体').draft.cake.inner.signFont, 0)
  assert.deepEqual(parseLocal('再改成宋体', book, now, '', 'sign'), { signFont: '经典宋体' })
  assert.deepEqual(parseLocal('盒面标题和落款都改成楷体', book), {
    surface: 'box',
    font: '毛笔楷书',
    signFont: '毛笔楷书',
  })
  assert.deepEqual(parseLocal('落款改成“黑体”', book), { sign: '黑体' })
  assert.equal(quote(active(b.draft), book).total, quote(active(s.draft), book).total)
})

test('复合指令只改盒面，沿用手动横排落款位置，支持连续调整和重置', () => {
  const s = start()
  const copy = structuredClone(s)
  const a = say(s, '盒面标题换成山海，用楷体，放大一点，往上移，改成横排')
  const box = a.draft.cake.box
  assert.equal(a.view, 'box')
  assert.deepEqual(a.draft.cake.inner, s.draft.cake.inner)
  assert.equal(box.title, '山海')
  assert.equal(box.font, 0)
  assert.equal(box.layout?.horizontal, true)
  assert.deepEqual(box.layout?.title, { x: 0.5, y: 0.39, scale: 1.1 })
  assert.deepEqual(box.layout?.sign, orientTitle('box', s.draft.cake.box, true).layout?.sign)
  assert.equal(say(a, '盒面改回竖排').draft.cake.box.layout?.sign, undefined)
  const b = say(a, '盒面标题字号放大到120%，水平位置40%，垂直位置60%，落款右移5%，缩小到70%')
  assert.deepEqual(b.draft.cake.box.layout?.title, { x: 0.4, y: 0.6, scale: 1.2 })
  assert.equal(b.draft.cake.box.layout?.sign?.scale, 0.7)
  const c = say(b, '盒面标题竖排')
  assert.deepEqual(c.draft.cake.box.layout?.sign, b.draft.cake.box.layout?.sign)
  assert.deepEqual(say(c, '盒面重置排版').draft.cake.box, {
    ...s.draft.cake.box,
    title: '山海',
    layout: undefined,
  })
  assert.equal(quote(active(c.draft), book).total, quote(active(s.draft), book).total)
  assert.deepEqual(s, copy)
})

test('独立袋 Logo 从实际位置移动，保留图片，安全区和重叠反馈与编辑器一致', () => {
  const s = say(start(), '换成散茶')
  assert.throws(() => say(s, '内袋Logo放大'), /上传 Logo/)
  const art = s.draft.loose.inner
  art.logo = art.background = { w: 1, h: 1, pixels: 'AAAAAA==' }
  const a = say(s, '内袋Logo向右移动10%，放大20%')
  assert.deepEqual(a.draft.loose.inner.layout?.logo, { x: 0.6, y: 0.174, scale: 1.2 })
  const b = say(a, '内袋标题放到中间，落款居中')
  assert.match(designFeedback(b.draft, parseLocal('内袋落款居中', book)), /重叠/)
  const c = say(b, '内袋重置排版')
  assert.equal(c.draft.loose.inner.logo, art.logo)
  assert.equal(c.draft.loose.inner.background, art.background)
  assert.equal(c.draft.loose.inner.layout, undefined)
  const edge = say(start(), '棉纸标题移到右上角，大小160%')
  const pos = placement('cake', edge.draft.cake.inner, 'title')
  assert.ok(Math.hypot(pos.x - 600 + pos.width / 2, 600 - pos.y + pos.height / 2) <= 513)
  assert.deepEqual(parseLocal('再往下移一点', book, now, '', 'logo'), { layout: { logo: { dy: 5 } } })
})

test('双饼独立设计可以分别修改，未启用时不擅自增加制版费', () => {
  const s = say(start(), '双饼礼盒')
  assert.throws(() => say(s, '第二饼标题横排'), /独立设计/)
  s.draft.cake.independent = true
  s.draft.cake.secondArt = { ...s.draft.cake.inner }
  const a = say(s, '第二饼标题改成清风，字体换成黑体，横排')
  assert.equal(a.draft.cake.secondArt?.title, '清风')
  assert.equal(a.draft.cake.secondArt?.font, 2)
  assert.equal(a.focusSecond, true)
  assert.deepEqual(a.draft.cake.inner, s.draft.cake.inner)
  const b = say(a, '第一饼标题上移')
  assert.deepEqual(b.draft.cake.secondArt, a.draft.cake.secondArt)
  assert.deepEqual(b.draft.cake.box, s.draft.cake.box)
  assert.equal(b.draft.quantity, s.draft.quantity)
  const cover = say(b, '盒面标题改成横排')
  assert.deepEqual(
    cover.draft.cake.box.layout?.sign,
    orientTitle('pair', s.draft.cake.box, true).layout?.sign,
  )
})

test('模型省略部分排版时保留明确指令，越界值和未知字段不生效', () => {
  const p = mergeDesign(parseLocal('盒面标题改成宋体，向左移', book), {
    title: '宋体',
    layout: { horizontal: true },
  })
  assert.deepEqual(p, { font: '经典宋体', layout: { title: { dx: -5 }, horizontal: true }, surface: 'box' })
  const s = start()
  assert.throws(() => say(s, '标题改成山海，放大到200%'), /50%/)
  assert.throws(() => say(s, '落款水平位置120%'), /100%/)
  for (const layout of [
    {},
    { sign: {} },
    { title: { x: -5 } },
    { logo: { pixels: 'abc' } },
    { title: { scale: 49 } },
  ])
    assert.equal(intentSchema.safeParse({ layout }).success, false)
  assert.deepEqual(s, start())
})
test('企业需求分轮补齐，不覆盖手写备注，不重复旧预算', () => {
  let s = say(start(), '过年送礼，三百盒，总预算三万元，每盒不能超过 80 元')
  assert.equal(s.draft.quantity, 300)
  assert.equal(s.needs.total, 30000)
  assert.equal(s.needs.unit, 80)
  assert.equal(budget(s.needs, 300), 2400000)
  assert.match(question(s), /每盒规格/)
  s = say(s, '单饼礼盒')
  assert.match(question(s), /贴牌/)
  s = say(s, '是的')
  assert.match(question(s), /开发新茶款/)
  s = say(s, '沿用现有茶款，只换外盒')
  assert.match(question(s), /打样/)
  s = say(s, '不用')
  s = say(s, '下个月 15 号送到上海，预算改成20000元')
  assert.equal(s.contact.date, '2027-01-15')
  assert.equal(s.contact.note, '分两批；送礼 · 自有品牌 · 送至上海 · 无需打样')
  assert.equal(budget(s.needs, 300), 2000000)
  assert.match(question(s), /已整理/)
  assert.equal(say(s, '取消预算').needs.unit, undefined)
})
test('按追问区分裸数字，单价与采购数量互不干扰', () => {
  let s = say(start(), '员工福利')
  s = say(s, '100')
  s = say(s, '8000')
  assert.equal(s.draft.quantity, 100)
  assert.equal(s.needs.total, 8000)
  assert.deepEqual(parseLocal('一盒80元，100盒', book), { unit: 80, quantity: 100 })
  assert.deepEqual(parseLocal('每盒80元以内，推荐三套方案', book), { unit: 80, recommend: true })
  assert.equal(parseLocal('选第二个', book).option, 2)
  assert.deepEqual(parseLocal('300盒，每盒12袋，每袋5克', book), {
    quantity: 300,
    perBox: 12,
    grams: 5,
    form: 'loose',
    boxed: true,
  })
})
test('局部设计、开盒、切换茶型和费用随主动指令更新', () => {
  const s = say(start(), '易武2022年熟茶，双饼礼盒，100套')
  const a = say(s, '礼盒改成朱砂红，标题烫金')
  assert.equal(a.draft.cake.box.title, s.draft.cake.box.title)
  assert.equal(a.draft.cake.inner.color, 0)
  assert.equal(a.draft.cake.box.color, 2)
  assert.equal(a.view, 'box')
  assert.equal(quote(active(a.draft), book).total - quote(active(s.draft), book).total, 20000)
  const b = say(a, '换成散茶，每盒12包，每包6克，布纹纸，盒面标题改为山海')
  assert.deepEqual(active(b.draft).sachet, { grams: 6, perBox: 12 })
  assert.equal(active(b.draft).gift?.title, '山海')
  assert.equal(active(b.draft).gift?.material, 1)
  assert.equal(say(b, '打开礼盒').view, 'open')
  const c = say(b, '不要礼盒')
  assert.equal(active(c.draft).gift, null)
  assert.equal(active(c.draft).sachet?.perBox, 1)
  assert.equal(say(c, '换回饼茶').draft.cake.box.color, 2)
})
test('推荐仅使用在售批次，服从预算与明确指定的茶品和包装条件', () => {
  const s = say(start(), '100盒，勐海熟茶，小袋每盒10包，每包5克，盒面烫金，每盒90元，总预算8000元')
  const b = { ...book, lots: book.lots.map((l) => ({ ...l, enabled: l.id !== 'LOT-12R' })) }
  const { options } = recommend(s, b)
  assert.equal(options.length, 3)
  for (const o of options) {
    const config = configSchema.parse(active(o.draft))
    const priced = quote(config, b)
    assert.equal(priced.total, o.total)
    assert.ok(o.total <= 800000)
    assert.equal(priced.lot.origin, '勐海')
    assert.equal(priced.lot.process, '熟茶')
    assert.notEqual(priced.lot.id, 'LOT-12R')
    assert.equal(config.quantity, 100)
    assert.equal(config.gift?.foil, true)
    assert.deepEqual(config.sachet, { grams: 5, perBox: 10 })
  }
  const low = say(s, '预算只有100元')
  assert.equal(recommend(low, book).options.length, 0)
  assert.ok(recommend(low, book).minimum! > 10000)
})
test('拒绝越界、无货及无效日期，模型不能指定价格或提交订单', () => {
  const s = start(),
    copy = structuredClone(s)
  for (const msg of [
    '501盒',
    '每盒31包',
    '每袋9克',
    '2016年易武熟茶',
    '标题改成一二三四五六七',
    '2027年2月30日送到上海',
    '2025-01-01送到昆明',
    '随意闲聊',
  ]) {
    assert.throws(() => say(s, msg), msg)
  }
  assert.equal(intentSchema.safeParse({ confirmed: true, price: 0 }).success, false)
  assert.deepEqual(s, copy)
})
