import { z } from 'zod'
import type { Art } from './catalog.ts'
import {
  orientSign,
  orientTitle,
  placeLayer,
  placement,
  size,
  type Layer,
  type Surface,
} from './placement.ts'

const percentage = z.number().min(0).max(100)
const delta = z.number().min(-100).max(100)
const change = z
  .strictObject({
    scale: z.number().min(50).max(160),
    x: percentage,
    y: percentage,
    dx: delta,
    dy: delta,
    dScale: z.number().min(-110).max(110),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0)

export const layoutSchema = z
  .strictObject({
    reset: z.literal(true),
    horizontal: z.boolean(),
    signHorizontal: z.boolean(),
    title: change,
    sign: change,
    logo: change,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0)
export type LayoutEdit = z.infer<typeof layoutSchema>
type Change = z.infer<typeof change>

export function applyLayout(surface: Surface, art: Art, edit: LayoutEdit) {
  let next = edit.reset ? { ...art, layout: undefined } : art
  if (edit.horizontal !== undefined) next = orientTitle(surface, next, edit.horizontal)
  if (edit.signHorizontal !== undefined) next = orientSign(surface, next, edit.signHorizontal)
  const { w, h } = size(surface)
  for (const layer of ['title', 'sign', 'logo'] as const) {
    const op = edit[layer]
    if (!op || (layer === 'logo' && !art.logo)) continue
    const pos = placement(surface, next, layer)
    next = placeLayer(surface, next, layer, {
      x: (op.x === undefined ? pos.x / w : op.x / 100) + (op.dx ?? 0) / 100,
      y: (op.y === undefined ? pos.y / h : op.y / 100) + (op.dy ?? 0) / 100,
      scale: ((op.scale ?? pos.scale * 100) + (op.dScale ?? 0)) / 100,
    })
  }
  return next
}

// Remove literal copy before interpreting words like 云海, 易武 or 年会 as shopping preferences.
export function extractCopy(raw: string) {
  const copy: { title?: string; sign?: string } = {}
  const rest = raw.replace(
    /(标题|品名|文字|文案|落款|署名|写上|印上)\s*(?:的?(?:内容|文字|文案))?\s*(改成|改为|换成|换为|设为|设置为|写成|叫|为|是|写上?|[:：])?\s*(?:[“「"]([^”」"]+)[”」"]|([\p{L}\p{N}· ]+?)(?=落款|署名|[，,。！、；;\n]|$))/gu,
    (all, label: string, verb: string | undefined, quoted: string | undefined, plain: string | undefined) => {
      const content = (quoted ?? plain ?? '').trim()
      const boundary =
        !quoted && verb
          ? content.search(
              /(?<=.)\s*(?=(?:并(?:且)?|再)(?:改|换|用|放大|缩小|往|横排|竖排)|字体|用(?:经典|简约|毛笔)?(?:宋体|黑体|楷体|楷书))/,
            )
          : -1
      const value = boundary < 0 ? content : content.slice(0, boundary)
      const suffix = boundary < 0 ? '' : content.slice(boundary)
      if (!value) return all
      if (
        !quoted &&
        /烫金|彩印|字体|字号|楷书|楷体|毛笔字|宋体|黑体|放大|缩小|大小|大点|小点|[大小]一[点些]|颜色|横排|竖排|横向|竖向|纵向|横着|竖着|居中|对齐|位置|挪|移|向[上下左右]|往[上下左右]|靠[上下左右]|重置|恢复|缩放|加大|减小|变大|变小|调大|调小/.test(
          value,
        )
      )
        return all
      if (
        !quoted &&
        /^(?:用|换|改|的|不要|再|不变|保持|去掉|清空|删除|取消|和|与|尺寸|水平|垂直|排版|设置|设为|在|到|调|放到|放在|放至|朝[上下左右]|正中|横着|竖着|怎么|如何|能否)/.test(
          value,
        )
      )
        return all
      const sign = /落款|署名/.test(label)
      copy[sign ? 'sign' : 'title'] = value
      return (sign ? '落款' : '标题') + suffix
    },
  )
  if (/清空落款|去掉落款|移除落款|删除落款|取消落款|不要落款|落款(?:清空|去掉|删除|取消|不要了)/.test(rest))
    copy.sign = ''
  return { copy, rest }
}

function parseChange(s: string): Change {
  const op: Change = {}
  const absolute = s.match(
    /(?:大小|字号|缩放|比例)(?:设置|调整|改|调|设)?(?:到|至|成|为|[:：])?(\d+(?:\.\d+)?)/,
  )
  const relative = s.match(
    /(放大|缩小|调大|调小|加大|减小|增大|变大|变小|大一点|小一点|大一些|小一些|大点|小点)(到|至|成|为)?(\d+(?:\.\d+)?)?/,
  )
  if (absolute) op.scale = Number(absolute[1])
  else if (relative) {
    const [, word, to, amount] = relative
    if (to && amount) op.scale = Number(amount)
    else op.dScale = (word.includes('小') ? -1 : 1) * Number(amount ?? 10)
  }
  const x = s.match(
    /(?:水平位置|横坐标|水平|横向|x)(?:调整|设置|调|改|设)?(?:到|为|至|成|[:：])?(\d+(?:\.\d+)?)%/i,
  )
  const y = s.match(
    /(?:垂直位置|纵坐标|垂直|纵向|y)(?:调整|设置|调|改|设)?(?:到|为|至|成|[:：])?(\d+(?:\.\d+)?)%/i,
  )
  if (x) op.x = Number(x[1])
  if (y) op.y = Number(y[1])
  if (/居中|正中|(?:移到|放到|放在)中间/.test(s)) {
    if (!/垂直居中|纵向居中/.test(s)) op.x = 50
    if (!/水平居中|横向居中/.test(s)) op.y = 50
  }
  for (const m of s.matchAll(
    /(?:[往向朝]([上下左右]{1,2})(?:移动?|挪|调)?|([上下左右]{1,2})(?:移动?|挪)|(?:移动?到|放到|放在|移至|靠)([上下左右]{1,2}))(\d+(?:\.\d+)?)?%?/g,
  )) {
    const direction = m[1] || m[2] || m[3]
    const step = Number(m[4] ?? 5)
    if (/[左右]/.test(direction)) {
      const left = direction.includes('左')
      if (m[3]) op.x = left ? 0 : 100
      else op.dx = left ? -step : step
    }
    if (/[上下]/.test(direction)) {
      const up = direction.includes('上')
      if (m[3]) op.y = up ? 0 : 100
      else op.dy = up ? -step : step
    }
  }
  return op
}

export function parseLayout(s: string, layer: Layer = 'title'): LayoutEdit | undefined {
  const edit: LayoutEdit = {}
  if (/重置排版|重置布局|恢复(?:默认|初始|原始)?(?:排版|布局)/.test(s)) edit.reset = true
  s = s.replace(
    /(放大|缩小|调大|调小|左移|右移|上移|下移)(标题|品名|文字|文案|落款|署名|logo|标志|标识)/gi,
    '$2$1',
  )
  s = s
    .replace(/(落款|署名)的?(?:文字|文案)/g, '$1')
    .replace(/(^|[,，。；;、]|改成|换成|用)(横排|竖排)的?(落款|署名|标题)/g, '$1$3$2')
  // Each explicit layer starts a new group. Subsequent clauses keep that layer.
  for (const part of s.split(/(?=标题|品名|文字|文案|落款|署名|logo|标志|标识)/i)) {
    if (/^(标题|品名|文字|文案)/.test(part)) layer = 'title'
    if (/^(落款|署名)/.test(part)) layer = 'sign'
    if (/^(logo|标志|标识)/i.test(part)) layer = 'logo'
    const direction = part.match(/[横竖]排|[横纵竖]向(?:排|(?=[,，。；;、]|$))|[横竖]着(?:排|写|印)/)
    if (direction) {
      if (layer === 'logo') throw Error('Logo 是图片，只有标题和落款可以切换横竖排。')
      edit[layer === 'sign' ? 'signHorizontal' : 'horizontal'] = direction[0].startsWith('横')
    }
    for (const clause of part.split(/[,，。；;、]/)) {
      const op = parseChange(clause)
      if (Object.keys(op).length) edit[layer] = { ...edit[layer], ...op }
    }
  }
  if (/标题[和与、及]落款/.test(s)) {
    if (edit.sign) edit.title = { ...edit.sign, ...edit.title }
    if (edit.signHorizontal !== undefined) edit.horizontal ??= edit.signHorizontal
  }
  if (/落款[和与、及]标题/.test(s)) {
    if (edit.title) edit.sign = { ...edit.title, ...edit.sign }
    if (edit.horizontal !== undefined) edit.signHorizontal ??= edit.horizontal
  }
  return Object.keys(edit).length ? edit : undefined
}
