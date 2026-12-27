import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadImage } from '@napi-rs/canvas'
import { active, configSchema, initial, lots, quote } from '../lib/catalog.ts'
import { placement, size } from '../lib/placement.ts'
import { pouchGeometry, bagHeight, bagWidth } from '../lib/pouch.ts'
import { renderProofs } from '../server/proofs.ts'

test('散茶袋两面边界闭合，背面可正读，袋身鼓起且两端压扁', () => {
  const geo = pouchGeometry()
  const { position: p, uv, normal } = geo.attributes
  const half = p.count / 2
  const { w, h } = size('loose')
  assert.equal(bagHeight / bagWidth, h / w)
  assert.ok(h / w > 2.3)
  for (let i = 0; i < half; i++) {
    const j = i + half,
      u = uv.getX(i),
      t = uv.getY(i)
    assert.ok(Math.abs(u + uv.getX(j) - 1) < 1e-6)
    assert.equal(p.getX(i), p.getX(j))
    assert.equal(p.getY(i), p.getY(j))
    const d = p.getZ(i) - p.getZ(j)
    if (u === 0 || u === 1 || t === 0 || t === 1) assert.equal(d, 0)
    if (t > 0.96 || t < 0.04) assert.ok(d < 0.06)
    if (t === 0.5 && u === 0.5) {
      assert.ok(d > 0.45 && d < 0.7)
      assert.ok(normal.getZ(i) > 0 && normal.getZ(j) < 0)
    }
  }
  geo.dispose()
})

test('散茶排版避开热封区，正反面合成一张厂商校样，袋型不改变价格', async () => {
  const draft = initial()
  draft.form = 'loose'
  draft.loose.boxed = false
  const config = configSchema.parse(active(draft))
  const { w, h } = size('loose')
  for (const y of [0, 1]) {
    const title = placement(
      'loose',
      { ...config.inner, title: '云南普洱春茶', layout: { title: { x: 0.5, y, scale: 1.6 } } },
      'title',
    )
    assert.ok(title.y - title.height / 2 >= h * 0.1)
    assert.ok(title.y + title.height / 2 <= h * 0.88)
  }
  assert.equal(quote(config).total, quote({ ...config, inner: draft.cake.inner }).total)
  const proofs = renderProofs(config, lots[0])
  const proof = await loadImage(proofs.inner)
  assert.deepEqual([proof.width, proof.height], [w * 2, h])
  assert.equal(proofs.box, null)
  assert.equal(proofs.second, null)
})
