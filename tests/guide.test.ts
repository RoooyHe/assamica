import { test } from 'node:test'
import assert from 'node:assert/strict'
import { active, configSchema, defaultCatalog, quote } from '../lib/catalog.ts'
import { guide, enterprisePlans, occasions } from '../lib/guide.ts'
import { applyIntent } from '../lib/advisor.ts'

test('采购场景带入对应的 3D 结构、询价备注与顾问偏好，预估与实际选配一致', () => {
  const expected = [
    ['cake', true, undefined, 'all'],
    ['loose', true, 10, 'open'],
    ['loose', false, 1, 'inner'],
    ['cake', false, undefined, 'inner'],
    ['cake', true, undefined, 'all'],
    ['cake', true, undefined, 'all'],
  ]
  occasions.forEach((scene, i) => {
    const result = guide(defaultCatalog, {
      scene,
      process: '熟茶',
      quantity: 150,
      total: 50000,
      sample: true,
    })!
    const { selection, cost, lot } = result
    const c = active(selection.draft)
    assert.equal(configSchema.safeParse(c).success, true)
    assert.deepEqual([c.form, !!c.gift, c.sachet?.perBox, selection.view], expected[i])
    assert.equal(quote(c).total, cost)
    assert.equal(c.quantity, 150)
    assert.equal(lot.process, '熟茶')
    assert.equal(selection.needs.total, 50000)
    assert.ok(selection.contact.note.includes(scene.name))
    assert.match(selection.contact.note, /需打样/)
    assert.doesNotMatch(selection.contact.note, /预算/)
    const revised = applyIntent(selection, { quantity: 110 }, defaultCatalog)
    assert.equal(revised.draft.quantity, 110)
    assert.equal(revised.needs.purpose, scene.name)
    assert.equal(revised.contact.note, selection.contact.note)
  })
})

test('智能导购在预算内保留优先规格，超出预算说明差额，不减少份数', () => {
  const brief = { scene: occasions[1], quantity: 100, process: '', sample: false }
  const first = guide(defaultCatalog, brief)!
  assert.equal(first.config.sachet?.perBox, 10)
  const exact = guide(defaultCatalog, { ...brief, total: first.cost / 100 })!
  assert.equal(exact.cost, first.cost)
  const second = guide(defaultCatalog, { ...brief, total: (first.cost - 1) / 100 })!
  assert.equal(second.config.sachet?.perBox, 8)
  assert.equal(second.over, 0)
  const low = guide(defaultCatalog, { ...brief, total: 100 })!
  assert.equal(low.over, low.cost - 10000)
  assert.equal(low.config.quantity, 100)
  assert.equal(low.config.sachet?.perBox, 5)
  const gift = guide(defaultCatalog, { ...brief, scene: occasions[0], total: 100 })!
  assert.equal(gift.config.gift?.material, 0)
  assert.equal(gift.config.gift?.foil, true)
})

test('导购校验数量、预算与在售状态，不以其他工艺替换用户指定工艺', () => {
  const brief = { scene: occasions[0], quantity: 50, process: '生茶', sample: false }
  for (const quantity of [0, 9, 10.1, 501, NaN])
    assert.equal(guide(defaultCatalog, { ...brief, quantity }), null)
  for (const total of [0, -1, Infinity, NaN]) assert.equal(guide(defaultCatalog, { ...brief, total }), null)
  const book = {
    ...defaultCatalog,
    lots: defaultCatalog.lots.map((l) => ({ ...l, enabled: l.process === '熟茶' })),
  }
  assert.equal(guide(book, brief), null)
  assert.equal(guide(book, { ...brief, process: '' })?.lot.process, '熟茶')
})

test('企业专属方案生成三种可计价定位并保留同一采购需求', () => {
  const brief = { scene: occasions[0], quantity: 80, process: '熟茶', sample: true }
  const source = guide(defaultCatalog, brief)!
  const plans = enterprisePlans(defaultCatalog, brief, source)
  assert.equal(plans.length, 3)
  assert.deepEqual(plans.map((plan) => plan.label), ['成本优先', '品牌形象优先', '茶品体验优先'])
  assert.ok(plans.every((plan) => plan.cost > 0 && plan.selection.needs.purpose === '商务送礼'))
})
