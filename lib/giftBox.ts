import * as T from 'three'
import { brandName } from './brand'
import { bagWidth, bagHeight, pouchLayout } from './pouch'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Form, Lot } from './catalog'

// The inside cover carries a fixed maker's mark separate from the customer's outer print.
function lining(lot: Lot, pair: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 900
  const c = canvas.getContext('2d')!
  c.fillStyle = '#f6e9cc'
  c.fillRect(0, 0, 900, 900)
  c.strokeStyle = '#b29057'
  c.lineWidth = 2
  c.strokeRect(34, 34, 832, 832)
  c.lineWidth = 1
  c.strokeRect(41, 41, 818, 818)
  c.save()
  c.beginPath()
  c.rect(42, 42, 816, 816)
  c.clip()
  for (let r = 0; r < 4; r++)
    for (let j = 0; j < 42; j++) {
      c.beginPath()
      for (let x = 0; x < 900; x += 3) {
        const y =
          662 +
          r * 55 +
          Math.sin(x * 0.009 + r * 2) * 55 +
          Math.cos(x * 0.019 + r) * 24 +
          Math.cos(x * 0.036 + r) * 6
        c.lineTo(x, y + j * (4.5 + Math.sin(x * 0.012 + r) * 1.8))
      }
      c.globalAlpha = 0.64 - j * 0.012
      c.stroke()
    }
  c.restore()
  c.beginPath()
  c.arc(450, 292, 75, 0, Math.PI * 2)
  c.lineWidth = 6
  c.stroke()
  c.save()
  c.clip()
  for (let k = 0; k < 4; k++) {
    c.beginPath()
    c.moveTo(370, 316 + k * 23)
    c.lineTo(424, 254 + k * 23)
    c.lineTo(501, 342 + k * 23)
    c.stroke()
    c.beginPath()
    c.moveTo(444, 277 + k * 23)
    c.lineTo(472, 243 + k * 23)
    c.lineTo(535, 314 + k * 23)
    c.stroke()
  }
  c.restore()
  c.textAlign = 'center'
  c.fillStyle = '#876132'
  c.font = '56px "Ma Shan Zheng",KaiTi,serif'
  c.letterSpacing = '10px'
  c.fillText(brandName, 450, 445)
  c.letterSpacing = '3px'
  c.font = '24px SimSun,serif'
  c.fillText(lot.mixed ? '双茗普洱' : lot.origin + '   ·   ' + lot.year + '   ·   ' + lot.process, 450, 508)
  // The back UV faces away before the top hinge rotates.
  const wide = document.createElement('canvas')
  if (pair) {
    wide.width = 1710
    wide.height = 900
    const pen = wide.getContext('2d')!
    pen.translate(1710, 900)
    pen.rotate(Math.PI)
    pen.drawImage(canvas, 0, 0, 100, 900, 0, 0, 505, 900)
    pen.drawImage(canvas, 100, 0, 700, 900, 505, 0, 700, 900)
    pen.drawImage(canvas, 800, 0, 100, 900, 1205, 0, 505, 900)
  }
  const map = new T.CanvasTexture(pair ? wide : canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.MeshStandardMaterial({ map, roughness: 0.86 })
}
export function caseBox(
  front: T.Material,
  back: T.Texture,
  color: string,
  form: Form,
  lot: Lot,
  pair = false,
) {
  const extra = pair ? 4.64 : 0,
    half = 2.41 + extra / 2
  const group = new T.Group()
  const wall = new T.MeshStandardMaterial({ color, roughness: 0.68 })
  const edge = new T.MeshStandardMaterial({ color: '#c49c57', metalness: 0.36, roughness: 0.4 })
  const velvet = new T.MeshStandardMaterial({ color: '#d5bf98', roughness: 0.96 })
  const bed = new T.MeshStandardMaterial({ color: '#977343', roughness: 1 })
  const ribbon = new T.MeshStandardMaterial({ color: '#ad462e', roughness: 0.52 })
  function slab(
    parent: T.Group,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    m: T.Material | T.Material[],
    r = 0.025,
  ) {
    const obj = new T.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), m)
    obj.position.set(x, y, z)
    parent.add(obj)
  }
  slab(group, 5.12 + extra, 5.12, 0.17, 0, 2.57, -0.865, [
    wall,
    wall,
    wall,
    wall,
    bed,
    new T.MeshStandardMaterial({ map: back }),
  ])
  for (const dir of [-1, 1]) {
    slab(group, 0.15, 5.12, 1.55, dir * (2.48 + extra / 2), 2.57, -0.045, wall)
    slab(group, 4.84 + extra, 0.15, 1.55, 0, 2.57 + dir * 2.48, -0.045, wall)
    slab(group, 0.145, 5.11, 0.035, dir * (2.48 + extra / 2), 2.57, 0.735, edge, 0.01)
    slab(group, 4.84 + extra, 0.145, 0.035, 0, 2.57 + dir * 2.48, 0.735, edge, 0.01)
  }
  // The inset uses the same centers as the instanced pouches in the open box.
  const layout = lot.sachet && pouchLayout(lot.sachet)
  const tray = new T.Shape()
  tray.moveTo(-half, -2.41)
  tray.lineTo(half, -2.41)
  tray.lineTo(half, 2.41)
  tray.lineTo(-half, 2.41)
  tray.closePath()
  const slots = layout?.slots ?? (pair ? [-2.32, 2.32] : [0]).map((x) => ({ x, y: 0 }))
  for (const { x: center, y: row } of slots) {
    const hole = new T.Path()
    if (form === 'cake') hole.absarc(center, 0, 2.255, 0, 2 * Math.PI, true)
    else {
      const scale = layout?.scale ?? 1
      const x = (bagWidth / 2) * scale + (layout ? 0.05 : 0.077),
        y = (bagHeight / 2) * scale + (layout ? 0.05 : 0.08)
      hole.moveTo(center - x, row - y)
      hole.lineTo(center - x, row + y)
      hole.lineTo(center + x, row + y)
      hole.lineTo(center + x, row - y)
      hole.closePath()
    }
    tray.holes.push(hole)
    if (!layout) slab(group, 0.38, 0.42, 0.035, center, 0.31, 0.46, ribbon)
  }
  const insert = new T.Mesh(
    new T.ExtrudeGeometry(tray, {
      depth: 1.16,
      bevelThickness: 0.023,
      bevelSize: 0.025,
      bevelSegments: 3,
      curveSegments: 90,
    }),
    velvet,
  )
  insert.position.set(0, 2.57, -0.745)
  group.add(insert)
  if (form === 'cake') slab(group, 4.76 + extra, 4.76, 0.65, 0, 2.57, -0.445, bed)

  if (form === 'loose') {
    const floor = layout ? layout.z - 0.56 * layout.depth : -0.5
    slab(group, 4.76, 4.76, 0.25, 0, 2.57, floor - 0.125, bed)
  }
  if (pair) slab(group, 9.65, 0.066, 0.097, 0, 5.1, 0.754, wall)
  const hinge = new T.Group()
  hinge.name = 'hinge'
  hinge.position.set(pair ? 0 : -2.57, pair ? 5.14 : 2.57, 0.77)
  slab(hinge, 5.14 + extra, 5.14, 0.18, pair ? 0 : 2.57, pair ? -2.57 : 0, 0.09, [
    wall,
    wall,
    wall,
    wall,
    front,
    lining(lot, pair),
  ])
  group.add(hinge)
  return group
}
