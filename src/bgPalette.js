/**
 * 开场配色：对齐 references/.../mood/1.jpg
 * 主色稍深天蓝（#ACCFF3），少紫、少灰；与水墨 paper 对齐
 * 按钮 / C 键：背景 ↔ 粒子色对换（见 background.js）
 */

/** mood：稍深天蓝底 + 白粒子（与水墨 paper 对齐，蓝白对比更明显） */
export const paletteMood = {
  id: 'mood',
  bg: 0xaccff3,
  grain: { r: 172, g: 207, b: 243 },
  washDark: { r: 164, g: 200, b: 238 },
  washLight: { r: 188, g: 216, b: 246 },
  softBase: [250, 253, 255],
  softLift: [5, 2, 0],
  softMaxA: 110,
  particleMain: { tint: 0xffffff, alpha: 0.36 },
  particleAlt: { tint: 0xeef6fc, alpha: 0.28 },
}

/** 对换：更净白底 + 更实天蓝粒子 */
export const paletteSwapped = {
  id: 'swapped',
  bg: 0xffffff,
  grain: { r: 252, g: 253, b: 255 },
  washDark: { r: 250, g: 252, b: 254 },
  washLight: { r: 255, g: 255, b: 255 },
  softBase: [158, 204, 240],
  softLift: [32, 22, 8],
  softMaxA: 120,
  particleMain: { tint: 0x9eccf0, alpha: 0.5 },
  particleAlt: { tint: 0x7eb6e8, alpha: 0.4 },
}
