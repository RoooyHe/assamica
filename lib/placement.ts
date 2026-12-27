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

// The seal remains upright to the right of a horizontal signature, or below a vertical one.
export function signatureGeometry(a: Art) {
  const length = Array.from(a.sign.trim()).length
  if (a.layout?.signHorizontal && length) {
    const width = length * 40 + 64
    return { horizontal: true, width, height: 88, stampX: width / 2 - 26, stampY: -42 }
  }
  return { horizontal: false, width: 52, height: length * 40 + 104, stampX: 0, stampY: length * 20 - 32 }
}

export function placement(surface: Surface, a: Art, layer: Layer) {
  const { w, h } = size(surface)
  const title = layer === 'title',
    sign = layer === 'sign' ? signatureGeometry(a) : undefined
  const bag = surface === 'loose'
  const defaults: Placement = title
    ? { x: 0.5, y: bag ? 0.465 : 0.44, scale: 1 }
    : sign
      ? sign.horizontal
        ? { x: 0.5, y: a.layout?.horizontal ? (bag ? 0.56 : 0.59) : bag ? 0.665 : 0.73, scale: 1 }
        : { x: 0.5 + (bag ? 181 : 122) / w, y: bag ? 0.567 : 0.48 + 50 / h, scale: 1 }
      : { x: 0.5, y: surface === 'cake' ? 0.15 : bag ? 0.174 : 0.134, scale: 1 }
  const pos = a.layout?.[layer] ?? defaults
  const length = Math.max(1, Array.from(a.title.trim()).length)
  const font = titleSize(a, surface)
  const aspect = a.logo ? a.logo.w / a.logo.h : 2
  let width = title
    ? font * (a.layout?.horizontal ? length : 1)
    : sign
      ? sign.width
      : Math.min(286, 94 * aspect)
  let height = title ? font * (a.layout?.horizontal ? 1 : length) : sign ? sign.height : width / aspect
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

// Both the editor and the advisor start from the visible, safe-area constrained position.
export function placeLayer(surface: Surface, art: Art, layer: Layer, part: Partial<Placement>) {
  const prev = placement(surface, art, layer)
  const { w, h } = size(surface)
  const pos: Placement = {
    x: Math.min(1, Math.max(0, part.x ?? prev.x / w)),
    y: Math.min(1, Math.max(0, part.y ?? prev.y / h)),
    scale: Math.min(1.6, Math.max(0.5, part.scale ?? prev.scale)),
  }
  return { ...art, layout: { ...art.layout, [layer]: pos } }
}

function orient(
  surface: Surface,
  art: Art,
  direction: 'horizontal' | 'signHorizontal',
  horizontal: boolean,
): Art {
  const { w, h } = size(surface)
  const layout = { ...art.layout, [direction]: horizontal }
  const sign = layout.sign
  const offset = { x: 0.5 + 155 / w, y: 0.44 + 230 / h, scale: 0.83 }
  const auto = sign && sign.x === offset.x && sign.y === offset.y && sign.scale === offset.scale
  if (!sign || auto) layout.sign = layout.horizontal && !layout.signHorizontal ? offset : undefined
  return { ...art, layout }
}

export function orientTitle(surface: Surface, art: Art, horizontal: boolean) {
  return orient(surface, art, 'horizontal', horizontal)
}

export function orientSign(surface: Surface, art: Art, horizontal: boolean) {
  return orient(surface, art, 'signHorizontal', horizontal)
}

export function hasOverlap(surface: Surface, art: Art) {
  const layers: Layer[] = art.logo ? ['title', 'sign', 'logo'] : ['title', 'sign']
  const elements = layers.map((layer) => placement(surface, art, layer))
  return elements.some((a, i) =>
    elements
      .slice(i + 1)
      .some(
        (b) => Math.abs(a.x - b.x) * 2 < a.width + b.width && Math.abs(a.y - b.y) * 2 < a.height + b.height,
      ),
  )
}
