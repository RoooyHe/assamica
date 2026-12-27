import * as T from 'three'
import { printTitle, type Surface } from './artwork'
import type { Art } from './catalog'

// A small studio environment with vertical light panels for reflections as the box turns.
export function softboxes() {
  const w = 256,
    h = 128,
    data = new Float32Array(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w,
        v = y / h
      let light = 0.18 + 0.7 * v
      for (const center of [0.05, 0.36, 0.59, 0.79, 0.96]) {
        light += 3.5 * Math.exp(-(((u - center) / 0.034) ** 2 + ((v - 0.55) / 0.28) ** 4))
      }
      data.set([light, light * 0.98, light * 0.94, 1], (y * w + x) * 4)
    }
  const env = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType)
  env.mapping = T.EquirectangularReflectionMapping
  env.needsUpdate = true
  return env
}

// R: surface height (cotton fibres and uneven folded edges), G: roughness, B: metallic ink.
export function printed(map: T.Texture, kind: Surface, design: Art, env: T.Texture) {
  const canvas = document.createElement('canvas')
  const surface = map.image as HTMLCanvasElement
  const w = (canvas.width = surface.width),
    h = (canvas.height = surface.height)
  const c = canvas.getContext('2d')!
  let seed = 229
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const cake = kind === 'cake'
  const data = c.createImageData(w, h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4
      const grain = (random() + random() - 1) * (cake ? 78 : 33)
      data.data[k] =
        126 + grain + (design.material === 1 ? 40 * (Math.sin(x * 1.047) + Math.cos(y * 1.047)) : 0)
      data.data[k + 1] =
        (cake
          ? 224
          : kind === 'loose'
            ? 137
            : design.material === 2
              ? 88
              : design.material === 1
                ? 231
                : 198) +
        grain * 0.4
      data.data[k + 2] = 0
      data.data[k + 3] = 255
    }
  c.putImageData(data, 0, 0)
  if (cake) {
    c.save()
    c.translate(600, 600)
    for (let i = 0; i < 192; i++) {
      c.rotate(Math.PI / 96)
      const dy = 435 + random() * 112
      const k = random() * 52 - 26
      const fade = c.createLinearGradient(0, dy, 0, 590)
      fade.addColorStop(0, '#7ce00000')
      fade.addColorStop(1, '#25d000')
      c.fillStyle = fade
      c.beginPath()
      c.moveTo(-10, 610)
      c.lineTo(k, dy)
      c.lineTo(8, 610)
      c.fill()
      c.strokeStyle = '#f6e90080'
      c.lineWidth = 3
      c.stroke()
    }
    c.restore()
    for (let i = 0; i < 12000; i++) {
      const x = random() * w,
        y = random() * h,
        d = random() * 22 - 11
      c.strokeStyle = i % 2 ? '#eee00066' : '#1be00055'
      c.lineWidth = random() * 1.2 + 0.4
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo(x + d / 2, y + random() * 5, x + d, y + random() * 12 - 6)
      c.stroke()
    }
  }
  if (design.foil) printTitle(c, design, kind, true)
  const channels = new T.CanvasTexture(canvas)
  channels.anisotropy = 4
  const material = new T.MeshStandardMaterial({
    map,
    bumpMap: channels,
    bumpScale: cake ? 0.029 : design.material === 1 ? 0.036 : 0.011,
    roughnessMap: channels,
    roughness: 1,
    metalnessMap: channels,
    metalness: 0.87,
    envMap: design.foil ? env : null,
    envMapIntensity: 0.94,
  })
  // Direct lights illuminate the paper. The extra softbox reflection belongs only on foil.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_maps>',
      T.ShaderChunk.lights_fragment_maps
        .replace('irradiance += getIBLIrradiance( geometryNormal );', '')
        .replace('radiance += iblRadiance;', 'radiance += iblRadiance * metalnessFactor;'),
    )
  }
  return material
}
