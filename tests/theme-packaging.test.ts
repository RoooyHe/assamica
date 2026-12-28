import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { active, configSchema, initial, palettes, patterns, printOptions, quote } from '../lib/catalog.ts'
import { drawBackground, size } from '../lib/artwork.ts'
import { applyTheme, themes, themePresets, themedCard } from '../lib/themes.ts'

test('八套包装与贺卡共用固定编号和配色，旧款编号保持不变', () => {
  assert.deepEqual(patterns.slice(0, 5), ['远山', '云海', '涟漪', '竹影', '素面'])
  assert.deepEqual(themes.map(t => t.occasion), ['中秋', '周年庆', '昆明纪念', '春节', '元旦', '端午', '七夕', '圣诞'])
  const draft = initial()
  for (const [i, theme] of themes.entries()) {
    const config = configSchema.parse(JSON.parse(JSON.stringify(active(applyTheme(draft, i)))))
    assert.equal(config.card?.theme, i)
    assert.equal(config.card?.front, theme.front)
    assert.equal(config.card?.back, theme.back)
    for (const art of [config.inner, config.gift!]) {
      assert.equal(palettes[art.color].base, theme.base)
      assert.equal(patterns[art.pattern], theme.motif)
      assert.ok(printOptions(art).includes(theme.motif))
    }
    assert.equal(quote(config).total, quote(active(draft)).total)
  }
  assert.deepEqual(draft, initial())
})

test('整套更换保留双饼独立文案、标志、工艺和自定义祝福，不增加贺卡数量', () => {
  const draft = initial()
  draft.card = { theme: 0, front: '见字如面', back: '有空来喝茶', sign: '拾茶', quantity: 0 }
  draft.cake.pair = draft.cake.independent = true
  const logo = { w: 1, h: 1, pixels: '/////w==' }
  draft.cake.secondArt = { ...draft.cake.inner, logo, title: '第二饼', foil: true, background: logo }
  draft.cake.box.material = 2
  const next = applyTheme(draft, 3)
  const config = configSchema.parse(active(next))
  assert.deepEqual(config.card, { ...draft.card, theme: 3 })
  assert.equal(config.secondArt?.pattern, config.gift?.pattern)
  assert.equal(config.secondArt?.title, '第二饼')
  assert.equal(config.secondArt?.foil, true)
  assert.equal(config.secondArt?.background, undefined)
  assert.deepEqual(config.secondArt?.logo, logo)
  assert.equal(config.gift?.material, 2)
  assert.deepEqual(next.loose, draft.loose)
  assert.equal(themedCard({ ...draft.card, front: '' }, 5).front, '')
})

test('使用相同底色时每款棉纸及盒面都绘制独立图案，背面不印节日图案', () => {
  for (const surface of ['cake', 'box', 'pair'] as const) {
    const { w, h } = size(surface)
    const canvas = createCanvas(w / 10, h / 10)
    const ctx = canvas.getContext('2d')
    ctx.scale(0.1, 0.1)
    for (const back of [false, true]) {
      const pictures = new Set<string>()
      for (const preset of themePresets) {
        drawBackground(ctx as unknown as CanvasRenderingContext2D, surface,
          { ...initial().cake.inner, pattern: preset.pattern }, back, undefined, false)
        pictures.add(canvas.toBuffer('image/png').toString('base64'))
      }
      assert.equal(pictures.size, back ? 1 : themes.length)
    }
  }
})
