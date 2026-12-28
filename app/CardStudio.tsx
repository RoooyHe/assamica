'use client'

import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import type { CardDesign } from '../lib/catalog'

const themes = [
  { name: '月从盒中来', code: 'MID-AUTUMN', base: '#142d49', ink: '#f3cb85', accent: '#597288' },
  { name: '一起走过', code: 'ANNIVERSARY', base: '#183f34', ink: '#e8c787', accent: '#648071' },
  { name: '把今天带走', code: 'KUNMING', base: '#efe8d8', ink: '#1c5447', accent: '#65887b' },
  { name: '岁岁有春', code: 'LUNAR NEW YEAR', base: '#92221e', ink: '#ffdc96', accent: '#e66d41' },
  { name: '焰火迎新', code: 'NEW YEAR', base: '#2b254e', ink: '#ffdb96', accent: '#8d6591' },
  { name: '一叶安康', code: 'DRAGON BOAT', base: '#07534b', ink: '#f6df9d', accent: '#67a078' },
  { name: '星河有约', code: 'QIXI FESTIVAL', base: '#60304b', ink: '#ffdfb5', accent: '#bb7891' },
  { name: '冬日来信', code: 'CHRISTMAS', base: '#153f3a', ink: '#fbe8c7', accent: '#6d9592' },
] as const

type Props = {
  card: CardDesign
  change: (patch: Partial<CardDesign>) => void
  embedded?: boolean
  stageOnly?: boolean
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const lines: string[] = []
  let line = ''
  for (const ch of text) {
    if (ch === '\n' || ctx.measureText(line + ch).width > max) {
      if (line) lines.push(line)
      line = ch === '\n' ? '' : ch
    } else line += ch
  }
  if (line) lines.push(line)
  return lines
}

function cardArt(card: CardDesign, back: boolean) {
  const theme = themes[card.theme] ?? themes[0]
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 760
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height)
  gradient.addColorStop(0, theme.base)
  gradient.addColorStop(0.55, theme.base)
  gradient.addColorStop(1, theme.accent)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.strokeStyle = theme.ink + 'bb'
  ctx.lineWidth = 8
  ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72)
  ctx.strokeStyle = theme.ink + '55'
  ctx.lineWidth = 2
  ctx.strokeRect(58, 58, canvas.width - 116, canvas.height - 116)
  ctx.fillStyle = theme.ink
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '22px Georgia, serif'
  ctx.fillText('A S S A M I C A  ·  ' + theme.code, 600, 102)
  if (back) {
    ctx.font = '34px "Songti SC", "Noto Serif CJK SC", serif'
    const lines = wrapText(ctx, card.back || '写下一句想对收礼人说的话', 850)
    const step = Math.min(62, 360 / Math.max(lines.length, 1))
    lines.forEach((line, i) => ctx.fillText(line, 600, 325 + (i - (lines.length - 1) / 2) * step))
    ctx.font = '30px "Ma Shan Zheng", serif'
    ctx.fillText(card.sign || '品牌落款', 600, 610)
  } else {
    ctx.fillStyle = theme.ink
    ctx.beginPath()
    ctx.arc(600, 285, 112, 0, Math.PI * 2)
    ctx.fillStyle = theme.ink + '24'
    ctx.fill()
    ctx.fillStyle = theme.ink
    ctx.font = '56px "Songti SC", "Noto Serif CJK SC", serif'
    ctx.fillText(card.front || '写一句祝福', 600, 285)
    ctx.font = '30px "Ma Shan Zheng", serif'
    ctx.fillText(card.sign || '品牌落款', 600, 420)
    ctx.font = '22px Georgia, serif'
    ctx.fillText(theme.name, 600, 652)
  }
  return canvas
}

export function CardControls({ card, change }: Pick<Props, 'card' | 'change'>) {
  return (
    <div className="cardControls">
      <p className="muted">选择卡片主题，并填写正面祝福、品牌落款和卡背寄语。</p>
      <div className="cardThemes">
        {themes.map((theme, index) => (
          <button
            type="button"
            key={theme.name}
            aria-pressed={card.theme === index}
            onClick={() => change({ theme: index })}
          >
            <i style={{ background: `linear-gradient(135deg,${theme.base},${theme.accent})` }} />
            {theme.name}
          </button>
        ))}
      </div>
      <div className="cardFields">
        <label>
          随盒卡片
          <select value={card.quantity} onChange={(event) => change({ quantity: Number(event.target.value) })}>
            <option value={0}>不配卡</option>
            <option value={1}>每盒 1 张</option>
            <option value={2}>每盒 2 张</option>
          </select>
        </label>
        <label>
          卡片正面
          <input maxLength={24} value={card.front} onChange={(event) => change({ front: event.target.value })} />
        </label>
        <label>
          品牌落款
          <input maxLength={16} value={card.sign} onChange={(event) => change({ sign: event.target.value })} />
        </label>
        <label>
          卡背寄语
          <textarea maxLength={120} rows={3} value={card.back} onChange={(event) => change({ back: event.target.value })} />
        </label>
      </div>
    </div>
  )
}

export default function CardStudio({ card, change, embedded = false, stageOnly = false }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<{ dispose: () => void; update: (next: CardDesign, nextAngle: number) => void } | null>(null)
  const [angle, setAngle] = useState(0.35)
  const drag = useRef<{ x: number; angle: number } | null>(null)

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const renderer = new T.WebGLRenderer({ canvas: el, antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.shadowMap.enabled = true
    const scene = new T.Scene()
    const camera = new T.PerspectiveCamera(28, 1, 0.1, 100)
    camera.position.set(0, 0.25, stageOnly ? 10.5 : 8.4)
    camera.lookAt(0, 0, 0)
    scene.add(new T.HemisphereLight(0xfff9ee, 0x6b5947, 2.1))
    const key = new T.DirectionalLight(0xfff4da, 2.4)
    key.position.set(-3, 5, 5)
    key.castShadow = true
    scene.add(key)
    const floor = new T.Mesh(
      new T.PlaneGeometry(12, 8),
      new T.ShadowMaterial({ color: 0x3d2d20, opacity: 0.14 }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -2.05
    floor.receiveShadow = true
    scene.add(floor)
    const front = new T.CanvasTexture(cardArt(card, false))
    const back = new T.CanvasTexture(cardArt(card, true))
    front.colorSpace = back.colorSpace = T.SRGBColorSpace
    const side = new T.MeshStandardMaterial({ color: 0xe7d6b9, roughness: 0.82 })
    const body = new T.Mesh(
      new T.BoxGeometry(5.1, 3.25, 0.09),
      [side, side, side, side, new T.MeshStandardMaterial({ map: front, roughness: 0.82 }), new T.MeshStandardMaterial({ map: back, roughness: 0.9 })],
    )
    body.castShadow = body.receiveShadow = true
    const group = new T.Group()
    group.add(body)
    scene.add(group)
    const resize = () => {
      const width = Math.max(el.clientWidth, 1)
      const height = Math.max(el.clientHeight, 1)
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.render(scene, camera)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    const draw = (nextAngle = angle) => {
      group.rotation.y = nextAngle
      group.rotation.x = -0.08
      renderer.render(scene, camera)
    }
    resize()
    draw()
    engine.current = {
      update(next, nextAngle) {
        front.image = cardArt(next, false)
        back.image = cardArt(next, true)
        front.needsUpdate = true
        back.needsUpdate = true
        draw(nextAngle)
      },
      dispose() {
        observer.disconnect()
        front.dispose(); back.dispose(); body.geometry.dispose(); side.dispose()
        for (const material of body.material as T.MeshStandardMaterial[]) material.dispose()
        renderer.dispose()
      },
    }
    return () => {
      engine.current?.dispose()
      engine.current = null
    }
  }, [])

  useEffect(() => {
    engine.current?.update(card, angle)
  }, [card, angle])

  const stage = (
    <div className={'cardStage' + (stageOnly ? ' cardStagePreview' : '')}>
        <canvas
          ref={canvas}
          aria-label="拖动旋转贺卡预览"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = { x: event.clientX, angle }
          }}
          onPointerMove={(event) => {
            if (!drag.current) return
            setAngle(drag.current.angle + (event.clientX - drag.current.x) * 0.012)
          }}
          onPointerUp={() => { drag.current = null }}
        />
        <div className="cardStageTools">
          <button type="button" onClick={() => setAngle(0)}>正面</button>
          <button type="button" onClick={() => setAngle(Math.PI)}>卡背</button>
          <button type="button" onClick={() => setAngle(0.35)}>立体</button>
        </div>
      </div>
  )
  if (stageOnly) return stage
  return (
    <section className={'cardStudio' + (embedded ? ' embedded' : '')} aria-label="贺卡 3D 设计">
      <div className="cardStudioHead">
        <div><h3>随盒贺卡</h3><small>3D 效果示意 · 纸张与印刷以实物为准</small></div>
        <span className="cardBadge">{card.quantity ? `${card.quantity} 张/盒` : '不配卡'}</span>
      </div>
      {stage}
      <CardControls card={card} change={change} />
    </section>
  )
}
