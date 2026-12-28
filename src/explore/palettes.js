/**
 * 第 1 层配色 —— 对齐 references/layer-1/palette/
 *
 * 滚轮色组（main / accents / dots）：
 * 00 蓝白 → 01 猫岛 → 02 保护煎蛋 → 03 声语 → 04 关于 → 循环 01…
 *
 * 风筝帆面始终白，不跟段染色。
 */

/** @param {number} hex */
function chalkSoft(hex, amount = 0.12) {
  const r = (hex >> 16) & 255
  const g = (hex >> 8) & 255
  const b = hex & 255
  const nr = Math.round(r + (220 - r) * amount)
  const ng = Math.round(g + (218 - g) * amount)
  const nb = Math.round(b + (214 - b) * amount)
  return (nr << 16) | (ng << 8) | nb
}

/**
 * @param {{
 *   id: string,
 *   bg: number,
 *   main: number,
 *   mains?: number[],
 *   accents: number[],
 *   dots?: number[],
 *   inkMain?: number,
 *   inkMid?: number,
 *   inkDeep?: number,
 *   lockBg?: boolean,
 * }} spec
 */
function makeScrollPalette(spec) {
  const accents = spec.accents
  const dots = spec.dots ?? []
  const a0 = accents[0] ?? spec.main
  const a1 = accents[1] ?? a0
  const a2 = accents[2] ?? a1
  const d0 = dots[0] ?? a1
  return {
    id: spec.id,
    bg: spec.bg,
    main: spec.main,
    mains: spec.mains ?? [spec.main],
    accents,
    dots,
    lockBg: !!spec.lockBg,
    // 兼容眼 / 水墨 / 旧 motif 字段
    kite: a0,
    kiteShade: spec.main,
    kiteEdge: a1,
    iris: a2,
    accent: d0,
    inkMain: spec.inkMain ?? a0,
    inkMid: spec.inkMid ?? chalkSoft(spec.main, 0.2),
    inkDeep: spec.inkDeep ?? a2,
  }
}

/** 01-pre-blink：到画面前的风筝更白 */
export const explorePaletteA = {
  id: 'pre-blink',
  bg: 0xa8c8e0,
  kite: 0xffffff,
  kiteShade: 0xf2f5f8,
  kiteEdge: 0xc5d4e0,
  eyeWhite: 0xffffff,
  iris: 0xa8c0d8,
  pupil: 0x5a7a98,
  lid: 0xe4ecf4,
  inkMain: 0xffffff,
  inkMid: 0xc0d4e4,
  inkDeep: 0x5a82a8,
}

/**
 * 以下均只取各文件夹 `1.jpg`（01-work-1 暂缺 1.jpg，先保留薄荷绿方案）
 */

/** 00 蓝白 · 1.jpg（背景整体提亮） */
export const scrollPaletteBlueWhite = makeScrollPalette({
  id: 'blue-white',
  bg: 0xdce6f6,
  main: 0xb4c6ea,
  accents: [0xf7f9fc, 0x6ca2d8, 0x6c7ec6],
  dots: [0x90b4ea, 0x90a2c6, 0xd8d8c6, 0xc6b4c6],
  inkMain: 0xf7f9fc,
  inkMid: 0x90b4ea,
  inkDeep: 0x6c7ec6,
})

/** 01 猫岛 · 暂无 1.jpg：白 / 水绿 / 浅绿边缘 */
export const scrollPaletteWork1 = makeScrollPalette({
  id: 'mao-dao',
  bg: 0xeaf4ea,
  main: 0xd8ead8,
  accents: [0xfcfcfc, 0xc6ead8, 0xb4d8c6],
  dots: [0xd8eab4, 0xb4c690, 0xd8d87e, 0xb4d8c6],
  inkMain: 0xfcfcfc,
  inkMid: 0xc6ead8,
  inkDeep: 0xb4d8c6,
})

/** 02 保护煎蛋 · 1.jpg */
export const scrollPaletteWork2 = makeScrollPalette({
  id: 'egg',
  bg: 0xfee9d6,
  main: 0xfcd8b4,
  accents: [0xfcfcfc, 0xea5a48, 0xeac690],
  dots: [0xea7e5a, 0xea907e, 0xea3636, 0xd8c6b4],
  inkMain: 0xfcfcfc,
  inkMid: 0xeac690,
  inkDeep: 0xea5a48,
})

/** 03 声语 · 1.jpg */
export const scrollPaletteWork3 = makeScrollPalette({
  id: 'voice',
  bg: 0xeafef4,
  main: 0xd8fcea,
  accents: [0xfcfcfc, 0xc6eac6, 0xeafcc6],
  dots: [0xc6eac6, 0xeafcc6],
  inkMain: 0xfcfcfc,
  inkMid: 0xc6eac6,
  inkDeep: 0xc6eac6,
})

/** 04 关于 · 1.jpg（略提亮，仍偏夜色） */
export const scrollPaletteAbout = makeScrollPalette({
  id: 'about',
  bg: 0x1a3058,
  main: 0x12245a,
  mains: [0x1a3058, 0x24487e],
  accents: [0xd0dce0, 0x486c90, 0x6c8eb0],
  dots: [0x90a2b4, 0x6c7ea2, 0x485a6c],
  inkMain: 0xd0dce0,
  inkMid: 0x486c90,
  inkDeep: 0x12245a,
})

/** 滚轮色序：0 蓝白 → 1 猫岛 → 2 煎蛋 → 3 声语 → 4 关于 */
export const SCROLL_PALETTES = [
  scrollPaletteBlueWhite,
  scrollPaletteWork1,
  scrollPaletteWork2,
  scrollPaletteWork3,
  scrollPaletteAbout,
]

/** @deprecated 兼容旧引用：眨眼后落到蓝白起点 */
export const explorePaletteB = scrollPaletteBlueWhite

/** @deprecated 兼容 layer2 等 */
export const explorePaletteDark = {
  id: 'dark-lights',
  bg: 0x08090e,
  kite: 0xf4f2ee,
  kiteShade: 0xc8d2dc,
  kiteEdge: 0x9ab0c4,
  eyeWhite: 0xeef0f4,
  iris: 0x849eb4,
  pupil: 0x0c0e14,
  lid: 0x848c98,
  inkMain: 0xe6e8ec,
  inkMid: 0x9ab4c4,
  inkDeep: 0x12141a,
}

/** @deprecated */
export const explorePaletteKaleidoA = scrollPaletteWork2
/** @deprecated */
export const explorePaletteKaleidoB = scrollPaletteWork3

/**
 * 新出生图案取色：主色 + 强调为主，dots 偶尔点缀
 * @param {ReturnType<typeof makeScrollPalette> | typeof explorePaletteA} palette
 * @param {() => number} [rand]
 */
export function pickMotifColors(palette, rand = Math.random) {
  const main = palette.main ?? palette.kiteShade
  const accents =
    palette.accents?.length > 0
      ? palette.accents
      : [palette.kite, palette.kiteEdge, palette.iris].filter(Boolean)
  const dots = palette.dots ?? []
  const mains = palette.mains?.length ? palette.mains : [main]

  const pickAccent = () => accents[(rand() * accents.length) | 0]
  const pickMain = () => mains[(rand() * mains.length) | 0]
  const pickDot = () => (dots.length ? dots[(rand() * dots.length) | 0] : pickAccent())

  /** 约 12% 小点缀，其余主色/强调 */
  const weighted = () => {
    const r = rand()
    if (dots.length && r < 0.12) return pickDot()
    if (r < 0.42) return pickMain()
    return pickAccent()
  }

  return {
    kite: pickAccent(),
    kiteShade: rand() < 0.3 ? weighted() : pickMain(),
    kiteEdge: accents.length > 1 ? accents[1] : pickAccent(),
    iris: accents.length > 2 ? accents[2] : weighted(),
    accent: weighted(),
  }
}

/**
 * @param {typeof explorePaletteA} a
 * @param {typeof explorePaletteB} b
 * @param {number} t 0..1
 */
export function mixExplorePalette(a, b, t) {
  const u = Math.max(0, Math.min(1, t))
  const mixHex = (x, y) => {
    const ar = (x >> 16) & 255
    const ag = (x >> 8) & 255
    const ab = x & 255
    const br = (y >> 16) & 255
    const bg = (y >> 8) & 255
    const bb = y & 255
    const r = Math.round(ar + (br - ar) * u)
    const g = Math.round(ag + (bg - ag) * u)
    const bl = Math.round(ab + (bb - ab) * u)
    return (r << 16) | (g << 8) | bl
  }
  const bg = mixHex(a.bg, b.bg, u)
  /** @param {number[] | undefined} xs @param {number[] | undefined} ys */
  const mixList = (xs, ys) => {
    const aList = xs?.length ? xs : [a.kite, a.kiteEdge]
    const bList = ys?.length ? ys : [b.kite, b.kiteEdge]
    const n = Math.max(aList.length, bList.length)
    const out = []
    for (let i = 0; i < n; i++) {
      const ca = aList[Math.min(i, aList.length - 1)]
      const cb = bList[Math.min(i, bList.length - 1)]
      out.push(mixHex(ca, cb, u))
    }
    return out
  }
  return {
    id: u < 0.5 ? a.id : b.id,
    bg,
    main: mixHex(a.main ?? a.kiteShade, b.main ?? b.kiteShade),
    mains: mixList(a.mains ?? [a.main ?? a.kiteShade], b.mains ?? [b.main ?? b.kiteShade]),
    accents: mixList(a.accents, b.accents),
    dots: mixList(a.dots, b.dots),
    lockBg: false,
    kite: mixHex(a.kite, b.kite),
    kiteShade: mixHex(a.kiteShade, b.kiteShade),
    kiteEdge: mixHex(a.kiteEdge, b.kiteEdge),
    eyeWhite: mixHex(a.eyeWhite ?? a.kite, b.eyeWhite ?? b.kite),
    iris: mixHex(a.iris, b.iris),
    pupil: mixHex(a.pupil ?? a.inkDeep ?? a.iris, b.pupil ?? b.inkDeep ?? b.iris),
    lid: mixHex(a.lid ?? a.kiteShade, b.lid ?? b.kiteShade),
    inkMain: mixHex(a.inkMain ?? a.kite, b.inkMain ?? b.kite),
    inkMid: mixHex(a.inkMid ?? a.kiteShade, b.inkMid ?? b.kiteShade),
    inkDeep: mixHex(a.inkDeep ?? a.iris, b.inkDeep ?? b.iris),
    accent: mixHex(a.accent ?? a.kiteEdge, b.accent ?? b.kiteEdge),
  }
}
