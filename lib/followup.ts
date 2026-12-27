export const states = ['待跟进', '跟进中', '已确认', '已关闭'] as const
export type State = (typeof states)[number]
export const mailLabels: Record<string, string> = {
  preview: '本地草稿',
  pending: '等待发送',
  sending: '发送中',
  accepted: '服务商已受理',
  failed: '发信失败',
  check: '待核查',
}
export const decisions = ['待审批', '已通过', '需修改'] as const
export type Review = {
  seq: number
  sample: string
  decision: (typeof decisions)[number]
  reason: string
  created: number
  status: string
}
export type Summary = {
  id: string
  created: number
  name: string
  origin: string
  lot: string
  year: number
  process: string
  form: string
  quantity: number
  units: number
  grams: number | null
  unit: string
  pack: string
  total: number
  status: string
  state: State
  revision: number
  originalCount: number
  approval: Review['decision'] | null
}
export type OrderPage = { rows: Summary[]; total: number }
export type Log = { revision: number; updated: number; state: State; memo: string }
export type Dashboard = {
  days: number
  demo: boolean
  orders: number
  sets: number
  total: number
  pending: number
  errors: number
  series: { date: string; count: number; value: number }[]
  states: { name: string; count: number }[]
  packs: { name: string; count: number }[]
}
export type Detail = Summary & {
  originals: import('./customer.ts').Original[]
  reviews: Review[]
  body: string
  history: Log[]
  images: string[]
  edition: string
}
