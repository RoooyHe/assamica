import type { Art, CardDesign, Draft } from './catalog.ts'

// Saved orders use these array positions for cards. Only append new themes.
export const themes = [
  {
    name: '月从盒中来', occasion: '中秋', code: 'MID-AUTUMN', motif: '桂影圆月', color: '月夜蓝',
    base: '#142d49', ink: '#f3cb85', accent: '#597288',
    front: '今夜，同一轮月', back: '愿这一盏茶替我赴约。无论相隔多远，泡一杯热茶，就当我们又坐回同一张桌旁。',
  },
  {
    name: '一起走过', occasion: '周年庆', code: 'ANNIVERSARY', motif: '金色年轮', color: '年轮绿',
    base: '#183f34', ink: '#e8c787', accent: '#648071',
    front: '一路有你，岁月成香', back: '还记得一起喝的第一杯茶吗？谢谢你陪我走过这一程，下一程也约好一起喝茶。',
  },
  {
    name: '把今天带走', occasion: '昆明纪念', code: 'KUNMING', motif: '滇池鸥影', color: '春城米',
    base: '#efe8d8', ink: '#1c5447', accent: '#65887b',
    front: '把春城的风带回家', back: '湖畔的风，街角的花，都收在这份茶里。下次来昆明，我们再一起去看海鸥。',
  },
  {
    name: '岁岁有春', occasion: '春节', code: 'LUNAR NEW YEAR', motif: '梅枝宫灯', color: '春联红',
    base: '#92221e', ink: '#ffdc96', accent: '#e66d41',
    front: '岁岁有春，家家有喜', back: '新春围坐，茶水正暖。愿你和家人平安顺遂，新的一年常有好事登门。',
  },
  {
    name: '焰火迎新', occasion: '元旦', code: 'NEW YEAR', motif: '金焰烟花', color: '烟花紫',
    base: '#2b254e', ink: '#ffdb96', accent: '#8d6591',
    front: '新岁开篇，万事可期', back: '用新年的第一杯茶，敬过去一年的努力，也敬那些即将启程的心愿。元旦快乐！',
  },
  {
    name: '一叶安康', occasion: '端午', code: 'DRAGON BOAT', motif: '粽叶竞渡', color: '粽叶青',
    base: '#07534b', ink: '#f6df9d', accent: '#67a078',
    front: '一叶寄安康', back: '粽叶清香，茶汤回甘。愿这一份端午心意，陪你和家人安稳度夏。',
  },
  {
    name: '星河有约', occasion: '七夕', code: 'QIXI FESTIVAL', motif: '星河鹊桥', color: '星河绛',
    base: '#60304b', ink: '#ffdfb5', accent: '#bb7891',
    front: '隔着星河，也想见你', back: '把想说的话留到见面时，慢慢泡一壶茶，慢慢说给你听。七夕快乐。',
  },
  {
    name: '冬日来信', occasion: '圣诞', code: 'CHRISTMAS', motif: '松枝飞雪', color: '冬松绿',
    base: '#153f3a', ink: '#fbe8c7', accent: '#6d9592',
    front: '冬日有暖，岁末有欢', back: '天冷了，记得给自己泡一杯热茶。愿这个圣诞，有灯火，有笑声，有想念的人在身旁。',
  },
] as const

// The first five palette and pattern IDs belong to the original packaging.
export const themeStart = 5
export const themePresets = themes.map(({ name }, index) => ({
  name, color: themeStart + index, pattern: themeStart + index, font: 0,
}))

export function themedCard(card: CardDesign, index: number): CardDesign {
  const previous = themes[card.theme]
  const next = themes[index]
  return {
    ...card, theme: index,
    front: card.front === previous.front ? next.front : card.front,
    back: card.back === previous.back ? next.back : card.back,
  }
}

export function applyTheme(draft: Draft, index: number): Draft {
  const { pattern, color, font } = themePresets[index]
  const style = (art: Art): Art => ({ ...art, pattern, color, font, background: undefined })
  const design = draft[draft.form]
  return {
    ...draft,
    card: themedCard(draft.card, index),
    [draft.form]: {
      ...design, inner: style(design.inner), box: style(design.box),
      ...(draft.form === 'cake' && design.pair && design.independent && design.secondArt
        ? { secondArt: style(design.secondArt) } : {}),
    },
  }
}
