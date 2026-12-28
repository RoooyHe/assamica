import { test } from 'node:test'
import assert from 'node:assert/strict'
import { active, configSchema, enterpriseSheet, initial, quote } from '../lib/catalog.ts'

test('贺卡设计随方案保存并进入询价快照', () => {
  const draft = initial()
  draft.card = {
    theme: 3,
    quantity: 2,
    front: '山海同饮',
    back: '愿我们常有一张桌子，也常有一盏热茶。\n下次见。',
    sign: '云岭会展',
  }
  const config = active(draft)
  assert.equal(config.card?.quantity, 2)
  assert.equal(config.card?.theme, 3)
  assert.equal(configSchema.safeParse(config).success, true)

  const contact = { name: '演示企业', address: 'demo@example.invalid', date: '', note: '' }
  const sheet = enterpriseSheet(config, contact, quote(config))
  const row = sheet[0].rows.find(([name]) => name === '随盒贺卡')
  assert.match(row?.[1] || '', /2 张\/盒/)
  assert.match(row?.[1] || '', /山海同饮/)
})

test('取消礼盒时不把贺卡带入采购规格', () => {
  const draft = initial()
  draft.card.quantity = 2
  draft.cake.boxed = false
  assert.equal(active(draft).card?.quantity, 0)
})
