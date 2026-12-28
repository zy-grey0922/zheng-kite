import { Texture } from 'pixi.js'

/**
 * 纸感颗粒（点噪为主，避免短线质感）— 背景轻铺用
 * @param {{ r: number, g: number, b: number }} grain
 * @param {number} [size]
 */
export function createPaperTexture(grain, size = 256) {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = `rgb(${grain.r}, ${grain.g}, ${grain.b})`
  ctx.fillRect(0, 0, size, size)

  const image = ctx.getImageData(0, 0, size, size)
  const data = image.data

  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * 14
    data[i] = clamp(data[i] + n)
    data[i + 1] = clamp(data[i + 1] + n * 0.95)
    data[i + 2] = clamp(data[i + 2] + n * 1.05)
  }

  ctx.putImageData(image, 0, 0)

  return Texture.from(canvas)
}

/**
 * 背景刷纹：斜向彩铅 / 蜡笔排线
 * - 上下略深、中间略亮
 * - 短斜线密铺（不要拉满画布的长线）
 * - 对比略厚重，带纸齿
 * @param {{ r: number, g: number, b: number }} dark
 * @param {{ r: number, g: number, b: number }} light
 * @param {number} [size]
 */
export function createBrushedCrayonWash(dark, light, size = 256) {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const rnd = mulberry32(
    (dark.r * 73856093) ^ (light.g * 19349663) ^ (dark.b * 83492791) ^ 0x51a7,
  )

  const image = ctx.createImageData(size, size)
  const data = image.data

  for (let y = 0; y < size; y++) {
    const v = y / (size - 1)
    // 横带：上下深、中间亮；整体略压深，质感更厚
    const band = Math.sin(v * Math.PI)
    const soft = 0.18 + band * 0.7
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1)
      const diag = 0.9 + 0.1 * Math.sin((u + v) * Math.PI * 2.2)
      const t = Math.max(0, Math.min(1, soft * diag))
      const tooth =
        (hash2(x * 0.11, y * 0.1) - 0.5) * 14 +
        (hash2(x * 0.31, y * 0.27) - 0.5) * 10 +
        (rnd() - 0.5) * 6
      const i = (y * size + x) * 4
      data[i] = clamp(dark.r + (light.r - dark.r) * t + tooth)
      data[i + 1] = clamp(dark.g + (light.g - dark.g) * t + tooth * 0.95)
      data[i + 2] = clamp(dark.b + (light.b - dark.b) * t + tooth * 0.9)
      data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)

  const darkPrefix = `rgba(${clamp(dark.r - 38)}, ${clamp(dark.g - 28)}, ${clamp(dark.b - 20)},`
  const lightPrefix = `rgba(${clamp(light.r + 10)}, ${clamp(light.g + 8)}, ${clamp(light.b + 6)},`
  const angle = Math.PI / 4

  // 短斜线密铺（↘），断续彩铅感，不画贯穿长线
  drawHatchLayer(ctx, size, rnd, angle, Math.round(size * 4.2), darkPrefix, 0.1, 0.22, {
    lenMin: 3.2,
    lenMax: 9.5,
    widthMin: 0.85,
    widthMax: 2.1,
  })
  drawHatchLayer(ctx, size, rnd, angle + 0.05, Math.round(size * 2.6), darkPrefix, 0.07, 0.16, {
    lenMin: 2.4,
    lenMax: 7.2,
    widthMin: 0.7,
    widthMax: 1.6,
  })
  drawHatchLayer(ctx, size, rnd, angle - 0.07, Math.round(size * 2.0), lightPrefix, 0.05, 0.12, {
    lenMin: 2.8,
    lenMax: 8,
    widthMin: 0.65,
    widthMax: 1.5,
  })
  // 略偏角度的第二层，增加蜡笔叠色厚度
  drawHatchLayer(ctx, size, rnd, angle + 0.18, Math.round(size * 1.35), darkPrefix, 0.04, 0.1, {
    lenMin: 2,
    lenMax: 6,
    widthMin: 0.55,
    widthMax: 1.25,
  })

  // 纸齿细点：颗粒砂感再重一点
  const speck = ctx.getImageData(0, 0, size, size)
  const sd = speck.data
  for (let i = 0; i < sd.length; i += 4) {
    if (rnd() > 0.28) continue
    const n = (rnd() - 0.5) * 20
    sd[i] = clamp(sd[i] + n)
    sd[i + 1] = clamp(sd[i + 1] + n * 0.94)
    sd[i + 2] = clamp(sd[i + 2] + n * 0.9)
  }
  ctx.putImageData(speck, 0, 0)

  const texture = Texture.from(canvas)
  texture.source.scaleMode = 'linear'
  return texture
}

/**
 * 风筝帆面：更重的蜡笔 / 彩铅质感
 * - 纸面齿痕点噪
 * - 斜向短笔触叠色
 * - 局部涂抹不均（有的地方更实、有的露底）
 * @param {{ r: number, g: number, b: number }} grain
 * @param {number} [size]
 */
export function createCrayonTexture(grain, size = 192) {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const rnd = mulberry32(
    (grain.r * 73856093) ^ (grain.g * 19349663) ^ (grain.b * 83492791),
  )

  // 底色只轻压一点，整体更干净
  const baseR = clamp(grain.r - 3)
  const baseG = clamp(grain.g - 3)
  const baseB = clamp(grain.b - 2)
  ctx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`
  ctx.fillRect(0, 0, size, size)

  const image = ctx.getImageData(0, 0, size, size)
  const data = image.data

  // 1) 轻纸齿：保留颗粒，不打成脏斑
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const tooth =
        (hash2(x * 0.08, y * 0.08) - 0.5) * 12 +
        (hash2(x * 0.28, y * 0.24) - 0.5) * 10 +
        (rnd() - 0.5) * 8
      data[i] = clamp(data[i] + tooth)
      data[i + 1] = clamp(data[i + 1] + tooth * 0.92)
      data[i + 2] = clamp(data[i + 2] + tooth * 0.88)
    }
  }
  ctx.putImageData(image, 0, 0)

  // 2) 短斜向排线：彩铅感，密度与对比略加厚
  const strokeDark = `rgba(${clamp(grain.r - 42)}, ${clamp(grain.g - 36)}, ${clamp(grain.b - 30)},`
  const strokeLight = `rgba(${clamp(grain.r + 14)}, ${clamp(grain.g + 11)}, ${clamp(grain.b + 9)},`

  drawHatchLayer(ctx, size, rnd, Math.PI / 5.2, Math.round(size * 2.4), strokeDark, 0.09, 0.2, {
    lenMin: 2.8,
    lenMax: 8.5,
    widthMin: 0.75,
    widthMax: 1.9,
  })
  drawHatchLayer(ctx, size, rnd, -Math.PI / 3.5, Math.round(size * 1.4), strokeDark, 0.06, 0.14, {
    lenMin: 2.2,
    lenMax: 6.5,
    widthMin: 0.6,
    widthMax: 1.4,
  })
  drawHatchLayer(ctx, size, rnd, Math.PI / 5.2 + 0.08, Math.round(size * 1.1), strokeLight, 0.04, 0.1, {
    lenMin: 2.5,
    lenMax: 7,
    widthMin: 0.55,
    widthMax: 1.3,
  })

  // 3) 少量涂抹不均
  for (let k = 0; k < 28; k++) {
    const cx = rnd() * size
    const cy = rnd() * size
    const rw = 8 + rnd() * 18
    const rh = 5 + rnd() * 10
    const ang = (rnd() - 0.5) * 0.8
    const dark = rnd() > 0.5
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(ang)
    ctx.fillStyle = dark
      ? `rgba(${clamp(grain.r - 32)}, ${clamp(grain.g - 26)}, ${clamp(grain.b - 22)}, ${0.06 + rnd() * 0.09})`
      : `rgba(255, 255, 255, ${0.05 + rnd() * 0.09})`
    ctx.beginPath()
    ctx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // 4) 纸齿细点
  const final = ctx.getImageData(0, 0, size, size)
  const fd = final.data
  for (let i = 0; i < fd.length; i += 4) {
    if (rnd() > 0.3) continue
    const speck = (rnd() - 0.5) * 14
    fd[i] = clamp(fd[i] + speck)
    fd[i + 1] = clamp(fd[i + 1] + speck * 0.94)
    fd[i + 2] = clamp(fd[i + 2] + speck * 0.9)
  }
  ctx.putImageData(final, 0, 0)

  const texture = Texture.from(canvas)
  texture.source.scaleMode = 'linear'
  return texture
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} size
 * @param {() => number} rnd
 * @param {number} angle
 * @param {number} count
 * @param {string} rgbaPrefix  形如 `rgba(r, g, b,`
 * @param {number} alphaMin
 * @param {number} alphaMax
 * @param {{ lenMin?: number, lenMax?: number, widthMin?: number, widthMax?: number }} [opts]
 */
function drawHatchLayer(
  ctx,
  size,
  rnd,
  angle,
  count,
  rgbaPrefix,
  alphaMin,
  alphaMax,
  opts = {},
) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const lenMin = opts.lenMin ?? 3
  const lenMax = opts.lenMax ?? 9
  const widthMin = opts.widthMin ?? 0.65
  const widthMax = opts.widthMax ?? 1.7
  for (let i = 0; i < count; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const len = lenMin + rnd() * (lenMax - lenMin)
    // 笔触略抖角度，像手排线
    const jitter = (rnd() - 0.5) * 0.14
    const c = Math.cos(angle + jitter)
    const s = Math.sin(angle + jitter)
    const w = widthMin + rnd() * (widthMax - widthMin)
    const a = alphaMin + rnd() * (alphaMax - alphaMin)
    ctx.strokeStyle = `${rgbaPrefix}${a})`
    ctx.lineWidth = w
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + c * len, y + s * len)
    ctx.stroke()
  }
}

/** @param {number} value */
function clamp(value) {
  return Math.max(0, Math.min(255, value | 0))
}

/** @param {number} seed */
function mulberry32(seed) {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

/** 便宜的 2D hash → 0～1 */
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}
