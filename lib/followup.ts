export const states = ['待跟进', '跟进中', '已确认', '已关闭', '已取消', '生产中', '已完工'] as const
export function inactive(state: string) {
  return state === '已关闭' || state === '已取消' || state === '已完工'
}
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
export type Summary = import('./tracking.ts').Brief &
  import('./billing.ts').Balance &
  import('./invoices.ts').InvoiceTotals & {
    pending: number | null
    ongoing: number | null
    recovery: number | null
    freight: import('./shipping.ts').FreightStatus | null
    available: number | null
    shipped: number | null
    received: number | null
    id: string
    created: number
    name: string
    origin: string
    region: string | null
    village: string | null
    species: string | null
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
    owner: string | null
    nextDate: string | null
    nextAction: string | null
    supplyStatus: string
    reviewDate: string | null
    status: string
    state: State
    revision: number
    originalCount: number
    approval: Review['decision'] | null
  }
export type OrderPage = {
  reminders: Record<string, number>
  invoiceCounts: Record<string, number>
  finance: import('./billing.ts').FinanceTotals
  rows: Summary[]
  total: number
  freightCounts: Record<string, number>
  serviceCounts: Record<string, number>
}
export type Log = {
  revision: number
  updated: number
  state: State
  memo: string
  plan?: import('./tracking.ts').Plan
}
export type Dashboard = {
  earnings: import('./costs.ts').Earnings[]
  unpriced: number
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
  plan: import('./tracking.ts').Plan
  sheet?: import('./catalog.ts').Sheet
  invoices: import('./invoices.ts').InvoiceBook | null
  billing: import('./billing.ts').Account | null
  services: import('./service.ts').Case[]
  shipping: import('./shipping.ts').Shipping | null
  costs: import('./costs.ts').CostReport | null
  materials: import('./costs.ts').MaterialMove[]
  work: import('./production.ts').Work | null
  locked: boolean
  booking: import('./supply.ts').Booking | null
  originals: import('./customer.ts').Original[]
  reviews: Review[]
  body: string
  history: Log[]
  images: string[]
  edition: string
}
