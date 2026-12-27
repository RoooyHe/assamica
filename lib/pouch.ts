import * as T from 'three'
import { size } from './placement.ts'

const sheet = size('loose')
export const bagHeight = 4.5
export const bagWidth = (bagHeight * sheet.w) / sheet.h
const smooth = (v: number, start: number, end: number) => T.MathUtils.smoothstep(v, start, end)
const bell = (v: number) => Math.exp(-v * v)

// t runs from the folded foot to the tear edge. Front and back share the
// exact perimeter, but the reverse UV runs right to left when viewed from +Z.
export function pouchGeometry() {
  const cols = 100,
    rows = 160
  const vertices: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const geo = new T.BufferGeometry()
  for (const side of [1, -1]) {
    const start = indices.length
    for (let j = 0; j <= rows; j++) {
      const t = j / rows
      const toe = smooth(t, 0.065, 0.108)
      const neck = smooth(t, 0.797, 0.94)
      const fullness = Math.sqrt(toe * (1 - neck))
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          s = 2 * u - 1,
          edge = Math.abs(s)
        const lip = Math.max(0, 1 - Math.abs(i - 68) / 1.25) * 0.064
        const corner = 0.109 * (1 - Math.sqrt(1 - Math.max(0, (edge - 0.88) / 0.12) ** 2))
        const x = s * (bagWidth / 2 - 0.047 * (1 - toe) - 0.012 * neck + 0.006 * Math.sin(13 * t + s))
        const y =
          bagHeight * t +
          (corner + 0.012 + 0.012 * Math.cos(5 * s)) * (1 - toe) -
          (corner + lip + 0.008 * Math.sin(9 * s)) * smooth(t, 0.966, 1) +
          (0.026 * Math.sin(s * 3 + 0.4) + 0.013 * s) * bell((t - 0.93) / 0.06) +
          0.028 * s * s * bell((t - 0.1) / 0.046)
        // The lower fin bends under the filled section. At each shoulder
        // small diagonal pleats die out before reaching the central artwork.
        const bend = -0.183 * (1 - smooth(t, 0.058, 0.109))
        const ripple = 0.009 * Math.sin(s * 6 + t * 8) + 0.004 * Math.sin(s * 17 - t * 9)
        const gathers =
          bell((t - 0.899) / 0.043) *
            (0.036 * Math.sin(9 * s + 13 * t) +
              0.014 * Math.cos(18 * s - 34 * t) +
              0.004 * Math.sin(29 * s + 25 * t)) +
          bell((t - 0.107) / 0.028) * (0.014 * Math.sin(6 * s - 19 * t) + 0.005 * Math.cos(18 * s + 45 * t))
        const body =
          0.235 +
          0.053 * (1 - s * s) +
          0.018 * Math.sin(t * 9 + side * s * 3) +
          gathers +
          0.007 * Math.cos(32 * t + 5 * s) * edge ** 5
        const cross = Math.sqrt(1 - edge ** 10)
        const film = 0.007 * smooth(Math.min(t, 1 - t), 0, 0.009)
        const fin =
          side < 0
            ? 0.017 * smooth(s, -0.02, 0.005) * (1 - smooth(s, 0.145, 0.16)) +
              0.014 * bell((s - 0.15) / 0.013)
            : 0
        const z =
          bend +
          ripple +
          side * cross * (film + fullness * body + fin * smooth(Math.min(t, 1 - t), 0, 0.03))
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
    d = 0.77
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
export function pouch(front: T.Material, back: T.Texture) {
  const item = new T.Mesh(pouchGeometry(), [
    front,
    new T.MeshStandardMaterial({ map: back, roughness: 0.54 }),
  ])
  item.add(sleeve())
  return item
}
