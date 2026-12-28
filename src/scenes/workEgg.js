import { scrollPaletteWork2 } from '../explore/palettes.js'
import { createWorkLayer2Scene } from './workLayer2.js'

/** 保护煎蛋 · 第二层 */
export function createWorkEggScene() {
  return createWorkLayer2Scene({
    id: 'egg',
    title: '《保护煎蛋》',
    lead: '小心托住热乎乎的那一刻。',
    body: [
      '作品文案稍后接入。左侧切分图请放到对应资源目录后刷新即可看见。',
      '悬停左侧画面可看色块活动；第三层入口稍后接入。',
    ],
    mosaicUrl: `${import.meta.env.BASE_URL}assets/layer-2/egg/mosaic-source.png`,
    palette: {
      bg: 0x2a1812,
      kite: 0xfff8f2,
      kiteShade: scrollPaletteWork2.main,
      kiteEdge: 0xea5a48,
      iris: 0xeac690,
      accent: 0xfcfcfc,
    },
    dark: true,
    layer3: null,
  })
}
