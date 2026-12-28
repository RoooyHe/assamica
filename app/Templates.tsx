import { useEffect, useRef, useState } from 'react'
import type { Art, Form, Lot, Preset } from '../lib/catalog'
import { drawBackground, drawLayers, size, type Surface } from '../lib/artwork'
import { themes, themePresets, themeStart } from '../lib/themes'

export default function Templates({
  presets, surface, lot, form, change, art, applySet,
}: {
  presets: Preset[]
  art: Art
  surface: Surface
  lot: Lot
  form: Form
  change: (part: Partial<Art>) => void
  applySet?: (index: number) => void
}) {
  const [seasonal, setSeasonal] = useState(true)
  const row = useRef<HTMLDivElement>(null)
  const list = seasonal ? themePresets : presets
  const selected = art.background ? -1 : art.pattern - themeStart
  useEffect(() => {
    const { w, h } = size(surface)
    const nodes = row.current!.querySelectorAll('canvas')
    list.forEach((preset, index) => {
      const canvas = nodes[index]
      canvas.width = 196
      canvas.height = Math.round(196 * h / w)
      const ctx = canvas.getContext('2d')!
      ctx.scale(canvas.width / w, canvas.height / h)
      const sample = { ...preset, title: preset.name, sign: '普洱茶' }
      // Paper grain is only needed in the full preview and proofs.
      drawBackground(ctx, surface, sample, false, undefined, false)
      drawLayers(ctx, surface, sample, lot, form)
    })
  }, [surface, form, lot.id, lot.mixed, lot.sachet?.grams, lot.sachet?.perBox, list])
  return (
    <div className="field">
      <div className="presetTabs" role="group" aria-label="风格模板">
        <button type="button" aria-pressed={seasonal} onClick={() => setSeasonal(true)}>节日与纪念日</button>
        <button type="button" aria-pressed={!seasonal} onClick={() => setSeasonal(false)}>经典模板</button>
      </div>
      <div className={'presets ' + surface + (seasonal ? ' seasonal' : '')} ref={row}>
        {list.map(({ name, color, pattern, font }, index) => (
          <button
            type="button"
            aria-pressed={!art.background && art.pattern === pattern && art.font === font && art.color === color}
            key={name}
            onClick={() => {
              if (art.background && !window.confirm('选择模板会替换当前包装的自定义背景，继续应用吗？')) return
              change({ color, pattern, font, background: undefined })
            }}
          >
            <canvas aria-hidden />
            {seasonal && <strong>{themes[index].occasion}</strong>}
            <span>{name}</span>
          </button>
        ))}
      </div>
      {seasonal && applySet && (
        selected >= 0 ? (
          <button type="button" className="applySet" onClick={() => applySet(selected)}>
            应用整套「{themes[selected].name}」 · {form === 'cake' ? '棉纸' : '茶袋'}、礼盒和贺卡
          </button>
        ) : <small className="muted">点选模板更换当前包装，也可以再将同款应用到整套茶礼。</small>
      )}
    </div>
  )
}
