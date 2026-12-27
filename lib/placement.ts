import type { Art, Placement } from './catalog.ts'

export type Layer = 'title' | 'sign' | 'logo'
export type Surface = 'box' | 'pair' | 'cake' | 'loose'
export function size(surface: Surface) {
  return { w: surface === 'pair' ? 2280 : 1200, h: surface === 'loose' ? 2880 : 1200 }
}
export const bagAngle = 0.44
// Both gussets carry the same print. The unfolded strip is one fifth of the bag height.
export const gussetSize = { w: size('loose').h / 5, h: size('loose').h }

export function titleSize(a: Art, surface: Surface) {
  if (surface === 'loose' && !a.layout?.horizontal)
    return Math.min(230, 966 / Math.max(1, Array.from(a.title.trim()).length))
  return Math.min(148, 552 / Math.max(1, Array.from(a.title.trim()).length))
}
export function placement(surface: Surface, a: Art, layer: Layer) {
  const { w, h } = size(surface)
  const title = layer === 'title',
    sign = layer === 'sign'
  const bag = surface === 'loose'
  const defaults: Placement = title
    ? { x: 0.5, y: bag ? 0.465 : 0.44, scale: 1 }
    : sign
      ? { x: 0.5 + (bag ? 181 : 122) / w, y: bag ? 0.567 : 0.48 + 50 / h, scale: 1 }
      : { x: 0.5, y: surface === 'cake' ? 0.15 : bag ? 0.174 : 0.134, scale: 1 }
  const pos = a.layout?.[layer] ?? defaults
  const length = Math.max(1, Array.from(a.title.trim()).length)
  const font = titleSize(a, surface)
  const aspect = a.logo ? a.logo.w / a.logo.h : 2
  let width = title ? font * (a.layout?.horizontal ? length : 1) : sign ? 52 : Math.min(286, 94 * aspect)
  let height = title
    ? font * (a.layout?.horizontal ? 1 : length)
    : sign
      ? Array.from(a.sign.trim()).length * 40 + 104
      : width / aspect
  const limit = surface === 'cake' ? Math.min(1.6, 978 / Math.hypot(width, height)) : 1.6
  const scale = Math.min(limit, pos.scale)
  width *= scale
  height *= scale
  const bound = (x: number, l: number, u: number) => Math.max(l, Math.min(x, u))
  let x = bound(pos.x * w, width / 2 + 65, w - 65 - width / 2)
  let y = bound(pos.y * h, height / 2 + (bag ? 325 : 65), h - (bag ? 375 : 70) - height / 2)
  if (surface === 'cake') {
    // Project the farthest corner of the print rectangle into the circular safe area.
    let lo = 0,
      hi = 1
    for (let i = 0; i < 16; i++) {
      const t = (lo + hi) / 2
      if (Math.hypot(Math.abs(x - 600) * t + width / 2, Math.abs(y - 600) * t + height / 2) < 513) lo = t
      else hi = t
    }
    x = 600 + (x - 600) * lo
    y = 600 + (y - 600) * lo
  }
  return { x, y, scale, width, height }
}
