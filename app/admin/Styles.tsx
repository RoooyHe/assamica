import { useEffect, useRef, useState } from 'react'
import { type Catalog, type Preset, fonts, patterns, palettes, presetSchema } from '../../lib/catalog'
import { artwork } from '../../lib/artwork'

export default function Styles({ book, stage }: { book: Catalog; stage: (book: Catalog) => void }) {
  const [index, select] = useState(0)
  const [draft, edit] = useState<Preset>(book.templates[0])
  useEffect(() => {
    if (!book.templates[index]) {
      select(0)
      edit(book.templates[0])
    } else edit(book.templates[index])
  }, [book.templates])
  const preview = useRef<HTMLCanvasElement>(null)
  const list = book.templates
  const valid =
    presetSchema.safeParse(draft).success &&
    !list.some((t, i) => i !== index && t.name === draft.name.trim())
  useEffect(() => {
    const ctx = preview.current!.getContext('2d')!
    const source = artwork(
      'cake',
      { ...draft, title: draft.name.trim().slice(0, 6) || '新模板', sign: '春茶纪念' },
      book.lots[0],
      'cake',
    )
    ctx.drawImage(source, 0, 0, 400, 400)
  }, [draft, book])
  function choose(i: number) {
    select(i)
    edit(list[i] ?? { name: '', color: 0, pattern: 0, font: 0 })
  }
  return (
    <div className="pricing">
      <h3>包装模板 · {list.length} / 12</h3>
      <p className="sub">应用到单品和盒盖。只更改配色、图案和字体，不改变已保存的方案。</p>
      <div className="styleTabs">
        {list.map((item, i) => (
          <button key={item.name} aria-pressed={index === i} onClick={() => choose(i)}>
            {item.name}
          </button>
        ))}
        {list.length < 12 && <button onClick={() => choose(list.length)}>＋ 新增模板</button>}
      </div>
      <div className="styleBody">
        <canvas ref={preview} width="400" height="400" aria-label="模板预览" />
        <div className="fields">
          <label>
            模板名称
            <input
              value={draft.name}
              maxLength={8}
              onChange={(e) => edit({ ...draft, name: e.target.value })}
            />
          </label>
          {(['color', 'pattern', 'font'] as const).map((key, i) => (
            <label key={key}>
              {['配色', '图案', '字体'][i]}
              <select
                value={draft[key]}
                onChange={(e) => edit({ ...draft, [key]: Number(e.target.value) })}
              >
                {[palettes.map((p) => p.name), patterns, fonts][i].map((v, j) => (
                  <option value={j} key={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>
      {!valid && <p className="sub">请输入不重复的名称，限中文、字母、数字、空格与间隔号。</p>}
      <div className="btns">
        {index < list.length && list.length > 1 && (
          <button
            onClick={() => {
              const templates = list.filter((_, i) => index !== i)
              stage({ ...book, templates })
              select(0)
              edit(templates[0])
            }}
          >
            移除模板
          </button>
        )}
        <button
          disabled={!valid}
          className="primary"
          onClick={() => {
            const templates = list.slice()
            templates[index] = presetSchema.parse(draft)
            stage({ ...book, templates })
          }}
        >
          保存模板到草稿
        </button>
      </div>
    </div>
  )
}
