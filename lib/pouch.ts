import * as T from 'three'
import { size, gussetSize } from './placement.ts'
import type { Sachet } from './catalog.ts'

const sheet = size('loose')
export const bagHeight = 4.5
export const bagWidth = (bagHeight * sheet.w) / sheet.h
const footSeal = 9 / 160
const flapReach = 0.36
const baseDepth = (bagHeight * gussetSize.w) / sheet.h
export const sleeveDepth = baseDepth + 0.23
// Fit whole sachets into the square insert. Keep a channel between cutouts
// and center each row independently when the count doesn't divide evenly.
export function pouchLayout({ grams, perBox }: Sachet) {
  const gap = 0.17
  const fit = (n: number, size: number) => (4.5 - gap * (n - 1)) / (n * size)
  let rows = 1,
    scale = 0
  for (let r = 1; r <= perBox; r++) {
    const s = Math.min(fit(Math.ceil(perBox / r), bagWidth), fit(r, bagHeight))
    if (s > scale) {
      scale = s
      rows = r
    }
  }
  const slots: { x: number; y: number }[] = []
  for (let r = 0; r < rows; r++) {
    const cols = Math.floor(perBox / rows) + Number(r < perBox % rows)
    for (let i = 0; i < cols; i++)
      slots.push({
        x: (i - (cols - 1) / 2) * (bagWidth * scale + gap),
        y: ((rows - 1) / 2 - r) * (bagHeight * scale + gap),
      })
  }
  const depth = scale * (grams / 7)
  return { slots, scale, depth, z: 0.44 - 0.32 * depth }
}
const smooth = (v: number, start: number, end: number) => T.MathUtils.smoothstep(v, start, end)
const bell = (v: number) => Math.exp(-v * v)

// t runs from the folded foot to the tear edge. Keep the back nearly
// straight and let the front fall away from it as the leaves fill the foot.
export function pouchGeometry(small = false) {
  const cols = small ? 24 : 100,
    rows = small ? 64 : 160
  const vertices: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const geo = new T.BufferGeometry()
  for (const side of [1, -1]) {
    const start = indices.length
    for (let j = 0; j <= rows; j++) {
      const t = j / rows
      const toe = smooth(t, footSeal, 0.10625)
      const neck = smooth(t, 0.82, 0.94)
      const taper = T.MathUtils.clamp((0.94 - t) / 0.82, 0, 1)
      const fullness = toe * taper
      const depth = (baseDepth / 2) * fullness
      const lean = -0.38 * (1 - taper)
      // The lower heat seal folds back under the bag in a short Z profile.
      const bend = -0.325 + flapReach * Math.min(t / footSeal, 1) - 0.035 * toe
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          s = 2 * u - 1,
          edge = Math.abs(s)
        const lip = Math.max(0, 1 - Math.abs(i - Math.round(cols * 0.68)) / 1.25) * 0.064
        const corner = 0.109 * (1 - Math.sqrt(1 - Math.max(0, (edge - 0.88) / 0.12) ** 2))
        const x = s * (bagWidth / 2 - 0.047 * (1 - toe) - 0.012 * neck + 0.006 * Math.sin(13 * t + s))
        const trim = (corner + 0.012 + 0.012 * Math.cos(5 * s)) * (1 - smooth(t, 0, footSeal))
        const y =
          bagHeight * t +
          trim -
          (corner + lip + 0.008 * Math.sin(9 * s)) * smooth(t, 0.966, 1) +
          (0.026 * Math.sin(s * 3 + 0.4) + 0.013 * s) * bell((t - 0.93) / 0.06) +
          0.028 * s * s * bell((t - 0.1) / 0.046)
        const ripple =
          (0.009 * Math.sin(s * 6 + t * 8) + 0.004 * Math.sin(s * 17 - t * 9)) *
          smooth(t, 0.055, 0.14) *
          (1 - smooth(t, 0.76, 0.91))
        const gathers =
          bell((t - 0.899) / 0.043) *
            (0.036 * Math.sin(9 * s + 13 * t) +
              0.014 * Math.cos(18 * s - 34 * t) +
              0.004 * Math.sin(29 * s + 25 * t)) +
          bell((t - 0.107) / 0.028) * (0.014 * Math.sin(6 * s - 19 * t) + 0.005 * Math.cos(18 * s + 45 * t))
        const shape =
          0.036 * (1 - s * s) -
          0.014 * edge ** 16 +
          0.009 * Math.sin(t * 9 + side * s * 3) +
          0.005 * Math.cos(32 * t + 5 * s) * edge ** 5
        const puff = (shape + gathers) * Math.sqrt(fullness) * (1 - smooth(t, 0.899, 0.94))
        const film = 0.007 * smooth(Math.min(t, 1 - t), 0, 0.009)
        const fin =
          side < 0
            ? 0.017 * smooth(s, -0.02, 0.005) * (1 - smooth(s, 0.145, 0.16)) +
              0.014 * bell((s - 0.15) / 0.013)
            : 0
        const z =
          lean +
          bend +
          (trim * flapReach) / (footSeal * bagHeight) +
          ripple +
          side * (film + depth + puff + fin * smooth(Math.min(t, 1 - t), 0, 0.03))
        const a = vertices.length / 3,
          b = a + cols + 1
        vertices.push(x, y, z)
        uv.push(side === 1 ? u : 1 - u, t)
        if (i < cols && j < rows) {
          if (side === 1) indices.push(a, a + 1, b, a + 1, b + 1, b)
          else indices.push(a, b, a + 1, a + 1, b, b + 1)
        }
      }
    }
    geo.addGroup(start, indices.length - start, side === 1 ? 0 : 1)
  }
  // Bridge the actual face vertices. Two halves tuck in towards the spine
  // near the neck, open into a printable panel and fold back into the foot.
  const stride = cols + 1,
    face = stride * (rows + 1)
  const divisions = small ? 8 : 32
  const start = indices.length
  for (const wall of [-1, 1]) {
    for (let j = 0; j <= rows; j++) {
      const t = j / rows
      const front = 3 * (j * stride + (wall === 1 ? cols : 0))
      const back = front + 3 * face
      const gap = vertices[front + 2] - vertices[back + 2]
      const tuck = 0.29 * smooth(t, 0.36, 0.91) * (1 - smooth(t, 0.91, 0.94))
      const crease = 0.19 * bell((t - 0.076) / 0.017)
      for (let i = 0; i <= divisions; i++) {
        // Local u always reads left to right when that side faces the camera.
        const v = (2 * i) / divisions - 1
        const ridge = 1 - Math.abs(v)
        const open = bell((t - 0.23) / 0.18)
        const gusset = (0.018 * open - tuck - crease) * ridge * smooth(Math.min(t, 1 - t), 0, 0.05)
        const z = (vertices[front + 2] + vertices[back + 2]) / 2 - (wall * v * gap) / 2
        const x = vertices[front] + wall * gusset
        const y = vertices[front + 1] + 0.059 * ridge * bell((t - 0.102) / 0.019) * smooth(t, 0.05, 0.1)
        const a = vertices.length / 3,
          b = a + divisions + 1
        vertices.push(x, y, z)
        // Retain the glyph aspect ratio on the taper; unused film folds inward.
        uv.push(0.5 + (v * Math.min(1, gap / baseDepth)) / 2, t)
        if (i < divisions && j < rows) indices.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
  }
  geo.addGroup(start, indices.length - start, 2)
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Folded transparent display carton. Thin strips pick up the studio lights
// along the creases without requiring a second transmission render pass.
function sleeve() {
  const group = new T.Group()
  group.name = 'sleeve'
  const w = bagWidth + 0.13,
    h = bagHeight + 0.38,
    d = sleeveDepth
  const plastic = (color: number, opacity: number) =>
    new T.MeshBasicMaterial({
      color,
      opacity,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    })
  const clear = plastic(0xe4f0ff, 0.058),
    shadow = plastic(0x625b4e, 0.2),
    glint = plastic(0xffffff, 0.53)
  const panel = (
    width: number,
    height: number,
    depth: number,
    x: number,
    y: number,
    z: number,
    material: T.Material,
  ) => {
    const part = new T.Mesh(new T.BoxGeometry(width, height, depth), material)
    part.position.set(x, y, z)
    part.renderOrder = material === clear ? 1 : material === shadow ? 2 : 3
    group.add(part)
  }
  panel(w, h, d, 0, h / 2, 0, clear)
  for (const sign of [-1, 1]) {
    const x = (sign * w) / 2,
      z = (sign * d) / 2
    for (const y of [0.012, h - 0.012]) {
      panel(0.014, 0.012, d, x, y, 0, shadow)
      panel(w, 0.012, 0.012, 0, y, z, shadow)
      panel(w, 0.008, 0.008, 0, y + (y > 1 ? -0.012 : 0.012), z, glint)
      panel(0.14, 0.006, d - 0.04, x - sign * 0.082, y, 0, clear)
    }
    for (const face of [-1, 1]) {
      panel(0.012, h, 0.012, x, h / 2, (face * d) / 2, shadow)
      panel(0.009, h, 0.01, x - sign * 0.013, h / 2, (face * d) / 2, glint)
    }
    const fold = sign > 0 ? h - 0.11 : 0.11
    panel(w - 0.08, 0.2, 0.006, 0, fold, -z, clear)
    panel(w - 0.08, 0.007, 0.007, 0, fold - sign * 0.1, -z, shadow)
  }
  return group
}
export function pouch(front: T.Material, back: T.Texture, gusset: T.Texture) {
  const item = new T.Mesh(pouchGeometry(), [
    front,
    new T.MeshStandardMaterial({ map: back, roughness: 0.54 }),
    new T.MeshStandardMaterial({ map: gusset, roughness: 0.5 }),
  ])
  item.add(sleeve())
  return item
}
