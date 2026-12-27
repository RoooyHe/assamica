import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import nodemailer from 'nodemailer'
import { purchaseEmail } from './purchaseEmail.ts'
import { gussetSize } from '../lib/placement.ts'
import { drawGusset, drawArt, size, type Surface } from '../lib/artwork.ts'
import { printLot, type Config, type Art, type Lot } from '../lib/catalog.ts'

const face = 'Ma Shan Zheng'
if (!GlobalFonts.has(face))
  GlobalFonts.registerFromPath(
    join(
      process.cwd(),
      'node_modules/@fontsource/ma-shan-zheng/files/ma-shan-zheng-chinese-simplified-400-normal.woff2',
    ),
    face,
  )

export function renderProofs(config: Config, lot: Lot, second?: Lot) {
  function sheet(kind: Surface, art: Art, printedLot: Lot) {
    const { w, h } = size(kind)
    const canvas = createCanvas(w, h)
    const ctx = canvas.getContext('2d')
    const mark = art.logo || art.background ? createCanvas(1, 1) : undefined
    drawArt(
      ctx as unknown as CanvasRenderingContext2D,
      kind,
      art,
      printedLot,
      config.form,
      false,
      mark as unknown as HTMLCanvasElement | undefined,
    )
    if (kind === 'cake') {
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.rect(0, 0, w, h)
      ctx.arc(600, 600, 588, 0, 2 * Math.PI)
      ctx.fill('evenodd')
    }
    if (kind === 'loose') {
      // Keep one attachment per item, with the same face order as the flat preview.
      const side = createCanvas(gussetSize.w, h)
      drawGusset(side.getContext('2d') as unknown as CanvasRenderingContext2D, art)
      const proof = createCanvas(w * 2 + side.width, h)
      const both = proof.getContext('2d')
      both.drawImage(canvas, 0, 0)
      drawArt(ctx as unknown as CanvasRenderingContext2D, kind, art, printedLot, config.form, true)
      both.drawImage(side, w, 0)
      both.drawImage(canvas, w + side.width, 0)
      return proof.toBuffer('image/jpeg', 90)
    }
    return canvas.toBuffer('image/jpeg', 90)
  }
  return {
    inner: sheet(config.form, config.inner, config.secondArt ? lot : printLot(lot, config)),
    second: config.secondArt ? sheet('cake', config.secondArt, second ?? lot) : null,
    box: config.gift ? sheet(config.pair ? 'pair' : 'box', config.gift, printLot(lot, config)) : null,
  }
}
export function message(db: DatabaseSync, id: string) {
  const row = db
    .prepare(
      'SELECT body,snapshot,innerArt,boxArt,secondArt FROM mail JOIN orders USING(id) LEFT JOIN proofs USING(id) LEFT JOIN extraProofs USING(id) WHERE id=?',
    )
    .get(id)!
  const order = JSON.parse(String(row.snapshot))
  const scope = order.request.contact.inquiry?.scope
  const attachments = ['innerArt', 'boxArt', 'secondArt'].flatMap((key, i) => {
    if (scope === '只换外盒' && key !== 'boxArt') return []
    if (scope === '只换内包装' && key === 'boxArt') return []
    const img = row[key]
    return img instanceof Uint8Array
      ? [{ filename: id + ['-inner.jpg', '-box.jpg', '-second.jpg'][i], content: Buffer.from(img) }]
      : []
  })
  // Older orders may have only the original text and no per-package unit count.
  const html = order.estimate?.units ? purchaseEmail(id, order, attachments.length) : undefined
  return {
    html,
    subject: '【定制采购】' + id + ' · 请确认',
    text: String(row.body) + (attachments.length ? '\n\n附件为效果校样，印刷前需复核。' : ''),
    attachments,
  }
}
export async function draftMail(db: DatabaseSync, id: string) {
  const stream = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' })
  const result = await stream.sendMail({ ...message(db, id), headers: { 'X-Unsent': '1' } })
  return result.message.toString('base64')
}
