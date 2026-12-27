import { useEffect, useRef } from 'react'
import type { Art, Form, Lot } from '../lib/catalog'
import { artwork, type Surface } from '../lib/artwork'

export default function Templates({
  presets,
  surface,
  lot,
  form,
  change,
  art,
}: {
  presets: import('../lib/catalog').Preset[]
  art: Art
  surface: Surface
  lot: Lot
  form: Form
  change: (part: Partial<Art>) => void
}) {
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let stopped = false
    const nodes = row.current!.querySelectorAll('canvas')
    let i = 0
    function next() {
      if (stopped || i === presets.length) return
      const p = presets[i],
        canvas = nodes[i++]
      const source = artwork(surface, { ...p, title: p.name, sign: '普洱茶' }, lot, form)
      canvas.width = 196
      canvas.height = (196 * source.height) / source.width
      canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height)
      timer = window.setTimeout(next, 25)
    }
    let timer = window.setTimeout(next, 100)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [surface, form, lot.id, lot.mixed, presets])
  return (
    <div className="field">
      <span>
        风格模板　<small>保留文案、排版与工艺</small>
      </span>
      <div className={'presets ' + surface} ref={row}>
        {presets.map(({ name, color, pattern, font }) => (
          <button
            aria-pressed={
              !art.background && art.pattern === pattern && art.font === font && art.color === color
            }
            key={name}
            onClick={() => change({ color, pattern, font, background: undefined })}
          >
            <canvas aria-hidden />
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}
