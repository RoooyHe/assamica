'use client'

import { BookOpen, CheckCircle2, Megaphone, Target } from 'lucide-react'

const plans = [
  {
    title: '茶文化名片',
    audience: '企业客户、文旅礼赠、城市伴手礼',
    channels: '视频号 / 小红书 / 公众号',
    series: ['一座茶山的来信', '云南茶礼拆盒', '节气饮茶与礼赠场景'],
    metric: '收藏率、私信咨询率、企业询价率',
  },
  {
    title: '药膳同源生活方式',
    audience: '关注日常养生、节气饮食和品质生活的人群',
    channels: '小红书 / 社群 / 门店活动',
    series: ['茶与节气', '茶礼搭配家常食养', '一周一款温和茶饮'],
    metric: '完读率、试饮报名率、会员复购率',
  },
  {
    title: '企业茶礼共创',
    audience: '品牌市场部、行政采购、活动策划机构',
    channels: '销售私域 / 展会 / 行业社群',
    series: ['500 盒案例复盘', '从 Logo 到贺卡', '交期与打样透明清单'],
    metric: '有效线索率、复购询价率、成交周期',
  },
]

const benchmarks = [
  { type: '地方文化型账号', pattern: '固定栏目讲产地、人物、工艺和旅行路线', borrow: '保留云南茶山、茶马古道、节气礼俗的连续叙事', verify: '待厂家补录真实账号与公开链接' },
  { type: '生活方式型账号', pattern: '用短场景展示一件产品如何进入日常', borrow: '用泡茶、拆礼、写贺卡和企业送礼场景降低理解门槛', verify: '待厂家补录真实账号与公开链接' },
  { type: '企业服务型账号', pattern: '公开报价边界、交付流程和客户案例', borrow: '展示打样、校样、交期核对和复购流程，减少采购顾虑', verify: '待厂家补录真实账号与公开链接' },
]

export default function Promotion() {
  return <section className="promotionPanel">
    <div className="promotionHero">
      <div><span className="promotionEyebrow"><Megaphone /> 厂家推广方案</span><h2>把茶产品做成文化内容，再把内容沉淀成私域关系</h2><p>先用茶文化、云南文旅和企业礼赠案例建立信任，再用试饮、贺卡礼盒和节前提醒推动复购。所有传播文案需经过厂家核实，医疗相关表达只保留生活方式叙事。</p></div>
      <div className="promotionGuard"><CheckCircle2 /><span>合规边界：不宣称预防、治疗、改善疾病，不使用患者见证或医疗暗示。</span></div>
    </div>
    <div className="promotionGrid">
      {plans.map((plan) => <article className="promotionCard" key={plan.title}><span className="promotionIcon"><Target /></span><h3>{plan.title}</h3><p><b>目标人群</b>{plan.audience}</p><p><b>渠道组合</b>{plan.channels}</p><p><b>内容系列</b>{plan.series.join(' · ')}</p><small><b>观察指标</b>{plan.metric}</small></article>)}
    </div>
    <section className="benchmarkPanel"><div className="promotionSectionTitle"><div><BookOpen /><h3>对标账号案例分析框架</h3></div><small>先建立分析框架，再由厂家补入真实账号，避免虚构案例数据。</small></div><div className="benchmarkGrid">{benchmarks.map((item) => <article key={item.type}><strong>{item.type}</strong><p><b>常见做法</b>{item.pattern}</p><p><b>可借鉴方向</b>{item.borrow}</p><small>{item.verify}</small></article>)}</div></section>
    <section className="promotionChecklist"><h3>首月执行清单</h3><ol><li>选定 3 个真实对标账号，记录栏目、更新频率、互动方式和公开数据。</li><li>制作 4 条茶文化短内容、2 条企业茶礼案例、1 条贺卡礼盒试用邀请。</li><li>把试饮报名、企业询价和节日礼盒咨询统一进入 CRM，获得授权后再发送营销消息。</li><li>每周查看收藏率、有效线索率、试饮转化率和复购询价率，淘汰低效栏目。</li></ol></section>
  </section>
}
