import { scrollPaletteWork1 } from '../explore/palettes.js'
import { createWorkLayer2Scene } from './workLayer2.js'

/** 猫岛 · 第二层 */
export function createLayer2Scene() {
  return createWorkLayer2Scene({
    id: 'mao-dao',
    title: '《猫岛》',
    lead: '如果风也有自己的目的地，它会把你带去哪里？',
    body: [
      '这是一款以风为主角的平台跳跃游戏。玩家不再直接操控传统意义上的角色，而是化身为风，在岛屿之间穿行，引导岛上的灵魂寻找散落的记忆碎片，以及能够安家的地方。',
      '我希望通过风这种看不见、却能够被感知的存在，创造一种温柔的引导感。它不替灵魂做出选择，而是陪伴它们探索、寻找，最终走向属于自己的归处。',
    ],
    mosaicUrl: `${import.meta.env.BASE_URL}assets/layer-2/mao-dao/mosaic-source.png`,
    palette: {
      bg: 0x101812,
      kite: 0xf4f7ef,
      kiteShade: scrollPaletteWork1.main,
      kiteEdge: 0xc6ead8,
      iris: 0xb4d8c6,
      accent: 0xfcfcfc,
    },
    dark: true,
    layer3: 'layer3',
    glassStyle: 'organic',
  })
}
