import { z } from 'zod'
import { themes } from './themes.ts'
import { profileSchema, productRows, type Profile } from './product.ts'
import { inquirySchema, inquiryRows, inquiryIssue } from './inquiry.ts'

export const forms = {
  cake: { name: '饼茶', unit: '饼', grams: 357, pack: '棉纸', gift: '单饼礼盒', fee: 300 },
  loose: { name: '散茶', unit: '袋', grams: 100, pack: '独立袋', gift: '单袋礼盒', fee: 400 },
}
export type Form = keyof typeof forms
export const origins = ['易武', '勐海', '景迈']
export const regions = ['西双版纳', '临沧', '普洱']
export const villages = ['易武', '薄荷塘', '老班章', '新班章', '冰岛', '昔归', '景迈', '南糯山']
export const species = ['云南大叶种', '勐海大叶种', '群体种']
export const villagePriceFactors: Record<string, number> = {
  易武: 1,
  薄荷塘: 1.18,
  老班章: 1.35,
  新班章: 1.22,
  冰岛: 1.38,
  昔归: 1.18,
  景迈: 1.08,
  南糯山: 1.04,
}
export const years = [2020, 2022, 2024]
export const grades = [
  { altitude: '1500–1700 m', age: '80–120 年' },
  { altitude: '1300–1500 m', age: '40–60 年' },
]
export const processes = ['生茶', '熟茶']
export const palettes = [
  { name: '宣纸白', base: '#f6edda', ink: '#1e362e', foil: '#a47b40', light: true },
  { name: '松石绿', base: '#143e32', ink: '#f2d399', foil: '#c79f5e' },
  { name: '朱砂红', base: '#862f24', ink: '#ffe0a5', foil: '#ce9c58' },
  { name: '玄青黑', base: '#212d35', ink: '#f1dcbb', foil: '#c6a76e' },
  { name: '茶青绿', base: '#50883f', ink: '#ffe3a0', foil: '#f6cd7a' },
  ...themes.map(({ color: name, base, ink, code }) => ({
    name, base, ink, foil: code === 'KUNMING' ? '#986829' : ink, light: code === 'KUNMING',
  })),
]
export const fonts = ['毛笔楷书', '经典宋体', '简约黑体']
// Older designs always printed the signature in Song type.
export const defaultSignFont = 1
export const patterns = ['远山', '云海', '涟漪', '竹影', '素面', ...themes.map((t) => t.motif)]
export const edition = 'demo-v1'

// Each row contains the price of one cake and 100 g of loose tea.
const rows = [
  [120, 39],
  [98, 32],
  [105, 35],
  [90, 28],
  [92, 31],
  [74, 25],
  [110, 36],
  [89, 29],
  [97, 32],
  [75, 26],
  [85, 27],
  [64, 21],
  [145, 48],
  [118, 39],
  [127, 41],
  [94, 34],
  [99, 35],
  [82, 28],
]
export const lots = rows.flatMap(([cake, loose], i) =>
  processes.map((process, p) => ({
    enabled: true,
    id: 'LOT-' + (i + 1) + (p ? 'R' : 'S'),
    origin: origins[Math.floor(i / 6)],
    region: i < 6 ? '西双版纳' : i < 12 ? '临沧' : '普洱',
    village: [
      '易武',
      '易武',
      '易武',
      '易武',
      '薄荷塘',
      '南糯山',
      '冰岛',
      '昔归',
      '景迈',
      '老班章',
      '新班章',
      '易武',
      '景迈',
      '景迈',
      '南糯山',
      '易武',
      '易武',
      '景迈',
    ][i],
    species: [
      '云南大叶种',
      '云南大叶种',
      '勐海大叶种',
      '勐海大叶种',
      '云南大叶种',
      '群体种',
      '云南大叶种',
      '群体种',
      '群体种',
      '勐海大叶种',
      '勐海大叶种',
      '云南大叶种',
      '群体种',
      '群体种',
      '群体种',
      '云南大叶种',
      '云南大叶种',
      '群体种',
    ][i],
    marketFactor:
      villagePriceFactors[
        [
          '易武',
          '易武',
          '易武',
          '易武',
          '薄荷塘',
          '南糯山',
          '冰岛',
          '昔归',
          '景迈',
          '老班章',
          '新班章',
          '易武',
          '景迈',
          '景迈',
          '南糯山',
          '易武',
          '易武',
          '景迈',
        ][i]
      ],
    year: years[Math.floor(i / 2) % 3],
    process,
    ...grades[i % 2],
    cake: (cake + p * 8) * 100,
    loose: (loose + p * 3) * 100,
  })),
)
export const sachetWeights = [5, 6, 7] as const
export const maxPerBox = 30
const sachetSchema = z
  .object({
    grams: z.literal(sachetWeights),
    perBox: z.number().int().min(1).max(maxPerBox),
  })
  .strict()
export type Sachet = z.infer<typeof sachetSchema>
export const defaultSachet: Sachet = { grams: 5, perBox: 10 }
export type Lot = Omit<(typeof lots)[number], 'region' | 'village' | 'species' | 'marketFactor'> & {
  region?: string
  village?: string
  species?: string
  marketFactor?: number
  mixed?: boolean
  sachet?: Sachet
  profile?: Profile
}
export function lotRegion(lot: Lot) {
  return lot.region ?? (lot.origin === '勐海' ? '西双版纳' : lot.origin === '景迈' ? '普洱' : '西双版纳')
}
export function lotVillage(lot: Lot) {
  return lot.village ?? lot.origin
}
export function lotSpecies(lot: Lot) {
  return lot.species ?? '云南大叶种'
}
export function lotFactor(lot: Lot) {
  return lot.marketFactor ?? villagePriceFactors[lotVillage(lot)] ?? 1
}
export function printLot(lot: Lot, c: Config): Lot {
  if (c.sachet) return { ...lot, sachet: c.sachet }
  return c.second ? { ...lot, mixed: true } : lot
}
const fee = z.number().int().min(0).max(10000000)
const interval = (unit: string, max: number) =>
  z.string().refine((value) => {
    const [low, high] = value
      .replace(' ' + unit, '')
      .split('–')
      .map(Number)
    return (
      Number.isInteger(low) &&
      Number.isInteger(high) &&
      low >= 0 &&
      high >= low &&
      high <= max &&
      value === low + '–' + high + ' ' + unit
    )
  })
const lotId = z.string().regex(/^LOT-[A-Z0-9-]{1,36}$/)
export const lotSchema = z
  .object({
    id: lotId,
    profile: profileSchema.optional(),
    region: z.string().trim().min(1).max(12).optional(),
    village: z.string().trim().min(1).max(16).optional(),
    species: z.string().trim().min(1).max(24).optional(),
    marketFactor: z.number().min(0.5).max(5).optional(),
    enabled: z.boolean(),
    origin: z
      .string()
      .trim()
      .min(1)
      .max(6)
      .regex(/^[\p{L}·]+$/u),
    year: z.number().int().min(1900).max(new Date().getFullYear()),
    process: z.enum(['生茶', '熟茶']),
    altitude: interval('m', 9000),
    age: interval('年', 5000),
    cake: fee.min(1),
    loose: fee.min(1),
  })
  .strict()
export const materials = ['哑光纸', '布纹纸', '珠光纸']
export const presetSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(8)
      .regex(/^[\p{L}\p{N} ·]+$/u),
    color: z
      .number()
      .int()
      .min(0)
      .max(palettes.length - 1),
    pattern: z
      .number()
      .int()
      .min(0)
      .max(patterns.length - 1),
    font: z
      .number()
      .int()
      .min(0)
      .max(fonts.length - 1),
  })
  .strict()
export type Preset = z.infer<typeof presetSchema>
export const presets: Preset[] = [
  { name: '山岚', color: 0, pattern: 0, font: 0 },
  { name: '青篁', color: 1, pattern: 3, font: 1 },
  { name: '朱霞', color: 2, pattern: 1, font: 0 },
  { name: '夜澜', color: 3, pattern: 2, font: 2 },
]
const feesSchema = z
  .object({
    cake: fee,
    loose: fee,
    gift: fee,
    doubleGift: fee,
    linen: fee,
    pearl: fee,
    setup: fee,
    foil: fee,
    threshold: z.number().int().min(10).max(500),
    percent: z.number().int().min(1).max(100),
  })
  .strict()
export const catalogSchema = z
  .object({
    edition: z.string().max(50),
    lots: z.array(lotSchema).max(500),
    fees: feesSchema,
    templates: z
      .array(presetSchema)
      .min(1)
      .max(12)
      .refine((rows) => new Set(rows.map((t) => t.name)).size === rows.length),
  })
  .strict()
  .superRefine((book, ctx) => {
    const ids = new Set(),
      seen = new Set()
    for (const row of book.lots) {
      const key = [
        row.origin,
        lotRegion(row),
        lotVillage(row),
        lotSpecies(row),
        row.process,
        row.year,
        row.altitude,
        row.age,
      ].join('/')
      if (ids.has(row.id) || (row.enabled && seen.has(key)))
        ctx.addIssue({ code: 'custom', message: '批次编号重复或在售茶品规格重复' })
      ids.add(row.id)
      if (row.enabled) seen.add(key)
    }
  })
export type Catalog = {
  templates: Preset[]
  edition: string
  lots: Lot[]
  fees: z.infer<typeof feesSchema>
}
export const defaultCatalog: Catalog = {
  edition,
  templates: presets,
  lots,
  fees: {
    cake: 300,
    loose: 400,
    gift: 1800,
    doubleGift: 3200,
    linen: 600,
    pearl: 900,
    setup: 8000,
    foil: 200,
    threshold: 100,
    percent: 95,
  },
}
export function published(book: Catalog): Catalog {
  return { ...book, lots: book.lots.filter((l) => l.enabled) }
}

/** Public release view. Unverified product profiles remain in the factory draft
 * but cannot be shown on the public site or used by its public APIs. Rows with
 * no profile are the repository's clearly labelled project-demo batches. */
export function publicCatalog(book: Catalog): Catalog {
  return {
    ...book,
    lots: book.lots.filter((lot) => {
      if (!lot.enabled) return false
      if (!lot.profile) return true
      return lot.profile.verified === true && lot.profile.verificationStatus !== 'pending_enterprise'
    }),
  }
}
const choice = (list: unknown[]) =>
  z
    .number()
    .int()
    .min(0)
    .max(list.length - 1)
const transform = z
  .object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), scale: z.number().min(0.5).max(1.6) })
  .strict()
export const maxLogo = 320
export const logoSchema = z
  .object({
    w: z.number().int().min(1).max(maxLogo),
    h: z.number().int().min(1).max(maxLogo),
    pixels: z
      .string()
      .max(550000)
      .regex(/^[a-zA-Z0-9+/]+={0,2}$/),
  })
  .strict()
  .refine(
    ({ w, h, pixels }) =>
      pixels.length === 4 * Math.ceil((w * h * 4) / 3) &&
      (pixels.length * 3) / 4 - (pixels.endsWith('==') ? 2 : pixels.endsWith('=') ? 1 : 0) === w * h * 4,
  )
export type Logo = z.infer<typeof logoSchema>
export type Placement = z.infer<typeof transform>
const art = z
  .object({
    foil: z.boolean().optional(),
    logo: logoSchema.optional(),
    background: logoSchema.optional(),
    material: choice(materials).optional(),
    layout: z
      .object({
        title: transform.optional(),
        sign: transform.optional(),
        logo: transform.optional(),
        horizontal: z.boolean().optional(),
        signHorizontal: z.boolean().optional(),
      })
      .strict()
      .optional(),
    color: choice(palettes),
    font: choice(fonts),
    signFont: choice(fonts).optional(),
    pattern: choice(patterns),
    title: z
      .string()
      .trim()
      .min(1)
      .max(6)
      .regex(/^[\p{L}\p{N} ·]+$/u),
    sign: z
      .string()
      .trim()
      .max(8)
      .regex(/^[\p{L}\p{N} ·]*$/u),
  })
  .strict()
export type Art = z.infer<typeof art>
export const configSchema = z
  .object({
    form: z.enum(['cake', 'loose']),
    lot: lotId,
    inner: art,
    gift: art.nullable(),
    second: lotId.optional(),
    secondArt: art.optional(),
    pair: z.boolean().optional(),
    // Omitted on legacy 100 g single-bag plans and historical orders.
    sachet: sachetSchema.optional(),
    card: z
      .object({
        theme: z.number().int().min(0).max(themes.length - 1),
        quantity: z.number().int().min(0).max(2),
        front: z.string().trim().max(24).regex(/^[^\r\n]*$/),
        back: z.string().trim().max(120),
        sign: z.string().trim().max(16).regex(/^[^\r\n]*$/),
      })
      .strict()
      .optional(),
    quantity: z.number().int().min(10).max(500),
  })
  .strict()
  .refine((c) => c.inner.material === undefined && c.secondArt?.material === undefined)
  .refine((c) => (!c.second && !c.secondArt) || !!c.pair)
  .refine((c) => !c.pair || (c.form === 'cake' && !!c.gift))
  .refine((c) => !c.sachet || (c.form === 'loose' && (!!c.gift || c.sachet.perBox === 1)))
export type Config = z.infer<typeof configSchema>
export const contactSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^[^\r\n]+$/),
    address: z
      .string()
      .trim()
      .max(120)
      .refine(
        (v) =>
          z.email().safeParse(v).success ||
          (/^\+?[\d ()-]{7,25}$/.test(v) && v.replace(/\D/g, '').length >= 7),
      ),
    date: z.union([z.literal(''), z.iso.date()]),
    sample: z.boolean().optional(),
    inquiry: inquirySchema.optional(),
    note: z.string().trim().max(300),
  })
  .strict()
export type Contact = z.infer<typeof contactSchema>
const attributionSchema = z.object({
  campaignId: z.string().trim().max(80).optional(),
  sourceToken: z.string().trim().max(120).optional(),
  sourceChannel: z.string().trim().max(40).optional(),
  activityId: z.string().trim().max(80).optional(),
}).strict().optional()
export const purchaseSchema = z
  .object({
    config: configSchema,
    contact: contactSchema,
    confirmed: z.literal(true),
    expectedFen: z.number().int().positive(),
    supplyRevision: z.number().int().nonnegative().optional(),
    estimateDate: z.iso.date().optional(),
    attribution: attributionSchema,
    edition: z.string(),
    key: z.uuid(),
  })
  .strict()
  .superRefine(({ config, contact }, ctx) => {
    const message = inquiryIssue(config, contact)
    if (message) ctx.addIssue({ code: 'custom', path: ['contact', 'inquiry'], message })
  })

export function blankDesign() {
  const inner: Art = { color: 0, font: 0, pattern: 0, title: '云山藏韵', sign: '春茶纪念' }
  return {
    inner,
    box: { ...inner, color: 1 },
    boxed: true,
    pair: false,
    second: '',
    independent: false,
    secondArt: undefined as Art | undefined,
  }
}
export type CardDesign = {
  theme: number
  quantity: number
  front: string
  back: string
  sign: string
}
export function initial(book: Catalog = defaultCatalog) {
  const loose = blankDesign()
  loose.inner = { ...loose.inner, color: 4, pattern: 4 }
  return {
    form: 'cake' as Form,
    lot: book.lots[0].id,
    quantity: 20,
    card: {
      theme: 0,
      quantity: 1,
      front: themes[0].front as string,
      back: themes[0].back as string,
      sign: '添茶 · 云南',
    } satisfies CardDesign,
    cake: blankDesign(),
    loose: { ...loose, sachet: { ...defaultSachet } as Sachet | undefined },
  }
}
export type Draft = ReturnType<typeof initial>
export function active(d: Draft): Config {
  const { form, lot, quantity } = d
  const pair = form === 'cake' && d[form].boxed && d[form].pair
  return {
    form,
    lot,
    quantity,
    ...(d.card ? { card: { ...d.card, quantity: d[form].boxed ? d.card.quantity : 0 } } : {}),
    inner: d[form].inner,
    ...(form === 'loose' && d.loose.sachet
      ? { sachet: { ...d.loose.sachet, perBox: d.loose.boxed ? d.loose.sachet.perBox : 1 } }
      : {}),
    gift: d[form].boxed ? { ...d[form].box, material: d[form].box.material ?? 0 } : null,
    ...(pair
      ? {
          pair: true,
          ...(d.cake.independent && d.cake.secondArt ? { secondArt: d.cake.secondArt } : {}),
          ...(d.cake.second && d.cake.second !== lot ? { second: d.cake.second } : {}),
        }
      : {}),
  }
}
export function money(fen: number) {
  return '¥' + (fen / 100).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
}
export function boxContents(c: Config) {
  if (c.pair) return '每盒 2 饼'
  if (!c.gift || !c.sachet) return ''
  const { grams, perBox } = c.sachet
  return `每盒 ${perBox} 包（${grams * perBox} g）`
}
export function purchaseUnit(c: Config) {
  return c.sachet ? (c.gift ? '盒' : '包') : '套'
}
export function quote(c: Config, book: Catalog = defaultCatalog) {
  const lot = book.lots.find((l) => l.id === c.lot && l.enabled)
  if (!lot) throw new Error('批次已下架')
  const second = c.second ? book.lots.find((l) => l.enabled && l.id === c.second) : undefined
  if (c.second && !second) throw Error('第二饼已下架')
  const { fees, edition } = book
  const pack = {
      ...forms[c.form],
      gift: c.pair ? '双饼礼盒' : forms[c.form].gift,
      fee: fees[c.form],
      ...(c.sachet
        ? {
            grams: c.sachet.grams,
            unit: '包',
            gift: `散茶礼盒 · ${c.sachet.perBox} 包`,
          }
        : {}),
    },
    n = c.quantity,
    units = n * (c.pair ? 2 : c.gift && c.sachet ? c.sachet.perBox : 1)
  // Round once to fen per retail unit, after the quantity discount.
  const rate = n >= fees.threshold ? fees.percent : 100
  const price = Math.max(
    1,
    Math.round((lot[c.form] * pack.grams * rate * lotFactor(lot)) / (forms[c.form].grams * 100)),
  )
  const foilCount =
    (c.inner.foil ? (c.secondArt ? n : units) : 0) + (c.secondArt?.foil ? n : 0) + (c.gift?.foil ? n : 0)
  const lines = [
    {
      name: second ? '第一饼 · ' + lot.origin : pack.name + ' · ' + lot.process,
      unit: price,
      count: second ? n : units,
    },
    ...(second
      ? [
          {
            name: '第二饼 · ' + second.origin,
            unit:
              n >= fees.threshold
                ? Math.max(1, Math.round((second.cake * fees.percent * lotFactor(second)) / 100))
                : Math.max(1, Math.round(second.cake * lotFactor(second))),
            count: n,
          },
        ]
      : []),
    { name: pack.pack + '印刷', unit: pack.fee, count: units },
    ...(c.gift ? [{ name: pack.gift, unit: c.pair ? fees.doubleGift : fees.gift, count: n }] : []),
    ...(c.gift?.material
      ? [
          {
            name: materials[c.gift.material] + '升级',
            unit: c.gift.material === 1 ? fees.linen : fees.pearl,
            count: n,
          },
        ]
      : []),
    ...(foilCount ? [{ name: '标题烫金', unit: fees.foil, count: foilCount }] : []),
    { name: '一次性制版', unit: fees.setup, count: c.secondArt ? 3 : c.gift ? 2 : 1 },
  ]
  const total = lines.reduce((sum, r) => sum + r.count * r.unit, 0)
  return { lot, second, pack, lines, total, edition, units }
}
export function printOptions(a: Art) {
  return [
    palettes[a.color].name,
    a.material !== undefined ? materials[a.material] : '',
    a.background ? '自定义背景' : patterns[a.pattern],
    '标题' + fonts[a.font] + (a.layout?.horizontal ? '横排' : '竖排'),
    a.sign.trim()
      ? '落款' + fonts[a.signFont ?? defaultSignFont] + (a.layout?.signHorizontal ? '横排' : '竖排')
      : '',
    a.foil ? '标题烫金' : '彩印',
    a.logo ? '企业 Logo' : '',
  ]
    .filter(Boolean)
    .join(' · ')
}
export function describe(a: Art) {
  return [printOptions(a), '「' + a.title + '」', a.sign].filter(Boolean).join(' · ')
}
export type Sheet = { title: string; rows: string[][] }[]

// A buyer-safe snapshot. Keep free-form notes, contact details and staff comments separate.
export function enterpriseSheet(c: Config, contact: Contact, estimate: ReturnType<typeof quote>): Sheet {
  const issue = inquiryIssue(c, contact)
  if (issue) throw Error(issue)
  const { lot, second, units, pack, edition, total } = estimate
  const research = contact.inquiry?.mode === '开发新茶款'
  const fields = inquiryRows(contact.inquiry ? contact : { ...contact, inquiry: {} })
  const follow = ['厂家交期', '采购商下一步', '厂家待核实']
  return [
    {
      title: '采购商要求',
      rows: [
        ...fields.filter(([name]) => !follow.includes(name)),
        ['期望到货日', contact.date || '待商定'],
        ['采购数量', c.quantity + ' ' + purchaseUnit(c)],
        [
          '规格与用量',
          c.sachet && c.gift
            ? c.quantity + ' 盒 × ' + c.sachet.perBox + ' 袋/盒 × ' + pack.grams + ' 克/袋'
            : units + ' ' + pack.unit + ' × ' + pack.grams + ' 克',
        ],
        [
          '净茶需求',
          '共 ' +
            units +
            (c.sachet ? ' 袋' : ' ' + pack.unit) +
            ' · ' +
            (units * pack.grams) / 1000 +
            ' 公斤',
        ],
        ['包装要求', c.gift ? pack.gift + ' · ' + describe(c.gift) : '不配礼盒'],
        ...(contact.inquiry?.scope === '只换外盒' ? [] : [[pack.pack, describe(c.inner)]]),
        ...(c.secondArt && contact.inquiry?.scope !== '只换外盒'
          ? [['第二饼棉纸', describe(c.secondArt)]]
          : []),
        ...(c.card?.quantity
          ? [[
              '随盒贺卡',
              `${c.card.quantity} 张/盒 · ${themes[c.card.theme].name} · ${c.card.front || '正面寄语'} · 卡背寄语${c.card.sign ? ' · ' + c.card.sign : ''} · 印刷与装配另询`,
            ]]
          : []),
      ],
    },
    ...(contact.inquiry?.timeline?.length
      ? [{
          title: '询价资料时间线',
          rows: contact.inquiry.timeline.map((event) => [
            `阶段 ${event.stage} · ${event.source} · ${event.field}`,
            [event.value, event.unit].filter(Boolean).join(' · '),
          ]),
        }]
      : []),
    {
      title: '供方确认与下一步',
      rows: [
        ['供货状态', '待核实，询价不预占库存'],
        ['报价状态', research ? '研发待询价' : '目录预估 ' + money(total) + '，税运另议，成交价待确认'],
        ...fields.filter(([name]) => follow.includes(name)),
      ],
    },
    {
      title: research ? '参考茶品与资料出处' : '茶品与资料出处',
      rows: [
        ['目录版本', edition],
        ...productRows(lot, second ? '第一饼' : '茶品'),
        ...(second ? productRows(second, '第二饼') : []),
      ],
    },
  ]
}
export function letter(c: Config, contact: Contact, book: Catalog = defaultCatalog) {
  const estimate = quote(c, book)
  const { lot, second, pack, lines, total, units } = estimate
  const research = contact.inquiry?.mode === '开发新茶款'
  return [
    '普洱茶企业询价单 · ' + c.quantity + ' ' + purchaseUnit(c),
    ...enterpriseSheet(c, contact, estimate).flatMap((section) => [
      '',
      '【' + section.title + '】',
      ...section.rows.map(([label, value]) => label + '　' + value),
    ]),
    '',
    '【包装与计价明细】',
    (boxContents(c) ? boxContents(c) + ' · ' : '') +
      '共 ' +
      units +
      ' ' +
      pack.unit +
      ' · 净重 ' +
      units * pack.grams +
      ' g' +
      (contact.inquiry ? '（' + (units * pack.grams) / 1000 + ' 公斤）' : ''),
    [lot.origin, lot.year + ' 年原料', lot.process, pack.name, pack.grams + ' g / ' + pack.unit].join(
      ' · ',
    ),
    '批次 ' + lot.id + '　海拔 ' + lot.altitude + '　树龄 ' + lot.age,
    '',
    ...(second
      ? [
          '第二饼 · ' +
            second.origin +
            ' · ' +
            second.year +
            ' 年原料 · ' +
            second.process +
            ' · ' +
            second.id,
          '海拔 ' + second.altitude + '　树龄 ' + second.age,
          '两款各 ' +
            c.quantity +
            (c.secondArt ? ' 饼，分别印制棉纸。' : ' 饼，共用棉纸，生产时另贴批次标签。'),
          '',
        ]
      : []),
    (c.secondArt ? '第一饼' : '') + pack.pack + '　' + describe(c.inner),
    ...(c.secondArt ? ['第二饼棉纸　' + describe(c.secondArt)] : []),
    c.gift ? pack.gift + '　' + describe(c.gift) : '不配礼盒',
    '',
    ...(research
      ? ['研发报价　待询价']
      : [
          ...lines.map(
            (l) => l.name + '　' + money(l.unit) + ' × ' + l.count + ' = ' + money(l.count * l.unit),
          ),
          '预估合计　' + money(total) + '（税运另议）',
        ]),
    '',
    '采购人　' + contact.name,
    '联系方式　' + contact.address,
    '期望交期　' + (contact.date || '待商定'),
    '备注　' + (contact.note || '无'),
    '',
    '请核实供量、文案、工艺、交期与最终报价，待确认后再生产。',
  ].join('\n')
}
