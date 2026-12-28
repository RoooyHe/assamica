import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { openStore } from '../server/orders.ts'
import { dashboard, trackFunnelEvent } from '../server/crm.ts'

test('产品漏斗按匿名会话去重并隔离演示数据', () => {
  const dir = mkdtempSync(join(tmpdir(), 'assamica-analytics-'))
  const db = openStore(dir)
  try {
    const first = randomUUID(), second = randomUUID()
    assert.equal(trackFunnelEvent(db, { event: 'product_view', sessionId: first }).code, 201)
    assert.equal(trackFunnelEvent(db, { event: 'product_view', sessionId: first }).code, 201)
    assert.equal(trackFunnelEvent(db, { event: 'product_view', sessionId: second }).code, 201)
    assert.equal(trackFunnelEvent(db, { event: 'product_explore', sessionId: first }).code, 201)
    assert.equal(trackFunnelEvent(db, { event: 'product_view', sessionId: randomUUID(), demo: true }).code, 201)
    assert.equal(trackFunnelEvent(db, { event: 'unknown', sessionId: first }).code, 422)
    const data = dashboard(db, { from: 0, to: Date.now() + 1000 })
    assert.equal(data.funnel.product_view, 2)
    assert.equal(data.funnel.product_explore, 1)
    assert.equal(data.funnelRates.viewToExplore, 0.5)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
