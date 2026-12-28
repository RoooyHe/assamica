import { handleAccess } from '../../../../server/admin.ts'
import { openStore } from '../../../../server/orders.ts'
import {
  attachRepeatOrder,
  addBrandAsset,
  commitImport,
  confirmDeal,
  createFollowupDraft,
  createRepeatDraft,
  customerDetail,
  customers,
  dashboard,
  generateFollowupTasks,
  generateMarketingCalendar,
  seedDemoHistory,
  linkOrder,
  listTasks,
  listDrafts,
  marketingCalendar,
  previewImport,
  rollbackImport,
  saveAssetAuthorization,
  sendDraft,
  segments,
  setSegmentOverride,
  setMessageConsent,
  recordMessageResult,
  createOffer,
  listOffers,
  approveOffer,
  quoteOffer,
  updateDraft,
  updateTask,
} from '../../../../server/crm.ts'

const send = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

export function GET(req: Request) {
  const denied = handleAccess(req)
  if (denied) return denied
  const params = new URL(req.url).searchParams, db = openStore()
  try {
    const view = params.get('view') || 'dashboard'
    if (view === 'dashboard') return send(dashboard(db, { demo: params.get('demo') === '1' }))
    if (view === 'tasks') return send({ tasks: listTasks(db, { status: params.get('status') || undefined }) })
    if (view === 'customers') return send({ customers: customers(db, params.get('q') || '') })
    if (view === 'segments') return send({ segments: segments(db, params.get('refresh') !== '0') })
    if (view === 'calendar') return send({ tasks: marketingCalendar(db, Number(params.get('year') || new Date().getFullYear())) })
    if (view === 'drafts') return send({ drafts: listDrafts(db) })
    if (view === 'offers') return send({ offers: listOffers(db, params.get('companyId') || undefined) })
    if (view === 'customer') return send({ customer: customerDetail(db, params.get('id') || '') })
    return send({ error: 'CRM 视图无效。' }, 400)
  } finally { db.close() }
}

export async function POST(req: Request) {
  const denied = handleAccess(req)
  if (denied) return denied
  if (!req.headers.get('content-type')?.includes('application/json')) return send({ error: '请求格式错误。' }, 400)
  const input = await req.json().catch(() => null) as any
  if (!input || typeof input.action !== 'string') return send({ error: '缺少 CRM 操作。' }, 400)
  const db = openStore()
  try {
    let result: any
    switch (input.action) {
      case 'link-order': result = requireOrderId(input) ? linkOrder(db, input.orderId, input) : { code: 422, error: '采购单编号无效。' }; break
      case 'confirm-deal': result = confirmDeal(db, input); break
      case 'generate-tasks': result = generateFollowupTasks(db, input); break
      case 'generate-calendar': result = generateMarketingCalendar(db, input); break
      case 'seed-demo': result = seedDemoHistory(db, input); break
      case 'update-task': result = updateTask(db, input); break
      case 'set-segment': result = setSegmentOverride(db, input); break
      case 'draft-message': result = createFollowupDraft(db, input); break
      case 'update-draft': result = updateDraft(db, input); break
      case 'repeat-draft': result = createRepeatDraft(db, input); break
      case 'attach-repeat': result = attachRepeatOrder(db, input); break
      case 'authorize-asset': result = saveAssetAuthorization(db, input); break
      case 'save-asset': result = addBrandAsset(db, input); break
      case 'set-consent': result = setMessageConsent(db, input); break
      case 'record-message-result': result = recordMessageResult(db, input); break
      case 'create-offer': result = createOffer(db, input); break
      case 'approve-offer': result = approveOffer(db, input); break
      case 'quote-offer': result = quoteOffer(db, input); break
      case 'send-draft': result = sendDraft(db, input); break
      case 'preview-import': result = previewImport(db, input.orders); break
      case 'commit-import': result = commitImport(db, String(input.runId || '')); break
      case 'rollback-import': result = rollbackImport(db, String(input.runId || '')); break
      default: return send({ error: 'CRM 操作无效。' }, 400)
    }
    return send(result, result?.code && result.code !== 200 && result.code !== 201 ? result.code : 200)
  } finally { db.close() }
}

function requireOrderId(input: any) {
  return typeof input.orderId === 'string' && /^AS-[0-9A-F]{8}-[0-9A-F]{4}$/i.test(input.orderId)
}

