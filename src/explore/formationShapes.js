/**
 * 队形采样：可读的风筝菱形面 / 眼睛杏仁轮廓
 * @typedef {{ x: number, y: number }} Pt
 */

/**
 * @param {number} i
 * @param {number} salt
 */
function hash01(i, salt) {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453
  return x - Math.floor(x)
}

/**
 * @param {Pt[]} verts
 * @param {number} count
 * @param {number} [cornerBias=0] 0 均匀；越大越往角端集中
 * @returns {Pt[]}
 */
function samplePolygonEdges(verts, count, cornerBias = 0) {
  if (verts.length < 2 || count <= 0) return []
  /** @type {number[]} */
  const lens = []
  let total = 0
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i]
    const b = verts[(i + 1) % verts.length]
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    lens.push(len)
    total += len
  }
  const bias = Math.max(0, cornerBias)
  /** @type {Pt[]} */
  const out = []
  for (let i = 0; i < count; i++) {
    let d = ((i + 0.5) / count) * total
    let ei = 0
    while (ei < lens.length - 1 && d > lens[ei]) {
      d -= lens[ei]
      ei++
    }
    const a = verts[ei]
    const b = verts[(ei + 1) % verts.length]
    let t = d / Math.max(1e-6, lens[ei])
    if (bias > 0) {
      // 把边上的点往两端（角）推
      const p = 1 + bias
      t = t < 0.5 ? Math.pow(t * 2, p) / 2 : 1 - Math.pow((1 - t) * 2, p) / 2
    }
    out.push({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    })
  }
  return out
}

/**
 * 风筝菱形：轮廓清晰 + 面内填充；轻微毛边，仍能看出风筝形
 * @param {{
 *   x: number, y: number, rotation: number,
 *   halfW: number, topH: number, bottomH: number,
 * }} body
 * @param {number} [scale=1]
 * @param {number} [count=64]
 * @param {{ loose?: number, spill?: number, sharp?: number }} [opts]
 * @returns {Pt[]}
 */
export function sampleKiteFormation(body, scale = 1, count = 64, opts = {}) {
  const loose = opts.loose ?? 0.35
  const spill = opts.spill ?? 0
  const sharp = Math.max(0, Math.min(1, opts.sharp ?? 0))
  const cos = Math.cos(body.rotation)
  const sin = Math.sin(body.rotation)
  // sharp：腰更窄、上下角更尖
  const hw = Math.max(8, body.halfW * scale * (1 - sharp * 0.16))
  const th = Math.max(8, body.topH * scale * (1 + sharp * 0.1))
  const bh = Math.max(8, body.bottomH * scale * (1 + sharp * 0.08))
  const height = th + bh

  /** @param {number} lx @param {number} ly */
  function toWorld(lx, ly) {
    return {
      x: body.x + lx * cos - ly * sin,
      y: body.y + lx * sin + ly * cos,
    }
  }

  /** @param {number} y */
  function halfAt(y) {
    if (y <= 0) return hw * Math.max(0, 1 + y / th)
    return hw * Math.max(0, 1 - y / bh)
  }

  const verts = [
    toWorld(0, -th),
    toWorld(hw, 0),
    toWorld(0, bh),
    toWorld(-hw, 0),
  ]

  // 四角钉点，让尖角更稳、更可读
  /** @type {Pt[]} */
  const tips = []
  const tipEach = Math.max(1, Math.round(1 + sharp * 2))
  for (let v = 0; v < verts.length; v++) {
    for (let k = 0; k < tipEach; k++) tips.push({ ...verts[v] })
  }

  // 轮廓占比随 sharp 提高；边上采样往角端集中
  const edgeN = Math.max(14, Math.round(count * (0.38 + sharp * 0.14)))
  const edges = samplePolygonEdges(verts, edgeN, sharp * 1.4).map((p, i) => {
    if (spill <= 0 || hash01(i, 30) > 0.1 - sharp * 0.06) return p
    const dx = p.x - body.x
    const dy = p.y - body.y
    const d = Math.hypot(dx, dy) || 1
    const kick = spill * (5 + hash01(i, 31) * 12) * (1 - sharp * 0.55)
    return { x: p.x + (dx / d) * kick, y: p.y + (dy / d) * kick }
  })

  /** @type {Pt[]} */
  const rim = tips.concat(edges).slice(0, Math.min(count, tips.length + edges.length))

  /** @type {Pt[]} */
  const fill = []
  const fillN = Math.max(0, count - rim.length)
  const aspect = height / (2 * hw)
  const rows = Math.max(3, Math.round(Math.sqrt(fillN * aspect)))
  const jitter = loose * (1 - sharp * 0.55)

  for (let r = 0; r < rows; r++) {
    const v = (r + 0.5) / rows
    const y = -th + v * height
    const maxX = halfAt(y) * (0.88 + sharp * 0.04)
    if (maxX < 2) continue
    const cols = Math.max(
      1,
      Math.round((fillN / rows) * (0.55 + maxX / hw)),
    )
    for (let c = 0; c < cols; c++) {
      const u = (c + 0.5) / cols
      let x = (u - 0.5) * 2 * maxX
      const idx = fill.length
      x += (hash01(idx, 10) - 0.5) * hw * 0.055 * jitter
      const yJ = (hash01(idx, 11) - 0.5) * height * 0.03 * jitter
      fill.push(toWorld(x, y + yJ))
      if (fill.length >= fillN) break
    }
    if (fill.length >= fillN) break
  }
  while (fill.length < fillN) {
    const i = fill.length
    const v = hash01(i, 12)
    const y = -th + (0.12 + v * 0.76) * height
    const maxX = halfAt(y) * 0.82
    const x = (hash01(i, 13) - 0.5) * 2 * maxX
    fill.push(toWorld(x, y))
  }

  return rim.concat(fill).slice(0, count)
}

/**
 * 眼睛队形：外圈椭圆眼皮 + 中间竖长椭圆眼球（可左右偏移）
 * @param {number} cx
 * @param {number} cy
 * @param {number} [rx] 眼皮椭圆半宽
 * @param {number} [ry] 眼皮椭圆半高
 * @param {number} [count=56]
 * @param {{
 *   irisOffsetX?: number,
 *   irisRx?: number,
 *   irisRy?: number,
 *   irisR?: number,
 *   time?: number,
 *   irisJitter?: number,
 *   blink?: number,
 * }} [opts]
 * @returns {Pt[]}
 */
export function sampleEyeFormation(
  cx,
  cy,
  rx = 210,
  ry = 78,
  count = 56,
  opts = {},
) {
  const irisOffsetX = opts.irisOffsetX ?? 0
  const irisRx =
    opts.irisRx ?? opts.irisR ?? Math.min(rx, ry) * 0.38
  const irisRy = opts.irisRy ?? irisRx * 1.55
  const time = opts.time ?? 0
  const jitter = opts.irisJitter ?? 0
  const blink = Math.max(0, Math.min(1, opts.blink ?? 0))
  const ix = cx + irisOffsetX
  const iy = cy

  const lidN = Math.max(18, Math.round(count * 0.5))
  const irisN = Math.max(12, count - lidN)

  /** @type {Pt[]} */
  const pts = []

  // 眼皮：纯椭圆，保持形状
  for (let i = 0; i < lidN; i++) {
    const a = (i / lidN) * Math.PI * 2
    const ring = i % 2 === 0 ? 1 : 0.97
    pts.push({
      x: cx + Math.cos(a) * rx * ring,
      y: cy + Math.sin(a) * ry * ring,
    })
  }

  // 眼球：竖长椭圆；每只鸟独立相位抖动（方向不一致）
  for (let i = 0; i < irisN; i++) {
    const a = (i / irisN) * Math.PI * 2
    const onRim = i % 3 !== 0
    const s = onRim ? 0.95 : 0.35 + (i % 5) * 0.1
    const ph = i * 1.7 + hash01(i, 40) * 6.2
    const freq = 2.4 + hash01(i, 41) * 3.2
    const jAmp = jitter * (1 - blink)
    const jx =
      jAmp *
      (Math.sin(time * freq + ph) * 0.65 +
        Math.sin(time * (freq * 1.7) + ph * 1.3) * 0.35)
    const jy =
      jAmp *
      (Math.cos(time * (freq * 0.9) + ph * 0.8) * 0.7 +
        Math.sin(time * (freq * 2.1) + ph * 2.1) * 0.3)
    pts.push({
      x: ix + Math.cos(a) * irisRx * s + jx,
      y: iy + Math.sin(a) * irisRy * s + jy,
    })
  }

  // 眨眼：纵向压成一条线（眼皮形状不改，只压扁）
  if (blink > 0) {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]
      pts[i] = {
        x: cx + (p.x - cx) * (1 - blink * 0.06),
        y: cy + (p.y - cy) * (1 - blink),
      }
    }
  }

  return pts
}
