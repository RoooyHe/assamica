import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadImage } from '@napi-rs/canvas'
import {
  active,
  configSchema,
  initial,
  lots,
  quote,
  letter,
  maxPerBox,
  sachetWeights,
} from '../lib/catalog.ts'
import { placement, size, gussetSize } from '../lib/placement.ts'
import { pouchGeometry, pouchLayout, bagHeight, bagWidth, sleeveDepth } from '../lib/pouch.ts'
import { renderProofs } from '../server/proofs.ts'
import { purchaseEmail } from '../server/purchaseEmail.ts'

test('散茶按每包克重折价，印刷按包，盒面按盒，批量折扣按采购数量', () => {
  const d = initial()
  d.form = 'loose'
  d.loose.sachet = { grams: 6, perBox: 12 }
  d.loose.inner.foil = d.loose.box.foil = true
  d.loose.box.material = 1
  const c = configSchema.parse(active(d))
  const estimate = quote(c)
  assert.equal(estimate.units, 240)
  assert.deepEqual(
    estimate.lines.map(({ unit, count }) => [unit, count]),
    [
      [234, 240],
      [400, 240],
      [1800, 20],
      [600, 20],
      [200, 260],
      [8000, 2],
    ],
  )
  const contact = { name: '测试', address: 'local@example.org', date: '', note: '' }
  const html = purchaseEmail('test', { request: { config: c, contact }, estimate }, 2)
  for (const body of [html, letter(c, contact)]) {
    for (const label of ['20 盒', '6 g / 包', '每盒 12 包（72 g）', '共 240 包', '净重 1440 g'])
      assert.ok(body.includes(label), label)
  }
  d.quantity = 100
  assert.equal(quote(active(d)).lines[0].unit, 222)
  d.loose.boxed = false
  const single = configSchema.parse(active(d))
  assert.equal(single.sachet?.perBox, 1)
  assert.deepEqual(
    quote(single).lines.map((l) => l.count),
    [100, 100, 100, 1],
  )
  d.loose.boxed = true
  assert.equal(active(d).sachet?.perBox, 12)
})

test('拒绝非法克重、包数、饼茶混用和无盒多包装', () => {
  const c = active({ ...initial(), form: 'loose' })
  for (const sachet of [
    { grams: 8, perBox: 1 },
    ...[0, -1, 1.5, maxPerBox + 1].map((perBox) => ({ grams: 5, perBox })),
  ])
    assert.equal(configSchema.safeParse({ ...c, sachet }).success, false)
  assert.equal(configSchema.safeParse({ ...c, form: 'cake' }).success, false)
  assert.equal(configSchema.safeParse({ ...c, gift: null }).success, false)
})

test('所有散茶规格的内托槽位与实装数量一致，互不重叠并留出盒盖间隙', () => {
  for (const grams of sachetWeights)
    for (let perBox = 1; perBox <= maxPerBox; perBox++) {
      const { scale, slots, depth, z } = pouchLayout({ grams, perBox })
      assert.equal(slots.length, perBox)
      assert.ok(z + (sleeveDepth * depth) / 2 < 0.77)
      const w = bagWidth * scale + 0.1,
        h = bagHeight * scale + 0.1
      for (const [i, { x, y }] of slots.entries()) {
        assert.ok(Math.abs(x) + w / 2 < 2.41 && Math.abs(y) + h / 2 < 2.41)
        for (const other of slots.slice(i + 1))
          assert.ok(Math.abs(other.x - x) > w || Math.abs(other.y - y) > h)
      }
    }
})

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
