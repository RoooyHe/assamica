import { z } from 'zod'

export const supplyStates = ['待核实', '核实中', '可供货', '暂不可供货'] as const
export const reminders = ['逾期跟进', '今日跟进', '未排跟进'] as const
export const checks = {
  logo: '收齐品牌标识文件',
  recipe: '确认研发方向与试饮方案',
  sample: '核实打样周期',
  artwork: '核对包装与样稿',
  minimum: '核实起订量',
  stock: '核实原料和包材供量',
  schedule: '核实生产与运输排期',
  price: '复核最终报价',
}
export type CheckKey = keyof typeof checks
const date = z.union([z.literal(''), z.iso.date()])
export const planSchema = z.object({
  owner: z.string().trim().max(40).regex(/^[^\r\n]*$/),
  nextDate: date,
  action: z.string().trim().max(160),
  reviewDate: date,
  supply: z.enum(supplyStates),
  promised: date,
  done: z.array(z.enum(Object.keys(checks) as CheckKey[])).max(8)
    .refine((v) => new Set(v).size === v.length),
}).strict()
export type Plan = z.infer<typeof planSchema>
export function emptyPlan(reviewDate = ''): Plan {
  return { owner: '', nextDate: '', action: '', reviewDate, supply: '待核实', promised: '', done: [] }
}
export type Brief = {
  arrival: string
  sample: number | null
  sampleKind: string | null
  brand: string | null
  inquiryMode: string | null
}
export function tasks(order: Brief) {
  return (Object.keys(checks) as CheckKey[]).filter((key) => {
    if (key === 'logo') return order.brand && order.brand !== '无需贴牌'
    if (key === 'recipe') return order.inquiryMode === '开发新茶款'
    if (key === 'sample') return order.sample !== 0
    return true
  })
}
export function planIssue(order: Brief, plan: Plan, lockedPlan?: Plan) {
  if (plan.nextDate && (!plan.owner.trim() || !plan.action.trim())) return '安排下次跟进时请填写负责人和下一步事项。'
  if (plan.reviewDate && order.sample === 0) return '采购商已选择无需打样。'
  // Legacy reservations can keep their original same-day dates during unrelated edits.
  const keptReview = lockedPlan?.reviewDate === plan.reviewDate
  if (plan.reviewDate && order.arrival &&
      (plan.reviewDate > order.arrival || (plan.reviewDate === order.arrival && !keptReview)))
    return '看样日必须早于期望到货日，请先与采购商协调。'
  if (plan.promised && plan.supply !== '可供货') return '请先核实可供货，再填写厂家承诺到货日。'
  const keptPromise = keptReview && lockedPlan?.promised === plan.promised
  if (plan.promised && plan.reviewDate &&
      (plan.promised < plan.reviewDate || (plan.promised === plan.reviewDate && !keptPromise)))
    return '厂家承诺到货日必须晚于约定看样日。'
  if (plan.promised && order.inquiryMode === '开发新茶款') return '研发询价需定样后另行建单确认交期。'
  if (plan.done.some((key) => !tasks(order).includes(key))) return '请复核本单的核实事项。'
  return ''
}
