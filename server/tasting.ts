import { randomBytes } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import type { Sheet } from '../lib/catalog.ts'
import {
  canTaste, criteria, opinionText, roles, sampleName, scores,
  type Ballot, type Invitation, type Opinion, type Role, type Round,
} from '../lib/tasting.ts'
import { summarize } from './tastingModel.ts'

const round = z.int().positive()
const choice = z.int().min(0).max(3)
const label = z.string().trim().min(1).max(60).regex(/^[^\p{Cc}]+$/u)
export const tastingRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('create'), previous: z.int().nonnegative(),
    samples: z.array(label).min(2).max(4).refine(a =>
      new Set(a.map(s => s.normalize('NFKC').toLowerCase().replace(/\s/g, ''))).size === a.length) }),
  z.strictObject({ action: z.literal('cancel'), round }),
  z.strictObject({ action: z.literal('summarize'), round }),
  z.strictObject({ action: z.literal('sync'), round, choice, source: z.enum(['AI', '本地规则']),
    note: z.string().trim().max(300) }),
  z.strictObject({ action: z.literal('view') }),
  z.strictObject({ action: z.literal('vote'), ballot: z.strictObject({
    ratings: z.array(z.array(z.int().min(1).max(5)).min(3).max(4)).min(2).max(4),
    choice, comment: z.string().trim().max(300),
  }) }),
])
type Action = z.infer<typeof tastingRequest>
export class TastingError extends Error {}
function check(ok: unknown, message = '本轮状态已变化，请刷新后重试。'): asserts ok {
  if (!ok) throw new TastingError(message)
}
function write<T>(db: DatabaseSync, fn: () => T) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const value = fn()
    db.exec('COMMIT')
    return value
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
function currentState(db: DatabaseSync, id: string) {
  const row = db.prepare('SELECT state,revision FROM followup WHERE id=? ORDER BY revision DESC LIMIT 1').get(id)
  return { state: String(row?.state ?? '待跟进'), revision: Number(row?.revision ?? 0) }
}

export function latestRound(db: DatabaseSync, id: string): Round | null {
  const row = db.prepare('SELECT * FROM tastingRounds WHERE id=? ORDER BY round DESC LIMIT 1').get(id)
  if (!row) return null
  const round = Number(row.round), expires = Number(row.expires)
  const rows = db.prepare('SELECT role,token,ballot FROM tastingInvites WHERE id=? AND round=?').all(id, round)
  const status = row.synced ? '已同步' : row.closed ? '已撤销' : rows.every(r => r.ballot) ? '已收齐'
    : expires <= Date.now() ? '已过期' : '征集中'
  return {
    round, expires, status, samples: JSON.parse(String(row.samples)),
    selection: row.selection === null ? null : Number(row.selection),
    report: row.report ? JSON.parse(String(row.report)) : null,
    invites: roles.map(role => {
      const r = rows.find(r => r.role === role)!
      return { role, token: status === '征集中' && !r.ballot ? String(r.token) : null,
        ballot: r.ballot ? JSON.parse(String(r.ballot)) as Ballot : null }
    }),
  }
}

export function invite(db: DatabaseSync, token: string, action: Extract<Action, { action: 'view' | 'vote' }>): Invitation {
  function read() {
    const row = db.prepare(`SELECT id,round,role,ballot,samples,expires FROM tastingInvites
      JOIN tastingRounds USING(id,round) WHERE token=? AND closed=0 AND synced IS NULL AND expires>?`).get(token, Date.now())
    check(row && canTaste(currentState(db, String(row.id)).state), '邀请已失效，请联系发起人。')
    const role = row.role as Role, samples: string[] = JSON.parse(String(row.samples))
    if (action.action === 'vote') {
      check(!row.ballot, '这个角色已提交过评价。')
      const { ratings, choice } = action.ballot
      check(choice < samples.length && ratings.length === samples.length &&
        ratings.every(a => a.length === criteria[role].length), '请按本角色的维度评完全部样品并选择首选。')
      const changed = db.prepare('UPDATE tastingInvites SET ballot=? WHERE token=? AND ballot IS NULL')
        .run(JSON.stringify(action.ballot), token).changes
      check(changed === 1, '这个角色已提交过评价。')
    }
    return { role, samples, expires: Number(row.expires), submitted: !!row.ballot || action.action === 'vote' }
  }
  return action.action === 'view' ? read() : write(db, read)
}

function opinions(r: Round): Opinion[] {
  check(r.status === '已收齐', '需收齐本轮三方评价。')
  return r.invites.map(v => ({ role: v.role, ballot: v.ballot! }))
}

function supplement(r: Round, action: Extract<Action, { action: 'sync' }>, now: number): Sheet[number] {
  const votes = opinions(r)
  const report = r.report
  check(report && action.source === report.source && action.choice < r.samples.length)
  return {
    title: '品鉴选样 · 第 ' + r.round + ' 轮',
    rows: [
      ['采购方选样', sampleName(r.samples, action.choice)],
      ['调整要求', action.note || '待沟通'],
      ['同步时间', new Date(now).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) + '（北京时间）'],
      ...scores(r.samples, votes).map(({ count, mean }, i) =>
        ['样品 ' + 'ABCD'[i], r.samples[i] + ' · 首选 ' + count + ' 票 · 三方等权均分 ' + mean + '/5']),
      ...votes.map(v => [v.role, opinionText(v)]),
      [report.source + ' · 共识', report.consensus],
      ['分歧与偏好', report.differences],
      ['修改建议', report.suggestions],
      ['待厂家复核', '以上为采购方品鉴补充，汇总仅供参考。价格、交期及正式样稿审批另行确认。'],
    ],
  }
}

export function withTastings(db: DatabaseSync, id: string, original: Sheet | null | undefined): { sheet?: Sheet } {
  const rows = db.prepare('SELECT supplement FROM tastingRounds WHERE id=? AND synced IS NOT NULL ORDER BY round').all(id)
  if (!rows.length && !original) return {}
  const sheet: Sheet = original || []
  return { sheet: sheet.concat(rows.map(r => JSON.parse(String(r.supplement)))) }
}

export async function manage(db: DatabaseSync, id: string, action: Exclude<Action, { action: 'view' | 'vote' }>, signal: AbortSignal) {
  function active() {
    const current = currentState(db, id)
    check(canTaste(current.state), '仅待跟进或跟进中的询价可进行品鉴。')
    return current
  }
  if (action.action === 'summarize') {
    active()
    const r = latestRound(db, id)
    check(r && r.round === action.round && r.status === '已收齐')
    if (r.report?.source === 'AI') return
    // Never hold the SQLite write lock during inference. Votes cannot change once cast.
    const report = await summarize(r.samples, opinions(r), signal)
    write(db, () => {
      active()
      const fresh = latestRound(db, id)
      check(fresh && fresh.round === r.round && fresh.status === '已收齐')
      if (fresh.report?.source !== 'AI')
        db.prepare('UPDATE tastingRounds SET report=? WHERE id=? AND round=?').run(JSON.stringify(report), id, r.round)
    })
    return
  }
  write(db, () => {
    const { state, revision } = active()
    const r = latestRound(db, id)
    const now = Date.now()
    if (action.action === 'create') {
      check((r?.round ?? 0) === action.previous && (!r || !['征集中', '已收齐'].includes(r.status)))
      const next = action.previous + 1
      db.prepare('INSERT INTO tastingRounds(id,round,samples,expires) VALUES(?,?,?,?)')
        .run(id, next, JSON.stringify(action.samples), now + 7 * 86400000)
      for (const role of roles)
        db.prepare('INSERT INTO tastingInvites(id,round,role,token) VALUES(?,?,?,?)')
          .run(id, next, role, randomBytes(24).toString('hex'))
      return
    }
    check(r && r.round === action.round)
    if (action.action === 'cancel') {
      check(r.status === '征集中' || r.status === '已收齐')
      db.prepare('UPDATE tastingRounds SET closed=1 WHERE id=? AND round=?').run(id, r.round)
      return
    }
    if (r.status === '已同步') {
      const section = db.prepare('SELECT supplement FROM tastingRounds WHERE id=? AND round=?').get(id, r.round)!
      check(r.selection === action.choice && r.report?.source === action.source &&
        JSON.parse(String(section.supplement)).rows[1][1] === (action.note || '待沟通'))
      return
    }
    const section = supplement(r, action, now)
    db.prepare('UPDATE tastingRounds SET selection=?,supplement=?,synced=? WHERE id=? AND round=?')
      .run(action.choice, JSON.stringify(section), now, id, r.round)
    db.prepare('INSERT INTO followup(id,revision,state,memo,updated) VALUES(?,?,?,?,?)')
      .run(id, revision + 1, state, section.title + '，采购方首选 ' + sampleName(r.samples, action.choice) + '，请复核询价单补充。', now)
  })
}
