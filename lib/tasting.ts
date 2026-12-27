export const roles = ['采购负责人', '品牌负责人', '收礼人'] as const
export type Role = (typeof roles)[number]
export const criteria: Record<Role, string[]> = {
  采购负责人: ['成本适配', '数量适配', '交期可行性'],
  品牌负责人: ['包装设计', '品牌调性', '视觉效果'],
  收礼人: ['香气', '口感', '回甘', '包装体验'],
}
export type Ballot = { ratings: number[][]; choice: number; comment: string }
export type Opinion = { role: Role; ballot: Ballot }
export type Invitation = { role: Role; samples: string[]; expires: number; submitted: boolean }
export type Report = {
  source: 'AI' | '本地规则'
  consensus: string
  differences: string
  suggestions: string
}
export type Round = {
  round: number
  samples: string[]
  expires: number
  status: '征集中' | '已过期' | '已撤销' | '已收齐' | '已同步'
  invites: { role: Role; token: string | null; ballot: Ballot | null }[]
  report: Report | null
  selection: number | null
}
export const sampleName = (samples: string[], i: number) => 'ABCD'[i] + ' · ' + samples[i]
export const canTaste = (state: string) => state === '待跟进' || state === '跟进中'

export function scores(samples: string[], votes: Opinion[]) {
  return samples.map((_, i) => {
    const means = votes.map(({ ballot }) => {
      const row = ballot.ratings[i]
      return row.reduce((sum, score) => sum + score, 0) / row.length
    })
    const mean = means.reduce((sum, n) => sum + n, 0) / means.length
    const count = votes.filter(v => v.ballot.choice === i).length
    return { count, mean: mean.toFixed(2) }
  })
}

export function opinionText({ role, ballot }: Opinion) {
  return '首选 ' + 'ABCD'[ballot.choice] + '。' + ballot.ratings.map((row, i) =>
    'ABCD'[i] + ' ' + row.map((score, j) => criteria[role][j] + score).join('、')
  ).join(' / ') + (ballot.comment ? '。意见：' + ballot.comment : '')
}

export function localReport(samples: string[], votes: Opinion[]): Report {
  const totals = scores(samples, votes)
  const unanimous = totals.findIndex(s => s.count === votes.length)
  const weak = votes.flatMap(({ role, ballot }) => ballot.ratings.flatMap((row, i) =>
    row.flatMap((n, j) => n <= 3 ? ['ABCD'[i] + ' 的' + criteria[role][j]] : [])))
  const common = totals.flatMap((_, i) =>
    votes.every(v => v.ballot.ratings[i].every(n => n >= 4)) ? ['ABCD'[i]] : [])
  return {
    source: '本地规则',
    consensus: unanimous >= 0 ? '三方均首选 ' + sampleName(samples, unanimous) :
      common.length ? common.join('、') + ' 的各项评分均在 4 分以上。' : '三方尚无一致首选。',
    differences: votes.map(v => v.role + '首选 ' + 'ABCD'[v.ballot.choice]).join('，') + '。',
    suggestions: weak.length ? '复核评分不超过 3 分的项目：' + weak.join('、') + '。结合原评语调整后再确认。'
      : '结合三方原评语核对包装、成本与交期，再请厂家确认样品。',
  }
}
