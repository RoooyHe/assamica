import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { openStore, place } from '../server/orders.ts'
import { allowed, progress, putOriginal } from '../server/customer.ts'
import { dashboard, record, review } from '../server/followup.ts'
import { active, initial, quote, defaultCatalog } from '../lib/catalog.ts'

function input() {
  const config = active(initial())
  return {
    config,
    contact: { name: '采购人示例', address: 'private@example.org', note: '采购备注', date: '' },
    key: randomUUID(),
    expectedFen: quote(config).total,
    edition: defaultCatalog.edition,
    confirmed: true,
  }
}
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'assamica-portal-')),
    db = openStore(dir)
  return {
    db,
    close() {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}
test('查询码仅对单笔订单有效，重复提交可恢复，客户看不到内部信息', () => {
  const { db, close } = fixture()
  try {
    const request = input(),
      a = place(db, request),
      id = String(a.id)
    const b = place(db, input())
    assert(allowed(db, id, String(a.tracking)))
    assert(!allowed(db, id, String(b.tracking)))
    assert(!allowed(db, id, ''))
    assert.equal(place(db, request).tracking, a.tracking)
    record(db, { id, revision: 0, state: '跟进中', memo: '内部跟进' })
    review(db, { id, seq: 0, sample: 'YP-PRIVATE', decision: '待审批', reason: '内部说明' })
    const result = progress(db, id)!
    assert.equal(result.state, '跟进中')
    assert.equal(result.events.length, 3)
    assert(!/内部|PRIVATE|采购备注|采购人示例|private@|tracking/.test(JSON.stringify(result)))
  } finally {
    close()
  }
})
test('原稿按面保存，校验格式和版本，送审锁定、退回解锁', async () => {
  const { db, close } = fixture()
  try {
    const id = String(place(db, input()).id)
    const file = await sharp({ create: { width: 900, height: 720, channels: 3, background: '#228855' } })
      .png()
      .toBuffer()
    assert(await putOriginal(db, id, 'second', 0, file))
    assert(await putOriginal(db, id, 'inner', 0, file.subarray(0, 64)))
    assert.equal(await putOriginal(db, id, 'inner', 0, file), null)
    assert(await putOriginal(db, id, 'inner', 0, file))
    assert.equal(progress(db, id)!.originals[0].width, 900)
    assert.deepEqual(
      Buffer.from(db.prepare('SELECT content FROM originals WHERE id=?').get(id)!.content as Uint8Array),
      file,
    )
    const command = { id, seq: 0, sample: 'YP-1', decision: '待审批', reason: '' }
    assert.equal(review(db, command).code, 200)
    assert(await putOriginal(db, id, 'inner', 1, file))
    assert.equal(review(db, { ...command, seq: 1, decision: '需修改', reason: '请调整' }).code, 200)
    assert.equal(await putOriginal(db, id, 'inner', 1, file), null)
    assert.equal(progress(db, id)!.originals[0].version, 2)
    record(db, { id, revision: 0, state: '已关闭', memo: '' })
    assert(await putOriginal(db, id, 'box', 0, file))
  } finally {
    close()
  }
})
test('看板按北京时间自然日统计，隔离演示单和正式询价', () => {
  const { db, close } = fixture()
  try {
    const id = String(place(db, input()).id)
    const now = Date.parse('2026-07-02T16:01:00Z')
    db.prepare('UPDATE orders SET created=? WHERE id=?').run(now - 120000, id)
    db.prepare("UPDATE mail SET status='preview' WHERE id=?").run(id)
    const demo = dashboard(db, 7, true, now)
    assert.equal(demo.series[5].date, '2026-07-02')
    assert.equal(demo.series[5].count, 1)
    assert.equal(demo.series[6].count, 0)
    assert.equal(demo.sets, 20)
    assert.equal(demo.total, input().expectedFen)
    assert.equal(demo.packs[0].count, 20)
    assert.equal(dashboard(db, 30, false, now).orders, 0)
    assert.equal(dashboard(db, 7, true, now + 7 * 86400000).orders, 0)
  } finally {
    close()
  }
})
