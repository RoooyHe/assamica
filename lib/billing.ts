export const methods = ['银行转账', '微信支付', '支付宝', '现金', '其他'] as const
export type Method = (typeof methods)[number]
export const billFilters = ['凭证待核', '未收款', '部分收款', '已结清', '待退款'] as const
export type Amounts = {
  due: number
  paid: number
  unpaid: number
  excess: number
  refundsPaid: number
  collected: number
}
export type Balance = Amounts & {
  active: number
  gross: number
  estimated: number
  credit: number
  percent: number
  verifying: number
  paymentState: (typeof billFilters)[number] | null
}
export type Voucher = {
  num: number
  amount: number
  method: string
  reference: string
  created: number
  status: '待核实' | '已确认' | '已退回'
  reason: string
  reviewed: number | null
}
export type Entry = {
  num: number
  kind: '收款' | '退款'
  amount: number
  method: string
  reference?: string
  created: number
  voucher: number | null
  service: number | null
}
export type Account = Balance & { entries: Entry[]; vouchers: Voucher[] }
export type FinanceTotals = Amounts & { verifying: number; defaultRate: number; source: string }
export type Posting =
  | { action: '付款约定'; percent: number; gross: number | null }
  | { action: '退回凭证'; voucher: number; reason: string }
  | {
      action: '收款' | '退款'
      amount: number
      method: Method
      reference: string
      voucher?: number
      service?: number
    }
export function installment(a: Balance) {
  const deposit = Math.min(a.due, Math.round((a.gross * a.percent) / 100))
  return {
    deposit,
    final: a.due - deposit,
    depositLeft: Math.max(0, deposit - a.paid),
    finalLeft: Math.min(a.unpaid, a.due - deposit),
  }
}
export function toFen(s: string) {
  if (!/^\d{1,11}(\.\d{1,2})?$/.test(s)) return NaN
  const [yuan, fen = ''] = s.split('.')
  return Number(yuan) * 100 + Number(fen.padEnd(2, '0'))
}
export function refundable(a: Account, num: number, credit: number) {
  return Math.min(
    Math.max(0, a.paid),
    credit - a.entries.filter((e) => e.service === num).reduce((n, e) => n + e.amount, 0),
  )
}
