'use client'
import { useEffect, useRef, useState } from 'react'
import { Button } from './ui/button'
import { Accordion } from './ui/accordion'
import { Section } from './ui/section'
import { Upload, ScanLine, RotateCcw, Check, X, Move } from 'lucide-react'
import {
  defaultSignFont,
  fonts,
  maxLogo,
  type Art,
  type Form,
  type Lot,
  type Placement,
  type Logo,
} from '../lib/catalog'
import { drawLayers, drawBackground } from '../lib/artwork'
import {
  type Surface,
  type Layer,
  placement,
  size,
  hasOverlap,
  orientSign,
  orientTitle,
  placeLayer,
} from '../lib/placement'

async function logoFile(file: File): Promise<Logo> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 4 * 1024 * 1024)
    throw Error('请选择 4 MB 以内的 PNG、JPEG 或 WebP。')
  const image = await createImageBitmap(file).catch(() => {
    throw Error('图片无法读取，请重新导出。')
  })
  try {
    const ratio = Math.min(1, maxLogo / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    const w = (canvas.width = Math.max(1, Math.round(image.width * ratio)))
    const h = (canvas.height = Math.max(1, Math.round(image.height * ratio)))
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, w, h)
    const bytes = ctx.getImageData(0, 0, w, h).data
    let raw = ''
    for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
    return { w, h, pixels: btoa(raw) }
  } finally {
    image.close()
  }
}
const names = { title: '标题', sign: '落款', logo: 'Logo' }
type Props = {
  label?: string
  surface: Surface
  lot: Lot
  form: Form
  art: Art
  change: (part: Partial<Art>, layer: Layer) => void
}
export default function ArtEditor({ label, surface, lot, form, art, change }: Props) {
  const [draft, edit] = useState(art),
    [key, pick] = useState<Layer>('title'),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    background = useRef<HTMLCanvasElement | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const start = useRef<{ x: number; y: number; layer: Layer; pos: Placement } | null>(null)
  const [open, show] = useState(false)
  const { w, h } = size(surface)
  const layers: Layer[] = draft.logo ? ['title', 'sign', 'logo'] : ['title', 'sign']
  const active = placement(surface, draft, key)
  const elements = layers.map((l) => ({ layer: l, ...placement(surface, draft, l) }))
  const clash = hasOverlap(surface, draft)
  useEffect(() => {
    if (!open) return
    const bg = (background.current = document.createElement('canvas'))
    bg.width = w
    bg.height = h
    drawBackground(bg.getContext('2d', { willReadFrequently: true })!, surface, draft)
  }, [
    open,
    w,
    h,
    surface,
    draft.color,
    draft.pattern,
    draft.material,
    draft.background,
    draft.layout?.horizontal,
  ])
  useEffect(() => {
    if (!open || !canvas.current || !background.current) return
    const ctx = canvas.current.getContext('2d')!
    ctx.drawImage(background.current, 0, 0)
    drawLayers(ctx, surface, draft, lot, form)
  }, [open, draft, lot, form, surface])
  function update(layer: Layer, part: Partial<Placement>) {
    edit(placeLayer(surface, draft, layer, part))
  }
  async function upload(input: HTMLInputElement, isBackground = false) {
    const image = input.files?.[0]
    if (!image) return
    input.value = ''
    wait(true)
    fail('')
    try {
      const logo = await logoFile(image)
      if (isBackground) {
        edit((old) => ({ ...old, background: logo }))
        return
      }
      edit((old) => ({ ...old, logo }))
      pick('logo')
    } catch (e) {
      fail(e instanceof Error ? e.message : '图片无法读取。')
    } finally {
      wait(false)
    }
  }
  function close() {
    dialog.current?.close()
    show(false)
    background.current = null
  }
  const bgFile = useRef<HTMLInputElement>(null)
  const horizontal = key === 'sign' ? !!draft.layout?.signHorizontal : !!draft.layout?.horizontal
  return (
    <>
      <button
        className="artLaunch"
        onClick={() => {
          edit(art)
          pick(art.logo ? 'logo' : 'title')
          fail('')
          show(true)
          dialog.current?.showModal()
        }}
      >
        <ScanLine />
        <span>{label ?? 'Logo、背景与排版'}</span>
        {art.logo || art.background ? <span>已自定义</span> : <span>编辑</span>}
      </button>
      <dialog
        className="artDialog"
        aria-label="Logo、背景与排版"
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault()
          if (!busy) close()
        }}
      >
        <div className="dialogTitle">
          <h2>
            {surface === 'pair'
              ? '双饼盒盖'
              : surface === 'box'
                ? '礼盒'
                : surface === 'cake'
                  ? '棉纸'
                  : '独立袋'}
            排版
          </h2>
          <button className="icon" aria-label="取消排版" disabled={busy} onClick={close}>
            <X />
          </button>
        </div>
        {open && (
          <div className="artWorkspace">
            <div className="board">
              <div className={'printSheet ' + surface} style={{ aspectRatio: w + '/' + h }}>
                <canvas ref={canvas} width={w} height={h} />
                {elements.map(({ layer, x, y, width, height }) => (
                  <button
                    key={layer}
                    className="handle"
                    aria-label={'拖动' + names[layer]}
                    aria-pressed={layer === key}
                    style={{
                      left: (x / w) * 100 + '%',
                      top: (y / h) * 100 + '%',
                      width: (width / w) * 100 + '%',
                      height: (height / h) * 100 + '%',
                    }}
                    onClick={() => pick(layer)}
                    onPointerDown={(e) => {
                      pick(layer)
                      e.currentTarget.setPointerCapture(e.pointerId)
                      start.current = {
                        layer,
                        x: e.clientX,
                        y: e.clientY,
                        pos: { x: x / w, y: y / h, scale: placement(surface, draft, layer).scale },
                      }
                    }}
                    onPointerMove={(e) => {
                      const ref = start.current
                      if (!ref || ref.layer !== layer || !canvas.current) return
                      const rect = canvas.current.getBoundingClientRect()
                      update(layer, {
                        x: ref.pos.x + (e.clientX - ref.x) / rect.width,
                        y: ref.pos.y + (e.clientY - ref.y) / rect.height,
                      })
                    }}
                    onLostPointerCapture={() => {
                      start.current = null
                    }}
                    onKeyDown={(e) => {
                      if (!e.key.startsWith('Arrow')) return
                      e.preventDefault()
                      pick(layer)
                      update(layer, {
                        x: x / w + (e.key === 'ArrowLeft' ? -0.01 : e.key === 'ArrowRight' ? 0.01 : 0),
                        y: y / h + (e.key === 'ArrowUp' ? -0.01 : e.key === 'ArrowDown' ? 0.01 : 0),
                      })
                    }}
                  />
                ))}
              </div>
              <p>
                <Move />
                拖动元素调整位置，方向键可微调
              </p>
            </div>
            <div className="artTools">
              <Accordion type="single" collapsible className="folds">
                <Section
                  value="assets"
                  title="Logo 与背景"
                  summary={draft.logo || draft.background ? '已上传' : '上传图片'}
                >
                  <div className="uploadRow">
                    <input
                      type="file"
                      ref={file}
                      hidden
                      accept="image/png,image/jpeg,image/webp"
                      aria-label="选择企业 Logo"
                      onChange={(e) => upload(e.currentTarget)}
                    />
                    <button className="artLaunch" disabled={busy} onClick={() => file.current?.click()}>
                      <Upload />
                      {busy ? '读取中…' : draft.logo ? '更换 Logo' : '上传企业 Logo'}
                    </button>
                    {draft.logo && (
                      <button
                        disabled={busy}
                        onClick={() => {
                          edit({ ...draft, logo: undefined })
                          pick('title')
                        }}
                      >
                        移除
                      </button>
                    )}
                  </div>
                  <p className="muted">PNG、JPEG 或 WebP，最大 4 MB。推荐透明背景。</p>
                  <div className="uploadRow">
                    <input
                      type="file"
                      hidden
                      ref={bgFile}
                      accept="image/png,image/jpeg,image/webp"
                      aria-label="选择背景图"
                      onChange={(e) => upload(e.currentTarget, true)}
                    />
                    <button disabled={busy} className="artLaunch" onClick={() => bgFile.current?.click()}>
                      <Upload />
                      {draft.background ? '更换背景图' : '上传背景图'}
                    </button>
                    {draft.background && (
                      <button disabled={busy} onClick={() => edit({ ...draft, background: undefined })}>
                        恢复图案
                      </button>
                    )}
                  </div>
                  <p className="muted">背景居中裁切，长边最多 320 像素。选模板可恢复图案。</p>
                </Section>
              </Accordion>
              {error && <p role="alert">{error}</p>}
              <div className="choices" style={{ gridTemplateColumns: 'repeat(' + layers.length + ',1fr)' }}>
                {layers.map((l) => (
                  <button key={l} aria-pressed={key === l} onClick={() => pick(l)}>
                    {names[l]}
                  </button>
                ))}
              </div>
              {key === 'sign' && (
                <div
                  className="choices"
                  role="group"
                  aria-label="落款字体"
                  style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}
                >
                  {fonts.map((font, i) => (
                    <button
                      key={font}
                      aria-pressed={(draft.signFont ?? defaultSignFont) === i}
                      onClick={() => edit({ ...draft, signFont: i })}
                    >
                      {font}
                    </button>
                  ))}
                </div>
              )}
              {key !== 'logo' && (
                <div className="choices" role="group" aria-label={names[key] + '方向'}>
                  {['竖排', '横排'].map((t, i) => (
                    <button
                      key={t}
                      aria-pressed={horizontal === !!i}
                      onClick={() =>
                        edit(
                          key === 'sign' ? orientSign(surface, draft, !!i) : orientTitle(surface, draft, !!i),
                        )
                      }
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
              {(['scale', 'x', 'y'] as const).map((k, i) => {
                const val = Math.round(100 * [active.scale, active.x / w, active.y / h][i])
                return (
                  <label key={k}>
                    <span>
                      {['大小', '水平位置', '垂直位置'][i]}
                      <b>{val}%</b>
                    </span>
                    <input
                      aria-label={['大小', '水平位置', '垂直位置'][i]}
                      type="range"
                      min={i ? 0 : 50}
                      max={i ? 100 : 160}
                      value={val}
                      onChange={(e) => update(key, { [k]: e.target.valueAsNumber / 100 })}
                    />
                  </label>
                )
              })}
              {clash && <p role="alert">元素有重叠，请检查排版。</p>}
              <div className="artEnd">
                <button onClick={() => edit({ ...draft, layout: undefined })}>
                  <RotateCcw />
                  重置排版
                </button>
                <Button
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    change(
                      {
                        logo: draft.logo,
                        background: draft.background,
                        layout: draft.layout,
                        signFont: draft.signFont,
                      },
                      key,
                    )
                    close()
                  }}
                >
                  <Check />
                  应用设计
                </Button>
              </div>
            </div>
          </div>
        )}
      </dialog>
    </>
  )
}
