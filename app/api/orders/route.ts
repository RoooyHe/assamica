import { after } from 'next/server'
import { deliver } from '../../../server/deliver'
import { openStore, place } from '../../../server/orders'
import { draftMail } from '../../../server/proofs'
import { sessionUser } from '../../../server/auth.ts'

export const runtime = 'nodejs'
export async function POST(req: Request) {
  if (
    !req.headers.get('content-type')?.startsWith('application/json') ||
    req.headers.get('sec-fetch-site') === 'cross-site'
  )
    return Response.json({ error: '请在本站提交。' }, { status: 403 })
  const limit = 3350000
  const tooLarge = () => Response.json({ error: '图稿过大，请缩小图片 后重试。' }, { status: 413 })
  if (Number(req.headers.get('content-length')) > limit) return tooLarge()
  const reader = req.body?.getReader()
  let input: unknown = null
  if (reader) {
    const parts: Uint8Array[] = []
    let bytes = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > limit) {
        await reader.cancel()
        return tooLarge()
      }
      parts.push(value)
    }
    try {
      input = JSON.parse(Buffer.concat(parts).toString())
    } catch {
      return Response.json({ error: '采购单格式错误。' }, { status: 400 })
    }
  }
  const account = sessionUser(req)
  const db = openStore()
  try {
    const { code, ...body } = place(db, input, account?.id)
    if (code === 201 && 'status' in body && body.status === 'pending') after(() => deliver(String(body.id)))
    const draft =
      'status' in body && body.status === 'preview' ? await draftMail(db, String(body.id)) : undefined
    return Response.json({ ...body, draft }, { status: code, headers: { 'Cache-Control': 'no-store' } })
  } finally {
    db.close()
  }
}
