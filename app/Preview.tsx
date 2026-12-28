'use client'
import { useEffect, useRef, useState } from 'react'
import { brandName } from '../lib/brand'
import {
  Minus,
  Plus,
  RotateCcw,
  Ellipsis,
  Download,
  Layers,
  Scan,
  Shrink,
  PackageOpen,
  Package,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu'
import { Button } from './ui/button'
import type { Config } from '../lib/catalog'
import { printLot, forms, type CardDesign, type Lot } from '../lib/catalog'
import type { Pose, studio, View } from '../lib/scene'
import { artwork, gussetArtwork } from '../lib/artwork'
import { bagAngle } from '../lib/placement'
import CardStudio from './CardStudio'

const home: Pose = { yaw: 0, pitch: 0, zoom: 1 }
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
export default function Preview({
  config,
  lot,
  second,
  focusSecond,
  view,
  show,
  card,
  changeCard,
  cardPreview,
  onCardPreviewChange,
}: {
  second?: Lot
  focusSecond: boolean
  config: Config
  lot: Lot
  view: View
  show: (v: View) => void
  card: CardDesign
  changeCard: (patch: Partial<CardDesign>) => void
  cardPreview: boolean
  onCardPreviewChange: (selected: boolean) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    flat = useRef<HTMLDivElement>(null)
  const engine = useRef<ReturnType<typeof studio> | null>(null)
  const [ready, setReady] = useState(false),
    [failed, fail] = useState(false),
    [rev, refresh] = useState(0)
  const [full, expand] = useState(false)
  const pose = useRef(home),
    drag = useRef<{ x: number; y: number; start: Pose } | null>(null)
  const [sleeve, setSleeve] = useState(false)
  const [unwrapped, unwrap] = useState(false)
  const [override, overrideSecond] = useState<boolean | null>(null)
  const cardSelected = cardPreview && !!config.gift
  useEffect(() => {
    unwrap(false)
    overrideSecond(null)
    if (!config.gift && cardPreview) onCardPreviewChange(false)
  }, [view, focusSecond, config.form, config.gift, config.pair, config.inner, config.secondArt, config.second, cardPreview, onCardPreviewChange])
  const right = !!(config.secondArt || second) && (override ?? focusSecond)
  const pack = forms[config.form]
  const actual = failed ? 'flat' : view
  function move(next: Pose) {
    pose.current = next
    engine.current?.move(next)
  }
  useEffect(() => {
    let active = true
    document.fonts
      .load('140px "Ma Shan Zheng"', brandName + '云山藏韵')
      .then(() => {
        if (active) refresh(1)
      })
      .catch(() => {})
    import('../lib/scene')
      .then(({ studio }) => {
        if (active && canvas.current) {
          engine.current = studio(canvas.current)
          setReady(true)
        }
      })
      .catch(() => {
        if (active) fail(true)
      })
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') expand(false)
    }
    window.addEventListener('keydown', key)
    return () => {
      active = false
      window.removeEventListener('keydown', key)
      engine.current?.dispose()
      engine.current = null
    }
  }, [cardSelected])
  useEffect(() => {
    const current = canvas.current
    function fallback(e: Event) {
      e.preventDefault()
      fail(true)
    }
    current?.addEventListener('webglcontextlost', fallback)
    return () => current?.removeEventListener('webglcontextlost', fallback)
  }, [])
  useEffect(() => {
    pose.current = home
  }, [actual, config.form])
  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        if (actual === 'flat' && flat.current) {
          const sheets = [
            artwork(config.form, config.inner, config.secondArt ? lot : printLot(lot, config), config.form),
          ]
          if (config.form === 'loose')
            sheets.push(
              gussetArtwork(config.inner),
              artwork('loose', config.inner, printLot(lot, config), 'loose', true),
            )
          if (config.secondArt) sheets.push(artwork('cake', config.secondArt, second ?? lot, 'cake'))
          if (config.gift)
            sheets.push(
              artwork(config.pair ? 'pair' : 'box', config.gift, printLot(lot, config), config.form),
            )
          flat.current.replaceChildren(...sheets)
        } else if (ready) {
          try {
            if (actual === 'inner' && config.form === 'cake') {
              const solo: Config = {
                ...config,
                inner: right && config.secondArt ? config.secondArt : config.inner,
                gift: null,
                pair: false,
                second: undefined,
                secondArt: undefined,
              }
              engine.current?.update(
                solo,
                config.secondArt || unwrapped ? (right ? (second ?? lot) : lot) : printLot(lot, config),
                actual,
                pose.current,
                rev,
                undefined,
                unwrapped,
              )
            } else engine.current?.update(config, lot, actual, pose.current, rev, second, false, sleeve)
          } catch {
            fail(true)
          }
        }
      },
      actual === 'inner' || actual === 'box' ? 85 : 0,
    )
    return () => window.clearTimeout(timer)
  }, [actual, ready, rev, config, lot, second, unwrapped, right, sleeve])
  const choices: [View | 'card', string][] = [
    ...(config.gift ? [['all', '组合'] as [View, string]] : []),
    ['inner', pack.name],
    ...(config.gift ? [['box', '礼盒'] as [View, string]] : []),
    ['flat', '平面稿'],
    ...(config.gift ? [['card', '随盒贺卡'] as [View | 'card', string]] : []),
  ]
  return (
    <section className={'preview' + (full ? ' full' : '')} aria-label="包装预览">
      <div className="ambient" />
      <div className={'previewActions' + (cardSelected ? ' cardPreviewActions' : '')}>
        {!cardSelected && <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="预览工具">
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={8}>
            {actual !== 'flat' && (
              <>
                <DropdownMenuItem
                  onSelect={(e) => {
                    e.preventDefault()
                    move({ ...pose.current, zoom: Math.min(2, pose.current.zoom + 0.15) })
                  }}
                >
                  <Plus />
                  放大
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={(e) => {
                    e.preventDefault()
                    move({ ...pose.current, zoom: Math.max(0.6, pose.current.zoom - 0.15) })
                  }}
                >
                  <Minus />
                  缩小
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => move(home)}>
                  <RotateCcw />
                  还原视角
                </DropdownMenuItem>
              </>
            )}
            {actual === 'inner' && config.form === 'loose' && (
              <DropdownMenuItem onSelect={() => setSleeve(!sleeve)}>
                <Layers />
                {sleeve ? '隐藏透明外盒' : '显示透明外盒'}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              disabled={!ready && !failed}
              onSelect={() => {
                const sheets =
                  actual === 'flat'
                    ? Array.from(flat.current!.querySelectorAll('canvas'))
                    : [engine.current!.snapshot()]
                const out = document.createElement('canvas')
                out.width = sheets.reduce((v, c) => v + c.width, 0)
                out.height = Math.max(...sheets.map((c) => c.height))
                let x = 0
                for (const c of sheets) {
                  out.getContext('2d')!.drawImage(c, x, (out.height - c.height) / 2)
                  x += c.width
                }
                out.toBlob((blob) => {
                  if (!blob) return
                  const a = document.createElement('a')
                  a.href = URL.createObjectURL(blob)
                  a.download = config.inner.title + '-' + actual + '.png'
                  a.click()
                  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
                })
              }}
            >
              <Download />
              导出 PNG
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>}
        <Button
          variant="ghost"
          size="icon"
          aria-label={full ? '退出全屏' : '全屏预览'}
          onClick={() => expand(!full)}
        >
          {full ? <Shrink /> : <Scan />}
        </Button>
      </div>
      {cardSelected ? (
        <div className="viewport cardPreviewViewport">
          <CardStudio card={card} change={changeCard} stageOnly />
        </div>
      ) : <div className={actual === 'inner' && config.form === 'loose' ? 'viewport loose' : 'viewport'}>
        {!ready && !failed && <div className="loading">正在载入包装…</div>}
        <canvas
          ref={canvas}
          className="model"
          aria-label="拖动旋转包装，方向键调整角度"
          tabIndex={0}
          hidden={actual === 'flat'}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, y: e.clientY, start: pose.current }
          }}
          onLostPointerCapture={() => (drag.current = null)}
          onPointerMove={(e) => {
            if (!drag.current) return
            const { x, y, start } = drag.current
            move({
              ...start,
              yaw: start.yaw + (e.clientX - x) * 0.009,
              pitch: clamp(start.pitch + (e.clientY - y) * 0.006, -0.22, 0.82),
            })
          }}
          onKeyDown={(e) => {
            if (!e.key.startsWith('Arrow')) return
            e.preventDefault()
            const p = pose.current
            move({
              ...p,
              yaw: p.yaw + (e.key === 'ArrowRight' ? 0.2 : e.key === 'ArrowLeft' ? -0.2 : 0),
              pitch: clamp(
                p.pitch + (e.key === 'ArrowUp' ? 0.1 : e.key === 'ArrowDown' ? -0.1 : 0),
                -0.22,
                0.82,
              ),
            })
          }}
        />
        <div className={'sheets ' + config.form} ref={flat} hidden={actual !== 'flat'} />
      </div>}
      {!cardSelected && actual === 'inner' && config.form === 'cake' && (
        <div className="cakeTools">
          {(config.secondArt || (second && unwrapped)) && (
            <button onClick={() => overrideSecond(!right)}>
              {right ? '切换至第一饼' : '切换至第二饼'}
            </button>
          )}
          <button aria-pressed={unwrapped} onClick={() => unwrap(!unwrapped)}>
            {unwrapped ? '包回棉纸' : '查看裸饼'}
          </button>
        </div>
      )}
      {!cardSelected && actual === 'inner' && config.form === 'loose' && (
        <div className="cakeTools bagTools">
          <button onClick={() => move({ ...pose.current, yaw: -bagAngle, pitch: -0.16 })}>正面</button>
          <button onClick={() => move({ ...pose.current, yaw: Math.PI / 2 - bagAngle, pitch: -0.22 })}>
            侧面
          </button>
          <button onClick={() => move({ ...pose.current, yaw: Math.PI - bagAngle, pitch: -0.16 })}>
            背面
          </button>
          {sleeve && (
            <button aria-label="隐藏透明外盒" aria-pressed onClick={() => setSleeve(false)}>
              <Layers />
            </button>
          )}
        </div>
      )}
      {!cardSelected && config.gift && (actual === 'box' || actual === 'open' || actual === 'all') && (
        <button
          className="unbox"
          aria-pressed={actual === 'open'}
          onClick={() => show(actual === 'open' ? 'box' : 'open')}
        >
          {actual === 'open' ? (
            <>
              <Package />
              合上礼盒
            </>
          ) : (
            <>
              <PackageOpen />
              打开礼盒
            </>
          )}
        </button>
      )}
      {!failed && (
        <div className="switcher">
          {choices.map(([v, label]) => (
            <button
              key={v}
              aria-pressed={cardSelected ? v === 'card' : v === actual || (v === 'box' && actual === 'open')}
              onClick={() => {
                if (v === 'card') onCardPreviewChange(true)
                else {
                  onCardPreviewChange(false)
                  show(v)
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
