import { brandName } from './brand.ts'
import { drawTheme } from './themeArtwork.ts'
import { themeStart } from './themes.ts'
import { defaultSignFont, palettes, forms, type Art, type Form, type Lot } from './catalog.ts'

import { placement, gussetSize, signatureGeometry, size, type Surface, titleSize } from './placement.ts'
export { size, type Surface } from './placement.ts'
const families = ['"Ma Shan Zheng",KaiTi,serif', '"Songti SC",SimSun,serif', '"Microsoft YaHei",sans-serif']
type Pen = CanvasRenderingContext2D
function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
function line(c: Pen, x: number, y: number, u: number, v: number) {
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(u, v)
  c.stroke()
}
function dot(c: Pen, x: number, y: number, r: number, fill: string) {
  c.fillStyle = fill
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fill()
}
function motif(c: Pen, h: number, dark: boolean, foil: string, pattern: number) {
  const rand = random(483)
  c.save()
  c.strokeStyle = dark ? foil : '#456857'
  if (pattern === 2) {
    for (let i = 0; i < 75; i++) {
      c.globalAlpha = 0.32 + Math.sin(i * 0.35) * 0.22
      c.lineWidth = i % 8 === 0 ? 3 : 1.4
      c.beginPath()
      for (let x = 0; x <= 1200; x += 6) {
        const y = h * 0.68 + i * 6 + 54 * Math.sin(x / 179 + i * 0.041) + 36 * Math.cos(x / 87 - i * 0.035)
        c.lineTo(x, y)
      }
      c.stroke()
    }
  } else {
    for (const side of [-1, 1]) {
      c.save()
      c.translate(600, h)
      c.scale(side, 1)
      for (let k = 0; k < 4; k++) {
        const x = 185 + k * 126
        const y = -(0.24 + rand() * 0.37) * h
        c.globalAlpha = 0.38 + k * 0.12
        c.lineWidth = 3
        c.beginPath()
        c.moveTo(x - 98, 0)
        c.quadraticCurveTo(x + 12, y * 0.45, x + 24, y)
        c.stroke()
        for (let i = 1; i < 8; i++) {
          c.save()
          c.translate(x - 98 + 120 * Math.sqrt(i / 8), (y * i) / 8)
          c.rotate((i % 2 ? 1 : -1) * (0.68 + rand() * 0.82))
          c.fillStyle = i % 4 === 0 ? foil : dark ? '#bbaf73' : '#526f57'
          const length = 100 + rand() * 140
          c.beginPath()
          c.moveTo(0, 0)
          c.quadraticCurveTo(-30, -length * 0.55, 14, -length)
          c.quadraticCurveTo(14, -length * 0.45, 0, 0)
          c.fill()
          c.restore()
        }
      }
      c.restore()
    }
  }
  c.restore()
}
function peaks(c: Pen, h: number, dark: boolean, foil: string, pattern: number) {
  const rand = random(3729)
  c.save()
  const colors = ['#c0bda4', '#a4ab92', '#7b8f7a', '#526f62', '#325a4e', '#193e37', '#11362d']
  for (let layer = 0; layer < 7; layer++) {
    const ridge: number[] = []
    const base = h * (0.577 + layer * 0.057)
    const rough = Array.from({ length: 10 }, (_, n) =>
      Array.from({ length: 2 ** n + 2 }, () => rand() - 0.5),
    )
    for (let x = 0; x <= 1200; x++) {
      let y = base + Math.sin(x * 0.008 + layer * 2) * 45 + Math.sin(x * 0.017 + layer * 3) * 21
      rough.forEach((row, n) => {
        const p = (x / 1200) * 2 ** n,
          idx = Math.floor(p),
          t = p - idx
        y += (row[idx] * (1 - t) + row[idx + 1] * t) * 172 * Math.pow(pattern ? 0.43 : 0.63, n)
      })
      ridge.push(y + 100 * Math.exp(-(((x - 580) / 272) ** 2)))
    }
    const fill = c.createLinearGradient(0, base - 70, 0, base + 240)
    fill.addColorStop(0, dark ? 'rgba(0,0,0,.40)' : colors[layer])
    fill.addColorStop(1, dark ? 'rgba(0,0,0,.05)' : '#f8f4e4')
    c.fillStyle = fill
    c.beginPath()
    c.moveTo(0, h)
    ridge.forEach((y, x) => c.lineTo(x, y))
    c.lineTo(1200, h)
    c.fill()
    c.save()
    c.clip()
    c.strokeStyle = dark ? foil : colors[layer]
    for (let j = 0; j < 1600; j++) {
      const x = (rand() * 1199) | 0,
        y = ridge[x] + rand() ** 2 * 124
      c.globalAlpha = rand() * 0.22
      c.lineWidth = rand() * 2.5
      line(c, x, y, x + rand() * 12 + 6, y + rand() * 30 + 3)
    }
    c.restore()
    c.strokeStyle = foil
    for (let k = 0; k < (dark || pattern ? 19 : 2); k++) {
      c.lineWidth = k ? 1.1 : 2.5
      c.globalAlpha = k ? 0.67 - k * 0.028 : 0.97
      c.beginPath()
      for (let x = 0; x <= 1200; x += 2)
        c.lineTo(x, ridge[x] + k * (4 + Math.sin(x * 0.016) * 2) + k * k * 0.14)
      c.stroke()
    }
    c.globalAlpha = 1
    if (!pattern && layer >= 2) {
      for (let i = 0; i < 175; i++) {
        const x = (rand() * 1199) | 0,
          y = ridge[x] + 6,
          size = (0.2 + rand() ** 2) * layer * 9
        c.strokeStyle = dark ? foil : colors[layer]
        c.lineWidth = 1.3
        c.globalAlpha = dark ? 0.55 : 0.84
        line(c, x, y, x, y - size)
        for (let j = 0; j < 19; j++) {
          const dy = rand() * 0.8 * size
          line(c, x, y - size + dy, x + (rand() - 0.5) * (0.65 * dy + 4), y - size + dy + size * 0.11)
        }
      }
    }
    c.globalAlpha = 1
  }
  c.restore()
}
function fibers(c: Pen, w: number, h: number, strength: number) {
  const rand = random(55),
    data = c.getImageData(0, 0, w, h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const idx = 4 * (y * w + x)
      const g = (rand() + rand() - 1) * strength
      for (let k = 0; k < 3; k++) data.data[idx + k] += g
    }
  c.putImageData(data, 0, 0)
  for (let i = 0; i < 17000; i++) {
    const x = w * rand(),
      y = h * rand()
    c.strokeStyle = rand() > 0.5 ? '#ffeed622' : '#24170619'
    c.lineWidth = rand() * 1.7
    line(c, x, y, x + rand() * 16 - 8, y + rand() * 10 - 5)
  }
}

// Reuse identical glyph positions for the color layer, foil mask and JPEG proof.
export function printTitle(c: Pen, a: Art, surface: Surface, mask = false) {
  const text = Array.from(a.title.trim() || '茶')
  const { x, y, scale } = placement(surface, a, 'title')
  const fs = titleSize(a, surface) * scale
  c.save()
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = fs + 'px ' + families[a.font]
  c.fillStyle = palettes[a.color].ink
  if (mask) c.fillStyle = '#ff36ff'
  else if (a.foil) {
    const gold = c.createLinearGradient(x - 90, y - 240, x + 90, y + 240)
    const stops =
      palettes[a.color].light
        ? ['#815016', '#c79242', '#92601c', '#cf9d4d', '#744311']
        : ['#dda752', '#fff0b0', '#dc9d41', '#ffe8a1', '#d89f4e']
    stops.forEach((v, i) => gold.addColorStop(i / 4, v))
    c.fillStyle = gold
  }
  if (a.layout?.horizontal) c.fillText(text.join(''), x, y, fs * text.length)
  else text.forEach((v, i) => c.fillText(v, x, y + (i - (text.length - 1) / 2) * fs * 0.99))
  c.restore()
}
// The two narrow panels share a single vertical setting, even if the
// main face uses a horizontal title. Stay in the wide area above the fold.
export function drawGusset(c: Pen, art: Art) {
  const { w, h } = gussetSize
  const { base, ink } = palettes[art.color]
  const glyphs = Array.from(art.title.trim() || '茶')
  const step = Math.min(186, 928 / glyphs.length)
  c.save()
  c.fillStyle = base
  c.fillRect(0, 0, w, h)
  sealBands(c, w, h, false)
  fibers(c, w, h, 9)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = ink
  c.font = step * 0.96 + 'px ' + families[art.font]
  glyphs.forEach((char, i) => c.fillText(char, w / 2, h * 0.7 + (i - (glyphs.length - 1) / 2) * step))
  c.restore()
}

export function gussetArtwork(art: Art) {
  const canvas = document.createElement('canvas')
  canvas.width = gussetSize.w
  canvas.height = gussetSize.h
  drawGusset(canvas.getContext('2d', { willReadFrequently: true })!, art)
  return canvas
}

export function artwork(surface: Surface, a: Art, lot: Lot, form: Form, back = false) {
  const { w, h } = size(surface)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  drawArt(canvas.getContext('2d', { willReadFrequently: true })!, surface, a, lot, form, back)
  return canvas
}
export function drawArt(
  c: Pen,
  surface: Surface,
  a: Art,
  lot: Lot,
  form: Form,
  back = false,
  logoCanvas?: HTMLCanvasElement,
) {
  drawBackground(c, surface, a, back, logoCanvas)
  drawLayers(c, surface, a, lot, form, back, logoCanvas)
}
function raster(mark: HTMLCanvasElement, data: NonNullable<Art['logo']>) {
  mark.width = data.w
  mark.height = data.h
  const ctx = mark.getContext('2d')!,
    img = ctx.createImageData(data.w, data.h),
    rgba = atob(data.pixels)
  for (let i = 0; i < rgba.length; i++) img.data[i] = rgba.charCodeAt(i)
  ctx.putImageData(img, 0, 0)
  return mark
}
function sealBands(c: Pen, w: number, h: number, back: boolean) {
  c.save()
  if (back) {
    const seam = c.createLinearGradient(w * 0.415, 0, w * 0.505, 0)
    for (const [i, color] of [
      '#0000',
      '#0d1d1088',
      '#fff4',
      '#fff1',
      '#fff1',
      '#fff1',
      '#fff1',
      '#fff1',
      '#fff1',
      '#13271244',
      '#0000',
    ].entries())
      seam.addColorStop(i / 10, color)
    c.fillStyle = seam
    c.fillRect(w * 0.415, 0, w * 0.09, h)
  }
  // Alternating rows of indentations where the hot jaws crimp the film.
  for (const edge of [0, h - 174]) {
    c.fillStyle = '#10291017'
    c.fillRect(0, edge, w, 174)
    for (let i = 0; i < 8; i++) {
      const y = edge + 15 + i * 20
      for (let x = i % 2 ? 0 : 10; x < w; x += 20) {
        dot(c, x, y - 2, 8, '#13200855')
        dot(c, x, y + 3, 7, '#ffffdf4a')
        dot(c, x, y, 6, '#20382144')
      }
    }
  }
  c.restore()
}

function pouchLabel(c: Pen, lot: Lot, ink: string) {
  c.save()
  c.translate(size('loose').w, 0)
  c.rotate(Math.PI / 2)
  c.fillStyle = c.strokeStyle = ink
  c.lineWidth = 4
  c.textAlign = 'left'
  const panels = [
    [
      ['品名', '普洱' + lot.process],
      ['形态', '散茶'],
      ['净含量', (lot.sachet?.grams ?? forms.loose.grams) + ' g'],
      ['批次', lot.id],
    ],
    [
      ['产区', lot.origin],
      ['年份', String(lot.year)],
      ['海拔', lot.altitude],
      ['树龄', lot.age],
    ],
  ]
  panels.forEach((rows, index) => {
    const x = 467 + index * 1060
    rows.forEach(([key, value], i) => {
      const y = 155 + i * 83
      c.font = '44px "Microsoft YaHei",sans-serif'
      c.fillText(key, x, y)
      c.fillText(value, x + 199, y, 705)
    })
    line(c, x, 459, x + 862, 459)
  })
  c.textAlign = 'center'
  c.font = '49px "Songti SC",SimSun,serif'
  c.fillText('冲 泡 建 议', 1160, 785)
  line(c, 467, 785, 955, 785)
  line(c, 1365, 785, 1853, 785)
  ;['温杯', '投茶', '注水', '出汤', '品饮'].forEach((v, i) => {
    const x = 543 + i * 306
    c.save()
    c.translate(x, 963)
    c.strokeRect(-56, -43, 112, 2)
    c.beginPath()
    c.moveTo(-55, -42)
    c.quadraticCurveTo(-44, 47, 0, 47)
    c.quadraticCurveTo(44, 47, 55, -42)
    c.stroke()
    line(c, -30, 51, 30, 51)
    if (i === 1) {
      for (const dx of [-16, 0, 16]) line(c, dx, -72 + dx / 2, dx + 8, -59 + dx / 2)
    } else if (i === 2) {
      line(c, 59, -107, 0, -16)
      line(c, 71, -107, 14, -16)
    } else {
      for (const dx of [-12, 12]) {
        c.beginPath()
        c.moveTo(dx, -58)
        c.bezierCurveTo(dx + 18, -74, dx - 14, -78, dx, -103)
        c.stroke()
      }
    }
    c.font = '40px "Microsoft YaHei",sans-serif'
    c.fillText(v, 0, 109)
    c.restore()
  })
  c.beginPath()
  c.arc(2215, 930, 140, 0, Math.PI * 2)
  c.stroke()
  c.font = '158px ' + families[0]
  c.fillText('茶', 2215, 928)
  c.restore()
}

export function drawBackground(
  c: Pen,
  surface: Surface,
  a: Art,
  back = false,
  scratch?: HTMLCanvasElement,
  textured = true,
) {
  c.save()
  const { w, h } = size(surface),
    cake = surface === 'cake',
    box = surface === 'box' || surface === 'pair'
  const { base, ink, foil } = palettes[a.color],
    dark = !palettes[a.color].light
  const rand = random(930)
  c.fillStyle = base
  c.fillRect(0, 0, w, h)
  if (!back && a.background) {
    const img = raster(scratch ?? document.createElement('canvas'), a.background)
    const scale = Math.max(w / img.width, h / img.height)
    c.save()
    c.globalAlpha = 0.78
    c.imageSmoothingQuality = 'high'
    c.drawImage(
      img,
      (w - img.width * scale) / 2,
      (h - img.height * scale) / 2,
      img.width * scale,
      img.height * scale,
    )
    c.restore()
  } else if (!back && a.pattern >= themeStart) {
    drawTheme(c, surface, a.pattern - themeStart, base, foil, !!a.layout?.horizontal)
  } else if (!back && a.pattern !== 4) {
    c.save()
    c.scale(w / 1200, 1)
    if (a.pattern >= 2) motif(c, h, dark, foil, a.pattern)
    else peaks(c, h, dark, foil, a.pattern)
    c.restore()
    c.save()
    c.translate(w / 2 - 600, 0)
    if (a.pattern !== 3)
      dot(c, 823, h * (a.layout?.horizontal ? 0.286 : 0.354), 57, dark ? foil : '#b94c32')
    c.strokeStyle = ink
    c.lineWidth = 3
    if (a.layout?.horizontal) c.translate(-45, -106)
    if (a.pattern < 2)
      for (const [x, y, s] of [
        [286, 475, 16],
        [330, 452, 12],
        [263, 438, 9],
      ]) {
        c.beginPath()
        c.moveTo(x - s, y - s * 0.48)
        c.quadraticCurveTo(x - 5, y - s * 0.65, x, y + 3)
        c.quadraticCurveTo(x + s * 0.6, y - s * 0.72, x + s, y - s * 0.5)
        c.stroke()
      }
    c.restore()
  }
  if (box && a.material === 1) {
    c.save()
    c.lineWidth = 2
    for (let x = 0; x < w; x += 6) {
      c.strokeStyle = x % 12 ? '#ffffff21' : '#210c0022'
      line(c, x, 0, x, h)
    }
    for (let y = 0; y < h; y += 6) {
      c.strokeStyle = y % 12 ? '#ffffff21' : '#210c0022'
      line(c, 0, y, w, y)
    }
    c.restore()
  } else if (box && a.material === 2) {
    const g = c.createLinearGradient(0, 0, w, h)
    ;['#a4e3ff29', '#fff6d543', '#fcffff09', '#f4c7ff36', '#b9fcff12'].forEach((v, i) =>
      g.addColorStop(i / 4, v),
    )
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
  }
  if (box) {
    c.strokeStyle = foil
    c.lineWidth = 2
    c.strokeRect(42, 42, w - 84, h - 84)
    c.lineWidth = 1
    c.strokeRect(51, 51, w - 102, h - 102)
  }
  if (cake) {
    c.strokeStyle = foil
    for (const r of [514, 522]) {
      c.beginPath()
      c.arc(600, 600, r, 0, Math.PI * 2)
      c.lineWidth = r === 514 ? 2 : 1
      c.stroke()
    }
    c.save()
    c.translate(600, 600)
    for (let i = 0; i < 235; i++) {
      c.rotate(0.0268)
      const len = back ? 600 : 25 + rand() ** 2 * 180,
        k = rand() * 39 - 20
      c.beginPath()
      c.moveTo(-12, 613)
      c.lineTo(k, 610 - len)
      c.lineTo(13, 615)
      const fade = c.createLinearGradient(0, 610 - len, 0, 610)
      fade.addColorStop(0, '#32200200')
      fade.addColorStop(1, back ? '#210e0055' : '#50381043')
      c.fillStyle = fade
      c.fill()
      c.strokeStyle = '#fff6e239'
      c.lineWidth = 2
      c.stroke()
    }
    if (back) dot(c, 0, 0, 215, base)
    c.restore()
  }
  if (surface === 'loose') sealBands(c, w, h, back)
  if (textured) fibers(c, w, h, surface === 'loose' ? 9 : dark ? 18 : 22)
  c.restore()
}
// Both renderers consume the same bounded RGBA buffer. Never read URLs from a design.
export function drawLayers(
  c: Pen,
  surface: Surface,
  a: Art,
  lot: Lot,
  form: Form,
  back = false,
  logoCanvas?: HTMLCanvasElement,
) {
  const { w, h } = size(surface),
    cake = surface === 'cake',
    dark = !palettes[a.color].light,
    { ink, base } = palettes[a.color]
  c.save()
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const label = (
    t: string,
    y: number,
    size: number,
    color: string,
    spacing = 0,
    family = 'Georgia, "Songti SC",SimSun,serif',
  ) => {
    c.font = size + 'px ' + family
    c.fillStyle = color
    c.letterSpacing = spacing + 'px'
    c.fillText(t, w / 2, y)
    c.letterSpacing = '0px'
  }
  const vertical = (
    t: string,
    x: number,
    mid: number,
    font: string,
    size: number,
    step: number,
    color: string,
  ) => {
    c.fillStyle = color
    c.font = size + 'px ' + font
    Array.from(t).forEach((v, i, list) => c.fillText(v, x, mid + (i - (list.length - 1) / 2) * step))
  }
  const bag = surface === 'loose'
  const grams = lot.sachet?.grams ?? forms[form].grams
  const weight =
    surface === 'box' && lot.sachet
      ? `${grams} g × ${lot.sachet.perBox} 包`
      : grams + ' g' + (surface === 'pair' ? ' × 2' : '')
  if (bag && back) pouchLabel(c, lot, ink)
  else if (!back) {
    if (a.logo) {
      const mark = logoCanvas ?? document.createElement('canvas')
      raster(mark, a.logo)
      const { x, y, width, height } = placement(surface, a, 'logo')
      c.drawImage(mark, x - width / 2, y - height / 2, width, height)
    } else if (bag) {
      c.save()
      c.translate(78, 0)
      label(brandName, h * 0.175, 92, ink, 12, families[0])
      c.strokeStyle = ink
      c.lineWidth = 3
      line(c, 500, h * 0.194, 700, h * 0.194)
      c.restore()
      c.save()
      c.translate(486, h * 0.178)
      c.strokeStyle = ink
      c.lineWidth = 7
      c.beginPath()
      c.arc(0, 0, 62, 0, Math.PI * 2)
      c.stroke()
      c.clip()
      for (let i = 0; i < 3; i++) {
        const y = i * 23
        c.beginPath()
        c.moveTo(-65, 23 + y)
        c.lineTo(-21, -27 + y)
        c.lineTo(44, 54 + y)
        c.stroke()
        c.beginPath()
        c.moveTo(-4, -5 + y)
        c.lineTo(19, -35 + y)
        c.lineTo(65, 22 + y)
        c.stroke()
      }
      c.restore()
    } else label(brandName, h * (cake ? 0.147 : 0.127), 58, ink, 10, families[0])
    printTitle(c, a, surface)
    if (bag) label(lot.origin + ' · 普洱' + lot.process, h * 0.727, 57, ink, 6)
    else
      vertical(
        lot.mixed ? '双茗普洱' : lot.origin + '普洱' + lot.process,
        w / 2 - (a.layout?.horizontal ? 338 : 134),
        h * 0.424,
        families[1],
        33,
        44,
        ink,
      )
    const pos = placement(surface, a, 'sign')
    c.save()
    c.translate(pos.x, pos.y)
    c.scale(pos.scale, pos.scale)
    const { horizontal, width, stampX, stampY } = signatureGeometry(a)
    const family = families[a.signFont ?? defaultSignFont]
    if (horizontal) {
      c.fillStyle = ink
      c.font = '30px ' + family
      Array.from(a.sign.trim()).forEach((glyph, i) => c.fillText(glyph, (i + 0.5) * 40 - width / 2, 0))
    } else vertical(a.sign.trim(), 0, -50, family, 30, 40, ink)
    c.translate(stampX, 0)
    c.fillStyle = a.color === 2 ? '#e4bc75' : '#aa3023'
    c.fillRect(-24, stampY, 48, 84)
    c.strokeStyle = '#ffe8c4'
    c.lineWidth = 1.3
    c.strokeRect(-20, stampY + 4, 40, 76)
    vertical('山茶', 0, stampY + 43, families[0], 34, 35, '#fff2d4')
    c.restore()
    c.save()
    c.shadowColor = base
    c.shadowBlur = 8
    label(
      (lot.mixed ? '双茗' : lot.year) + '  ·  ' + weight,
      h * (bag ? 0.802 : 0.816),
      bag ? 57 : 34,
      bag ? ink : dark ? '#ffebc4' : '#102f26',
      3,
    )
    c.restore()
  } else {
    label(brandName, h * 0.436, 46, ink, 7, families[0])
    label(lot.mixed ? '双茗普洱' : lot.origin + ' · 普洱' + lot.process, h * 0.5, 34, ink)
    label((lot.mixed ? '双茗' : lot.year) + '  /  ' + weight, h * 0.563, 28, ink)
  }
  c.restore()
}
