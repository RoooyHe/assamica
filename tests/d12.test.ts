import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { applyIntent, freshInquiry, question, type Selection } from '../lib/advisor.ts'
import { mergeDesign, parseLocal } from '../lib/advisorIntent.ts'
import { defaultCatalog as book, active, letter, quote, purchaseSchema } from '../lib/catalog.ts'
import { inquiryIssue, specQuestion, timingIssue } from '../lib/inquiry.ts'
import { deliverySchema, compact } from '../lib/supply.ts'
import { openStore, place } from '../server/orders.ts'
import { detail } from '../server/followup.ts'
import { progress } from '../server/customer.ts'
import { purchaseEmail } from '../server/purchaseEmail.ts'
import { message } from '../server/proofs.ts'

const now = '2026-06-01'
const opener = '这款普洱茶能做500盒自有品牌伴手礼吗？希望9月10日到昆明。'
const answer = '沿用现有茶款，只换外盒，每盒10袋、每袋5克，需要先看包装样。'
function say(s: Selection, text: string) {
  return applyIntent(s, parseLocal(text, book, now, question(s)), book, now)
}
function conversation(...messages: string[]) {
  return messages.reduce(say, freshInquiry(book))
}
function request(s: Selection) {
  const config = active(s.draft)
  return { config, contact: { ...s.contact, name: '测试', address: 'buyer@example.org' },
    confirmed: true, key: randomUUID(), expectedFen: quote(config).total, edition: book.edition }
}

test('D12 官方案例 · 500 盒现款只换外盒，识别包装样，核算 5000 袋 25 公斤', () => {
  const first = conversation(opener)
  assert.match(question(first), /现有茶款.*开发新茶款/)
  assert.doesNotMatch(question(first), /预算|贴牌|城市|用途|多少/)
  assert.equal(first.contact.date, '2026-09-10')
  assert.equal(first.needs.city, '昆明')
  assert.equal(first.needs.brand, '自有品牌')
  assert.equal(first.needs.purpose, '伴手礼')
  assert.equal(purchaseSchema.safeParse(request(first)).success, false)
  const s = say(first, answer)
  assert.match(question(s), /已整理/)
  assert.equal(s.contact.sample, true)
  const { config, contact } = request(s)
  assert.equal(inquiryIssue(config, contact), '')
  const text = letter(config, contact)
  const html = purchaseEmail('D12', { request: { config, contact }, estimate: quote(config) }, 2)
  for (const item of ['现款换包装', '只换外盒', '500 盒', '5000 包', '25000 g', '2026-09-10',
    '自有品牌', '昆明', '包装样', '待确认', '标识文件', '打样周期', '起订量', '排期']) {
    assert.ok(text.includes(item), item)
    assert.ok(html.includes(item), item)
  }
  assert.match(text, /25 公斤/)
})
test('D12 改单 · 更改每盒袋数不会覆盖采购数量、看样日或到货要求', () => {
  const before = conversation(opener, answer, '9月3日看样')
  for (const text of ['把每盒10袋改为8袋，其他条件不变。', '每盒改成8袋', '每盒八袋', '每盒从10袋调整为8袋']) {
    const s = say(before, text)
    const { config, contact } = request(s)
    assert.deepEqual(s.needs, { ...before.needs, perBox: 8 })
    assert.equal(contact.date, '2026-09-10')
    assert.equal(contact.inquiry?.reviewDate, '2026-09-03')
    assert.equal(contact.inquiry?.sampleKind, '包装样')
    assert.equal(config.quantity, 500)
    assert.equal(quote(config).units, 4000)
    assert.match(letter(config, contact), /4000 包 · 净重 20000 g（20 公斤）/)
  }
  assert.equal(before.draft.loose.sachet?.perBox, 10)
})
test('D12 新询价 · 仅报盒数和到货日，不能沿用上单数量、茶料、预算、客户资料或样品', () => {
  const old = conversation(opener, answer, '每盒8袋，预算3万，9月3日看样')
  old.contact.name = '上一单'
  old.contact.address = 'other@example.com'
  const next = say(old, '另一单只要500盒，9月20日到昆明')
  assert.deepEqual(next.contact.inquiry, { quantity: 500, city: '昆明' })
  assert.equal(next.contact.date, '2026-09-20')
  assert.equal(next.contact.name + next.contact.address, '')
  assert.equal(next.needs.total, undefined)
  assert.equal(next.contact.sample, undefined)
  assert.match(question(next), /每盒/)
  assert.throws(() => letter(active(next.draft), next.contact), /每盒/)
  assert.equal(purchaseSchema.safeParse(request(next)).success, false)
  assert.equal(say(old, '新建询价').contact.note, '')
  assert.match(question(conversation('五百盒')), /每盒/)
  const grams = say(next, '每袋5克')
  const shorthand = say(next, '8袋，每袋5克')
  assert.equal(shorthand.needs.perBox, 8)
  assert.equal(shorthand.needs.quantity, 500)
  assert.equal(question(grams), '每盒几袋？')
  const done = say(grams, '8袋')
  assert.equal(done.needs.quantity, 500)
  assert.equal(done.contact.date, '2026-09-20')
  assert.equal(specQuestion(active(done.draft), done.contact.inquiry), '')
  const missing = say(next, '每盒10袋')
  assert.match(question(missing), /每袋几克/)
  assert.match(specQuestion(active(missing.draft), missing.contact.inquiry), /每袋几克/)
  assert.equal(say(missing, '6').needs.grams, 6)
  assert.equal(say(next, '8').needs.perBox, 8)
})
test('D12 看样不早于到货 · 同日或更晚都冲突，日期顺序无关，保留两个值，纠正或取消打样后解除冲突', () => {
  for (const turns of [
    ['约定9月12日看样'],
    ['9月12日看样，9月10日到昆明'],
    ['期望9月10日到货，约定看样日9月12日'],
    ['约定9月10日看样'],
    ['9月10日看样，9月10日到昆明'],
    ['期望9月10日到货，约定看样日9月10日'],
  ]) {
    const s = conversation(opener, answer, ...turns)
    assert.equal(s.contact.date, '2026-09-10')
    assert.ok(['2026-09-10', '2026-09-12'].includes(s.contact.inquiry?.reviewDate ?? ''))
    assert.match(question(s), /看样日必须早于期望到货日/)
    assert.match(timingIssue(s.contact), /看样日必须早于期望到货日/)
    assert.equal(purchaseSchema.safeParse(request(s)).success, false)
    assert.equal(deliverySchema.safeParse({ config: compact(active(s.draft)), date: s.contact.date,
      sample: true, reviewDate: s.needs.reviewDate, edition: book.edition }).success, false)
    assert.equal(timingIssue(say(s, '看样日改为9月5日').contact), '')
    const later = say(s, '9月15日到货')
    assert.equal(later.needs.reviewDate, s.contact.inquiry?.reviewDate)
    assert.equal(purchaseSchema.safeParse(request(later)).success, true)
    const cancelled = say(s, '不用打样')
    assert.equal(cancelled.needs.sampleKind, undefined)
    assert.equal(cancelled.needs.reviewDate, undefined)
    assert.equal(cancelled.contact.date, '2026-09-10')
    assert.equal(cancelled.contact.sample, false)
    assert.throws(() => say(s, '2月30日看样'))
  }
})
test('D12 模型误把袋数当总量、看样日当到货日时，保留明确指令', () => {
  assert.deepEqual(mergeDesign({ quantity: 500 }, { form: 'loose', grams: 5, perBox: 10 }), { quantity: 500 })
  const adjusted = mergeDesign(parseLocal('每盒10袋改为8袋', book), { perBox: 10, quantity: 8 })
  assert.equal(adjusted.perBox, 8)
  assert.equal(adjusted.quantity, undefined)
  const review = mergeDesign(parseLocal('9月3日看样', book, now), { date: '2026-09-03' })
  assert.equal(review.date, undefined)
  assert.equal(review.reviewDate, '2026-09-03')
  assert.equal(mergeDesign({}, { newInquiry: true }).newInquiry, undefined)
})
test('D12 两种代工询价落库 · 厂家可见打样要求，研发单不能锁定示例批次，缺规格或日期冲突不建单', () => {
  const dir = mkdtempSync(join(tmpdir(), 'assamica-d12-'))
  const db = openStore(dir)
  try {
    const s = conversation(opener, answer, '9月3日看样', '每盒改成8袋')
    const bad = place(db, request(say(s, '9月12日看样')))
    assert.equal(bad.code, 422)
    assert.match(bad.error!, /看样日/)
    assert.equal(place(db, request(conversation('500盒'))).code, 422)
    assert.equal(db.prepare('SELECT count(*) AS n FROM orders').get()?.n, 0)
    const order = place(db, request(s))
    assert.equal(order.code, 201)
    const admin = detail(db, String(order.id))!
    const attachments = message(db, String(order.id)).attachments
    assert.equal(attachments.length, 1)
    assert.ok(attachments[0].filename.endsWith('-box.jpg'))
    assert.match(admin.body, /只换外盒/)
    assert.match(admin.body, /20 公斤/)
    assert.equal(progress(db, String(order.id))?.reviewDate, '2026-09-03')
    const dev = conversation(opener, '开发新茶款，每盒10袋，每袋5克，先寄茶样')
    assert.match(question(dev), /研发要求/)
    assert.equal(place(db, request(dev)).code, 422)
    const ready = say(dev, '花香、低涩、回甘明显')
    assert.equal(ready.needs.flavor, '花香、低涩、回甘明显')
    assert.equal(ready.needs.sampleKind, '茶样')
    const inquiry = place(db, request(ready))
    assert.equal(inquiry.code, 201)
    const record = detail(db, String(inquiry.id))!
    assert.equal(record.inquiryMode, '开发新茶款')
    assert.match(record.body, /花香、低涩、回甘明显/)
    assert.doesNotMatch(record.body, /¥|预计可按期/)
    assert.equal(record.booking?.eta, null)
    assert.match(record.booking!.issues.join(), /研发/)
    assert.equal(record.total, 0)
    const change = say(ready, '沿用现有茶款，只换外盒，先看成品样')
    assert.equal(change.needs.flavor, undefined)
    assert.equal(change.needs.sampleKind, '成品样')
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('D12 需求变更 · “开发新口味”保留数量与包装规格并提示重新核价', () => {
  const before = conversation(opener, answer)
  const raw = '开发新口味，数量和包装规格不变'
  const s = applyIntent(before, parseLocal(raw, book, now, question(before)), book, now, raw)
  assert.equal(s.needs.mode, '开发新茶款')
  assert.equal(s.needs.quantity, 500)
  assert.equal(s.needs.perBox, 10)
  assert.equal(s.needs.grams, 5)
  assert.match(question(s), /研发要求/)
  const change = s.needs.timeline?.at(-1)
  assert.equal(change?.value, '开发新口味，数量和包装规格不变')
  assert.ok(change?.invalidates?.includes('报价'))
  assert.ok(change?.invalidates?.includes('起订量与排期'))
})
