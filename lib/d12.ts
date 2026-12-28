import { initial, type Catalog } from './catalog.ts'
import { type Needs, type Selection } from './advisor.ts'
import { today } from './advisorIntent.ts'
import type { InquiryTimelineEvent } from './inquiry.ts'

export const d12Timeline: InquiryTimelineEvent[] = [
  { stage: 1, source: '采购商', field: '用途', value: '活动伴手礼', unit: '昆明收货' },
  { stage: 1, source: '采购商', field: '数量', value: '500', unit: '盒' },
  { stage: 1, source: '采购商', field: '到货要求', value: '9月10日前', unit: '尚未承诺' },
  { stage: 2, source: '采购商', field: '茶款', value: '沿用现有款', unit: '只改外盒' },
  { stage: 2, source: '采购商', field: '每盒内袋', value: '10', unit: '袋' },
  { stage: 2, source: '采购商', field: '每袋净重', value: '5', unit: '克' },
  { stage: 2, source: '采购商', field: '打样', value: '先看包装样', unit: '标识文件待提供' },
  { stage: 2, source: '供应方', field: '排期', value: '待核实', unit: '起订量与工期未定' },
  { stage: 3, source: '采购商', field: '需求变更', value: '开发新口味', unit: '数量与包装规格不变' },
]

function nextSeptemberTenth() {
  const current = today()
  const year = Number(current.slice(0, 4))
  const candidate = `${year}-09-10`
  return candidate >= current ? candidate : `${year + 1}-09-10`
}

export function d12Selection(book: Catalog): Selection {
  const draft = initial(book)
  draft.form = 'loose'
  draft.quantity = 500
  draft.loose.boxed = true
  draft.loose.sachet = { grams: 5, perBox: 10 }
  // The preset stops after the facts the buyer has actually supplied. The
  // later R&D change remains an independent fixture for tests and can only be
  // added by the next live turn in the advisor.
  const timeline = d12Timeline.filter((event) => event.stage <= 2).map((event) => ({ ...event }))
  const inquiry: Needs = {
    quantity: 500,
    form: 'loose',
    perBox: 10,
    grams: 5,
    mode: '现款换包装',
    scope: '只换外盒',
    purpose: '活动伴手礼',
    brand: '自有品牌',
    labelStatus: '待提供',
    city: '昆明',
    sample: true,
    sampleKind: '包装样',
    timeline,
  }
  return {
    draft,
    needs: inquiry,
    view: 'all',
    contact: {
      name: '',
      address: '',
      date: nextSeptemberTenth(),
      sample: true,
      note: '',
      inquiry,
    },
  }
}
