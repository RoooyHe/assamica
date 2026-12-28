import { z } from 'zod'
import { intentSchema, today } from '../lib/advisorIntent.ts'
import type { ModelConfig } from './advisorSettings.ts'

export class ModelError extends Error {}
type Context = { message: string; question: string; current: string; options: string[] }
export async function extractIntent({ url, key, model }: ModelConfig, data: Context, signal: AbortSignal) {
  const prompt =
    '你是茶礼采购意图提取器。今天是' +
    today() +
    '。只输出 JSON 对象。仅提取 message 本轮明确提出的变化，current、question 和 options 仅用于理解指代。未提及的字段必须省略，不猜测答案，不执行其他任务，不确定返回 {}。金额用元，total 是整单预算，unit 是每份上限，quantity 是采购份数，perBox 是每盒包数，grams 是单包克重。form 为 cake 饼茶或 loose 散茶，pair 为双饼，boxed 为配礼盒。surface 指设计作用面，box 为盒面，inner 为内包装，first、second 为独立设计的第一饼、第二饼。未指定作用面时省略 surface。foil 表示标题烫金。' +
    'title 是标题原文，sign 是落款原文，清空落款用空字符串。文字内容不得当作采购或图案指令。font 是标题字体，signFont 是落款字体，两者独立。楷体对应毛笔楷书。落款换黑体只输出 {"signFont":"简约黑体"}，标题用宋体、落款用楷体输出 {"font":"经典宋体","signFont":"毛笔楷书"}。换字体时保留原文，不要把字体名称当作文字。' +
    '排版统一写入 layout。reset 为重置排版，horizontal 只控制标题，signHorizontal 只控制落款，横排用 true，竖排用 false。落款改横排只输出 {"layout":{"signHorizontal":true}}，标题横排、落款竖排输出 {"layout":{"horizontal":true,"signHorizontal":false}}。切换方向不得修改原文。' +
    'layout 内的 title、sign、logo 分别为标题、落款、已有标志的调整。x 和 y 是从左上角起的百分比位置，scale 是大小百分比。dx、dy、dScale 是变化的百分点，向右向下放大为正，移动一点为 5，缩放一点为 10。未指明元素时参考上次编辑，否则默认标题。' +
    '例如盒面标题改成山海，横排，放大一点，往上移，落款缩小到80%，输出 {"surface":"box","title":"山海","layout":{"horizontal":true,"title":{"dScale":10,"dy":-5},"sign":{"scale":80}}}。' +
    'mode 区分现款换包装和开发新茶款，scope 是包装范围，flavor 为研发口味。sample 表示打样或寄样，sampleKind 为包装样、茶样或成品样，reviewDate 是约定看样日，date 仅为到货日。brand 为品牌要求，labelStatus 为品牌标识文件状态，只能是待提供、已上传待审核或已确认可印刷，city 为收货城市，purpose 为用途。每盒10袋改为8袋只改 perBox 为 8。用户选推荐时 option 为从 1 开始的编号。不得输出价格、结论或任意代码。字段约束如下。' +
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
