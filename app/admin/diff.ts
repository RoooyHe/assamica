import {
  type Catalog,
  type Lot,
  money,
  lotRegion,
  lotVillage,
  lotSpecies,
  lotFactor,
} from '../../lib/catalog'

export const feeNames = {
  cake: '棉纸印刷',
  loose: '独立袋印刷（每包）',
  gift: '单饼或散茶礼盒含内托',
  doubleGift: '双饼礼盒含内托',
  linen: '布纹纸升级',
  pearl: '珠光纸升级',
  setup: '制版费',
  foil: '标题烫金',
  threshold: '折扣起点',
  percent: '折后茶价',
}
export type FeeKey = keyof Catalog['fees']
export const feeKeys = Object.keys(feeNames) as FeeKey[]

export function feeValue(key: FeeKey, value: number) {
  return key === 'threshold' ? value + ' 套' : key === 'percent' ? value + '%' : money(value)
}

export type LotChange = { label: string; from?: string; to: string }

const profileLabel = (lot: Lot) =>
  lot.profile
    ? (lot.profile.verified ? '已核实' : '待核实') + ' · ' + lot.profile.name
    : '示例批次'

export function lotChanges(prev: Lot | undefined, next: Lot): LotChange[] {
  if (!prev)
    return [
      {
        label: '新增批次',
        to: [
          lotRegion(next),
          lotVillage(next),
          next.year + ' 年原料',
          lotSpecies(next),
          next.process,
          next.enabled ? '在售' : '下架',
        ].join(' · '),
      },
    ]
  const changes: LotChange[] = []
  const add = (label: string, from: string, to: string) => {
    if (from !== to) changes.push({ label, from, to })
  }
  add('产地', prev.origin, next.origin)
  add('产区', lotRegion(prev), lotRegion(next))
  add('山头', lotVillage(prev), lotVillage(next))
  add('树种', lotSpecies(prev), lotSpecies(next))
  add('工艺', prev.process, next.process)
  add('原料年份', String(prev.year), String(next.year))
  add('海拔', prev.altitude, next.altitude)
  add('树龄', prev.age, next.age)
  add('饼茶单价', money(prev.cake), money(next.cake))
  add('散茶单价', money(prev.loose), money(next.loose))
  add('山头价格系数', String(lotFactor(prev)), String(lotFactor(next)))
  add('状态', prev.enabled ? '在售' : '已下架', next.enabled ? '在售' : '已下架')
  if (JSON.stringify(prev.profile) !== JSON.stringify(next.profile))
    changes.push({ label: '公开产品资料', from: profileLabel(prev), to: profileLabel(next) })
  return changes
}

export type Revision = {
  edition: string
  revision: number
  created: number
  lots: number
  enabled: number
}
