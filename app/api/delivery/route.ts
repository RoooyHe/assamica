import { current } from '../../../server/catalog.ts'
import { openStore } from '../../../server/orders.ts'
import { readSupply, evaluate } from '../../../server/supply.ts'
import { deliverySchema } from '../../../lib/supply.ts'
import { publicCatalog } from '../../../lib/catalog.ts'

export async function POST(req: Request) {
  if (
    !req.headers.get('content-type')?.startsWith('application/json') ||
    Number(req.headers.get('content-length')) > 10000
  )
    return Response.json({ error: '请检查请求格式和大小。' }, { status: 400 })
  const input = deliverySchema.safeParse(await req.json().catch(() => null))
  if (!input.success) return Response.json({ error: '请检查选配和日期。' }, { status: 422 })
  const db = openStore()
  try {
    db.exec('BEGIN')
    const book = publicCatalog(current(db))
    const { config: c, edition } = input.data
    if (edition !== book.edition || [c.lot, c.second].some((id) => id && !book.lots.some((l) => l.id === id)))
      return Response.json({ error: '请更新商品目录。' }, { status: 409 })
    const supply = readSupply(db, book)
    db.exec('COMMIT')
    return Response.json(evaluate(book, supply, input.data), {
      headers: { 'Cache-Control': 'no-store' },
    })
  } finally {
    db.close()
  }
}
