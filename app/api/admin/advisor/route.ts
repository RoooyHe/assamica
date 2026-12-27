import { handleAccess } from '../../../../server/admin.ts'
import {
  getSettings,
  saveSettings,
  testModelConfig,
  SettingsError,
} from '../../../../server/advisorSettings.ts'
import { extractIntent, ModelError } from '../../../../server/advisorModel.ts'

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}
async function handle(req: Request) {
  const denied = handleAccess(req)
  if (denied) return denied
  try {
    if (req.method === 'GET') return json(getSettings())
    if (
      !req.headers.get('content-type')?.startsWith('application/json') ||
      Number(req.headers.get('content-length')) > 10000
    )
      return json({ error: '请检查请求格式和大小。' }, 400)
    const input = await req.json().catch(() => null)
    if (req.method === 'PUT') return json(saveSettings(input))
    const config = testModelConfig(input)
    const start = Date.now()
    const intent = await extractIntent(
      config,
      { message: '采购 100 盒茶叶', current: '', question: '', options: [] },
      req.signal,
    )
    if (intent.quantity !== 100)
      throw new ModelError('连接正常，但模型未正确识别示例中的采购数量，请核对模型。')
    return json({ elapsed: Date.now() - start })
  } catch (e) {
    if (e instanceof SettingsError) return json({ error: e.message }, 422)
    if (e instanceof ModelError) return json({ error: e.message }, 502)
    return json({ error: '无法读写模型配置，请检查数据目录权限或重新填写密钥。' }, 500)
  }
}
export { handle as GET, handle as PUT, handle as POST }
