import { QRCodeCanvas } from 'qrcode.react'
import { useRef } from 'react'
import { Download, Copy } from 'lucide-react'
export default function PlanCode({ link, invitation }: { link: string; invitation?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const field = useRef<HTMLInputElement>(null)
  return (
    <section className="planCode">
      <QRCodeCanvas
        value={link}
        size={480}
        level="M"
        marginSize={4}
        fgColor="#103d32"
        ref={canvas}
        title="方案分享二维码"
      />
      <strong>{invitation ? '扫码填写品鉴评价' : '微信扫一扫，查看方案'}</strong>
      <small>{invitation || '7 天有效 · 不含查询码、联系方式和印刷原稿'}</small>
      <input ref={field} readOnly aria-label="分享链接" value={link} onFocus={(e) => e.target.select()} />
      <div className="buyerActions">
        <button
          onClick={async (e) => {
            const b = e.currentTarget
            try {
              await navigator.clipboard.writeText(link)
              b.textContent = '已复制'
            } catch {
              field.current?.select()
              b.textContent = '请手动复制'
            }
          }}
        >
          <Copy />
          复制链接
        </button>
        <button
          onClick={() => {
            const a = document.createElement('a')
            a.href = canvas.current!.toDataURL()
            a.download = invitation ? '品鉴二维码.png' : '普洱茶方案二维码.png'
            a.click()
          }}
        >
          <Download />
          保存二维码
        </button>
      </div>
    </section>
  )
}
