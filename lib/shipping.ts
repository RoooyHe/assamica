export const stages = ['已揽收', '运输中', '派送中', '已送达', '物流异常'] as const
export type Stage = (typeof stages)[number]
export const statuses = ['待发货', '部分发货', '已发货', '部分收货', '已收货'] as const
export type FreightStatus = (typeof statuses)[number]
export type Trace = { stage: Stage | '已发货' | '确认收货'; description: string; created: number }
export type Parcel = {
  service: number | null
  seq: number
  quantity: number
  carrier: string
  waybill: string
  sent: number
  received: number | null
  events: Trace[]
}
export type Shipping = {
  recovery: number
  stocked: number
  created: number
  available: number
  shipped: number
  received: number
  status: FreightStatus
  parcels: Parcel[]
}
export type Dispatch = { action: 'ship'; carrier: string; waybill: string; quantity: number }
export type Update = { action: 'track'; seq: number; stage: Stage; description: string }
export function allowedStages(previous: Trace['stage']) {
  if (previous === '已送达' || previous === '确认收货') return []
  return stages.filter(
    (stage) =>
      previous === '物流异常' ||
      stage === '物流异常' ||
      stages.indexOf(stage) >= stages.indexOf(previous as Stage),
  )
}
