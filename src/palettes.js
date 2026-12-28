/** 两环境共用纯白帆面；边缘可用浅蓝点缀 */

export const PALETTE_ORDER = ['coldWhite', 'lightBlue']

const WHITE_SAIL = {
  sail: 0xffffff,
  sailLight: 0xffffff,
  /** 仅用于面明暗，整体仍偏白 */
  sailShade: 0xeff1f3,
  spar: 0x1e3a8a,
  ribbon: 0xffffff,
  grain: { r: 255, g: 255, b: 255 },
}

export const PALETTES = {
  coldWhite: {
    id: 'coldWhite',
    label: '纯白',
    ...WHITE_SAIL,
    /** 随机边缘：浅天蓝，点到为止 */
    edge: 0xa8d8f2,
    edgeAlt: 0xc5e6f8,
  },
  /** 对换环境：帆面同样纯白，边缘略偏青 */
  lightBlue: {
    id: 'lightBlue',
    label: '纯白',
    ...WHITE_SAIL,
    edge: 0x9ad0ee,
    edgeAlt: 0xbce2f6,
  },
}
