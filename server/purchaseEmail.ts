import { brandName } from '../lib/brand.ts'
import { enterpriseSheet } from '../lib/catalog.ts'
import {
  printOptions,
  boxContents,
  purchaseUnit,
  lotRegion,
  lotVillage,
  lotSpecies,
  money,
  type Art,
  type Config,
  type Contact,
  type Lot,
  type quote,
} from '../lib/catalog.ts'

type Order = {
  sheet?: import('../lib/catalog.ts').Sheet
  deliveryText?: string
  request: { config: Config; contact: Contact }
  estimate: ReturnType<typeof quote>
}

// Only interpolate values into text nodes. Customer notes may contain line breaks and HTML.
function text(value: string | number) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/\r\n?|\n/g, '<br>')
}

const green = '#153f33'
const ink = '#24392f'
const muted = '#586c62'
const rule = '1px solid #e2e7e2'
const font = "Arial,'PingFang SC','Microsoft YaHei',sans-serif"
const layout = 'role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0"'
const bodyStyle = `font-family:${font};font-size:14px;line-height:22px;color:${ink};word-wrap:break-word;overflow-wrap:anywhere`

function heading(title: string) {
  return `<h2 style="margin:0 0 12px;border-left:3px solid #b18d51;padding-left:10px;font:700 17px/21px ${font};color:${green}">${title}</h2>`
}

function fields(rows: string[][]) {
  return `<table ${layout} style="table-layout:fixed;border-collapse:collapse">${rows
    .map(
      ([label, value, detail]) =>
        `<tr>
      <td valign="top" width="78" style="${bodyStyle};color:${muted};padding:6px 0">${text(label)}</td>
      <td valign="top" style="${bodyStyle};padding:6px 0;word-break:break-word">${text(value)}${detail ? `<br><span style="font-size:13px;color:${muted}">${text(detail)}</span>` : ''}</td>
    </tr>`,
    )
    .join('')}</table>`
}

function amounts({ lines, total }: Order['estimate']) {
  const cell = `font-family:${font};font-size:14px;line-height:20px;padding:9px 6px;border-bottom:${rule};overflow-wrap:anywhere`
  return `<table aria-label="费用明细" width="100%" border="0" cellspacing="0" cellpadding="0" style="border-collapse:collapse">
    <thead><tr bgcolor="#eef3ef">${['费用项目', '单价', '数量', '小计']
      .map(
        (name, i) =>
          `<th scope="col" align="${i ? 'right' : 'left'}" style="${cell};color:${green};font-size:13px">${name}</th>`,
      )
      .join('')}</tr></thead>
    <tbody>${lines
      .map(
        ({ name, unit, count }) =>
          `<tr>${[name, money(unit), count, money(unit * count)]
            .map(
              (value, i) =>
                `<td align="${i ? 'right' : 'left'}" style="${cell};color:${ink};font-variant-numeric:tabular-nums">${text(value)}</td>`,
            )
            .join('')}</tr>`,
      )
      .join('')}</tbody>
    <tfoot><tr bgcolor="#f4f6f2">
      <td colspan="2" style="${bodyStyle};padding:12px 6px"><b>预估合计</b> <span style="color:${muted};font-size:12px">税运另议</span></td>
      <td colspan="2" align="right" style="${bodyStyle};padding:12px 6px;font-size:20px;color:${green}"><b>${money(total)}</b></td>
    </tr></tfoot>
  </table>`
}

function packaging(label: string, art: Art, note = '') {
  const imprint = '题字「' + art.title + '」' + (art.sign ? '　落款「' + art.sign + '」' : '')
  return [label, imprint, [printOptions(art), note].filter(Boolean).join('\n')]
}

function tea(label: string, lot: Lot) {
  return [
    label,
    `${lot.origin} · ${lotRegion(lot)} · ${lotVillage(lot)} · ${lot.year} 年原料 · ${lot.process} · ${lot.id}`,
    `${lotSpecies(lot)}　海拔 ${lot.altitude}　树龄 ${lot.age}`,
  ]
}

// Use the stored quote, including the original batch, quantities and prices, even on retries.
export function purchaseEmail(id: string, order: Order, attachments: number) {
  const {
    request: { config: c, contact },
    estimate,
  } = order
  const { lot, second, pack, units, total } = estimate
  const research = contact.inquiry?.mode === '开发新茶款'
  const details = [
    tea(second ? '第一饼' : '茶品', lot),
    ...(second ? [tea('第二饼', second)] : []),
    [
      '规格',
      `${pack.name} · ${pack.grams} g / ${pack.unit} · 共 ${units} ${pack.unit} · 净重 ${units * pack.grams} g`,
      boxContents(c) + (second ? `，两款各 ${c.quantity} 饼` : ''),
    ],
    packaging(
      (c.secondArt ? '第一饼' : '') + pack.pack,
      c.inner,
      second && !c.secondArt ? '两款共用棉纸，生产时另贴批次标签。' : '',
    ),
    ...(c.secondArt ? [packaging('第二饼棉纸', c.secondArt)] : []),
    c.gift ? packaging(pack.gift, c.gift) : ['礼盒', '不配礼盒'],
  ]
  const summary = [
    ['采购数量', c.quantity + ' ' + purchaseUnit(c)],
    ['期望交期', contact.date || '待商定'],
    ['预估合计', research ? '待询价' : money(total)],
  ]
  const contacts = [
    ['采购人', contact.name],
    ['联系方式', contact.address],
    ['备注', contact.note || '无'],
    ...(order.deliveryText ? [['供货测算', order.deliveryText]] : []),
  ]
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>普洱茶定制采购单 ${text(id)}</title>
<style>@media only screen and (max-width:520px){
  .mail-pad{padding-left:14px!important;padding-right:14px!important}
  .mail-value{font-size:15px!important}
  .mail-page{padding:0!important}
}</style></head>
<body style="margin:0;padding:0;background:#f1f3ef">
<table ${layout} bgcolor="#f1f3ef"><tr><td align="center" class="mail-page" style="padding:24px 8px">
<!--[if mso]><table role="presentation" width="640" align="center"><tr><td><![endif]-->
<table ${layout} align="center" bgcolor="#ffffff" style="max-width:640px;margin:0 auto;background:#ffffff">
<tr><td bgcolor="${green}" class="mail-pad" align="left" style="background:${green};padding:24px 30px">
  <table ${layout}><tr>
    <td style="font:700 18px/22px 'Songti SC',SimSun,serif;letter-spacing:3px;color:#e5c995">${brandName}</td>
    <td align="right" style="font:13px/22px ${font};color:#deebe3">${text(id)}</td>
  </tr></table>
  <h1 style="margin:16px 0 0;color:#ffffff;font:700 24px/32px ${font}">普洱茶企业询价单</h1>
  <p style="margin:6px 0 0;color:#deebe3;font:14px/22px ${font}">请核对供量、文案、工艺、交期及报价，确认后生产。</p>
</td></tr>
<tr><td class="mail-pad" bgcolor="#f6f4ed" style="padding:16px 30px">
  <table ${layout}><tr>${summary
    .map(
      ([label, value], i) =>
        `<td align="${['left', 'center', 'right'][i]}" style="${bodyStyle};font-size:13px;color:${muted}">${label}<br>
    <b class="mail-value" style="font-size:18px;line-height:28px;color:${green}">${text(value)}</b></td>`,
    )
    .join('')}</tr></table>
</td></tr>
${(order.sheet ?? enterpriseSheet(c, contact, estimate))
  .map(
    (section) =>
      `<tr><td class="mail-pad" align="left" style="padding:20px 30px 0">${heading(section.title)}${fields(section.rows)}</td></tr>`,
  )
  .join('')}
<tr><td class="mail-pad" align="left" style="padding:24px 30px 0">${heading('包装明细')}${fields(details)}</td></tr>
${research ? '' : `<tr><td class="mail-pad" align="left" style="padding:20px 30px 0">${heading('费用明细')}${amounts(estimate)}</td></tr>`}
<tr><td class="mail-pad" align="left" style="padding:24px 30px">${heading('采购人信息')}${fields(contacts)}</td></tr>
${attachments ? `<tr><td class="mail-pad" align="left" bgcolor="#f6f4ed" style="${bodyStyle};padding:14px 30px;color:${muted};font-size:13px"><b>包装校样 · ${attachments} 份附件</b>　请在印刷前核对文字、图案和折边。</td></tr>` : ''}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`
}
