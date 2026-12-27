import assert from 'node:assert/strict'
import { test } from 'node:test'
import { active, configSchema, defaultCatalog as book, initial, quote } from '../lib/catalog.ts'
import { applyIntent, budget, question, recommend, type Selection } from '../lib/advisor.ts'
import { intentSchema, parseLocal } from '../lib/advisorIntent.ts'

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
test('企业需求分轮补齐，不覆盖手写备注，不重复旧预算', () => {
  let s = say(start(), '过年送礼，三百盒，总预算三万元，每盒不能超过 80 元')
  assert.equal(s.draft.quantity, 300)
  assert.equal(s.needs.total, 30000)
  assert.equal(s.needs.unit, 80)
  assert.equal(budget(s.needs, 300), 2400000)
  assert.match(question(s), /贴牌/)
  s = say(s, '是的')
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
