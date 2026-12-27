import { z } from 'zod'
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
    material: z.enum(materials),
    foil: z.boolean(),
    surface: z.enum(['inner', 'box', 'both']),
    title: text,
    sign: text,
    logo: z.enum(['larger', 'smaller']),
    view: z.enum(['all', 'open', 'box', 'inner', 'flat']),
    purpose: text,
    city: text,
    brand: text,
    sample: z.boolean(),
    date: z.iso.date(),
    recommend: z.boolean(),
    option: z.number().int().min(1).max(3),
  })
  .partial()
  .strict()
export type Intent = z.infer<typeof intentSchema>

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
      /[零〇一二两三四五六七八九十百千万]+(?=\s*(?:元|块|套|盒|份|包|袋|饼|克|年|月|日|号|天|款|个|以内|以下|左右|[，,。]|$))/g,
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

export function parseLocal(raw: string, book: Catalog, now = today(), ask = ''): Intent {
  const p: Intent = {}
  const s = numeric(raw.trim())
    .replace(/(\d)\s+(?=\d)/g, '$1,')
    .replace(/\s+/g, '')
    .replace(/((?:每盒|每套|盒装|盒里)(?:装|含|放)?\d+)(?:小袋|袋|小包)/g, '$1包')
  const q = s
    .replace(/(?:每盒|一盒|1盒)(?:装|含|放)?\d+包/g, '')
    .match(/(\d+(?:\.\d+)?)\s*(?:套|盒|份|饼|袋)(?!装|一套|方案)/)
  const count = s.match(
    /(?:每盒|一盒|1盒|盒装|盒里|每套)(?:装|含|放)?(\d+)包|(\d+)(?:包|袋)(?:装|\/盒|一盒|每盒)/,
  )
  const grams = s.match(/(\d+(?:\.\d+)?)(?:克|g)/i)
  if (q) p.quantity = Number(q[1])
  else if (/^\d+$/.test(s)) {
    if (ask.includes('总预算')) p.total = Number(s)
    else p.quantity = Number(s)
  } else if (!count && /(\d+)包/.test(s)) p.quantity = Number(s.match(/(\d+)包/)![1])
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
  const pattern = patterns.find((m) => s.includes(m)),
    font = fonts.find((m) => s.includes(m.slice(-2)))
  if (pattern) p.pattern = pattern
  if (font) p.font = font
  if (/盒面|盒盖|礼盒|外盒/.test(s)) p.surface = 'box'
  if (/棉纸|内袋|单品|内包装/.test(s)) p.surface = p.surface ? 'both' : 'inner'
  if (/全部|都改|内外/.test(s)) p.surface = 'both'
  if (/logo|标志/i.test(s) && /放大|缩小|大一点|小一点|大点|小点/.test(s))
    p.logo = /放大|大一点|大点/.test(s) ? 'larger' : 'smaller'
  const title = raw.match(
    /(?:标题|品名|写上|印上)(?:改成|改为|换成|设为|叫|为|是|写)?[\s:：“「"]*([\p{L}\p{N}· ]+?)(?=落款|[，,。！、”」"]|$)/u,
  )
  const sign = raw.match(/落款(?:改成|改为|换成|设为|为|是|写)?[\s:：“「"]*([\p{L}\p{N}· ]+)/u)
  if (title && !/烫金|彩印|字体|放大|缩小|大小|颜色/.test(title[1])) p.title = title[1].trim()
  if (sign) p.sign = sign[1].trim()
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
  if (/打样|寄样|看样/.test(s))
    p.sample = !/(?:不需要|无需|不必|不用|不要|不|免)(?:先)?(?:打样|寄样|看样)/.test(s)
  if (/^(?:是的?|好的?|要|需要|可以|不用|不要|不需要|否|不)[。!！]?$/.test(s)) {
    const yes = !/^[否不]/.test(s)
    if (ask.includes('贴牌')) p.brand = yes ? '自有品牌' : '无需贴牌'
    if (ask.includes('打样')) p.sample = yes
  }
  const date = delivery(s, now)
  if (date) p.date = date
  return p
}
