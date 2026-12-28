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
 * @param {{ cols?: number, rows?: number }} [opts]
 */
export function buildGlassShards(source, opts = {}) {
  const cols = opts.cols ?? 9
  const rows = opts.rows ?? 11
  const { width: iw, height: ih, imageData, bounds } = source
  const bw = bounds.x1 - bounds.x0
  const bh = bounds.y1 - bounds.y0

  /** 抖动网格点（图归一化坐标） */
  /** @type {{ x: number, y: number }[][]} */
  const grid = []
  for (let j = 0; j <= rows; j++) {
    /** @type {{ x: number, y: number }[]} */
    const row = []
    for (let i = 0; i <= cols; i++) {
      const u = i / cols
      const v = j / rows
      const jx = i === 0 || i === cols ? 0 : (hash(i, j, 1) - 0.5) * 0.55 / cols
      const jy = j === 0 || j === rows ? 0 : (hash(i, j, 2) - 0.5) * 0.55 / rows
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
      const kind = (i + j) % 3

      /** @type {{ x: number, y: number }[]} */
      let poly
      if (kind === 0) {
        // 四边形
        poly = [a, b, c, d]
      } else if (kind === 1) {
        // 两三角之一：上三角
        poly = [a, b, c]
        pushIfOpaque(shards, poly, imageData, iw, ih, i, j, 0)
        poly = [a, c, d]
        pushIfOpaque(shards, poly, imageData, iw, ih, i, j, 1)
        continue
      } else {
        // 菱形倾向：取四边中点
        const ab = mid(a, b)
        const bc = mid(b, c)
        const cd = mid(c, d)
        const da = mid(d, a)
        const ctr = mid(mid(a, c), mid(b, d))
        poly = [ab, bc, cd, da]
        // 中心小块
        const inset = [
          lerpPt(ctr, ab, 0.35),
          lerpPt(ctr, bc, 0.35),
          lerpPt(ctr, cd, 0.35),
          lerpPt(ctr, da, 0.35),
        ]
        pushIfOpaque(shards, poly, imageData, iw, ih, i, j, 0)
        pushIfOpaque(shards, inset, imageData, iw, ih, i, j, 1)
        continue
      }
      pushIfOpaque(shards, poly, imageData, iw, ih, i, j, 0)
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
  return {
    id: `${i}-${j}-${sub}`,
    cx,
    cy,
    verts: local,
    colors,
    seed: hash(i * 17 + sub, j * 13, 9),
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

  const main = rgbToHex(r, g, b)
  const shade = mixRgbHex(main, rgbToHex(dark.r, dark.g, dark.b), 0.45)
  const hi = mixRgbHex(main, rgbToHex(light.r, light.g, light.b), 0.4)
  return { main, shade, hi }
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
 * @param {{ x: number, y: number }} a
 * @param {{ x: number, y: number }} b
 */
function mid(a, b) {
  return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 }
}

/**
 * @param {{ x: number, y: number }} a
 * @param {{ x: number, y: number }} b
 * @param {number} t
 */
function lerpPt(a, b, t) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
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
