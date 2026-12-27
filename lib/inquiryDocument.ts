import type { Sheet } from './catalog.ts'

function escape(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function inquiryDocument(id: string, sheet: Sheet) {
  const sections = sheet.map(({title, rows}) => `<section><h2>${escape(title)}</h2><table>${rows.map(
    ([label, value]) => `<tr><th>${escape(label)}</th><td>${escape(value)}</td></tr>`
  ).join('')}</table></section>`).join('')
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>企业询价单 · ${escape(id)}</title>
<style>
body{font:15px/1.6 system-ui,sans-serif;color:#21372e;max-width:780px;margin:32px auto;padding:0 24px}
header{border-top:5px solid #174737;padding-top:12px;color:#825e26}
h1{margin:4px 0;font-size:26px}h2{font-size:17px;color:#174737;break-after:avoid;margin-bottom:4px}
table{width:100%;border-collapse:collapse;table-layout:fixed}
tr{break-inside:avoid}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #dce7df;overflow-wrap:anywhere}
th{width:7em;color:#4b6658;font-weight:500;background:#f3f6f3}footer{margin-top:16px;color:#54665d}
@page{size:A4;margin:14mm}@media print{body{margin:0;padding:0;font-size:10pt}th,td{padding:3px 6px}h2{margin:10px 0 3px}}
</style><header>添茶　/　普洱茶企业定制</header><h1>企业询价单</h1>
询价编号　${escape(id)}${sections}
<footer>本单保存提交时的采购要求。后续样稿状态与厂家回复请在「我的订单」查看。</footer></html>`
}
