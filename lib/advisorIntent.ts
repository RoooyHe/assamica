import { z } from 'zod'
import { inquiryFields } from './inquiry.ts'
import { extractCopy, layoutSchema, parseLayout } from './advisorLayout.ts'
import type { Layer } from './placement.ts'
import { fonts, materials, palettes, patterns, type Catalog } from './catalog.ts'

const text = z
  .string()
  .trim()
  .min(1)
  .max(30)
  .regex(/^[^\r\n]+$/)
const amount = z.number().positive().max(100000000)
export const intentSchema = z
  .object({
    quantity: z.number().int(),
    total: amount,
    unit: amount,
    clearBudget: z.boolean(),
    form: z.enum(['cake', 'loose']),
    pair: z.boolean(),
    boxed: z.boolean(),
    grams: z.number().int(),
    perBox: z.number().int(),
    origin: text,
    process: z.enum(['生茶', '熟茶']),
    year: z.number().int(),
    color: z.enum(palettes.map((p) => p.name)),
    pattern: z.enum(patterns),
    font: z.enum(fonts),
    signFont: z.enum(fonts),
    material: z.enum(materials),
    foil: z.boolean(),
    surface: z.enum(['inner', 'box', 'both', 'first', 'second']),
    title: text,
    sign: z.union([text, z.literal('')]),
    layout: layoutSchema,
    logo: z.enum(['larger', 'smaller']),
    view: z.enum(['all', 'open', 'box', 'inner', 'flat']),
    ...inquiryFields,
    newInquiry: z.boolean(),
    clearReview: z.boolean(),
    sample: z.boolean(),
    date: z.iso.date(),
    recommend: z.boolean(),
    option: z.number().int().min(1).max(3),
  })
  .partial()
  .strict()
export type Intent = z.infer<typeof intentSchema>

// Keep explicit local edits when the model only returns part of a compound request.
export function mergeDesign(local: Intent, model: Intent): Intent {
  const result = { ...model }
  // Never let a partial model response turn a bag count into a new order or erase a date.
  if (local.perBox !== undefined && local.quantity === undefined) delete result.quantity
  if (local.quantity !== undefined && !local.form && !local.perBox && !local.grams) {
    delete result.form
    delete result.perBox
    delete result.grams
    delete result.pair
  }
  if ((local.reviewDate || local.clearReview) && !local.date) delete result.date
  if (local.date && !local.reviewDate) delete result.reviewDate
  if (!local.newInquiry) delete result.newInquiry
  if (local.newInquiry) return local
  for (const key of ['quantity', 'perBox', 'grams', 'form', 'boxed', 'sample', 'date', 'clearReview',
    ...Object.keys(inquiryFields)] as (keyof Intent)[])
    if (local[key] !== undefined) Object.assign(result, { [key]: local[key] })
  if (local.font || local.signFont) {
    // Older models may return a signature font as the title font or as literal text.
    const fontName = /^(毛笔楷书|经典宋体|简约黑体|楷书|楷体|毛笔字|宋体|黑体)$/
    if (fontName.test(model.title ?? '')) delete result.title
    if (fontName.test(model.sign ?? '')) delete result.sign
    if (!local.font && model.font === local.signFont) delete result.font
    if (!local.signFont && model.signFont === local.font) delete result.signFont
  }
  for (const key of ['title', 'sign', 'font', 'signFont', 'surface'] as const)
    if (local[key] !== undefined) Object.assign(result, { [key]: local[key] })
  if (local.layout) {
    result.layout = { ...model.layout, ...local.layout }
    if (local.layout.signHorizontal !== undefined || local.layout.horizontal !== undefined) {
      if (local.layout.horizontal === undefined) delete result.layout.horizontal
      if (local.layout.signHorizontal === undefined) delete result.layout.signHorizontal
      for (const key of ['title', 'sign'] as const)
        if (local[key] === undefined && /^(横排|竖排)$/.test(result[key] ?? '')) delete result[key]
    }
    if (local.layout.logo) delete result.logo
  }
  return result
}

function parseFonts(s: string, previous?: Layer) {
  const result: Pick<Intent, 'font' | 'signFont'> = {}
  let target: Layer | 'both' = previous === 'sign' ? 'sign' : 'title'
  const tokens = s.match(
    /标题[和与、及]?落款|落款[和与、及]?标题|落款的?文字|标题|品名|文字|文案|落款|署名|logo|标志|标识|楷书|楷体|毛笔字|宋体|黑体/gi,
  )
  for (const token of tokens ?? []) {
    if (token.includes('标题') && token.includes('落款')) target = 'both'
    else if (/落款|署名/.test(token)) target = 'sign'
    else if (/标题|品名|文字|文案/.test(token)) target = 'title'
    else if (/logo|标志|标识/i.test(token)) target = 'logo'
    else {
      if (target === 'logo') throw Error('Logo 是图片，只有标题和落款可以换字体。')
      const font = fonts[token === '黑体' ? 2 : token === '宋体' ? 1 : 0]
      if (target !== 'sign') result.font = font
      if (target !== 'title') result.signFont = font
    }
  }
  return result
}

export function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

function numeric(raw: string) {
  const digits: Record<string, number> = {
    零: 0,
    〇: 0,
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  }
  const factors: Record<string, number> = { 十: 10, 百: 100, 千: 1000, 万: 10000 }
  return raw
    .normalize('NFKC')
    .replace(/(?<=\d),(?=\d{3}\b)/g, '')
    .replace(/一盒(?=\d|[一二三四五六七八九十])/g, '每盒')
    .replace(/(\d+(?:\.\d+)?)元?一盒/g, '每盒$1元')
    .replace(/(\d+(?:\.\d+)?)\s*([万千])/g, (_, n, k) => String(Number(n) * factors[k]))
    .replace(
      /[零〇一二两三四五六七八九十百千万]+(?=\s*(?:元|块|套|盒|份|包|袋|饼|克|年|月|日|号|天|款|个|以内|以下|左右|[%，,。]|$))/g,
      (word) => {
        let sum = 0,
          n = 0
        for (const ch of word) {
          if (ch in digits) n = n * 10 + digits[ch]
          else if (ch === '万') {
            sum = (sum + n || 1) * 10000
            n = 0
          } else {
            sum += (n || 1) * factors[ch]
            n = 0
          }
        }
        return String(sum + n)
      },
    )
}

function delivery(s: string, now: string) {
  const [y, m, d] = now.split('-').map(Number)
  const days = s.match(/(\d{1,3})\s*天(?:内|后|交|到)/)
  if (days) return new Date(Date.UTC(y, m - 1, d + Number(days[1]))).toISOString().slice(0, 10)
  const found = s.match(/(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})(?:日|号)?|([下本]个?月)(\d{1,2})[日号]/)
  if (!found) return
  let year = Number(found[1] || y),
    month = Number(found[2] || m),
    day = Number(found[3] || found[5])
  if (found[4]?.startsWith('下') && ++month === 13) {
    month = 1
    year++
  }
  if (!found[1] && !found[4] && (month < m || (month === m && day < d))) year++
  return [year, month, day].map((n) => String(n).padStart(2, '0')).join('-')
}

export function parseLocal(raw: string, book: Catalog, now = today(), ask = '', layer?: Layer): Intent {
  const { copy, rest } = extractCopy(raw.trim())
  const p: Intent = { ...copy }
  if (/新建(?:一[笔张份单])?(?:询价|采购单)|另(?:一|开一|起一|来一|外一)单|下一单|新的一单|重新询价|新询价|新开一单|新建一单|再来一单|新的询价/.test(rest)) {
    p.newInquiry = true
    ask = ''
  }
  const s = numeric(rest.replace(/百分之([零〇一二两三四五六七八九十百\d]+)/g, '$1%'))
    .replace(/(\d)\s+(?=\d)/g, '$1,')
    .replace(/\s+/g, '')
    .replace(/(每盒|每套|盒装|盒里|每袋|每包)(?:从|原来)?(?:\d+(?:小?[袋包]|克|g))?(?:改为|改成|换成|调整为|调到|改到|改|变为|减到|增加到)(?=\d)/g, '$1')
    .replace(/((?:每盒|每套|盒装|盒里)(?:装|含|放)?\d+)(?:小袋|袋|小包)/g, '$1包')
  const layout = parseLayout(s, layer)
  if (layout) p.layout = layout
  if (layout || p.title || p.sign !== undefined || /字体|宋体|楷体|楷书|黑体/.test(s)) {
    const surfaces = new Set<string>()
    for (const part of s.split(/[,，。；;、]/)) {
      if (!/标题|落款|字体|字号|logo|排版|横排|竖排/i.test(part)) continue
      if (/第[12]饼/.test(part)) surfaces.add(part.match(/第[12]饼/)![0])
      else if (/盒面|盒盖|礼盒|外盒/.test(part)) surfaces.add('box')
      else if (/棉纸|内袋|单品|内包装|袋面|独立袋/.test(part)) surfaces.add('inner')
    }
    if (surfaces.size > 1)
      throw Error('不同包装面的排版请分开发送，例如先说“盒面标题横排”，再说“棉纸标题竖排”。')
  }
  const q = s
    .replace(/第[12]饼/g, '')
    .replace(/(?:每盒|一盒|1盒)(?:装|含|放)?\d+包/g, '')
    .match(/(\d+(?:\.\d+)?)\s*(?:套|盒|份|饼|袋)(?!装|一套|方案)/)
  const count = s.match(
    /(?:每盒|一盒|1盒|盒装|盒里|每套)(?:装|含|放)?(\d+)包|(\d+)(?:包|袋)(?:装|\/盒|一盒|每盒)/,
  )
  const grams = s.match(/(\d+(?:\.\d+)?)(?:克|g)/i)
  if (q) p.quantity = Number(q[1])
  else if (/^\d+$/.test(s)) {
    if (ask.includes('每盒几袋') && Number(s) <= 30) p.perBox = Number(s)
    else if (ask.startsWith('每袋几克')) p.grams = Number(s)
    else if (ask.includes('总预算') || (ask && !ask.includes('采购多少') && Number(s) > 500)) p.total = Number(s)
    else p.quantity = Number(s)
  } else if (!count && /(\d+)包/.test(s)) p.quantity = Number(s.match(/(\d+)包/)![1])
  if (/每盒几袋/.test(ask) && /^\d+小?[袋包](?=[,、。!！]|每[袋包]|$)/.test(s)) {
    p.perBox = parseInt(s, 10)
    delete p.quantity
  }
  if (count) p.perBox = Number(count[1] || count[2])
  if (grams) p.grams = Number(grams[1])
  if (/散茶|小袋|独立袋|独立包|茶包|袋装|分装|每袋/.test(s) || count || (grams && p.grams !== 357))
    p.form = 'loose'
  if (/茶饼|饼茶|单饼|双饼/.test(s) || p.grams === 357) p.form = 'cake'
  if (/双饼|单饼/.test(s)) p.pair = s.includes('双饼') && !/(取消|不要|不做)双饼/.test(s)
  if (/(?:不要|不配|不用|不加|取消|去掉|去除|无|不需要|不带)(?:礼盒|盒子|盒装|盒)|裸装/.test(s))
    p.boxed = false
  else if (/礼盒|配盒|加盒|盒装|双饼|单饼/.test(s) || count) p.boxed = true
  const unit =
    s.match(
      /(?:每(?:一)?(?:盒|份|套|包)|单(?:盒|套|价|份)|一盒|均价)(?:的|预算|价格|控制|不能超过|不超过|不高于|不超|别超过|上限|在|约|为|最多|[:¥￥])*(\d+(?:\.\d+)?)(?![\d.包克g])/,
    ) || s.match(/(\d+(?:\.\d+)?)元?(?:\/|每|一)(?:盒|套|份)/)
  const budget =
    s
      .replace(unit?.[0] || '', '')
      .match(
        /(?:预算|总价|总共|总计|总额|控制在|不超过|不高于|最多|¥|￥)(?:是|为|约|大概|控制在|不超过|在|有|[:¥￥])*(\d+(?:\.\d+)?)(?![\d.盒份套包克])/,
      ) || s.replace(unit?.[0] || '', '').match(/(\d+(?:\.\d+)?)(?:元|块)/)
  if (unit) p.unit = Number(unit[1])
  if (budget) p.total = Number(budget[1])
  if (/不限预算|预算不限|取消预算|清除预算/.test(s)) p.clearBudget = true
  if (/推荐|比价|给.*方案|便宜点|省钱/.test(s)) p.recommend = true
  const option = s.match(/(?:选择?|用|应用|换成|就要|^)(?:方案|第)([123])(?:款|个|套|$)/)
  if (option) {
    p.option = Number(option[1])
    delete p.quantity
  }
  const lot = book.lots.find((l) => s.includes(l.origin))
  if (lot) p.origin = lot.origin
  if (/生茶|熟茶|生普|熟普/.test(s)) p.process = /熟茶|熟普/.test(s) ? '熟茶' : '生茶'
  const year = s.match(/((?:19|20)\d{2})年(?!\d+月)/)
  if (year) p.year = Number(year[1])
  const color = [
    /宣纸白|白色|米白/,
    /松石绿|墨绿|(?<!浅|青)绿色|深绿/,
    /朱砂红|红色|大红|中国红|红金/,
    /玄青黑|黑色|黑金/,
    /茶青绿|浅绿/,
  ].findIndex((r) => r.test(s))
  if (color >= 0) p.color = palettes[color].name
  if (/烫金|彩印|红金|黑金/.test(s)) p.foil = !/(?:取消|不(?:要|用|加|需要)?|去掉|无)烫金|彩印/.test(s)
  const material =
    materials.find((m) => s.includes(m.slice(0, 2))) ?? (/高端|高级|精致/.test(s) ? '布纹纸' : undefined)
  if (material) p.material = material
  const pattern = patterns.find((m) => s.includes(m))
  if (pattern) p.pattern = pattern
  Object.assign(p, parseFonts(s, layer))
  if (/盒面|盒盖|礼盒|外盒/.test(s)) p.surface = 'box'
  if (/棉纸|内袋|单品|内包装|袋面|独立袋/.test(s)) p.surface = p.surface ? 'both' : 'inner'
  if (
    /内外|全部包装/.test(s) ||
    (!p.surface && /全部|都改/.test(s) && !/标题[和与、及]?落款|落款[和与、及]?标题/.test(s))
  )
    p.surface = 'both'
  if (/第[一1]饼/.test(s)) p.surface = 'first'
  if (/第[二2]饼/.test(s)) p.surface = 'second'
  if (/打开.*盒|开盒|看.*里面/.test(s)) p.view = 'open'
  else if (/合上|关上|关盒|看整体|组合视图/.test(s)) p.view = 'all'
  else if (/平面|校稿/.test(s)) p.view = 'flat'
  else if (/看.*单品/.test(s)) p.view = 'inner'
  else if (/看.*盒/.test(s)) p.view = 'box'
  const purpose = s.match(
    /春节送礼|商务送礼|企业送礼|送礼|礼赠|客户礼品|伴手礼|员工福利|福利|商务|酒店|办公室|会议|会展|零售|自用|年会/,
  )?.[0]
  const city =
    s.match(
      /(?:送到|寄到|发到|运到|送至|发往|配送到|收货地(?:址)?(?:是|为|:)?)([\p{Script=Han}]{2,8}?)(?=市|[区县,。]|$|需要|要|并|交|到货|\d)/u,
    )?.[1] || s.match(/北京|上海|广州|深圳|昆明|杭州|南京|成都|武汉|重庆|西安|苏州|长沙|天津|厦门/)?.[0]
  if (purpose) p.purpose = purpose
  if (city) p.city = city
  if (/贴牌|自有品牌|自己的品牌|企业品牌|定制品牌|印.*logo/i.test(s)) p.brand = '自有品牌'
  const brand = raw.match(/(?:品牌名(?:称)?|品牌叫|品牌是)(?:叫|是|为)?[：:\s“「"]*([\p{L}\p{N}·]{1,20})/u)
  if (brand) p.brand = '品牌 ' + brand[1]
  if (/不用贴牌|不要贴牌|无需贴牌|不贴牌/.test(s)) p.brand = '无需贴牌'
  if (/标识文件|logo文件|品牌文件/.test(s)) {
    if (/已确认|可印刷|确认可用/.test(s)) p.labelStatus = '已确认可印刷'
    else if (/已上传|已提交|待审核/.test(s)) p.labelStatus = '已上传待审核'
    else if (/待提供|未提供|没有/.test(s)) p.labelStatus = '待提供'
  }
  if (/现有茶款|现款|现成茶|沿用原|原茶款|(?:只|仅)(?:换|改|更换)(?:内|外|包装)|换包装|茶款不变/.test(s)) p.mode = '现款换包装'
  if (/开发新茶|开发新口味|新口味|新茶款|新配方|研发|重新拼配|定制茶款/.test(s) && !/不(?:用|要|需要)?开发/.test(s)) p.mode = '开发新茶款'
  if (/外盒|外包装/.test(s) && (p.mode || ask.includes('包装范围'))) p.scope = '只换外盒'
  if (/只换内|仅换内|只改内/.test(s)) p.scope = '只换内包装'
  if (/内外包装|内外都换/.test(s)) p.scope = '内外包装'
  const flavor = rest.match(/(?:口味|口感|风味|研发要求|拼配要求)(?:偏好|要求)?[：:为是想要\s]*([^，,。；;]{1,100})/)?.[1]?.trim()
  if (flavor) p.flavor = flavor
  else if ((p.mode === '开发新茶款' || ask.includes('研发要求')) && /花香|果香|蜜香|低涩|回甘|醇厚|清香|清淡|浓郁/.test(rest))
    p.flavor = rest.split(/[,，。；;]/).filter((v) => /香|涩|甘|醇厚|清淡|浓郁/.test(v)).join('，')
  if (/打样|寄样|看样|包装样|茶样|成品样|试饮/.test(s)) {
    p.sample = !/(?:不需要|无需|不必|不用|不要|不|免|取消)(?:先)?(?:打样|寄样|看样|看?包装样|茶样|成品样)/.test(s)
    if (p.sample) {
      if (/包装样|包装打样/.test(s)) p.sampleKind = '包装样'
      else if (/成品样|成品打样/.test(s)) p.sampleKind = '成品样'
      else if (/茶样|试饮/.test(s)) p.sampleKind = '茶样'
    }
  }
  if (/^(?:是的?|好的?|要|需要|可以|不用|不要|不需要|否|不)[。!！]?$/.test(s)) {
    const yes = !/^[否不]/.test(s)
    if (ask.includes('贴牌')) p.brand = yes ? '自有品牌' : '无需贴牌'
    if (ask.startsWith('需要先打样')) p.sample = yes
  }
  if (/取消看样日|清空看样日|看样日待定/.test(s)) {
    p.clearReview = true
    delete p.sample
  }
  const dates = [...s.matchAll(/(?:\d{4}[年/-])?\d{1,2}[月/-]\d{1,2}[日号]?|[下本]个?月\d{1,2}[日号]|\d{1,3}天(?:内|后|交|到)/g)]
  for (const match of dates) {
    const value = delivery(match[0], now)
    const left = s.slice(0, match.index).split(/[,。;、]/).at(-1)!
    const right = s.slice(match.index! + match[0].length)
    if (/^(?:先)?(?:看(?:包装|成品|茶)?样|验样|审样|确认样稿)/.test(right) ||
      (!/^(?:到|送|交|收)/.test(right) && /(?:看样|验样|审样)(?:日期?|时间)?(?:约定|安排)?(?:改到|改为|改成|定在|为|在|是|:)?$/.test(left))) {
      p.reviewDate = value
      p.sample = true
    } else p.date = value
  }
  if (ask.includes('研发要求') && !Object.keys(p).length && rest.trim()) p.flavor = rest.trim()
  if (ask.includes('哪个城市') && !Object.keys(p).length && /^[\p{Script=Han}]{2,8}$/u.test(s)) p.city = s
  return p
}
