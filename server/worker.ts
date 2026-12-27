import nodemailer from 'nodemailer'
import { mailEnabled, openStore } from './orders.ts'
import { message } from './proofs.ts'
if (!mailEnabled()) {
  console.log('本地预览模式，未发送邮件。')
  process.exit(0)
}
const db = openStore()
const port = Number(process.env.SMTP_PORT || 465)
const smtp = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port,
  secure: port === 465,
  requireTLS: true,
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
})
// Do not resend uncertain outcomes automatically.
db.prepare("UPDATE mail SET status='check' WHERE status='sending' AND updated<?").run(Date.now() - 900000)
const claim = db.prepare(`UPDATE mail SET status='sending', attempts=attempts+1, updated=?
 WHERE id=(SELECT id FROM mail WHERE status='pending' AND recipient=? AND updated<=? ORDER BY updated LIMIT 1)
 RETURNING id,recipient,body,attempts`)
while (true) {
  const row = claim.get(Date.now(), process.env.FACTORY_EMAIL!, Date.now())
  if (!row) break
  let status = 'accepted',
    delay = 0
  try {
    await smtp.sendMail({
      from: process.env.MAIL_FROM,
      to: String(row.recipient),
      ...message(db, String(row.id)),
    })
  } catch (e) {
    const code = (e as { responseCode?: number }).responseCode
    if (code && code >= 400 && code < 500 && Number(row.attempts) <= 3) {
      status = 'pending'
      delay = [1, 5, 30][Number(row.attempts) - 1] * 60000
    } else status = code ? 'failed' : 'check'
  }
  db.prepare('UPDATE mail SET status=?, updated=? WHERE id=?').run(status, Date.now() + delay, row.id)
  console.log(row.id, status)
}
db.close()
