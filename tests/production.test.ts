import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { initial, active, quote, configSchema, defaultCatalog, catalogSchema } from '../lib/catalog.ts'
import { place, openStore } from '../server/orders.ts'
import { review, detail, record } from '../server/followup.ts'
import { message, renderProofs } from '../server/proofs.ts'

test('面纸升级按盒，模板名唯一，单品不允许传入盒面材质', () => {
  const d = initial()
  d.cake.pair = true
  d.cake.box.material = 2
  const c = active(d)
  assert.equal(quote(c).total, 590000)
  assert.equal(quote(c).lines.find((l) => l.name === '珠光纸升级')?.count, 20)
  assert(!configSchema.safeParse({ ...c, inner: { ...c.inner, material: 1 } }).success)
  assert(!configSchema.safeParse({ ...c, gift: { ...c.gift, material: 3 } }).success)
  assert(
    !catalogSchema.safeParse({
      ...defaultCatalog,
      templates: [defaultCatalog.templates[0], defaultCatalog.templates[0]],
    }).success,
  )
  d.cake.boxed = false
  assert(!quote(active(d)).lines.some((l) => l.name.includes('升级')))
})

test('服务端校样同时保留自定义背景与标志', async () => {
  const c = active(initial())
  c.inner.background = { w: 1, h: 1, pixels: 'AAD//w==' }
  c.inner.logo = { w: 1, h: 1, pixels: '/wAA/w==' }
  const img = await loadImage(renderProofs(c, defaultCatalog.lots[0]).inner)
  const ctx = createCanvas(1200, 1200).getContext('2d')
  ctx.drawImage(img, 0, 0)
  assert(ctx.getImageData(600, 180, 1, 1).data[0] > 200)
  const bg = ctx.getImageData(400, 500, 1, 1).data
  assert(bg[2] > 175 && bg[0] < 105)
})

test('打样审批保留版本，退回需原因，拒绝旧版本及重复编号，内部说明不进邮件', () => {
  const dir = mkdtempSync(join(tmpdir(), 'assamica-approval-')),
    db = openStore(dir)
  try {
    const config = active(initial())
    const id = String(
      place(db, {
        config,
        contact: { name: '示例', address: 'qa@example.org', note: '', date: '' },
        expectedFen: quote(config).total,
        key: crypto.randomUUID(),
        edition: defaultCatalog.edition,
        confirmed: true,
      }).id,
    )
    const before = message(db, id)
    const submit = { id, seq: 0, sample: 'QA-1', decision: '待审批', reason: '' }
    assert.equal(review(db, { ...submit, decision: '已通过' }).code, 409)
    assert.equal(review(db, submit).code, 200)
    assert.equal(review(db, submit).code, 409)
    const back = { ...submit, seq: 1, decision: '需修改' }
    assert.equal(review(db, back).code, 422)
    assert.equal(review(db, { ...back, reason: '内部说明' }).code, 200)
    assert.equal(review(db, { ...submit, seq: 2 }).code, 409)
    const next = { ...submit, seq: 2, sample: 'QA-2' }
    assert.equal(review(db, next).code, 200)
    assert.equal(review(db, { ...next, seq: 3, decision: '已通过' }).code, 200)
    assert.equal(review(db, { ...submit, seq: 4, sample: 'QA-3' }).code, 409)
    assert.equal(record(db, { id, revision: 0, state: '跟进中', memo: '独立跟进' }).code, 200)
    const order = detail(db, id)!
    assert.equal(order.approval, '已通过')
    assert.equal(order.reviews.length, 4)
    assert.equal(order.reviews[2].reason, '内部说明')
    assert.deepEqual(message(db, id), before)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
