export const slotNames = { inner: '单品包装', second: '第二饼棉纸', box: '礼盒封面' }
export type Slot = keyof typeof slotNames
export const originalLimit = 12 * 1024 * 1024
export type Original = {
  slot: Slot
  ext: 'png' | 'jpg'
  width: number
  height: number
  bytes: number
  updated: number
  version: number
}
export type Ticket = { id: string; tracking: string }
export type Progress = {
  id: string
  created: number
  total: number
  quantity: number
  purchaseUnit: string
  title: string
  pack: string
  state: string
  approval: string | null
  demo: boolean
  events: { label: string; at: number }[]
  slots: Slot[]
  originals: Original[]
  editable: boolean
}
