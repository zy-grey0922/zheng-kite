import { Texture } from 'pixi.js'

/**
 * 对照 smoke/3 + 5 + 6（认真拆）：
 * - 3：斜向柔气团，细粒堆成体积，边缘羽化
 * - 5：湾/半岛/碎岛，内部有丝缕浓淡，不是一整条
 * - 6：团块+空洞+湍流丝，亮核更白、暗处露底蓝
 * 共同：极细密 1px 颗粒；无十字芒大星；形态不规则
 *
 * @param {number} size
 * @param {{ seed?: number, cool?: number, style?: 'cloud' | 'band' | 'wispy' }} [opts]
 */
export function createSmokeTexture(size = 640, opts = {}) {
  const seed = opts.seed ?? 1
  const cool = opts.cool ?? 0
  const style = opts.style ?? 'cloud'

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.clearRect(0, 0, size, size)

  const rnd = mulberry32(seed)
  const fLo = makeNoiseField(10, mulberry32(seed + 1))
  const fMid = makeNoiseField(18, mulberry32(seed + 2))
  const fHi = makeNoiseField(28, mulberry32(seed + 3))
  const fWarp = makeNoiseField(12, mulberry32(seed + 4))

  const density = new Float32Array(size * size)

  // 域扭曲 + 多频噪声气团（像 5/6 的不规则团块）
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u0 = x / size
      const v0 = y / size

      // domain warp：轮廓撕扯（对照 6）
      const wu = sampleNoise(fWarp, u0 * 3.2, v0 * 3.1) * 0.12
      const wv = sampleNoise(fWarp, u0 * 3.1 + 4, v0 * 3.2 + 2) * 0.12
      const u = u0 + wu
      const v = v0 + wv

      // 斜向包络（对照 3/5 主走向），宽且软，允许偏离
      const diag = diagonalEnvelope(u, v, style)
      if (diag < 0.02) continue

      // 分形团块：低频大团 + 中频碎瓣 + 高频丝缕
      const n1 = sampleNoise(fLo, u * 2.4 + 1, v * 2.2)
      const n2 = sampleNoise(fMid, u * 6.5 + 3, v * 6.2)
      const n3 = sampleNoise(fHi, u * 14 + 7, v * 13.5)
      let field = n1 * 0.55 + n2 * 0.32 + n3 * 0.13

      // 空洞：压掉一部分区域（对照 6 的暗隙）
      const voidN = sampleNoise(fMid, u * 4.2 + 9, v * 4.0 + 1)
      if (voidN < -0.25) field *= 0.25 + (voidN + 1) * 0.35

      // 丝缕脊线（对照 5 内部 vein）
      const ridge = 1 - Math.abs(sampleNoise(fHi, u * 9 + 2, v * 8.5))
      const filament = Math.pow(Math.max(0, ridge - 0.55) / 0.45, 1.6) * 0.45

      let d = diag * (0.35 + field * 0.55) + filament * diag
      d = Math.max(0, Math.min(1, d))

      // 亮核：局部抬亮（对照 6 白核）
      if (d > 0.55 && n1 > 0.15) d = Math.min(1, d + 0.12)

      density[y * size + x] = d
    }
  }

  // 轻模糊密度 → 软体积（对照 3/5 羽化），颗粒另叠
  softBlurDensity(density, size, 1)

  paintSoftVolume(ctx, density, size, cool)
  stampFineGrain(ctx, density, size, cool, rnd)

  return Texture.from(canvas)
}

/**
 * 斜向主带包络：宽、弯、带分叉，不是细直线
 * @param {number} u
 * @param {number} v
 * @param {'cloud' | 'band' | 'wispy'} style
 */
function diagonalEnvelope(u, v, style) {
  // 主对角：右上 → 左下附近
  const axis = (u - v + 0.15) * 1.15
  let band = 1 - Math.abs(axis) / (style === 'wispy' ? 0.55 : 0.72)
  band = Math.max(0, band)
  band = band * band * (3 - 2 * band)

  // 纵向衰减：两端更淡
  const along = (u + v) * 0.5
  const tip = Math.sin(Math.min(1, Math.max(0, along)) * Math.PI)
  band *= 0.55 + tip * 0.45

  if (style === 'band') band = Math.pow(band, 0.85)
  if (style === 'wispy') band *= 0.85
  if (style === 'cloud') {
    // 中段略鼓，像 3 的主体
    const mid = 1 - Math.abs(along - 0.5) * 1.2
    band *= 0.75 + Math.max(0, mid) * 0.35
  }
  return Math.max(0, Math.min(1, band))
}

/**
 * @param {Float32Array} density
 * @param {number} size
 * @param {number} passes
 */
function softBlurDensity(density, size, passes) {
  const tmp = new Float32Array(density.length)
  for (let p = 0; p < passes; p++) {
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const i = y * size + x
        tmp[i] =
          density[i] * 0.4 +
          density[i - 1] * 0.15 +
          density[i + 1] * 0.15 +
          density[i - size] * 0.15 +
          density[i + size] * 0.15
      }
    }
    density.set(tmp)
  }
}

/**
 * 软体积底：淡青白雾，不是发白光带
 * @param {CanvasRenderingContext2D} ctx
 * @param {Float32Array} density
 * @param {number} size
 * @param {number} cool
 */
function paintSoftVolume(ctx, density, size, cool) {
  const image = ctx.createImageData(size, size)
  const data = image.data
  for (let i = 0; i < density.length; i++) {
    const d = density[i]
    if (d < 0.03) continue
    const t = Math.pow(d, 1.15)
    const idx = i * 4
    // 淡青 → 近白（对照 3/5/6 亮处）
    data[idx] = (210 + cool * 0.3 + t * 40) | 0
    data[idx + 1] = (228 + t * 24) | 0
    data[idx + 2] = (245 + t * 8) | 0
    data[idx + 3] = Math.min(130, (t * 95) | 0)
  }
  ctx.putImageData(image, 0, 0)
}

/**
 * 极细密颗粒：气团就是粒子场（对照 3/5/6 的微粒感）
 * 禁止大点、禁止稀疏亮星
 * @param {CanvasRenderingContext2D} ctx
 * @param {Float32Array} density
 * @param {number} size
 * @param {number} cool
 * @param {() => number} rnd
 */
function stampFineGrain(ctx, density, size, cool, rnd) {
  const field = makeNoiseField(22, rnd)

  // 大图 1px + 略降不透明度 → 屏上更“细”，不结成可见大点
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let d = density[y * size + x]
      if (d < 0.018) continue

      const u = x / size
      const v = y / size
      const mott =
        (sampleNoise(field, u * 10, v * 10) +
          sampleNoise(field, u * 22 + 3, v * 20) * 0.4 +
          1.05) /
        2.1
      d *= 0.48 + mott * 0.62

      const fill = Math.min(0.96, 0.22 + d * 1.0)
      if (rnd() > fill) continue

      if (d > 0.6 || rnd() > 0.4) {
        const a = 0.12 + d * 0.42
        ctx.fillStyle = `rgba(255,255,255,${a})`
      } else {
        const a = 0.08 + d * 0.34
        ctx.fillStyle = `rgba(${200 + cool},${226},${244},${a})`
      }
      ctx.fillRect(x, y, 1, 1)
    }
  }
}

/**
 * 底噪：相近双蓝、低对比、小图 1:1 平铺（整屏拉伸会把噪点放大）
 * @param {number} [size]
 */
/**
 * @param {number} [size]
 * @param {{ r: number, g: number, b: number }} [darkColor]
 * @param {{ r: number, g: number, b: number }} [lightColor]
 */
export function createWashTexture(
  size = 160,
  darkColor = { r: 178, g: 206, b: 234 },
  lightColor = { r: 214, g: 226, b: 240 },
) {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const rnd = mulberry32(42)

  // 软插值 + 极小抖动，减少斑驳感
  const dark = darkColor
  const light = lightColor

  const image = ctx.createImageData(size, size)
  const data = image.data
  for (let i = 0; i < data.length; i += 4) {
    const t = rnd()
    const j = (rnd() - 0.5) * 0.7
    data[i] = clamp(dark.r + (light.r - dark.r) * t + j)
    data[i + 1] = clamp(dark.g + (light.g - dark.g) * t + j)
    data[i + 2] = clamp(dark.b + (light.b - dark.b) * t + j)
    data[i + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
  return Texture.from(canvas)
}

/** @param {number} n @param {() => number} rnd */
function makeNoiseField(n, rnd) {
  const grid = new Float32Array((n + 1) * (n + 1))
  for (let i = 0; i < grid.length; i++) grid[i] = rnd() * 2 - 1
  return { n, grid }
}

/**
 * @param {{ n: number, grid: Float32Array }} field
 * @param {number} x
 * @param {number} y
 */
function sampleNoise(field, x, y) {
  const { n, grid } = field
  const fx = ((x % n) + n) % n
  const fy = ((y % n) + n) % n
  const x0 = Math.floor(fx)
  const y0 = Math.floor(fy)
  const sx = fx - x0
  const sy = fy - y0
  const usx = sx * sx * (3 - 2 * sx)
  const usy = sy * sy * (3 - 2 * sy)
  const stride = n + 1
  const at = (yy, xx) => grid[(yy % stride) * stride + (xx % stride)]
  const a = at(y0, x0) + (at(y0, x0 + 1) - at(y0, x0)) * usx
  const b = at(y0 + 1, x0) + (at(y0 + 1, x0 + 1) - at(y0 + 1, x0)) * usx
  return a + (b - a) * usy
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

/** @param {number} value */
function clamp(value) {
  return Math.max(0, Math.min(255, value | 0))
}
