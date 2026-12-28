# 渠道供应商适配说明

CRM 草稿只有在销售审核、联系人授权和频次检查都通过后才会进入 `crmChannelOutbox`。默认保持预览模式，真实发送需要在服务端环境开启。

## 配置项

| 渠道 | 传输方式 | 必填配置 |
| --- | --- | --- |
| 微信 | HTTP JSON | `CRM_LIVE_MESSAGING=1`、`ASSAMICA_WECHAT_URL`、`ASSAMICA_WECHAT_KEY` |
| 短信 | HTTP JSON | `CRM_LIVE_MESSAGING=1`、`ASSAMICA_SMS_URL`、`ASSAMICA_SMS_KEY` |
| 邮件 | SMTP | `CRM_LIVE_MESSAGING=1`、`SMTP_HOST`、`MAIL_FROM`，需要账号时再填 `SMTP_USER` 和 `SMTP_PASS` |
| 物流 | HTTP JSON | `CRM_LIVE_MESSAGING=1`、`ASSAMICA_LOGISTICS_OUTBOUND_URL`、`ASSAMICA_LOGISTICS_OUTBOUND_KEY` |

失败告警使用 `ASSAMICA_CHANNEL_ALERT_URL` 和 `ASSAMICA_CHANNEL_ALERT_KEY`。未配置时不会阻止渠道任务，只会在 CRM 监控页保留告警记录。

实时通知优先使用 `ASSAMICA_CHANNEL_NOTIFY_URL` 和 `ASSAMICA_CHANNEL_NOTIFY_KEY`。未配置时回退到告警 webhook。联调结果和终态失败都会以 JSON 事件推送，事件包含 `event`、`channel`、`queueId`、`status`、`error` 和 `occurredAt`。

也可以并行配置机器人通知。飞书使用 `ASSAMICA_FEISHU_WEBHOOK_URL`，钉钉使用 `ASSAMICA_DINGTALK_WEBHOOK_URL`，如果启用了钉钉签名再填写 `ASSAMICA_DINGTALK_SECRET`，企业微信使用 `ASSAMICA_WECOM_WEBHOOK_URL`。同一事件会投递到所有已配置的通知供应商，监控页会分别记录每个供应商的发送结果。

现有物流轨迹回调仍使用 `ASSAMICA_LOGISTICS_KEY`。它和 CRM 的物流 outbound 密钥分开，便于限制供应商权限。

## HTTP 发送契约

微信、短信和物流供应商都会收到 `POST` 请求。请求使用 `Authorization: Bearer <KEY>`，请求体包含以下字段。

| 字段 | 含义 |
| --- | --- |
| `channel` | `wechat`、`sms` 或 `logistics` |
| `target` | 微信号、手机号或物流供应商要求的目标地址 |
| `body` | 经审核的话术正文 |
| `draftId` | CRM 消息草稿编号 |
| `queueId` | 渠道队列编号，供应商回执时必须原样带回 |

供应商成功响应可以返回 JSON `messageId` 或 `id`。非 2xx 响应会记录错误并进入重试。

CRM 监控页的“联调探活”按钮会对 HTTP 供应商发送 `mode: healthcheck` 的测试请求，不会携带客户草稿正文。邮件供应商使用 SMTP `verify`，也不会发送邮件。供应商需要允许该探活请求并返回 2xx。

## 回执

供应商使用独立的回执密钥调用 `POST /api/webhooks/channel`。请求头使用 `Authorization: Bearer <ASSAMICA_CHANNEL_CALLBACK_KEY>`。请求体可以写成下面这样。

```json
{
  "queueId": "渠道队列编号",
  "result": "delivered",
  "providerMessageId": "供应商消息编号"
}
```

`result` 支持 `delivered`、`failed` 和 `unsubscribed`。重复提交同一结果会幂等返回，不会重复写入客户时间线。

回执到达后如果供应商消息编号与已记录编号不一致，或已经结束的状态再次回退，接口会返回 409 并保留原状态。供应商应记录 409 并停止继续重放该回执。

## 重试和监控

队列任务由 `npm run worker` 执行，也可以在 CRM 的“渠道队列”页手动执行。网络错误和供应商错误最多尝试三次，等待时间约为一分钟和五分钟。第三次失败后标记为 `failed`，同时保留最近错误和尝试次数。

监控页展示供应商配置状态、各渠道任务数量、重试数、失败数、送达数和最近失败记录。页面不会回显密钥。

失败任务可以在监控页点击“手动重试”。手动重试会清空本轮尝试次数并重新排队，连续三次失败后会创建一次告警记录并尝试调用告警 webhook。

告警通知失败或当时未配置时会保留在告警表。worker 每次运行会自动重试未成功告警，管理员也可以在渠道队列页点击“重试失败告警”。告警最多尝试五次，修复通知配置后再执行重试即可。

## 运维检查

1. 在 CRM 渠道队列页查看四个渠道的配置状态和实时通知状态。
2. 点击“联调探活”确认 HTTP 供应商返回 2xx，邮件供应商通过 SMTP verify。
3. 检查最近失败与重试记录。确认供应商消息编号和回执中的 `queueId` 原样传递。
4. 终态失败会保留本地告警和通知发送结果。通知渠道不可用时先修复 webhook 配置，再手动重试业务任务。
5. 运行 `npm run worker` 执行到期队列。不要直接修改 `crmChannelOutbox` 状态，优先使用管理页的手动重试。
6. 检查飞书、钉钉和企业微信机器人是否允许服务器出口访问，并先用“发送测试通知”验证权限。
