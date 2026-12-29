import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { active, initial, quote, defaultCatalog, enterpriseSheet, type Contact, type Catalog } from '../lib/catalog.ts'
import { guide, occasions } from '../lib/guide.ts'
import { product, profileSchema } from '../lib/product.ts'
import { inquiryDocument } from '../lib/inquiryDocument.ts'
import { emptyPlan, planIssue, tasks } from '../lib/tracking.ts'
import { today } from '../lib/advisorIntent.ts'
import { openStore, place } from '../server/orders.ts'
import { current, publish } from '../server/catalog.ts'
import { detail, summaries, record, review } from '../server/followup.ts'
import { progress } from '../server/customer.ts'
import { message } from '../server/proofs.ts'
import { d12Selection, d12Timeline } from '../lib/d12.ts'

const profile = { name: '测试茶款', specs: '357 g / 饼', description: '测试说明 <可试饮>',
  source: '测试供应商资料 & 批次表 01', url: 'https://example.org/tea/01', verified: true }
function store(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'assamica-business-'))
  const db = openStore(dir)
  t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }) })
  return db
}
function input(book: Catalog, perBox = 10, quantity = 500) {
  const d = initial(book)
  d.quantity = quantity
  d.form = 'loose'
  d.loose.sachet = { perBox, grams: 5 }
  const config = active(d)
  const contact: Contact = {
    name: '测试采购人', address: 'buyer@example.com', note: '私密采购备注', date: '2099-09-10', sample: true,
    inquiry: { mode: '现款换包装', scope: '只换外盒', purpose: '伴手礼', brand: '自有品牌',
      city: '昆明', quantity, form: 'loose', perBox, grams: 5, sampleKind: '包装样' },
  }
  return { config, contact, confirmed: true, key: randomUUID(), expectedFen: quote(config, book).total, edition: book.edition }
}

test('D12 产品资料 · 示例与厂家资料分开，校验出处、链接、状态与完整性', (t) => {
  const db = store(t)
  const book = current(db)
  assert.equal(product(book.lots[0]).status, '示例批次')
  assert.match(product(book.lots[0]).source, /未提供/)
  for (const patch of [{ source: '  ' }, { name: '' }, { specs: '' }, { description: '' },
    { url: 'javascript:alert(1)' }, { url: 'https://user:pass@example.org/' }, { verified: 'yes' }]) {
    assert.equal(profileSchema.safeParse({ ...profile, ...patch }).success, false)
    book.lots[0].profile = { ...profile, ...patch } as typeof profile
    assert.equal(publish(db, book).code, 422)
  }
  book.lots[0].profile = { ...profile, verified: false }
  assert.equal(publish(db, book).code, 200)
  assert.equal(product(current(db).lots[0]).status, '待厂家核实')
  const next = current(db)
  next.lots[0].profile = { ...profile, verified: true, capabilities: ['外盒改版', '包装样'] }
  assert.equal(publish(db, next).code, 200)
  assert.match(JSON.stringify(product(current(db).lots[0]).capabilities), /外盒改版/)
})

test('D12 企业询价单 · 500 盒与改单可复算，购销分栏，导购和双批次均有资料出处', () => {
  for (const n of [8, 10]) {
    const { config, contact } = input(defaultCatalog, n)
    const sheet = enterpriseSheet(config, contact, quote(config))
    const buyer = JSON.stringify(sheet[0])
    assert.match(buyer, new RegExp('500 盒 × ' + n + ' 袋/盒 × 5 克/袋'))
    assert.ok(buyer.includes('共 ' + n * 500 + ' 袋 · ' + n * 2.5 + ' 公斤'))
    assert.match(buyer, /包装样.*2099-09-10/)
    assert.match(buyer, /品牌标识文件.*待提供/)
    assert.doesNotMatch(buyer, /厂家交期/)
    assert.match(JSON.stringify(sheet[1]), /厂家交期.*待确认.*标识文件.*打样周期.*起订量.*排期/)
    assert.doesNotMatch(JSON.stringify(sheet), /buyer@|测试采购人|私密采购备注/)
  }
  {
    const { config, contact } = input(defaultCatalog)
    contact.inquiry!.labelStatus = '已确认可印刷'
    const sheet = enterpriseSheet(config, contact, quote(config))
    assert.match(JSON.stringify(sheet[0]), /品牌标识文件.*已确认可印刷/)
    assert.doesNotMatch(JSON.stringify(sheet[1]), /采购商下一步/)
  }
  const s = guide(defaultCatalog, { scene: occasions[1], process: '', quantity: 30, sample: true, total: 9000 })!
  assert.match(JSON.stringify(enterpriseSheet(s.config, s.selection.contact, quote(s.config))), /员工福利/)
  assert.doesNotMatch(JSON.stringify(s.selection.contact), /9000/)
  const d = initial()
  d.cake.pair = true
  d.cake.second = defaultCatalog.lots[1].id
  const c = active(d)
  const printed = inquiryDocument('D12', enterpriseSheet(c, { name: '', address: '', date: '', note: '' }, quote(c)))
  assert.ok(printed.includes(c.lot) && printed.includes(c.second!))
})

test('D12 历史询价 · 目录重新发布后保留原资料、版本和批次，下载与邮件转义文本', (t) => {
  const db = store(t)
  const book = current(db)
  book.lots[0].profile = profile
  assert.equal(publish(db, book).code, 200)
  const v2 = current(db)
  const order = place(db, input(v2))
  assert.equal(order.code, 201)
  const id = String(order.id)
  v2.lots[0].profile = { ...profile, source: '新版资料' }
  assert.equal(publish(db, v2).code, 200)
  const buyer = progress(db, id)!
  assert.deepEqual(buyer.sheet, detail(db, id)!.sheet)
  const doc = inquiryDocument(id, buyer.sheet!)
  for (const rendered of [doc, String(message(db, id).html)]) {
    assert.ok(rendered.includes(id))
    assert.match(rendered, /v2/)
    assert.match(rendered, /厂家已核实.*资料 &amp; 批次表 01/)
    assert.ok(rendered.includes(profile.url))
    assert.doesNotMatch(rendered, /新版资料|<可试饮>/)
  }
  assert.doesNotMatch(doc, /buyer@example|私密采购备注/)
})

test('D12 演示预设 · 时间线保留阶段、来源和 500 盒规格', () => {
  const selection = d12Selection(defaultCatalog)
  const config = active(selection.draft)
  const sheet = enterpriseSheet(config, selection.contact, quote(config))
  assert.equal(selection.needs.quantity, 500)
  assert.equal(selection.contact.inquiry?.timeline?.length, 8)
  assert.ok(d12Timeline.some((event) => event.stage === 3))
  assert.ok(selection.contact.inquiry?.timeline?.every((event) => event.stage < 3))
  assert.match(JSON.stringify(sheet), /阶段 2 · 供应方 · 排期/)
  assert.match(JSON.stringify(sheet), /标识文件待提供/)
})

test('D12 业务跟进 · 负责人、核实事项、逾期与今日提醒，版本冲突与关闭后移出待办', (t) => {
  const db = store(t)
  const id = String(place(db, input(current(db))).id)
  const order = detail(db, id)!
  assert.ok(tasks(order).includes('logo') && tasks(order).includes('sample'))
  assert.equal(summaries(db).reminders['未排跟进'], 1)
  const plan = { ...order.plan, owner: '阿明', action: '内部追单', nextDate: '2020-01-01', done: ['logo' as const] }
  const first = { id, revision: 0, state: '跟进中', memo: '内部约定', plan }
  assert.equal(record(db, first).code, 200)
  assert.equal(record(db, first).code, 409)
  assert.equal(summaries(db, '阿明', '逾期跟进').rows[0].id, id)
  assert.equal(summaries(db, '', '未排跟进').total, 0)
  assert.equal(summaries(db).reminders['逾期跟进'], 1)
  const next = { ...plan, nextDate: today(), reviewDate: '2099-08-25', supply: '可供货', promised: '2099-09-08' }
  assert.equal(record(db, { ...first, plan: next, memo: '', revision: 1 }).code, 200)
  assert.equal(summaries(db, '', '今日跟进').total, 1)
  assert.equal(summaries(db).reminders['今日跟进'], 1)
  assert.equal(record(db, { id, revision: 2, state: '跟进中', memo: '另记一条' }).code, 200)
  const saved = detail(db, id)!
  assert.equal(saved.history[2].plan?.owner, '阿明')
  assert.deepEqual(saved.plan, next)
  assert.deepEqual(saved.history[1].plan?.done, ['logo'])
  assert.ok(saved.booking?.slots.every((slot) => slot.date >= '2099-08-25'))
  const buyer = progress(db, id)!
  assert.equal(buyer.supplyStatus, '可供货')
  assert.equal(buyer.promised, '2099-09-08')
  assert.equal(buyer.reviewDate, '2099-08-25')
  assert.doesNotMatch(JSON.stringify(buyer), /阿明|内部追单|内部约定|另记一条|nextDate|owner/)
  assert.match(JSON.stringify(buyer.sheet), /厂家交期.*待确认/)
  assert.equal(review(db, { id, seq: 0, sample: 'YP-01', decision: '待审批', reason: '看包装' }).code, 200)
  assert.equal(detail(db, id)?.approval, '待审批')
  assert.equal(record(db, { id, revision: 3, state: '已关闭', memo: '结束' }).code, 200)
  assert.equal(summaries(db).reminders['今日跟进'], 0)
  assert.equal(summaries(db, '', '今日跟进').total, 0)
  assert.equal(progress(db, id)?.promised, undefined)
})

test('D12 跟进边界 · 缺少责任人、错误日期、无效承诺及冲突不写入记录', (t) => {
  const db = store(t)
  const id = String(place(db, input(current(db))).id)
  for (const patch of [{ nextDate: today() }, { nextDate: today(), owner: '甲' },
    { reviewDate: '2099-09-11' }, { reviewDate: '2099-09-10' }, { reviewDate: '2099-02-30' },
    { promised: '2099-09-01' },
    { promised: '2099-09-01', reviewDate: '2099-09-02', supply: '可供货' },
    { promised: '2099-09-08', reviewDate: '2099-09-08', supply: '可供货' },
    { done: ['recipe'] }, { done: ['logo', 'logo'] }, { supply: '自动确认' }]) {
    assert.equal(record(db, { id, state: '跟进中', revision: 0, memo: '', plan: { ...emptyPlan(), ...patch } }).code, 422)
  }
  const brief = { arrival: '2099-09-10', sample: 1, sampleKind: '包装样', brand: '自有品牌', inquiryMode: '现款换包装' }
  assert.match(planIssue(brief, { ...emptyPlan(), reviewDate: '2099-09-10' }), /看样日必须早于期望到货日/)
  assert.match(planIssue(brief, { ...emptyPlan(), reviewDate: '2099-09-09', supply: '可供货', promised: '2099-09-09' }), /承诺到货日必须晚于约定看样日/)
  assert.equal(planIssue(brief, { ...emptyPlan(), reviewDate: '2099-09-09', supply: '可供货', promised: '2099-09-10' }), '')
  assert.equal(detail(db, id)?.revision, 0)
  assert.equal(detail(db, id)?.history.length, 0)
  const research = { ...detail(db, id)!, inquiryMode: '开发新茶款', sample: 0 }
  assert.ok(tasks(research).includes('recipe'))
  assert.ok(!tasks(research).includes('sample'))
  assert.match(planIssue(research, { ...emptyPlan(), supply: '可供货', promised: '2099-09-01' }), /研发/)
  assert.equal(record(db, { id, state: '跟进中', revision: 0, memo: '',
    plan: { ...emptyPlan(), reviewDate: '2099-09-09', supply: '可供货', promised: '2099-09-10' } }).code, 200)
})

test('旧单确认排期时即使未提交计划也要检查原始看样日，单独修正后可确认', (t) => {
  const db = store(t)
  const request = input(current(db), 10, 10)
  const id = String(place(db, request).id)
  // Simulate an order accepted before same-day sampling was disallowed.
  db.prepare("UPDATE orders SET snapshot=json_set(snapshot,'$.request.contact.inquiry.reviewDate',?) WHERE id=?")
    .run(request.contact.date, id)
  const confirm = { id, state: '已确认', revision: 0, memo: '' }
  assert.equal(record(db, confirm).code, 422)
  assert.equal(detail(db, id)!.locked, false)
  const plan = emptyPlan('2099-09-09')
  assert.equal(record(db, { ...confirm, state: '跟进中', plan }).code, 200)
  assert.equal(record(db, { ...confirm, revision: 1 }).code, 200)
  assert.equal(detail(db, id)!.locked, true)
})

test('已锁定的旧单可保留同日安排并更新跟进信息，不能修改看样日或新增同日承诺', (t) => {
  const db = store(t)
  const id = String(place(db, input(current(db), 10, 10)).id)
  const plan = { ...emptyPlan('2099-09-09'), supply: '可供货' as const }
  const confirm = { id, state: '已确认', memo: '' }
  assert.equal(record(db, { ...confirm, state: '跟进中', revision: 0, plan }).code, 200)
  assert.equal(record(db, { ...confirm, revision: 1 }).code, 200)
  // Restore the arrival date of a legacy locked order without changing its reservation.
  db.prepare("UPDATE orders SET snapshot=json_set(snapshot,'$.request.contact.date',?) WHERE id=?")
    .run(plan.reviewDate, id)
  const update = { ...confirm, revision: 2 }
  assert.equal(record(db, { ...update, plan: { ...plan, reviewDate: '2099-09-08' } }).code, 409)
  assert.equal(record(db, { ...update, plan: { ...plan, promised: plan.reviewDate } }).code, 422)
  assert.equal(record(db, { ...update, plan: { ...plan, owner: '阿明' } }).code, 200)
  const saved = detail(db, id)!
  assert.equal(saved.plan.owner, '阿明')
  assert.equal(saved.locked, true)
  const legacy = { ...plan, promised: plan.reviewDate }
  assert.equal(planIssue(saved, { ...legacy, action: '联系采购商' }, legacy), '')
})
