import type { DatabaseSync } from 'node:sqlite'
import { withTastings } from './tasting.ts'
import { z } from 'zod'
import { emptyPlan, planIssue, planSchema, type Plan } from '../lib/tracking.ts'
import { originals } from './customer.ts'
import { mailEnabled } from './orders.ts'
import { current as catalog } from './catalog.ts'
import { reserved } from './reservations.ts'
import { previewBooking } from './supply.ts'
import { counts, lastBooking, workDetail } from './production.ts'
import { outstanding } from '../lib/production.ts'
import { shipping } from './shipping.ts'
import { cases } from './service.ts'
import { account } from './billing.ts'
import { invoiceBook } from './invoices.ts'
import { snapshotCosts, materialHistory, costReport } from './costs.ts'
import type { Earnings } from '../lib/costs.ts'
import {
  decisions,
  inactive,
  type Review,
  states,
  type Summary,
  type Detail,
  type OrderPage,
  type Log,
} from '../lib/followup.ts'

const base = `WITH list AS (SELECT o.id,o.created,m.status,coalesce(f.state,'待跟进') AS state,
  coalesce(f.revision,0) AS revision,
  b.active,b.percent,b.estimated,b.gross,b.credit,b.paid,b.due,b.unpaid,b.excess,b.verifying,b.paymentState,b.collected,b.refundsPaid,
  i.invoiced,i.unbilled,i.reservedInvoice,i.invoiceReview,i.invoiceReady,i.invoiceExcess,
  g.freight,g.available,g.shipped,g.received,g.recovery,t.pending,t.ongoing,
  (SELECT COUNT(*) FROM originals WHERE id=o.id) AS originalCount,
  (SELECT decision FROM reviews WHERE id=o.id ORDER BY seq DESC LIMIT 1) AS approval,
  json_extract(o.snapshot,'$.request.contact.name') AS name,
  json_extract(o.snapshot,'$.estimate.lot.origin') AS origin,
  json_extract(o.snapshot,'$.estimate.lot.region') AS region,
  json_extract(o.snapshot,'$.estimate.lot.village') AS village,
  json_extract(o.snapshot,'$.estimate.lot.species') AS species,
  json_extract(o.snapshot,'$.estimate.lot.id') AS lot,
  json_extract(o.snapshot,'$.estimate.lot.year') AS year,
  json_extract(o.snapshot,'$.estimate.lot.process') AS process,
  json_extract(o.snapshot,'$.estimate.pack.name') AS form,
  json_extract(o.snapshot,'$.estimate.pack.unit') AS unit,
  json_extract(o.snapshot,'$.request.config.sachet.grams') AS grams,
  json_extract(o.snapshot,'$.request.config.quantity') AS quantity,
  coalesce(json_extract(o.snapshot,'$.estimate.units'),json_extract(o.snapshot,'$.estimate.lines[0].count')) AS units,
  CASE WHEN json_extract(o.snapshot,'$.request.config.gift') IS NULL THEN '无盒' ELSE json_extract(o.snapshot,'$.estimate.pack.gift') END AS pack,
  json_extract(o.snapshot,'$.request.contact.inquiry.mode') AS inquiryMode,
  coalesce(json_extract(o.snapshot,'$.request.contact.date'),'') AS arrival,
  json_extract(o.snapshot,'$.request.contact.sample') AS sample,
  json_extract(o.snapshot,'$.request.contact.inquiry.sampleKind') AS sampleKind,
  json_extract(o.snapshot,'$.request.contact.inquiry.brand') AS brand,
  json_extract(p.plan,'$.owner') AS owner,
  json_extract(p.plan,'$.action') AS nextAction,
  nullif(json_extract(p.plan,'$.nextDate'),'') AS nextDate,
  coalesce(json_extract(p.plan,'$.reviewDate'),json_extract(o.snapshot,'$.request.contact.inquiry.reviewDate')) AS reviewDate,
  coalesce(json_extract(p.plan,'$.supply'),'待核实') AS supplyStatus,
  CASE WHEN json_extract(o.snapshot,'$.request.contact.inquiry.mode')='开发新茶款'
    THEN 0 ELSE json_extract(o.snapshot,'$.estimate.total') END AS total
  FROM orders o JOIN orderBalances b ON b.id=o.id JOIN invoiceTotals i ON i.id=o.id JOIN mail m ON m.id=o.id
  LEFT JOIN inquiryPlans p ON p.id=o.id AND p.revision=(SELECT MAX(revision) FROM inquiryPlans WHERE id=o.id)
  LEFT JOIN finishedGoods g ON g.id=o.id LEFT JOIN serviceTotals t ON t.id=o.id LEFT JOIN followup f ON f.id=o.id AND f.revision=(SELECT MAX(revision) FROM followup WHERE id=o.id))`
const openInquiry = "state NOT IN ('已关闭','已取消','已完工')"
const reminderConditions = new Map([
  ['逾期跟进', openInquiry + " AND nextDate<date('now','+8 hours')"],
  ['今日跟进', openInquiry + " AND nextDate=date('now','+8 hours')"],
  ['未排跟进', "state IN ('待跟进','跟进中') AND nextDate IS NULL"],
])
const invoiceConditions = new Map([
  ['开票待审', 'invoiceReview>0'],
  ['待开票', 'invoiceReady>0'],
  ['部分开票', 'invoiced>0 AND unbilled>0'],
  ['已全开', 'invoiced>0 AND invoiced=due'],
  ['开票异常', 'invoiceExcess>0'],
])
export function dashboard(db: DatabaseSync, days: 7 | 30 | 90, demo: boolean, now = Date.now()) {
  const day = 86400000,
    offset = 8 * 3600000
  const start = Math.floor((now + offset) / day) * day - offset - (days - 1) * day
  const series = Array.from({ length: days }, (_, i) => ({
    date: new Date(start + i * day + offset).toISOString().slice(0, 10),
    count: 0,
    value: 0,
  }))
  const rows = db
    .prepare(
      base +
        ` SELECT id,created,state,pack,form,total,quantity,approval,status,completed,result FROM list
        LEFT JOIN productionTotals USING(id) LEFT JOIN earnings USING(id)
        WHERE created BETWEEN ? AND ? AND (status='preview')=?`,
    )
    .all(start, now, Number(demo))
  const packs = new Map<string, number>()
  const earnings: Earnings[] = []
  let unpriced = 0
  let sets = 0,
    total = 0,
    pending = 0,
    errors = 0
  for (const row of rows) {
    if (row.completed === row.quantity) {
      const result = row.result ? JSON.parse(String(row.result)) : null
      if (result?.profit == null) unpriced++
      else earnings.push({ id: String(row.id), ...result })
    }
    const point = series[Math.floor((Number(row.created) - start) / day)]
    point.count++
    point.value += Number(row.total)
    total += Number(row.total)
    sets += Number(row.quantity)
    if (row.approval === '待审批' && !inactive(String(row.state))) pending++
    if (row.status === 'failed' || row.status === 'check') errors++
    const name = row.pack === '无盒' ? row.form + ' · 无盒' : String(row.pack)
    packs.set(name, (packs.get(name) ?? 0) + Number(row.quantity))
  }
  return {
    days,
    demo,
    orders: rows.length,
    earnings,
    unpriced,
    sets,
    total,
    pending,
    errors,
    series,
    states: states.map((name) => ({ name, count: rows.filter((r) => r.state === name).length })),
    packs: Array.from(packs, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
  }
}
export function summaries(db: DatabaseSync, query = '', state = '', page = 1, source = ''): OrderPage {
  const scope = source === 'demo' ? 'demo' : source === 'live' ? 'live' : ''
  const scoped =
    base +
    `, scoped AS (SELECT * FROM list ${scope === 'demo' ? "WHERE status='preview'" : scope === 'live' ? "WHERE status<>'preview'" : ''})`
  const filter = ` FROM scoped AS list WHERE (?='' OR state=? OR (state<>'已关闭' AND freight=?) OR (?='待审核' AND pending>0)
     OR (?='处理中' AND ongoing>0) OR (?='已结束' AND pending+ongoing=0) OR paymentState=? OR (?='凭证待核' AND verifying>0)
     OR (${invoiceConditions.get(state) ?? reminderConditions.get(state) ?? '0'}))
     AND (instr(lower(id||' '||name||' '||origin||' '||lot||' '||coalesce(owner,'')),lower(?))>0 OR EXISTS(SELECT 1 FROM shipments s WHERE s.id=list.id AND instr(lower(s.waybill),lower(?))>0)
      OR EXISTS(SELECT 1 FROM services c WHERE c.id=list.id AND instr(lower(c.tracking),lower(?))>0)
      OR EXISTS(SELECT 1 FROM invoiceFiles i WHERE i.id=list.id AND instr(lower(i.number),lower(?))>0)
      OR EXISTS(SELECT 1 FROM vouchers v WHERE v.id=list.id AND instr(lower(v.reference),lower(?))>0)
      OR EXISTS(SELECT 1 FROM cashLedger l WHERE l.id=list.id AND instr(lower(l.reference),lower(?))>0))`
  const term = query.trim().slice(0, 80)
  const args = [...Array(8).fill(state), ...Array(6).fill(term)]
  const { total, ...finance } = db
    .prepare(
      scoped +
        ` SELECT count(*) AS total,(SELECT percent FROM paymentDefault WHERE key=1) AS defaultRate,
  coalesce(sum(due),0) AS due,coalesce(sum(paid),0) AS paid,coalesce(sum(unpaid),0) AS unpaid,
  coalesce(sum(collected),0) AS collected,coalesce(sum(refundsPaid),0) AS refundsPaid,
  coalesce(sum(excess),0) AS excess,coalesce(sum(verifying),0) AS verifying` +
        filter,
    )
    .get(...args) as unknown as OrderPage['finance'] & { total: number }
  const rows = db
    .prepare(
      scoped +
        ' SELECT *' +
        filter +
        ' ORDER BY ' +
        (reminderConditions.has(state) ? 'nextDate ASC,created ASC' : 'created DESC') +
        ',id DESC LIMIT 20 OFFSET ?',
    )
    .all(...args, (page - 1) * 20) as unknown as Summary[]
  const counts = db
    .prepare(
      scoped +
        " SELECT freight,count(*) AS n FROM scoped WHERE freight IS NOT NULL AND state<>'已关闭' GROUP BY freight",
    )
    .all()
  return {
    total,
    rows,
    finance: { ...finance, source: scope },
    reminders: db
      .prepare(
        scoped +
          ' SELECT ' +
          Array.from(
            reminderConditions,
            ([label, condition]) => 'count(*) FILTER(WHERE ' + condition + ') AS ' + label,
          ).join(',') +
          ' FROM scoped',
      )
      .get() as Record<string, number>,
    invoiceCounts: db
      .prepare(
        scoped +
          ' SELECT ' +
          Array.from(
            invoiceConditions,
            ([key, test]) => 'count(*) FILTER(WHERE ' + test + ') AS ' + key,
          ).join(',') +
          ' FROM scoped',
      )
      .get() as Record<string, number>,
    freightCounts: Object.fromEntries(counts.map((r) => [String(r.freight), Number(r.n)])),
    serviceCounts: db
      .prepare(
        scoped +
          ' SELECT count(*) FILTER(WHERE pending>0) AS 待审核,count(*) FILTER(WHERE ongoing>0) AS 处理中,count(*) FILTER(WHERE pending+ongoing=0) AS 已结束 FROM scoped',
      )
      .get() as Record<string, number>,
  }
}
export function detail(db: DatabaseSync, id: string): Detail | null {
  const entry = db.prepare(base + ' SELECT * FROM list WHERE id=?').get(id) as unknown as Summary
  if (!entry) return null
  const row = db
    .prepare(
      `SELECT m.body,innerArt,boxArt,secondArt,json_extract(o.snapshot,'$.sheet') AS sheet,
      json_extract(o.snapshot,'$.estimate.edition') AS edition FROM orders o JOIN mail m USING(id) LEFT JOIN proofs USING(id) LEFT JOIN extraProofs USING(id) WHERE o.id=?`,
    )
    .get(id)!
  const images = [row.innerArt, row.boxArt, row.secondArt].flatMap((img) =>
    img instanceof Uint8Array ? ['data:image/jpeg;base64,' + Buffer.from(img).toString('base64')] : [],
  )
  const history: Log[] = db
    .prepare(
      'SELECT revision,state,memo,updated,plan FROM followup LEFT JOIN inquiryPlans USING(id,revision) WHERE id=? ORDER BY revision DESC',
    )
    .all(id)
    .map(({ plan, ...r }) => ({
      ...(r as unknown as Log),
      ...(plan ? { plan: JSON.parse(String(plan)) } : {}),
    }))
  const reviews = db
    .prepare('SELECT seq,sample,decision,reason,created,status FROM reviews WHERE id=? ORDER BY seq DESC')
    .all(id) as unknown as Review[]
  const lock = reserved(db, id)
  const plan = lock ?? lastBooking(db, id)
  const materials = materialHistory(db, id)
  const work = workDetail(
    db,
    id,
    entry.quantity,
    entry.grams ? (entry.pack === '无盒' ? '包' : '盒') : '套',
    plan,
  )
  return {
    ...entry,
    shipping: shipping(db, id),
    invoices: invoiceBook(db, id),
    billing: account(db, id, true),
    services: cases(db, id, true),
    costs: plan
      ? costReport(db, id, plan, entry.total, work?.completed === entry.quantity, materials)
      : null,
    materials,
    work,
    locked: !!lock,
    booking:
      lock && work
        ? outstanding(lock, entry.quantity, work)
        : work?.issued
          ? null
          : previewBooking(db, catalog(db), id),
    originals: originals(db, id),
    reviews,
    history,
    body: String(row.body),
    plan: history.find((r) => r.plan)?.plan ?? emptyPlan(entry.reviewDate ?? ''),
    ...withTastings(db, id, row.sheet ? JSON.parse(String(row.sheet)) : null),
    images,
    edition: String(row.edition),
  }
}
const reviewInput = z
  .object({
    id: z.string().max(60),
    seq: z.number().int().min(0),
    sample: z
      .string()
      .trim()
      .min(1)
      .max(48)
      .regex(/^[\p{L}\p{N} ._/-]+$/u),
    decision: z.enum(decisions),
    reason: z.string().trim().max(400),
  })
  .strict()
export function review(db: DatabaseSync, input: unknown) {
  const parsed = reviewInput.safeParse(input)
  if (!parsed.success) return { code: 422, error: '请检查样品编号、审批状态和说明。' }
  const { id, seq, sample, decision, reason } = parsed.data
  if (decision === '需修改' && !reason) return { code: 422, error: '请填写退回原因。' }
  db.exec('BEGIN IMMEDIATE')
  try {
    const current = detail(db, id),
      prev = current?.reviews[0]
    const submit = decision === '待审批'
    if (
      !current ||
      inactive(current.state) ||
      (prev?.seq ?? 0) !== seq ||
      (submit
        ? (prev && prev.decision !== '需修改') || current.reviews.some((r) => r.sample === sample)
        : prev?.decision !== '待审批' || prev.sample !== sample)
    ) {
      db.exec('ROLLBACK')
      return { code: 409, error: '请核对订单和审批进度，重新送审请使用新编号。' }
    }
    const now = Date.now(),
      notify = mailEnabled() && current.status !== 'preview'
    db.prepare(
      'INSERT INTO reviews(id,seq,sample,decision,reason,created,recipient,status,updated) VALUES(?,?,?,?,?,?,?,?,?)',
    ).run(
      id,
      seq + 1,
      sample,
      decision,
      reason,
      now,
      notify ? process.env.FACTORY_EMAIL! : null,
      notify ? 'pending' : 'preview',
      now,
    )
    db.exec('COMMIT')
    return { code: 200, order: detail(db, id) }
  } catch (e) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw e
  }
}
const update = z
  .object({
    id: z.string().max(60),
    revision: z.number().int().min(0),
    state: z.enum(states),
    supplyRevision: z.number().int().nonnegative().optional(),
    estimateDate: z.iso.date().optional(),
    memo: z.string().trim().max(500),
    plan: planSchema.optional(),
  })
  .strict()
export function record(db: DatabaseSync, input: unknown) {
  const parsed = update.safeParse(input)
  if (!parsed.success) return { code: 422, error: '请检查跟进状态、日期与核实事项。' }
  const { id, revision, state, memo } = parsed.data
  db.exec('BEGIN IMMEDIATE')
  try {
    const entry = db.prepare(base + ' SELECT * FROM list WHERE id=?').get(id) as unknown as
      Summary | undefined
    if (!entry || entry.revision !== revision) return { code: 409, error: '订单已更新，请重新打开后核对。' }
    const lock = reserved(db, id)
    const work = counts(db, id)
    const resume =
      state === '已完工' &&
      entry.state === '已关闭' &&
      entry.shipped === 0 &&
      work.completed === entry.quantity
    if (state !== entry.state && !resume) {
      if (state === '已关闭' && (entry.pending || entry.ongoing))
        return { code: 409, error: '请先完成进行中的售后。' }
      if (state === '已关闭' && Number(entry.shipped) > 0 && entry.received !== entry.quantity)
        return { code: 409, error: '本单已开始发货，请在全部确认收货后再关闭。' }
      if (state === '生产中' || state === '已完工')
        return { code: 409, error: '生产状态仅能通过领料、退料和完工更新。' }
      if (work.completed === entry.quantity && state !== '已关闭')
        return { code: 409, error: '订单已完工，只能关闭或追加备注。' }
      if (work.issued && !inactive(state))
        return { code: 409, error: '订单已有实际消耗，不能重新锁定或回退状态。' }
    }
    const confirming = state === '已确认' && !lock
    const plan = parsed.data.plan
    let changed = false
    if (plan || confirming) {
      const prior = db
        .prepare('SELECT plan FROM inquiryPlans WHERE id=? ORDER BY revision DESC LIMIT 1')
        .get(id)
      const old: Plan = prior ? JSON.parse(String(prior.plan)) : emptyPlan(entry.reviewDate ?? '')
      const effective = plan ?? old
      changed = !!plan && JSON.stringify(old) !== JSON.stringify(plan)
      const error = planIssue(entry, effective, lock ? old : undefined)
      if (error) return { code: 422, error }
      if (old.reviewDate !== effective.reviewDate && (lock || confirming))
        return { code: 409, error: '请在锁定排期前单独保存看样日并重新核对排期。' }
    }
    if (entry.state === state && !memo && !confirming && !changed)
      return { code: 409, error: '没有新的跟进记录。' }
    if (confirming) {
      if (
        db
          .prepare(
            "SELECT 1 FROM materialMoves WHERE id=? AND action='损耗' GROUP BY id HAVING sum(quantity)>(SELECT coalesce(sum(quantity),0) FROM materialMoves WHERE id=? AND action='补领')",
          )
          .get(id, id)
      )
        return { code: 409, error: '此订单有未补回的实际损耗，不能重新确认。' }
      const plan = previewBooking(db, catalog(db), id)!
      if (plan.issues.length) return { code: 409, error: '无法确认订单。' + plan.issues.join('、') }
      const { supplyRevision, estimateDate } = parsed.data
      if (
        (supplyRevision !== undefined && supplyRevision !== plan.revision) ||
        (estimateDate && estimateDate !== plan.start)
      )
        return { code: 409, error: '供货或排期已更新，请重新核对后确认。' }
      db.prepare('INSERT INTO reservations(id,revision,plan) VALUES(?,?,?)').run(
        id,
        revision + 1,
        JSON.stringify(plan),
      )
      db.prepare('INSERT OR IGNORE INTO paymentTerms SELECT ?,percent FROM paymentDefault WHERE key=1').run(
        id,
      )
      snapshotCosts(db, id, revision + 1, plan)
    } else if (lock && state !== '已确认' && state !== '生产中') {
      db.prepare('UPDATE reservations SET released=? WHERE id=? AND released IS NULL').run(revision + 1, id)
    }
    db.prepare('INSERT INTO followup(id,revision,state,memo,updated) VALUES(?,?,?,?,?)').run(
      id,
      revision + 1,
      state,
      memo,
      Date.now(),
    )
    if (changed)
      db.prepare('INSERT INTO inquiryPlans VALUES(?,?,?)').run(id, revision + 1, JSON.stringify(plan))
    const order = detail(db, id)
    db.exec('COMMIT')
    return { code: 200, order }
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK')
  }
}
