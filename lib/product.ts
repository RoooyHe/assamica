import { z } from 'zod'
import type { Lot } from './catalog.ts'

const regionOf = (lot: Lot) => lot.region ?? (lot.origin === '勐海' ? '西双版纳' : lot.origin === '景迈' ? '普洱' : '西双版纳')
const villageOf = (lot: Lot) => lot.village ?? lot.origin
const speciesOf = (lot: Lot) => lot.species ?? '云南大叶种'

export const categorySource = {
  name: '中国驻欧盟使团《普洱茶》',
  url: 'https://eu.china-mission.gov.cn/chn/jbwzlm/ssht/ddbz20210609/202210/t20221013_10783100.htm',
}

export const verificationStatuses = ['enterprise_confirmed', 'public_verifiable', 'official_simulation', 'project_demo', 'pending_enterprise'] as const
const verificationLabels: Record<(typeof verificationStatuses)[number], string> = {
  enterprise_confirmed: '企业已确认',
  public_verifiable: '公开可核实',
  official_simulation: '官方模拟',
  project_demo: '项目演示',
  pending_enterprise: '待企业确认',
}

const line = z
  .string()
  .trim()
  .min(1)
  .regex(/^[^\r\n]+$/)
export const profileSchema = z
  .object({
    name: line.max(40),
    description: line.max(180),
    specs: line.max(80),
    source: line.max(120),
    url: z
      .url({ protocol: /^https$/ })
      .max(300)
      .refine((v) => {
        if (!URL.canParse(v)) return false
        const u = new URL(v)
        return !u.username && !u.password
      })
      .optional(),
    capabilities: z.array(line.max(40)).max(10).optional(),
    verified: z.boolean(),
    verificationStatus: z.enum(verificationStatuses).optional(),
  })
  .strict()
export type Profile = z.infer<typeof profileSchema>

export function product(lot: Lot) {
  const p = lot.profile
  const verificationStatus = p?.verificationStatus ?? (p ? (p.verified ? 'enterprise_confirmed' : 'pending_enterprise') : 'project_demo')
  return {
    name: p?.name ?? regionOf(lot) + ' · ' + villageOf(lot) + ' ' + lot.year + ' 年普洱' + lot.process,
    description: p?.description ?? '按原料年份和生熟工艺选择，风味及实物包装请向厂家索样确认。',
    specs: p?.specs ?? `示例规格 · ${speciesOf(lot)} · 357 g 茶饼`,
    source: p?.source ?? 'Assamica 示例目录，未提供批次凭据',
    status: p ? (p.verified ? '厂家已核实' : '待厂家核实') : '示例批次',
    verificationStatus,
    verificationLabel: verificationLabels[verificationStatus],
    capabilities: p?.capabilities ?? [],
    url: p?.url,
  }
}

export function productRows(lot: Lot, label = '茶品') {
  const p = product(lot)
  return [
    [label, p.name + ' · ' + lot.id],
    ['现有规格', p.specs],
    ['产品说明', p.description],
    ['可承接范围', p.capabilities.length ? p.capabilities.join('、') : '待厂家核实'],
    ['资料出处', [p.status, p.verificationLabel, p.source, p.url].filter(Boolean).join(' · ')],
  ]
}
