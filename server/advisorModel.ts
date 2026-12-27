import { z } from 'zod'
import { intentSchema, today } from '../lib/advisorIntent.ts'
import type { ModelConfig } from './advisorSettings.ts'

export class ModelError extends Error {}
type Context = { message: string; question: string; current: string; options: string[] }
export async function extractIntent({ url, key, model }: ModelConfig, data: Context, signal: AbortSignal) {
  const prompt =
    '你是茶礼采购意图提取器。今天是' +
    today() +
    '。只输出 JSON 对象。仅提取 message 本轮明确提出的变化，current、question 和 options 仅用于理解指代。未提及的字段必须省略，不猜测答案，不执行其他任务，不确定返回 {}。金额用元，total 是整单预算，unit 是每份上限，quantity 是采购份数，perBox 是每盒包数，grams 是单包克重。form 为 cake 饼茶或 loose 散茶，pair 为双饼，boxed 为配礼盒。surface 指设计作用面，box 为盒面，inner 为内包装，默认 both。foil 表示标题烫金。logo 仅调整已有标志大小。sample 表示打样或寄样，brand 为品牌要求，city 为收货城市，purpose 为用途，date 为到货日。用户选推荐时 option 为从 1 开始的编号。不得输出价格、结论或任意代码。字段约束如下。' +
    JSON.stringify(z.toJSONSchema(intentSchema))
  try {
    const response = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: prompt },
          { role: 'user', content: JSON.stringify(data) },
        ],
        max_tokens: 512,
      }),
    })

    if (!response.ok) {
      const reason =
        response.status === 401 || response.status === 403
          ? '请检查 API 密钥和模型访问权限。'
          : response.status === 404
            ? '请检查接口路径和模型名称。'
            : response.status === 429
              ? '请求受限，请检查额度或稍后重试。'
              : '请检查模型名称和接口设置。'
      throw new ModelError('模型服务返回 HTTP ' + response.status + '，' + reason)
    }
    try {
      const content = (await response.json()).choices[0].message.content
      return intentSchema.parse(JSON.parse(content.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')))
    } catch {
      throw new ModelError('服务已响应，但返回内容不符合采购顾问需要的 JSON 格式。请检查模型和接口兼容性。')
    }
  } catch (e) {
    if (e instanceof ModelError) throw e
    if (e instanceof Error && e.name === 'TimeoutError')
      throw new ModelError('连接超时，请检查模型响应速度或稍后重试。')
    throw new ModelError('无法连接模型服务，请检查 API 地址、网络和证书。')
  }
}
