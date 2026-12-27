export const invoiceFilters = ['开票待审', '待开票', '部分开票', '已全开', '开票异常'] as const
export const pdfLimit = 10 * 1024 * 1024
export type InvoiceInfo = {
  buyer: '企业' | '个人'
  type: '普通发票' | '专用发票'
  title: string
  taxId: string
  address: string
  phone: string
  bank: string
  account: string
  email: string
}
export type Invoice = {
  num: number
  amount: number
  info: InvoiceInfo
  stage: '待审核' | '待开票' | '已退回' | '已撤回' | '已开票' | '已冲红'
  created: number
  reviewed: number | null
  reason: string
  number: string | null
  issued: number | null
  redNumber: string | null
  reversed: number | null
}
export type InvoiceTotals = {
  invoiced: number
  unbilled: number
  reservedInvoice: number
  invoiceReview: number
  invoiceReady: number
  invoiceExcess: number
}
export type InvoiceBook = InvoiceTotals & {
  active: number
  due: number
  estimated: number
  requests: Invoice[]
}
export function invoiceAvailable(b: InvoiceTotals) {
  return Math.max(0, b.unbilled - b.reservedInvoice)
}
