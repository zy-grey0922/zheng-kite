/**
 * 在内容区生成彩窗多边形，并从原图区域采样相近色
 */

/**
 * @param {{
 *   width: number,
 *   height: number,
 *   imageData: ImageData,
 *   bounds: { x0: number, y0: number, x1: number, y1: number },
 * }} source
 * @param {{
 *   cols?: number,
 *   rows?: number,
 *   style?: 'grid' | 'organic',
 *   siteCount?: number,
 * }} [opts]
 */
export function buildGlassShards(source, opts = {}) {
  if (opts.style === 'organic') {
    return buildOrganicShards(source, opts)
  }
  return buildGridShards(source, opts)
}

/**
 * 规则花窗格
 * @param {Parameters<typeof buildGlassShards>[0]} source
 * @param {Parameters<typeof buildGlassShards>[1]} [opts]
 */
function buildGridShards(source, opts = {}) {
  const cols = opts.cols ?? 10
  const rows = opts.rows ?? 12
  const { width: iw, height: ih, imageData, bounds } = source
  const bw = bounds.x1 - bounds.x0
  const bh = bounds.y1 - bounds.y0

  /** @type {{ x: number, y: number }[][]} */
  const grid = []
  for (let j = 0; j <= rows; j++) {
    /** @type {{ x: number, y: number }[]} */
    const row = []
    for (let i = 0; i <= cols; i++) {
      const u = i / cols
      const v = j / rows
      const jx = i === 0 || i === cols ? 0 : (hash(i, j, 1) - 0.5) * 0.14 / cols
      const jy = j === 0 || j === rows ? 0 : (hash(i, j, 2) - 0.5) * 0.14 / rows
      row.push({
        x: bounds.x0 + (u + jx) * bw,
        y: bounds.y0 + (v + jy) * bh,
      })
    }
    grid.push(row)
  }

  /** @type {ReturnType<typeof makeShard>[]} */
  const shards = []

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = grid[j][i]
      const b = grid[j][i + 1]
      const c = grid[j + 1][i + 1]
      const d = grid[j + 1][i]
      if ((i + j) % 8 === 0) {
        pushIfOpaque(shards, [a, b, c], imageData, iw, ih, i, j, 0)
        pushIfOpaque(shards, [a, c, d], imageData, iw, ih, i, j, 1)
        continue
      }
      pushIfOpaque(shards, [a, b, c, d], imageData, iw, ih, i, j, 0)
    }
  }

  return shards
}

/**
 * 有机彩窗：共享顶点铺满无缝；抖动 + 随机对角，切得更自由
 * @param {Parameters<typeof buildGlassShards>[0]} source
 * @param {Parameters<typeof buildGlassShards>[1]} [opts]
 */
function buildOrganicShards(source, opts = {}) {
  const cols = opts.cols ?? 8
  const rows = opts.rows ?? 9
  const { width: iw, height: ih, imageData, bounds } = source
  const bw = bounds.x1 - bounds.x0
  const bh = bounds.y1 - bounds.y0

  /** 共享顶点：大抖动 + 行错位，打破整齐格子感 */
  /** @type {{ x: number, y: number }[][]} */
  const grid = []
  for (let j = 0; j <= rows; j++) {
    /** @type {{ x: number, y: number }[]} */
    const row = []
    for (let i = 0; i <= cols; i++) {
      const u = i / cols
      const v = j / rows
      const edge = i === 0 || i === cols || j === 0 || j === rows
      const jx = edge ? 0 : (hash(i, j, 1) - 0.5) * 0.78 / cols
      const jy = edge ? 0 : (hash(i, j, 2) - 0.5) * 0.78 / rows
      const stagger = edge ? 0 : (j % 2 === 0 ? 0 : 0.28 / cols)
      row.push({
        x: bounds.x0 + (u + jx + stagger) * bw,
        y: bounds.y0 + (v + jy) * bh,
      })
    }
    grid.push(row)
  }

  /** @type {ReturnType<typeof makeShard>[]} */
  const shards = []

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = grid[j][i]
      const b = grid[j][i + 1]
      const c = grid[j + 1][i + 1]
      const d = grid[j + 1][i]
      const roll = hash(i, j, 5)

      if (roll < 0.18) {
        // 格心辐射三/四三角，形状更碎更自由，仍铺满
        const m = {
          x:
            a.x * 0.28 +
            b.x * 0.28 +
            c.x * 0.22 +
            d.x * 0.22 +
            (hash(i, j, 9) - 0.5) * bw * 0.04,
          y:
            a.y * 0.28 +
            b.y * 0.28 +
            c.y * 0.22 +
            d.y * 0.22 +
            (hash(i, j, 10) - 0.5) * bh * 0.04,
        }
        pushShardAlways(shards, [a, b, m], imageData, iw, ih, i, j, 0)
        pushShardAlways(shards, [b, c, m], imageData, iw, ih, i, j, 1)
        pushShardAlways(shards, [c, d, m], imageData, iw, ih, i, j, 2)
        pushShardAlways(shards, [d, a, m], imageData, iw, ih, i, j, 3)
        continue
      }

      // 随机对角方向，避免整齐棋盘
      if (hash(i, j, 6) > 0.5) {
        pushShardAlways(shards, [a, b, c], imageData, iw, ih, i, j, 0)
        pushShardAlways(shards, [a, c, d], imageData, iw, ih, i, j, 1)
      } else {
        pushShardAlways(shards, [a, b, d], imageData, iw, ih, i, j, 0)
        pushShardAlways(shards, [b, c, d], imageData, iw, ih, i, j, 1)
      }
    }
  }

  return shards
}

/**
 * @param {ReturnType<typeof makeShard>[]} list
 * @param {{ x: number, y: number }[]} poly
 * @param {ImageData} imageData
 * @param {number} iw
 * @param {number} ih
 * @param {number} i
 * @param {number} j
 * @param {number} sub
 */
function pushIfOpaque(list, poly, imageData, iw, ih, i, j, sub) {
  const colors = samplePolygonColors(poly, imageData, iw, ih)
  if (!colors) return
  list.push(makeShard(poly, colors, i, j, sub))
}

/**
 * 采样失败时也尽量留块，避免内容区出现空洞
 * @param {ReturnType<typeof makeShard>[]} list
 * @param {{ x: number, y: number }[]} poly
 * @param {ImageData} imageData
 * @param {number} iw
 * @param {number} ih
 * @param {number} i
 * @param {number} j
 * @param {number} sub
 */
function pushShardAlways(list, poly, imageData, iw, ih, i, j, sub) {
  let colors = samplePolygonColors(poly, imageData, iw, ih)
  if (!colors) {
    let cx = 0
    let cy = 0
    for (const p of poly) {
      cx += p.x
      cy += p.y
    }
    cx /= poly.length
    cy /= poly.length
    const c = samplePixel(imageData, iw, ih, cx, cy)
    if (!c || c.r + c.g + c.b < 30) return
    const hex = rgbToHex(c.r, c.g, c.b)
    colors = { main: hex, shade: hex, hi: hex }
  }
  list.push(makeShard(poly, colors, i, j, sub))
}

/**
 * @param {{ x: number, y: number }[]} poly 图归一化
 * @param {{ main: number, shade: number, hi: number }} colors
 * @param {number} i
 * @param {number} j
 * @param {number} sub
 */
function makeShard(poly, colors, i, j, sub) {
  let cx = 0
  let cy = 0
  for (const p of poly) {
    cx += p.x
    cy += p.y
  }
  cx /= poly.length
  cy /= poly.length
  const local = poly.map((p) => ({ x: p.x - cx, y: p.y - cy }))
  const seed = hash(i * 17 + sub, j * 13, 9)
  // 原色为主，块间有可见色偏（飞起后的帆面也用）
  const amp = seed > 0.65 ? 40 : 24
  const main = jitterNearColor(colors.main, seed, amp)
  const shade = jitterNearColor(colors.shade, seed * 0.91 + 0.05, amp * 0.8)
  const hi = jitterNearColor(colors.hi, seed * 0.83 + 0.1, amp * 0.75)
  return {
    id: `${i}-${j}-${sub}`,
    cx,
    cy,
    verts: local,
    colors: { main, shade, hi, base: colors.main },
    seed,
  }
}

/**
 * @param {{ x: number, y: number }[]} poly
 * @param {ImageData} imageData
 * @param {number} iw
 * @param {number} ih
 */
function samplePolygonColors(poly, imageData, iw, ih) {
  const box = bbox(poly)
  const samples = []
  const steps = 5
  for (let sy = 0; sy <= steps; sy++) {
    for (let sx = 0; sx <= steps; sx++) {
      const u = sx / steps
      const v = sy / steps
      const x = box.minX + (box.maxX - box.minX) * u
      const y = box.minY + (box.maxY - box.minY) * v
      if (!pointInPoly(x, y, poly)) continue
      const c = samplePixel(imageData, iw, ih, x, y)
      if (!c) continue
      // 跳过近黑背景
      if (c.r + c.g + c.b < 48) continue
      samples.push(c)
    }
  }
  if (samples.length < 3) return null

  let r = 0
  let g = 0
  let b = 0
  for (const s of samples) {
    r += s.r
    g += s.g
    b += s.b
  }
  const n = samples.length
  r = Math.round(r / n)
  g = Math.round(g / n)
  b = Math.round(b / n)

  // 亮度方差：取偏亮/偏暗样本作高光与阴影
  samples.sort((a, c) => a.r + a.g + a.b - (c.r + c.g + c.b))
  const dark = samples[Math.floor(samples.length * 0.2)]
  const light = samples[Math.floor(samples.length * 0.85)]

  const base = rgbToHex(r, g, b)
  // 原色为主，块与块之间在邻近色里轻抖（非常接近）
  return { main: base, shade: rgbToHex(dark.r, dark.g, dark.b), hi: rgbToHex(light.r, light.g, light.b) }
}

/**
 * 在原色附近抖一点：亮度/冷暖微调，保持同色系
 * @param {number} hex
 * @param {number} seed 0..1
 * @param {number} [amount] 约 ±RGB
 */
export function jitterNearColor(hex, seed, amount = 22) {
  const r = (hex >> 16) & 255
  const g = (hex >> 8) & 255
  const b = hex & 255
  // 相关偏移，避免三色各奔东西
  const u = seed * 2 - 1
  const v = (hash(Math.floor(seed * 997), 3, 7) - 0.5) * 2
  const warm = u * amount * 0.55
  const lift = v * amount * 0.75
  return rgbToHex(
    clampByte(r + warm + lift),
    clampByte(g + lift * 0.85 - warm * 0.15),
    clampByte(b - warm * 0.65 + lift * 0.35),
  )
}

/** @param {number} n */
function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)))
}

/**
 * @param {ImageData} imageData
 * @param {number} iw
 * @param {number} ih
 * @param {number} nx 0..1
 * @param {number} ny 0..1
 */
function samplePixel(imageData, iw, ih, nx, ny) {
  const x = Math.max(0, Math.min(iw - 1, Math.floor(nx * iw)))
  const y = Math.max(0, Math.min(ih - 1, Math.floor(ny * ih)))
  const i = (y * iw + x) * 4
  const px = imageData.data
  if (px[i + 3] < 20) return null
  return { r: px[i], g: px[i + 1], b: px[i + 2] }
}

/**
 * @param {{ x: number, y: number }[]} poly
 */
function bbox(poly) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of poly) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  return { minX, minY, maxX, maxY }
}

/**
 * @param {number} x
 * @param {number} y
 * @param {{ x: number, y: number }[]} poly
 */
function pointInPoly(x, y, poly) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x
    const yi = poly[i].y
    const xj = poly[j].x
    const yj = poly[j].y
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/**
 * @param {number} i
 * @param {number} j
 * @param {number} salt
 */
function hash(i, j, salt) {
  const n = Math.sin(i * 12.9898 + j * 78.233 + salt * 45.164) * 43758.5453
  return n - Math.floor(n)
}

/**
 * @param {number} r
 * @param {number} g
 * @param {number} b
 */
function rgbToHex(r, g, b) {
  return ((r & 255) << 16) | ((g & 255) << 8) | (b & 255)
}

/**
 * @param {number} a
 * @param {number} b
 * @param {number} t
 */
function mixRgbHex(a, b, t) {
  const ar = (a >> 16) & 255
  const ag = (a >> 8) & 255
  const ab = a & 255
  const br = (b >> 16) & 255
  const bg = (b >> 8) & 255
  const bb = b & 255
  const r = Math.round(ar + (br - ar) * t)
  const g = Math.round(ag + (bg - ag) * t)
  const bl = Math.round(ab + (bb - ab) * t)
  return (r << 16) | (g << 8) | bl
}
