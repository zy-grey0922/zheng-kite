import { scrollPaletteWork3 } from '../explore/palettes.js'
import { createWorkLayer2Scene } from './workLayer2.js'

/** 声语 · 第二层 */
export function createWorkVoiceScene() {
  return createWorkLayer2Scene({
    id: 'voice',
    title: '《声语》',
    lead: '把听见的，轻轻放回画面里。',
    body: [
      '作品文案稍后接入。左侧切分图请放到对应资源目录后刷新即可看见。',
      '悬停左侧画面可看色块活动；第三层入口稍后接入。',
    ],
    mosaicUrl: `${import.meta.env.BASE_URL}assets/layer-2/voice/mosaic-source.png`,
    palette: {
      bg: 0x121a18,
      kite: 0xf5fff9,
      kiteShade: scrollPaletteWork3.main,
      kiteEdge: 0xc6eac6,
      iris: 0xeafcc6,
      accent: 0xfcfcfc,
    },
    dark: true,
    layer3: null,
  })
}
