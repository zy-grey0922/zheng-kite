import { scrollPaletteWork3 } from '../explore/palettes.js'
import { createWorkLayer2Scene } from './workLayer2.js'

/** 声音交互游戏 · 第二层 */
export function createWorkVoiceScene() {
  return createWorkLayer2Scene({
    id: 'voice',
    title: '《声音交互游戏》',
    lead: '如果声音可以改变世界，那么你听到的声音，一定来自眼前的事物吗？',
    body: [
      '这是一款以声音为核心的解谜游戏。玩家需要利用身边的日常物品，通过不同的动作与材质模拟游戏中的目标声音，从而触发事件、推动探索。',
      '我希望通过声音、动作与材质之间的错位，打破人们对日常声音的固有认知，探索声音如何成为连接现实与游戏世界的媒介。',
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
    glassStyle: 'organic',
  })
}
