export const kinds = ['退货', '换货', '补发'] as const
export type Kind = (typeof kinds)[number]
export const serviceFilters = ['待审核', '处理中', '已结束'] as const
export type Case = {
  num: number
  seq: number
  kind: Kind
  quantity: number
  reason: string
  photos: number
  stage: '待审核' | '已拒绝' | '待寄回' | '已寄回' | '待发出' | '待收货' | '已完成'
  created: number
  reply: string
  reviewed: number | null
  sender: string | null
  tracking: string | null
  returned: number | null
  good: number
  refund: number
  outSeq: number | null
  fromStock: number
  fee?: number
  extra?: number
}
export const photoLimit = 6 * 1024 * 1024
export type Handling = { num: number } & (
  | { action: '通过' | '拒绝'; reply: string }
  | { action: '验收入库'; good: number; refund: number; fee: number }
  | { action: '售后发货'; carrier: string; waybill: string; fromStock: number; extra: number }
)
export function remaining(items: Case[], seq: number, quantity: number) {
  return (
    quantity - items.reduce((sum, c) => sum + (c.seq === seq && c.stage !== '已拒绝' ? c.quantity : 0), 0)
  )
}
