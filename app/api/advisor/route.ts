import { z } from 'zod'
import { activeModel } from '../../../server/advisorSettings.ts'
import { extractIntent } from '../../../server/advisorModel.ts'

const requestSchema = z
  .object({
    message: z.string().trim().min(1).max(500),
    question: z.string().max(150),
    current: z.string().max(350),
    options: z.array(z.string().max(100)).max(3),
  })
  .strict()

// One bounded extraction request. No images, order details, tools or purchase permissions.
export async function POST(request: Request) {
  if (
    !request.headers.get('content-type')?.startsWith('application/json') ||
    Number(request.headers.get('content-length')) > 8192
  )
    return Response.json({}, { status: 400 })
  const data = requestSchema.safeParse(await request.json().catch(() => null))
  if (!data.success) return Response.json({}, { status: 400 })
  try {
    const settings = activeModel()
    if (!settings) return Response.json({}, { status: 503 })
    return Response.json(await extractIntent(settings, data.data, request.signal))
  } catch {
    return Response.json({}, { status: 502 })
  }
}
