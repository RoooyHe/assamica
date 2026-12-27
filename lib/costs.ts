import { stockLabels, type Stock } from './supply.ts'

export type Prices = Record<string, number | null>
export type CostSheet = { standard: Prices; actual: Prices; revenue: number | null }
export const extras = ['损耗', '补领'] as const
export type Extra = (typeof extras)[number]
export type MaterialMove = {
  action: Extra
  material: string
  quantity: number
  note: string
  revision: number
  created: number
}
export type Usage = {
  key: string
  planned: number
  net: number
  lost: number
  extra: number
  missing: number
}
export type Line = Usage & { estimate: number | null; actual: number | null; waste: number | null }
export type Profit = {
  estimate: number | null
  actual: number | null
  waste: number | null
  revenue: number
  quoted: boolean
  profit: number | null
  rate: number | null
}
export type CostReport = {
  service?: { base: number | null; credit: number | null; refunds: number; charges: number }
  lines: Line[]
  sheet: CostSheet
  finished: boolean
  estimateProcess: number | null
  actualProcess: number | null
  result: Profit
}
export type Earnings = Profit & { id: string }
export function materialName(k: string) {
  return stockLabels[k as keyof typeof stockLabels] ?? k
}
export function unit(k: string) {
  return k.startsWith('LOT-') ? '克' : '件'
}
export function flatten(stock: Stock): Record<string, number> {
  return { ...stock.tea, ...stock.packs }
}
export function onFloor(line: Usage, completed: number, total: number) {
  return line.net - line.lost - (line.planned / total) * completed
}
export function rate(profit: number, revenue: number) {
  return revenue ? Number(((profit / revenue) * 100).toFixed(2)) : null
}
export function marginText(value: number | null) {
  return value === null ? '—' : value.toFixed(2) + '%'
}
export function materialCost(key: string, quantity: number, price: number | null) {
  if (!quantity) return 0
  if (price == null) return null
  return Math.round((quantity * price) / (unit(key) === '克' ? 1000 : 1))
}
export function calculate(sheet: CostSheet, usage: Usage[], quote: number, finished: boolean): CostReport {
  const lines = usage.map((row) => {
    const price = sheet.actual[row.key] ?? sheet.standard[row.key]
    return {
      ...row,
      estimate: materialCost(row.key, row.planned, sheet.standard[row.key]),
      actual: materialCost(row.key, row.net, price),
      waste: materialCost(row.key, row.lost, price),
    }
  })
  function sum(values: (number | null)[]) {
    return values.some((n) => n == null) ? null : values.reduce<number>((a, b) => a + b!, 0)
  }
  const estimateProcess = sheet.standard.process,
    actualProcess = sheet.actual.process ?? estimateProcess
  const estimate = sum([estimateProcess, ...lines.map((l) => l.estimate)])
  const actual = sum([actualProcess, ...lines.map((l) => l.actual)])
  const waste = sum(lines.map((l) => l.waste))
  const revenue = sheet.revenue ?? quote
  const profit = finished && actual !== null ? revenue - actual : null
  return {
    sheet,
    finished,
    estimateProcess,
    actualProcess,
    lines,
    result: {
      estimate,
      actual,
      waste,
      revenue,
      quoted: sheet.revenue === null,
      profit,
      rate: profit === null ? null : rate(profit, revenue),
    },
  }
}
