import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { openStore, place } from '../server/orders.ts'
import { record } from '../server/followup.ts'
import { latestRound, manage, invite } from '../server/tasting.ts'
import { active, initial, quote, defaultCatalog } from '../lib/catalog.ts'
import { criteria, roles } from '../lib/tasting.ts'

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'assamica-tasting-')), db = openStore(dir)
  const config = active(initial())
  const order = place(db, {
    config, contact: { name: '采购', address: 'buyer@example.org', note: '品鉴测试', date: '' },
    key: randomUUID(), edition: defaultCatalog.edition, expectedFen: quote(config).total, confirmed: true,
  })
  const id = String(order.id)
  return { dir, db, id, tracking: String(order.tracking), close() { db.close(); rmSync(dir, { recursive: true, force: true }) } }
}

test('三方二维码按角色隔离，评价齐全后可汇总并幂等同步回询价单', async () => {
  const f = fixture()
  const oldFetch = globalThis.fetch, oldUrl = process.env.ASSAMICA_AI_URL, oldModel = process.env.ASSAMICA_AI_MODEL, oldDir = process.env.ASSAMICA_DATA_DIR
  try {
    record(f.db, { id: f.id, revision: 0, state: '跟进中', memo: '等待品鉴' })
    await manage(f.db, f.id, { action: 'create', previous: 0, samples: ['清香', '醇厚', '礼盒'] }, new AbortController().signal)
    let current = latestRound(f.db, f.id)!
    assert.equal(current.invites.length, 3)
    assert(current.invites.every(x => x.token && !x.ballot))
    const first = current.invites[0]
    assert.equal(invite(f.db, first.token!, { action: 'view' }).role, roles[0])
    assert.throws(() => invite(f.db, first.token!, { action: 'vote', ballot: { ratings: [[5, 4], [4, 4], [5, 5]], choice: 0, comment: '香气好' } }))
    // The first vote is valid and the second attempt is rejected.
    invite(f.db, first.token!, { action: 'vote', ballot: { ratings: [[5, 4, 4], [4, 4, 4], [5, 5, 4]], choice: 0, comment: '香气好' } })
    assert.throws(() => invite(f.db, first.token!, { action: 'vote', ballot: { ratings: [[5, 4, 4], [4, 4, 4], [5, 5, 4]], choice: 0, comment: '' } }))
    for (const [n, item] of current.invites.slice(1).entries()) {
      invite(f.db, item.token!, { action: 'vote', ballot: {
        ratings: current.samples.map(() => Array(criteria[roles[n + 1]].length).fill(4)),
        choice: n + 1, comment: '包装可再复核',
      } })
    }
    current = latestRound(f.db, f.id)!
    assert.equal(current.status, '已收齐')
    process.env.ASSAMICA_AI_URL = 'https://example.test/v1/chat/completions'
    process.env.ASSAMICA_AI_MODEL = 'test'
    process.env.ASSAMICA_DATA_DIR = f.dir
    globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
      consensus: '采购与品牌偏好清香', differences: '收礼人偏好礼盒', suggestions: '复核礼盒成本和香气表现',
    }) } }] }), { status: 200 })
    await manage(f.db, f.id, { action: 'summarize', round: 1 }, new AbortController().signal)
    current = latestRound(f.db, f.id)!
    assert.equal(current.report?.source, 'AI')
    await manage(f.db, f.id, { action: 'sync', round: 1, choice: 0, source: 'AI', note: '保留清香并复核礼盒' }, new AbortController().signal)
    const after = latestRound(f.db, f.id)!
    assert.equal(after.status, '已同步')
    const sheet = JSON.parse(String(f.db.prepare('SELECT snapshot FROM orders WHERE id=?').get(f.id)!.snapshot))
    assert.equal(sheet.request.contact.name, '采购')
    const count = Number(f.db.prepare('SELECT COUNT(*) n FROM followup WHERE id=?').get(f.id)!.n)
    await manage(f.db, f.id, { action: 'sync', round: 1, choice: 0, source: 'AI', note: '保留清香并复核礼盒' }, new AbortController().signal)
    assert.equal(Number(f.db.prepare('SELECT COUNT(*) n FROM followup WHERE id=?').get(f.id)!.n), count)
  } finally {
    globalThis.fetch = oldFetch
    if (oldUrl === undefined) delete process.env.ASSAMICA_AI_URL; else process.env.ASSAMICA_AI_URL = oldUrl
    if (oldModel === undefined) delete process.env.ASSAMICA_AI_MODEL; else process.env.ASSAMICA_AI_MODEL = oldModel
    if (oldDir === undefined) delete process.env.ASSAMICA_DATA_DIR; else process.env.ASSAMICA_DATA_DIR = oldDir
    f.close()
  }
})

test('模型返回异常时保留三方意见并使用本地规则汇总', async () => {
  const f = fixture()
  try {
    await manage(f.db, f.id, { action: 'create', previous: 0, samples: ['甲', '乙'] }, new AbortController().signal)
    const r = latestRound(f.db, f.id)!
    for (const [n, item] of r.invites.entries())
      invite(f.db, item.token!, { action: 'vote', ballot: {
        ratings: r.samples.map(() => Array(criteria[roles[n]].length).fill(3)), choice: n % 2, comment: '不同意见',
      } })
    const old = globalThis.fetch
    globalThis.fetch = async () => new Response('bad', { status: 500 })
    await manage(f.db, f.id, { action: 'summarize', round: 1 }, new AbortController().signal)
    assert.equal(latestRound(f.db, f.id)?.report?.source, '本地规则')
    globalThis.fetch = old
  } finally { f.close() }
})
