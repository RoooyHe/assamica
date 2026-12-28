import type { Surface } from './placement.ts'
import { themes } from './themes.ts'

type Pen = CanvasRenderingContext2D
const tau = Math.PI * 2

// Draw at print resolution in both the browser and the factory proof renderer.
// Keep the centre clear for the editable title, origin, signature and seal.
export function drawTheme(
  c: Pen, surface: Surface, index: number, base: string, gold: string, horizontal: boolean,
) {
  const theme = themes[index]
  const cake = surface === 'cake'
  const w = surface === 'pair' ? 2280 : 1200
  const edge = cake ? 276 : surface === 'pair' ? 430 : 235
  const accent = base === theme.base ? theme.accent : gold + '65'
  c.save()
  if (surface === 'loose') c.translate(0, 760)
  c.lineCap = 'round'
  c.lineJoin = 'round'

  function at(x: number, y: number, scale: number, rotation: number, paint: () => void) {
    c.save()
    c.translate(x, y)
    c.rotate(rotation)
    c.scale(scale, scale)
    paint()
    c.restore()
  }
  function stroke(width = 3, color = gold) {
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
  function fill(color: string) {
    c.fillStyle = color
    c.fill()
  }
  function oval(x: number, y: number, rx: number, ry: number, color: string, angle = 0) {
    c.beginPath()
    c.ellipse(x, y, rx, ry, angle, 0, tau)
    fill(color)
  }
  function circle(x: number, y: number, radius: number, color: string) {
    oval(x, y, radius, radius, color)
  }
  function line(x: number, y: number, endX: number, endY: number, width = 3, color = gold) {
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(endX, endY)
    stroke(width, color)
  }
  function star(x: number, y: number, r: number) {
    c.beginPath()
    c.moveTo(x, y - r)
    for (const sign of [1, -1]) {
      c.quadraticCurveTo(x, y, x + sign * r * 0.72, y)
      c.quadraticCurveTo(x, y, x, y + sign * r)
    }
    fill(gold)
  }
  function leaf(x: number, y: number, length: number, angle: number, color: string) {
    at(x, y, length / 100, angle, () => {
      c.beginPath()
      c.moveTo(0, 0)
      c.quadraticCurveTo(30, -33, 100, 0)
      c.quadraticCurveTo(30, 33, 0, 0)
      fill(color)
      line(0, 0, 81, 0, 2, base)
    })
  }
  function blossom(x: number, y: number, size: number, petals = 5) {
    at(x, y, size / 30, x, () => {
      for (let i = 0; i < petals; i++) {
        c.rotate(tau / petals)
        oval(0, 16, 10, 14, gold)
        line(0, 0, 0, 16, 1.6, base)
      }
      circle(0, 0, 7, base)
      circle(0, 0, 4, gold)
    })
  }
  function branch(pine = false) {
    c.beginPath()
    c.moveTo(-156, 182)
    c.quadraticCurveTo(-135, 24, 75, -119)
    stroke(8)
    for (let i = 0; i < 5; i++) {
      const t = i / 5
      const x = -156 + 42 * t + 189 * t * t
      const y = 182 - 316 * t + 15 * t * t
      at(x, y, 1 - t * 0.28, -0.78 + t * 0.6 + (i % 2 ? 1.85 : 0), () => {
        line(0, 0, 0, -112, 4)
        if (pine) {
          for (let j = 0; j < 11; j++) {
            for (const sign of [-1, 1]) line(0, -j * 10, sign * (45 - j * 3), -j * 10 - 49, 3, j % 2 ? accent : gold)
          }
          circle(0, -3, 13, '#ce5140')
          circle(21, -16, 10, '#e27950')
        } else {
          leaf(0, -40, 85, -0.48, accent)
          leaf(0, -55, 65, -2.55, gold)
          blossom(0, -97, 34, theme.code === 'MID-AUTUMN' ? 4 : 5)
          blossom(30, -54, 17)
        }
      })
    }
  }
  function bird(x: number, y: number, scale: number, rotation: number, tail: boolean) {
    at(x, y, scale, rotation, () => {
      c.beginPath()
      c.moveTo(-84, -34)
      c.quadraticCurveTo(-35, -47, 0, -4)
      c.quadraticCurveTo(46, -39, 85, -14)
      c.quadraticCurveTo(41, -26, 0, 16)
      c.quadraticCurveTo(-34, -25, -84, -34)
      fill(gold)
      if (tail) {
        oval(0, 7, 26, 11, gold)
        circle(20, 0, 10, gold)
        line(19, 1, 41, 1)
        for (const n of [1, 2]) line(-15, 8, -71, 16 + 11 * n, 5)
      }
    })
  }
  function lantern() {
    line(0, -700, 0, -100, 4)
    oval(0, 0, 111, 99, accent)
    stroke(4)
    for (const r of [37, 77]) {
      c.beginPath()
      c.ellipse(0, 0, r, 99, 0, 0, tau)
      stroke(3)
    }
    for (const side of [-1, 1]) {
      line(-43, side * 98, 43, side * 98, 15)
      line(-32, side * 110, 32, side * 110)
    }
    line(0, 109, 0, 160, 4)
    circle(0, 145, 12, gold)
    for (let n = -4; n <= 4; n++) line(n * 2, 159, n * 5, 222 - Math.abs(n) * 2)
  }
  function firework() {
    for (let i = 0; i < 36; i++) {
      c.rotate(tau / 36)
      const r = i % 2 ? 156 : 126
      line(0, 38, 0, r - 31, 3.5, i % 3 ? gold : accent)
      circle(0, r - 15, 4, gold)
      if (i % 3 === 0) star(0, r + 12, 14)
    }
    star(0, 0, 28)
  }
  function snowflake() {
    for (let i = 0; i < 6; i++) {
      c.rotate(tau / 6)
      line(0, 0, 0, -116, 5)
      for (const side of [-1, 1]) {
        line(0, -68, side * 37, -101, 5)
        line(0, -40, side * 22, -58, 4)
      }
      circle(0, -123, 7, gold)
    }
  }

  // Long contour lines follow the bottom of a wrapper and span both panels of a twin box.
  const wash = c.createLinearGradient(0, 550, 0, 1150)
  wash.addColorStop(0, base + '00')
  wash.addColorStop(1, accent)
  c.globalAlpha = 0.55
  c.fillStyle = wash
  c.fillRect(0, 550, w, 650)
  c.globalAlpha = 1
  for (let i = 0; i < 24; i++) {
    const y = 725 + 13 * i
    c.beginPath()
    c.moveTo(0, y)
    c.bezierCurveTo(w * 0.28, y - 80 + 10 * i, w * 0.3, 892 + i * 6, w * 0.5, 898 + i * 8)
    c.bezierCurveTo(w * 0.81, 932 + i * 7, w * 0.72, y - 198, w, y - 135)
    stroke(i % 6 === 0 ? 3 : 1.6, gold + (i % 6 === 0 ? '9c' : '4f'))
  }
  // Leave a quiet strip behind the printed year and weight.
  const haze = c.createRadialGradient(w / 2, 980, 84, w / 2, 980, 259)
  haze.addColorStop(0, base)
  haze.addColorStop(1, base + '00')
  c.fillStyle = haze
  c.fillRect(w / 2 - 260, 720, 520, 520)
  const scale = cake ? 0.82 : surface === 'pair' ? 1.38 : 1
  const right = w - edge, top = horizontal ? 306 : 395
  const left = horizontal && surface !== 'pair' ? 150 : edge
  const leftScale = horizontal && surface !== 'pair' ? 0.49 : scale
  function sprig(y: number, pine = false) {
    at(horizontal ? left + 30 : edge + 34, horizontal ? 780 : y, leftScale * 0.86, 0, () => branch(pine))
  }
  for (let i = 0; i < 62; i++) {
    const x = (i * 197 + 49) % w, y = (i * i * 17 + 189) % 890 + 68
    if (Math.abs(x - w / 2) < (horizontal ? 380 : 195)) continue
    if (i % 7) circle(x, y, i % 4 + 1, gold + 'a0')
    else star(x, y, 12)
  }
  switch (theme.code) {
    case 'MID-AUTUMN':
      at(right - 26, top, scale, 0, () => {
        for (let i = 0; i < 5; i++) {
          c.beginPath()
          c.arc(0, 0, 132 + i * 15, 0, tau)
          stroke(2, gold + '77')
        }
        circle(0, 0, 113, gold)
        for (let i = 0; i < 7; i++) line(-145 + i * 9, 38 + 9 * i, 111 + i * 12, 38 + 9 * i, 5, base)
      })
      sprig(640)
      break
    case 'ANNIVERSARY':
      for (const x of [left, right]) {
        at(x, x === left ? 656 : top, x === left ? leftScale : scale, 0, () => {
          for (let j = 0; j < 18; j++) {
            c.beginPath()
            for (let i = 0; i <= 108; i++) {
              const t = i * tau / 108
              const r = 16 + j * 9 + (1 + j / 4) * (Math.sin(4 * t + j / 6) + Math.cos(7 * t))
              c.lineTo(r * Math.cos(t), r * Math.sin(t))
            }
            stroke(j % 5 ? 2 : 5, j % 5 ? gold + '9f' : gold)
          }
          leaf(0, 0, 114, -0.92, gold)
          leaf(0, 0, 69, -2.47, gold)
        })
      }
      break
    case 'KUNMING':
      circle(right, top, 99 * scale, '#d68355')
      bird(right - 39, top + 35, scale * 1.26, -0.25, false)
      bird(right + 63, top - 151, scale * 0.73, 0.18, false)
      bird(left, 388, leftScale * 0.91, -0.16, false)
      sprig(713)
      break
    case 'LUNAR NEW YEAR':
      at(right, top, scale, 0, lantern)
      sprig(630)
      at(left + 66, 292, leftScale * 0.46, 0, lantern)
      break
    case 'NEW YEAR':
      at(right, top, scale, 0.05, firework)
      at(left, 572, leftScale * 0.84, 0, firework)
      at(right + 44, 757, scale * 0.51, 0, firework)
      break
    case 'DRAGON BOAT':
      at(right, top + 74, scale, -0.14, () => {
        for (let j = 0; j < 5; j++) leaf(0, 64, 280 - Math.abs(2 - j) * 35, -2.23 + j * 0.36, j % 2 ? gold : accent)
        c.beginPath()
        c.moveTo(-133, 109)
        c.quadraticCurveTo(-130, 10, -14, -99)
        c.quadraticCurveTo(27, -113, 128, 86)
        c.quadraticCurveTo(110, 137, -133, 109)
        fill(base)
        stroke(5)
        c.clip()
        for (let j = 0; j < 17; j++) line(-145, j * 14 - 90, 133, 32 + j * 14, 5, accent)
        line(-98, -36, 80, 144, 11)
        line(99, -30, -142, 85, 9)
      })
      at(left, 604, leftScale, 0, () => {
        c.beginPath()
        c.moveTo(-161, -38)
        c.quadraticCurveTo(0, 60, 147, -58)
        c.quadraticCurveTo(67, 97, -121, 34)
        c.closePath()
        fill(gold)
        for (let i = -2; i <= 2; i++) {
          line(i * 43 - 23, -33, i * 43 + 29, 77, 5)
          oval(i * 43 + 29, 77, 8, 24, gold, -0.47)
        }
        line(124, -24, 124, -143, 5)
        leaf(124, -143, 102, Math.PI, gold)
      })
      break
    case 'QIXI FESTIVAL':
      for (let i = 0; i < 9; i++) {
        c.beginPath()
        c.moveTo(0, 470 + 24 * i)
        c.bezierCurveTo(w * 0.45, 1160, w * 0.61, 891 + 7 * i, w, 134 + i * 27)
        stroke(2, gold + '72')
      }
      at(right, top + 22, scale, 0, () => {
        circle(0, 0, 111, gold)
        circle(-41, -27, 107, base)
        star(3, -40, 29)
        star(-52, 20, 14)
      })
      bird(left, 484, leftScale, -0.22, true)
      at(left + 50, 585, leftScale * 0.75, 0.24, () => {
        c.scale(-1, 1)
        bird(0, 0, 1, 0, true)
      })
      break
    case 'CHRISTMAS':
      sprig(650, true)
      at(right, top, scale, 0.18, snowflake)
      at(right + 72, 681, scale * 0.4, 0, snowflake)
      at(left + 48, 306, leftScale * 0.37, 0.4, snowflake)
      break
  }
  c.restore()
}
