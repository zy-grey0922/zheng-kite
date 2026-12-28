import { scrollPaletteWork2 } from '../explore/palettes.js'
import { createWorkLayer2Scene } from './workLayer2.js'

/** 保护煎蛋 · 第二层 */
export function createWorkEggScene() {
  return createWorkLayer2Scene({
    id: 'egg',
    title: '《保护煎蛋》',
    lead: '如果煎蛋也有自己的生命，你能保护它平稳地度过每一次颠簸吗？',
    body: [
      '这是一款结合体感交互的游戏。玩家通过倾斜真实的平底锅，控制游戏中的煎蛋，在不断变化的过程中努力保持它的平衡。',
      '我希望将日常生活中的动作转化为游戏体验，让现实中的身体操作与虚拟世界产生联系，在简单的互动中创造轻松、有趣的体验。',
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
    layer3: 'work-egg-l3',
    glassStyle: 'organic',
  })
}
