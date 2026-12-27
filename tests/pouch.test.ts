import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadImage } from '@napi-rs/canvas'
import { active, configSchema, initial, lots, quote } from '../lib/catalog.ts'
import { placement, size, gussetSize } from '../lib/placement.ts'
import { pouchGeometry, bagHeight, bagWidth, sleeveDepth } from '../lib/pouch.ts'
import { renderProofs } from '../server/proofs.ts'

test('散茶袋侧面沿两边闭合，上窄下宽，底部回折且能装入透明盒', () => {
  const geo = pouchGeometry()
  const { position: p, uv, normal } = geo.attributes
  const index = geo.getIndex()!
  const { w, h } = size('loose')
  assert.equal(bagHeight / bagWidth, h / w)
  assert.deepEqual(
    geo.groups.map((g) => g.materialIndex),
    [0, 1, 2],
  )
  const face = index.getX(geo.groups[1].start)
  const sides = index.getX(geo.groups[2].start)
  const stride = index.getX(2)
  const sideStride = index.getX(geo.groups[2].start + 2) - sides
  const rows = face / stride
  const xyz = (i: number) => [p.getX(i), p.getY(i), p.getZ(i)]
  const gap = (i: number) => p.getZ(i) - p.getZ(i + face)
  for (let i = 0; i < face; i++) {
    assert.ok(gap(i) >= 0)
    assert.ok(Math.abs(uv.getX(i) + uv.getX(i + face) - 1) < 1e-6)
    if (uv.getY(i) === 0 || uv.getY(i) === 1) assert.equal(gap(i), 0)
    if (uv.getY(i) === 0.5 && uv.getX(i) === 0.5) {
      assert.ok(normal.getZ(i) > 0 && normal.getZ(i + face) < 0)
    }
  }
  for (const wall of [0, 1]) {
    for (let row = 0; row < rows; row++) {
      const edge = row * stride + wall * (stride - 1)
      const start = sides + (wall * rows + row) * sideStride
      const middle = start + (sideStride - 1) / 2
      assert.deepEqual(xyz(start), xyz(edge + (1 - wall) * face))
      assert.deepEqual(xyz(start + sideStride - 1), xyz(edge + wall * face))
      const t = uv.getY(edge)
      if (t > 0.94 || t < 0.05) assert.ok(gap(edge) < 0.025)
      if (t > 0.12 && t < 0.18) assert.ok(gap(edge) > 0.74)
      if (t > 0.72 && t < 0.82) {
        assert.ok(gap(edge) < 0.27)
        assert.ok(Math.abs(p.getX(middle)) < Math.abs(p.getX(edge)) - 0.17)
      }
      if (t > 0.2 && t < 0.38) {
        assert.ok(normal.getX(middle) * (wall ? 1 : -1) > 0.9)
        assert.ok(uv.getX(start) < 0.25 && uv.getX(start + sideStride - 1) > 0.75)
      }
      // Compare the same point on the seal, clear of its rounded corners.
      if (t > 0.05 && t < 0.06) {
        const center = (stride - 1) / 2
        assert.ok(p.getZ(row * stride + center) > p.getZ(center) + 0.29)
      }
    }
  }
  geo.computeBoundingBox()
  const { min, max } = geo.boundingBox!
  assert.ok(min.z > -sleeveDepth / 2 && max.z < sleeveDepth / 2)
  assert.ok(min.z + 0.07 > -0.5 && max.z + 0.07 < 0.77)
  geo.dispose()
})

test('散茶排版避开热封区，正侧背三面合成一张厂商校样，袋型不改变价格', async () => {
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
  assert.deepEqual([proof.width, proof.height], [w * 2 + gussetSize.w, h])
  assert.equal(proofs.box, null)
  assert.equal(proofs.second, null)
})
