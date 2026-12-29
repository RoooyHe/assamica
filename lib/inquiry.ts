import { z } from 'zod'
import type { Config, Contact } from './catalog.ts'

export const modes = ['现款换包装', '开发新茶款'] as const
export const scopes = ['只换外盒', '只换内包装', '内外包装'] as const
export const sampleKinds = ['包装样', '茶样', '成品样'] as const
export const labelStatuses = ['待提供', '已上传待审核', '已确认可印刷'] as const
export const inquirySources = ['采购商', '供应方', '系统'] as const
const line = z.string().trim().min(1).regex(/^[^\r\n]+$/)
const short = line.max(30)
const timelineText = line.max(180)
const timelineEventSchema = z.object({
  stage: z.number().int().min(1).max(20),
  source: z.enum(inquirySources),
  field: line.max(40),
  value: timelineText,
  unit: timelineText.optional(),
  // Optional provenance fields are kept with older timeline rows for a
  // compatible migration. They let the live demo explain what changed and
  // why a previous estimate or promise is no longer valid.
  raw: timelineText.optional(),
  before: timelineText.optional(),
  after: timelineText.optional(),
  reason: timelineText.optional(),
  invalidates: z.array(line.max(40)).max(10).optional(),
  at: z.iso.datetime().optional(),
}).strict()
export type InquiryTimelineEvent = z.infer<typeof timelineEventSchema>
export const inquiryFields = {
  mode: z.enum(modes),
  scope: z.enum(scopes),
  flavor: line.max(100),
  sampleKind: z.enum(sampleKinds),
  labelStatus: z.enum(labelStatuses),
  reviewDate: z.iso.date(),
  purpose: short,
  brand: short,
  city: short,
}

// Only explicitly supplied quantities belong here. The renderer always has a complete draft.
export const inquirySchema = z.object({
  ...inquiryFields,
  timeline: z.array(timelineEventSchema).max(50).optional(),
  quantity: z.number().int().min(10).max(500),
  form: z.enum(['cake', 'loose']),
  perBox: z.number().int().min(1).max(30),
  grams: z.number().int().positive(),
}).partial().strict()
export type Inquiry = z.infer<typeof inquirySchema>

export function timingIssue({ date, inquiry }: Contact) {
  return date && inquiry?.reviewDate && inquiry.reviewDate >= date
    ? '约定看样日必须早于期望到货日，请调整看样日或到货日。'
    : ''
}

export function specQuestion(c: Config, q?: Inquiry) {
  if (!q) return ''
  if (q.quantity !== c.quantity) return '请确认采购数量。'
  if (q.form !== c.form) return '请确认每盒规格，选茶饼还是小袋？小袋请说明每盒几袋、每袋几克。'
  if (c.sachet) {
    const count = c.gift && q.perBox !== c.sachet.perBox
    const weight = q.grams !== c.sachet.grams
    if (count && weight) return '每盒几袋、每袋几克？'
    if (count) return '每盒几袋？'
    if (weight) return '每袋几克？可选 5、6 或 7 克。'
  }
  return ''
}

export function inquiryIssue(c: Config, contact: Contact) {
  const q = contact.inquiry
  if (!q) return ''
  const issue = timingIssue(contact) || specQuestion(c, q)
  if (issue) return issue
  if (!c.gift && q.scope && q.scope !== '只换内包装') return '请添加礼盒或调整包装范围。'
  if (q.mode === '开发新茶款' && !q.flavor) return '请填写新茶款的口味或研发要求。'
  if (q.mode !== '开发新茶款' && q.flavor) return '请核对茶款与研发要求。'
  if (q.brand === '无需贴牌' && q.labelStatus) return '无需贴牌时不需要填写品牌标识文件状态。'
  if (!contact.sample && (q.reviewDate || q.sampleKind)) return '请核对打样要求和看样日。'
  return ''
}

export function inquiryRows(contact: Contact): string[][] {
  const q = contact.inquiry
  if (!q) return []
  const research = q.mode === '开发新茶款'
  return [
    ['定制方式', [q.mode, q.scope].filter(Boolean).join(' · ') || '待沟通'],
    ...(q.scope === '只换外盒' ? [['校样范围', '沿用内包装，仅核对外盒。整套费用按目录预估，制版费请按实际改版范围复核。']] : []),
    ...(q.scope === '只换内包装' ? [['校样范围', '仅核对内包装，外盒不改版。制版费按实际改版范围复核。']] : []),
    ...(research ? [['研发要求', q.flavor || '待补充'], ['茶品与价格', '目录批次仅供参考，配方、报价与排期待厂家评估']] : []),
    ['用途与品牌', [q.purpose, q.brand].filter(Boolean).join(' · ') || '待沟通'],
    ...(q.brand && q.brand !== '无需贴牌' ? [['品牌标识文件', q.labelStatus || '待提供']] : []),
    ['到货城市', q.city || '待确认'],
    ['打样要求', contact.sample === undefined ? '待确认' : contact.sample ? q.sampleKind || '需打样，类型待确认' : '无需打样'],
    ...(contact.sample ? [['约定看样日', q.reviewDate || '待商定']] : []),
    ['厂家交期', '待确认'],
    ...(q.brand && q.brand !== '无需贴牌' && q.labelStatus !== '已确认可印刷'
      ? [['采购商下一步', q.labelStatus === '已上传待审核' ? '请确认品牌标识文件可印刷' : '请提供品牌标识文件']]
      : []),
    ['厂家待核实', [research && '研发可行性与试饮方案', contact.sample && '打样周期', '起订量、供量与排期'].filter(Boolean).join('、')],
  ]
}
