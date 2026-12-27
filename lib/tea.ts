import * as T from 'three'

// Curved stems, rolled strips and pale tips use the same paths for colour and relief.
export function teaMaterial(ripe: boolean) {
  let seed = ripe ? 8731 : 319
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const sheet = () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1536
    return canvas.getContext('2d')!
  }
  const face = sheet(),
    bump = sheet()
  face.fillStyle = ripe ? '#26160e' : '#302a18'
  face.fillRect(0, 0, 1536, 1536)
  bump.fillStyle = '#131313'
  bump.fillRect(0, 0, 1536, 1536)
  const colors = ripe
    ? ['#342018', '#43251a', '#633b28', '#231713', '#39241b', '#8a5230', '#5b3020']
    : ['#706348', '#45432b', '#52432e', '#827150', '#3d3526', '#514b39', '#64533b']
  for (let i = 0; i < 29000; i++) {
    const x = rand() * 1536,
      y = rand() * 1536
    const angle = rand() * Math.PI * 2,
      dx = Math.cos(angle),
      dy = Math.sin(angle)
    const len = 9 + Math.pow(rand(), 2) * 95,
      bend = (rand() - 0.5) * len * 0.92
    const tip = rand() > 0.958
    const w = tip ? 1 + rand() * 4 : 2 + rand() * 11
    const colour = tip ? (ripe ? '#be8653' : '#d6c495') : colors[Math.floor(rand() * colors.length)]
    const path = new Path2D()
    path.moveTo(x, y)
    path.quadraticCurveTo(
      x + dx * len * 0.54 - dy * bend,
      y + dy * len * 0.54 + dx * bend,
      x + dx * len,
      y + dy * len,
    )
    function stroke(ctx: CanvasRenderingContext2D, col: string, width: number) {
      ctx.lineWidth = width
      ctx.strokeStyle = col
      ctx.stroke(path)
    }
    stroke(face, '#100800ba', w + 3)
    stroke(face, colour, w)
    stroke(face, i % 3 ? '#ebc39838' : '#1b110b88', w * 0.34)
    stroke(bump, '#272727', w + 3)
    stroke(bump, '#909090', w)
    stroke(bump, '#bbb', w * 0.4)
  }
  const map = new T.CanvasTexture(face.canvas)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshStandardMaterial({
    map,
    bumpMap: new T.CanvasTexture(bump.canvas),
    bumpScale: 0.065,
    roughness: 0.94,
  })
}
