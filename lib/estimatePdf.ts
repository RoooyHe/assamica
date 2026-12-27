import { PDFDocument, PageSizes } from 'pdf-lib'
import { artwork } from './artwork'
import { brandName } from './brand'
import {
  quote,
  printLot,
  purchaseUnit,
  money,
  describe,
  lotRegion,
  lotVillage,
  lotSpecies,
  type Config,
  type Catalog,
} from './catalog'

// Rasterize the proof and Chinese text together, preserving the browser's font fallback.
export async function downloadEstimate(c: Config, book: Catalog) {
  await document.fonts.ready
  const { lot, second, lines, total, pack, units } = quote(c, book)
  const canvas = document.createElement('canvas')
  canvas.width = 1785
  canvas.height = 2526
  const pen = canvas.getContext('2d')!
  pen.scale(3, 3)
  const green = '#113e32',
    ink = '#273d35',
    gray = '#607269',
    gold = '#946f40'
  function text(
    s: string,
    x: number,
    y: number,
    size = 10,
    color = ink,
    max = 507,
    right = false,
    bold = false,
  ) {
    pen.font = (bold ? 'bold ' : '') + size + 'px "Microsoft YaHei", "PingFang SC", sans-serif'
    pen.fillStyle = color
    pen.textAlign = right ? 'right' : 'left'
    pen.fillText(s, x, y, max)
  }
  function rect(x: number, y: number, w: number, h: number, color: string) {
    pen.fillStyle = color
    pen.fillRect(x, y, w, h)
  }
  rect(0, 0, 595, 842, '#fff')
  rect(0, 0, 595, 7, green)
  text(brandName, 44, 47, 17, green, 210, false, true)
  text('普洱茶定制   /   预估报价单', 551, 47, 12, green, 270, true)
  text(c.inner.title, 44, 96, 27, green, 260, false, true)
  text(new Date().toLocaleDateString('zh-CN') + '   ·   目录 ' + book.edition, 551, 92, 10, gray, 238, true)
  text(
    (c.gift ? pack.gift : '无礼盒') +
      '     /     ' +
      c.quantity +
      ' ' +
      purchaseUnit(c) +
      '     /     ' +
      units +
      ' ' +
      pack.unit +
      ' × ' +
      pack.grams +
      ' g     /     净重 ' +
      (units * pack.grams) / 1000 +
      ' kg',
    44,
    122,
    11,
  )
  rect(44, 142, 507, 152, '#f5f3ed')
  const mixed = printLot(lot, c)
  const images = [
    { name: pack.pack, art: c.inner, img: artwork(c.form, c.inner, c.secondArt ? lot : mixed, c.form) },
  ]
  if (c.secondArt)
    images.push({
      name: '第二饼',
      art: c.secondArt,
      img: artwork('cake', c.secondArt, second ?? lot, c.form),
    })
  if (c.gift)
    images.push({ name: '盒盖', art: c.gift, img: artwork(c.pair ? 'pair' : 'box', c.gift, mixed, c.form) })
  images.forEach(({ img, art }, i) => {
    const span = 507 / images.length,
      x = 44 + span * (i + 0.5),
      scale = Math.min(121 / img.height, (span - 22) / img.width)
    const w = img.width * scale,
      h = img.height * scale
    pen.save()
    if (c.form === 'cake' && art !== c.gift) {
      pen.beginPath()
      pen.arc(x, 218, w * 0.49, 0, Math.PI * 2)
      pen.clip()
    }
    pen.drawImage(img, x - w / 2, 218 - h / 2, w, h)
    pen.restore()
  })
  text('茶品与包装', 44, 324, 13, green, 180, false, true)
  let y = 348
  for (const l of second ? [lot, second] : [lot]) {
    text(
      [
        l.origin,
        lotRegion(l),
        lotVillage(l),
        lotSpecies(l),
        l.year + ' 年原料',
        l.process,
        l.altitude,
        '树龄 ' + l.age,
        l.id,
      ].join('   ·   '),
      44,
      y,
      10,
      ink,
    )
    y += 18
  }
  images.forEach(({ name, art }, i) => {
    text((i === 0 && c.secondArt ? '第一饼' : name) + '   /   ' + describe(art), 44, y, 9.5, gray)
    y += 18
  })
  if (second && !c.secondArt) text('两款共用棉纸，生产时需另贴批次标签。', 44, y, 9, gray)
  rect(44, 444, 507, 30, green)
  ;['费用项目', '单价', '数量', '小计'].forEach((s, i) =>
    text(s, [56, 320, 409, 538][i], 464, 10, 'white', 165, i > 0),
  )
  lines.forEach((row, i) => {
    const top = 474 + i * 27
    if (i % 2 === 1) rect(44, top, 507, 27, '#f6f7f4')
    ;[row.name, money(row.unit), String(row.count), money(row.unit * row.count)].forEach((s, j) =>
      text(s, [56, 320, 409, 538][j], top + 20, 10, ink, [161, 91, 70, 116][j], j > 0),
    )
  })
  rect(44, 674, 507, 1, green)
  text('预估合计   /   人民币', 44, 709, 12, green)
  text(money(total), 550, 710, 23, green, 290, true, true)
  text('仅供询价   ·   税费、运费另议', 44, 759, 11, gold)
  text(
    '本单按生成时的目录估算，未提交采购需求。实际供量、印刷校样、交期与成交价请与厂家确认。',
    44,
    781,
    9.5,
    gray,
  )
  text(brandName + '     /     ' + (c.pair ? '双饼定制' : pack.name + '定制'), 44, 816, 9, gray)
  text('01   /   01', 551, 816, 9, gray, 80, true)
  const pdf = await PDFDocument.create()
  pdf.setTitle(c.inner.title + ' · 普洱茶预估报价单')
  const page = pdf.addPage(PageSizes.A4)
  const img = await pdf.embedJpg(canvas.toDataURL('image/jpeg', 0.96))
  page.drawImage(img, { x: 0, y: 0, ...page.getSize() })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' }))
  a.download = c.inner.title + '-预估报价单.pdf'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
