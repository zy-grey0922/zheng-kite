/**
 * 方案一飞入（开场风筝本体）：
 * - 不换皮：保留开场透视 / Z 转向 / 侧倾
 * - 两条大弧为主（起→对角远点→出画），转折少
 * - 整体偏慢；大小可起伏
 * - 出画后从斜下侧弧线入场到屏幕中央
 */

/**
 * @typedef {{ x: number, y: number }} Pt
 * @typedef {{
 *   points: Pt[],
 *   segEnds: number[],
 *   totalLen: number,
 *   turnProfile: Float64Array,
 * }} FlightPath
 */

/**
 * @param {Pt} start
 * @param {{ width: number, height: number }} screen
 * @param {Pt} tipDir
 * @returns {FlightPath}
 */
/**
 * 方案二：两大弧后，末段横飞撞向目标（女孩）
 * @param {Pt} start
 * @param {{ width: number, height: number }} screen
 * @param {Pt} tipDir
 * @param {Pt} target
 * @returns {FlightPath}
 */
export function generateFlightPathToTarget(start, screen, tipDir, target) {
  const w = screen.width
  const h = screen.height
  const dLen = Math.hypot(tipDir.x, tipDir.y) || 1
  const ty = tipDir.y / dLen

  // 少弯、大抛物、圆滑：画内一条宽抛物 → 缓出画下移 → 横飞撞入
  const goRight = start.x < w * 0.55
  const dir = goRight ? 1 : -1
  const girlY = target.y

  /**
   * 用均匀采样画一条浅抛物（比少量控制点+Catmull更圆滑）
   * y = y0 + s*u + arch*4*u*(1-u)  （中间鼓起）
   * @param {Pt} a
   * @param {Pt} b
   * @param {number} arch 中点相对弦的垂直鼓起（屏幕向下为正需取负向上）
   * @param {number} samples
   * @returns {Pt[]}
   */
  function parabolaSpan(a, b, arch, samples) {
    /** @type {Pt[]} */
    const pts = []
    for (let i = 0; i <= samples; i++) {
      const u = i / samples
      // smootherstep：两端斜率更贴弦，中段更圆
      const e = u * u * u * (u * (u * 6 - 15) + 10)
      const x = a.x + (b.x - a.x) * e
      const y = a.y + (b.y - a.y) * e - arch * 4 * u * (1 - u)
      pts.push({ x, y })
    }
    return pts
  }

  const lead = {
    x: start.x + dir * w * 0.06,
    y: start.y + Math.max(-0.08, Math.min(0.08, ty)) * h * 0.02,
  }

  // 弯①：切入上中部（浅抛物）
  const join = {
    x: goRight ? w * 0.78 : w * 0.22,
    y: h * (0.24 + Math.random() * 0.05),
  }
  const arc1 = parabolaSpan(lead, join, h * 0.08, 10)

  // 完整绕一圈（大椭圆，横向 >4/5），再出画——不出太早
  const cx = w * 0.5
  const cy = h * 0.27
  const rx = w * 0.44
  const ry = h * 0.13
  /** @type {Pt[]} */
  const loop = []
  const loopN = 16
  // 从 join 附近的角度起步，顺 dir 走满 2π
  const a0 = Math.atan2(join.y - cy, join.x - cx)
  for (let i = 0; i <= loopN; i++) {
    const u = i / loopN
    const e = u * u * (3 - 2 * u) // 首尾稍慢，更圆滑
    const a = a0 + dir * Math.PI * 2 * e
    let x = cx + Math.cos(a) * rx
    x = Math.max(w * 0.05, Math.min(w * 0.95, x))
    loop.push({
      x,
      y: cy + Math.sin(a) * ry,
    })
  }
  const loopEnd = loop[loop.length - 1]

  // 弯②：绕完后浅抛物出画并落到女孩高度（末段冲刺在运行时按女孩左右决定）
  const exit = {
    x: goRight ? w * 1.14 : -w * 0.14,
    y: loopEnd.y + h * 0.03,
  }
  const arc2 = parabolaSpan(loopEnd, exit, h * 0.04, 8)

  const offMid = {
    x: exit.x + dir * w * 0.06,
    y: (exit.y + girlY) * 0.5,
  }
  const offDrop = {
    x: exit.x + dir * w * 0.12,
    y: girlY,
  }

  /** @type {Pt[]} */
  const keys = [
    start,
    lead,
    ...arc1.slice(1),
    ...loop.slice(1),
    ...arc2.slice(1),
    offMid,
    offDrop,
  ]

  // 再采密一次，整体更圆滑
  const dense = densifyCatmullRom(keys, 12)
  // 极轻上下波，不破坏抛物外形
  const waveAmp = h * 0.006
  for (let i = 2; i < dense.length - 3; i++) {
    const t = i / (dense.length - 1)
    if (t > 0.9) continue
    dense[i] = {
      x: dense[i].x,
      y: dense[i].y + Math.sin(t * Math.PI * 3.5) * waveAmp,
    }
  }
  dense[dense.length - 1] = { x: offDrop.x, y: girlY }
  return buildPathMeta(dense)
}

export function generateFlightPath(start, screen, tipDir) {
  const w = screen.width
  const h = screen.height

  const dLen = Math.hypot(tipDir.x, tipDir.y) || 1
  const tx = tipDir.x / dLen
  const ty = tipDir.y / dLen

  // 弧 1 落点：尽量落在屏幕另一侧（吃满画幅）
  const preferRight = tx >= 0
  const mid = {
    x: preferRight ? w * (0.78 + Math.random() * 0.14) : w * (0.08 + Math.random() * 0.14),
    y: start.y < h * 0.45
      ? h * (0.62 + Math.random() * 0.22)
      : h * (0.12 + Math.random() * 0.22),
  }

  // 弧 2 出画：从 mid 继续甩出，方向与弧 1 侧向相反，形成「S」感但不碎
  const side1 = preferRight ? 1 : -1
  const exit = {
    x: preferRight ? w * 1.22 : -w * 0.22,
    y: mid.y < h * 0.5
      ? h * (0.75 + Math.random() * 0.2)
      : h * (0.05 + Math.random() * 0.2),
  }

  /** @param {Pt} a @param {Pt} b @param {number} bowSign @param {number} bowAmt */
  function arcBow(a, b, bowSign, bowAmt) {
    const mx = (a.x + b.x) * 0.5
    const my = (a.y + b.y) * 0.5
    let px = -(b.y - a.y)
    let py = b.x - a.x
    const pl = Math.hypot(px, py) || 1
    const span = Math.hypot(b.x - a.x, b.y - a.y)
    return {
      x: mx + (px / pl) * span * bowAmt * bowSign,
      y: my + (py / pl) * span * bowAmt * bowSign,
    }
  }

  // 起点略沿 tip 前伸，避免第一段切线与当前朝向拧巴
  const lead = {
    x: start.x + tx * Math.min(w, h) * 0.12,
    y: start.y + ty * Math.min(w, h) * 0.12,
  }

  const bow1 = arcBow(lead, mid, side1, 0.42 + Math.random() * 0.18)
  const bow2 = arcBow(mid, exit, -side1, 0.38 + Math.random() * 0.16)

  /** @type {Pt[]} */
  const keys = [start, lead, bow1, mid, bow2, exit]
  const dense = densifyCatmullRom(keys, 18)
  return buildPathMeta(dense)
}

/**
 * @param {Pt[]} keys
 * @param {number} samplesPerSeg
 * @returns {Pt[]}
 */
function densifyCatmullRom(keys, samplesPerSeg) {
  if (keys.length < 2) return keys.slice()
  // 端点外延，方便端点切线
  const pts = [keys[0], ...keys, keys[keys.length - 1]]
  /** @type {Pt[]} */
  const out = []
  for (let i = 1; i < pts.length - 2; i++) {
    const p0 = pts[i - 1]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[i + 2]
    const n = i === pts.length - 3 ? samplesPerSeg : samplesPerSeg
    for (let s = 0; s < n; s++) {
      const t = s / n
      out.push(catmullRom(p0, p1, p2, p3, t))
    }
  }
  out.push(pts[pts.length - 2])
  return out
}

/**
 * Centripetal-ish Catmull-Rom（标准均匀版，弧度够用）
 * @param {Pt} p0
 * @param {Pt} p1
 * @param {Pt} p2
 * @param {Pt} p3
 * @param {number} t
 */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t
  const t3 = t2 * t
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  }
}

/**
 * 顶点转向强度（0 平直，1 急弯），只保留明显弯折，缓弧不计入
 * @param {Pt[]} points
 * @param {number[]} segEnds
 * @returns {Float64Array} 沿弧长均匀采样的转弯接近度
 */
function buildTurnProfile(points, segEnds) {
  const samples = 96
  const profile = new Float64Array(samples)
  const n = points.length
  if (n < 3) return profile

  // 用跨几段的方向差测弯，避免 Catmull 平滑后单点夹角偏小
  const span = Math.max(2, Math.min(8, Math.floor(n * 0.018)))
  /** @type {{ u: number, s: number }[]} */
  const peaks = []
  for (let i = span; i < n - span; i++) {
    const ax = points[i].x - points[i - span].x
    const ay = points[i].y - points[i - span].y
    const bx = points[i + span].x - points[i].x
    const by = points[i + span].y - points[i].y
    const la = Math.hypot(ax, ay) || 1
    const lb = Math.hypot(bx, by) || 1
    const cross = (ax * by - ay * bx) / (la * lb)
    const dot = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)))
    const ang = Math.abs(Math.atan2(cross, dot))
    // 缓弧（大椭圆）忽略；只对明显转弯建峰
    const thr = 0.22
    if (ang < thr) continue
    const s = Math.min(1, (ang - thr) / (1.2 - thr))
    const u = segEnds[i - 1] ?? 0
    peaks.push({ u, s })
  }

  // 合并邻近峰，避免同弯重复叠加
  peaks.sort((a, b) => a.u - b.u)
  /** @type {{ u: number, s: number }[]} */
  const merged = []
  for (const p of peaks) {
    const last = merged[merged.length - 1]
    if (last && Math.abs(p.u - last.u) < 0.035) {
      last.s = Math.max(last.s, p.s)
      last.u = (last.u + p.u) * 0.5
    } else {
      merged.push({ u: p.u, s: p.s })
    }
  }

  for (const peak of merged) {
    const radius = 0.045 + peak.s * 0.055
    for (let s = 0; s < samples; s++) {
      const u = s / (samples - 1)
      const d = Math.abs(u - peak.u)
      const w = Math.exp(-(d * d) / (2 * radius * radius))
      profile[s] = Math.max(profile[s], peak.s * w)
    }
  }
  return profile
}

/**
 * @param {Float64Array} profile
 * @param {number} u
 */
function sampleTurnProfile(profile, u) {
  const n = profile.length
  if (n < 2) return 0
  const x = Math.max(0, Math.min(1, u)) * (n - 1)
  const i = Math.floor(x)
  const f = x - i
  const a = profile[i]
  const b = profile[Math.min(n - 1, i + 1)]
  return a + (b - a) * f
}

/**
 * 仅减速：转弯处最低约 0.42，远离转弯为 1（不改其它段速度）
 * @param {number} turn
 */
function turnSlowMul(turn) {
  const t = Math.max(0, Math.min(1, turn))
  return 1 - t * 0.58
}

/**
 * @param {Pt[]} points
 * @returns {FlightPath}
 */
function buildPathMeta(points) {
  /** @type {Pt[]} */
  const cleaned = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const p = points[i]
    const q = cleaned[cleaned.length - 1]
    if (Math.hypot(p.x - q.x, p.y - q.y) > 6) cleaned.push(p)
  }
  if (cleaned.length < 2) cleaned.push(points[points.length - 1])

  /** @type {number[]} */
  const segLens = []
  let total = 0
  for (let i = 0; i < cleaned.length - 1; i++) {
    const len = Math.max(
      1,
      Math.hypot(cleaned[i + 1].x - cleaned[i].x, cleaned[i + 1].y - cleaned[i].y),
    )
    segLens.push(len)
    total += len
  }
  /** @type {number[]} */
  const segEnds = []
  let acc = 0
  for (let i = 0; i < segLens.length; i++) {
    acc += segLens[i]
    segEnds.push(acc / total)
  }
  const turnProfile = buildTurnProfile(cleaned, segEnds)
  return { points: cleaned, segEnds, totalLen: total, turnProfile }
}

/**
 * @param {number} t
 */
function segEase(t) {
  return t * t * t * (t * (t * 6 - 15) + 10)
}

/**
 * 弧长参数 u → 位置
 * @param {FlightPath} path
 * @param {number} u
 */
export function samplePath(path, u) {
  const uu = Math.max(0, Math.min(1, u))
  const { points, segEnds } = path
  let seg = 0
  while (seg < segEnds.length - 1 && uu > segEnds[seg]) seg++
  const u0 = seg === 0 ? 0 : segEnds[seg - 1]
  const u1 = segEnds[seg]
  const local = (uu - u0) / Math.max(1e-6, u1 - u0)
  const a = points[seg]
  const b = points[seg + 1]
  return {
    x: a.x + (b.x - a.x) * local,
    y: a.y + (b.y - a.y) * local,
    segIndex: seg,
    segT: local,
  }
}

/**
 * @param {number} u
 */
function pathSpeedMul(u) {
  // 整体偏稳，中段略快，起伏别太猛
  const a = 0.5 + 0.5 * Math.sin(u * Math.PI * 2)
  return 0.72 + 0.45 * a // 约 0.72～1.17
}

/**
 * 撞女孩路径：绕圈段稍加速；出画下落段提速（末段相向冲刺在 rush 阶段）
 * @param {number} u
 */
function pathSpeedMulDirect(u) {
  // 绕圈大约落在 0.12～0.75（切入后～出画前）
  let loop = 0
  if (u > 0.12 && u < 0.75) {
    const t = (u - 0.12) / 0.63
    loop = Math.sin(t * Math.PI)
  }
  const base = 0.85 + 0.32 * (0.5 + 0.5 * Math.sin(u * Math.PI * 2))
  let mul = base + loop * 0.65

  // 出画下落稍加速
  if (u >= 0.78) {
    const t = Math.min(1, (u - 0.78) / 0.22)
    mul *= 1.2 + t * 0.9
  }
  return mul
}

/**
 * 大小起伏（方案一）
 * @param {number} u
 * @param {number} base
 */
function scaleAtPath(u, base) {
  const wave =
    0.55 * Math.sin(u * Math.PI * 2.4) +
    0.35 * Math.sin(u * Math.PI * 5.1 + 0.7) +
    0.25 * Math.sin(u * Math.PI * 8.3 + 1.4)
  const mul = 1.15 + wave * 0.7
  return base * Math.max(0.55, Math.min(1.85, mul))
}

/**
 * 缓慢单调变大（方案二）：无突变、无来回缩
 * @param {number} progress 0..1 全程进度
 * @param {number} base
 * @param {number} peak
 */
function scaleGrow(progress, base, peak) {
  const t = Math.max(0, Math.min(1, progress))
  const e = t * t * (3 - 2 * t)
  return base + (peak - base) * e
}

/**
 * @param {number} openingRotation
 */
export function openingTipDir(openingRotation) {
  return {
    x: -Math.sin(openingRotation),
    y: Math.cos(openingRotation),
  }
}

/**
 * @param {Pt} exit
 * @param {{ width: number, height: number }} screen
 */
function reentryStart(exit, screen) {
  const w = screen.width
  const h = screen.height
  const fromRight = exit.x > w * 0.5
  return {
    x: fromRight ? w * 1.12 : -w * 0.12,
    y: h * (0.78 + Math.random() * 0.14),
  }
}

/**
 * @param {Pt} p0
 * @param {Pt} p1
 * @param {Pt} p2
 * @param {number} t
 */
function quad(p0, p1, p2, t) {
  const u = 1 - t
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  }
}

/**
 * @param {import('pixi.js').Application} app
 * @param {{
 *   root: { x: number, y: number, scale: { set: Function, x: number }, alpha: number },
 *   bodyState: { x: number, y: number, rotation: number },
 *   setPointerInputEnabled: (on: boolean) => void,
 *   setPointer: (x: number, y: number) => void,
 *   snapTo?: (x: number, y: number) => void,
 * }} kite
 * @param {{
 *   screen: { width: number, height: number },
 *   end: { x: number, y: number },
 *   scaleStyle?: 'wave' | 'grow',
 *   scalePeak?: number,
 *   finishMode?: 'reentry' | 'direct',
 *   pathFactory?: (
 *     start: Pt,
 *     screen: { width: number, height: number },
 *     tip: Pt,
 *   ) => FlightPath,
 *   getEnd?: () => Pt,
 *   onProgress?: (info: {
 *     phase: 'path' | 'gap' | 'edgeChase' | 'reentry' | 'rush' | 'settle',
 *     u: number,
 *     phaseT: number,
 *     overall: number,
 *     edgeX?: number,
 *     exitSide?: number,
 *   }) => void,
 * }} opts
 * @returns {Promise<{ x: number, y: number, scale: number }>}
 */
export function runOpeningKitePathFlight(app, kite, opts) {
  const screen = opts.screen
  const end = { x: opts.end.x, y: opts.end.y }
  const getEnd = opts.getEnd
  const onProgress = opts.onProgress
  const scaleStyle = opts.scaleStyle ?? 'wave'
  const finishMode = opts.finishMode ?? 'reentry'
  const start = { x: kite.bodyState.x, y: kite.bodyState.y }
  const tip = openingTipDir(kite.bodyState.rotation)
  const path = opts.pathFactory
    ? opts.pathFactory(start, screen, tip)
    : generateFlightPath(start, screen, tip)
  const exitPt = path.points[path.points.length - 1]
  /** -1 从左边出画；+1 从右边出画 */
  const exitSide = exitPt.x < screen.width * 0.5 ? -1 : 1
  const edgeX =
    exitSide < 0 ? screen.width * 0.07 : screen.width * 0.93

  const baseScale = kite.root.scale.x || 1
  const mouse = { u: 0, x: start.x, y: start.y }

  kite.setPointerInputEnabled(false)
  kite.setPointer(start.x, start.y)

  let phase =
    /** @type {'path' | 'gap' | 'edgeChase' | 'reentry' | 'rush' | 'settle'} */ (
      'path'
    )
  let gapT = 0
  let edgeT = 0
  let reentryT = 0
  let rushT = 0
  let rushReady = false
  let settleT = 0
  let targetScale = baseScale
  let overall = 0

  const pathDur =
    finishMode === 'direct'
      ? Math.max(2.2, Math.min(3.2, 2.0 + path.totalLen / 1700))
      : Math.max(2.0, Math.min(3.0, 1.8 + path.totalLen / 1300))
  const baseDu = 1 / pathDur
  const gapDur = 0.16
  const edgeChaseDur = 1.45
  const reDur = 1.35 + Math.random() * 0.25
  const settleDur = finishMode === 'direct' ? 0.08 : 0.9
  const settleScale =
    scaleStyle === 'grow'
      ? baseScale * (opts.scalePeak ?? 1.55)
      : baseScale * (1.15 + Math.random() * 0.25)

  /**
   * @param {'path' | 'gap' | 'edgeChase' | 'reentry' | 'rush' | 'settle'} ph
   * @param {number} phaseT
   */
  function syncScale(ph, phaseT) {
    if (scaleStyle === 'grow') {
      if (finishMode === 'direct') {
        if (ph === 'path') overall = phaseT * 0.7
        else if (ph === 'edgeChase') overall = 0.7 + phaseT * 0.08
        else if (ph === 'rush') overall = 0.78 + phaseT * 0.18
        else overall = 0.96 + phaseT * 0.04
      } else if (ph === 'path') overall = phaseT * 0.55
      else if (ph === 'gap') overall = 0.55 + phaseT * 0.05
      else if (ph === 'reentry') overall = 0.6 + phaseT * 0.3
      else overall = 0.9 + phaseT * 0.1
      targetScale = scaleGrow(overall, baseScale, settleScale)
      return
    }
    if (ph === 'path') targetScale = scaleAtPath(phaseT, baseScale)
    else if (ph === 'reentry') {
      const free = scaleAtPath(0.55 + phaseT * 0.45, baseScale)
      targetScale = free + (settleScale - free) * phaseT
    }
  }

  /** 停在出画外侧（瞬移，避免还在画内） */
  function parkOffExit() {
    const live = getEnd?.() ?? end
    mouse.x = exitSide < 0 ? -screen.width * 0.28 : screen.width * 1.28
    mouse.y = live.y
    if (kite.snapTo) kite.snapTo(mouse.x, mouse.y)
    else kite.setPointer(mouse.x, mouse.y)
  }

  /**
   * 出画侧的对侧入画：左出 → 右入左飞；右出 → 左入右飞
   * 必须 snap，否则插值会从同侧滑回，看起来像「哪边出哪边进」
   */
  function beginRush() {
    const live = getEnd?.() ?? end
    end.x = live.x
    end.y = live.y
    // 对侧入画
    mouse.x = exitSide < 0 ? screen.width * 1.18 : -screen.width * 0.18
    mouse.y = live.y
    if (kite.snapTo) kite.snapTo(mouse.x, mouse.y)
    else kite.setPointer(mouse.x, mouse.y)
    rushT = 0
    rushReady = true
    phase = 'rush'
  }

  const reStart = reentryStart(exitPt, screen)
  const reCtrl = {
    x:
      (reStart.x + end.x) * 0.5 +
      (reStart.x < 0 ? screen.width * 0.18 : -screen.width * 0.18),
    y: Math.min(reStart.y, end.y) - screen.height * (0.28 + Math.random() * 0.12),
  }

  return new Promise((resolve) => {
    const onTick = () => {
      const dt = Math.min(app.ticker.deltaMS / 1000, 0.05)
      let phaseT = 0

      if (phase === 'path') {
        const baseMul =
          finishMode === 'direct'
            ? pathSpeedMulDirect(mouse.u)
            : pathSpeedMul(mouse.u)
        const nearTurn = sampleTurnProfile(path.turnProfile, mouse.u)
        const mul = baseMul * turnSlowMul(nearTurn)
        mouse.u = Math.min(1, mouse.u + baseDu * mul * dt)
        const p = samplePath(path, mouse.u)
        mouse.x = p.x
        mouse.y = p.y
        phaseT = mouse.u
        syncScale('path', phaseT)
        if (mouse.u >= 1) {
          if (finishMode === 'direct') {
            // 先让女孩追到出画那一侧的远边，再对侧入画相撞
            phase = 'edgeChase'
            edgeT = 0
            parkOffExit()
            phaseT = 0
          } else {
            phase = 'gap'
            gapT = 0
          }
        }
      } else if (phase === 'edgeChase') {
        edgeT += dt
        // 风筝停在出画外，女孩追 edgeX
        parkOffExit()
        const live = getEnd?.() ?? end
        phaseT = Math.min(1, edgeT / edgeChaseDur)
        syncScale('edgeChase', phaseT)
        const reached = Math.abs(live.x - edgeX) < 42
        if (reached || edgeT >= edgeChaseDur) {
          beginRush()
          phaseT = 0
        }
      } else if (phase === 'rush') {
        // 相向冲撞：女孩向风筝跑，风筝已在对侧，向女孩飞
        const live = getEnd?.() ?? end
        end.x = live.x
        end.y = live.y
        if (!rushReady) beginRush()
        rushT += dt
        const dx = end.x - mouse.x
        const dist = Math.abs(dx)
        // 越近越快，保证对冲感
        const speed = Math.max(screen.width * 1.6, dist * 4.2)
        const step = Math.sign(dx || 1) * Math.min(dist, speed * dt)
        mouse.x += step
        mouse.y += (end.y - mouse.y) * Math.min(1, dt * 10)
        phaseT = Math.min(1, rushT / 1.05)
        syncScale('rush', phaseT)
        if (dist < 26 || rushT >= 1.35) {
          mouse.x = end.x
          mouse.y = end.y
          phase = 'settle'
          settleT = 0
        }
      } else if (phase === 'gap') {
        gapT += dt
        mouse.x = exitPt.x
        mouse.y = exitPt.y
        phaseT = Math.min(1, gapT / gapDur)
        syncScale('gap', phaseT)
        if (gapT >= gapDur) {
          phase = 'reentry'
          reentryT = 0
          mouse.x = reStart.x
          mouse.y = reStart.y
        }
      } else if (phase === 'reentry') {
        reentryT = Math.min(1, reentryT + dt / reDur)
        const e = segEase(reentryT)
        const p = quad(reStart, reCtrl, end, e)
        mouse.x = p.x
        mouse.y = p.y
        phaseT = reentryT
        syncScale('reentry', phaseT)
        if (reentryT >= 1) {
          phase = 'settle'
          settleT = 0
          mouse.x = end.x
          mouse.y = end.y
        }
      } else {
        mouse.x = end.x
        mouse.y = end.y
        settleT += dt
        phaseT = Math.min(1, settleT / settleDur)
        if (scaleStyle === 'grow') syncScale('settle', phaseT)
        else targetScale += (settleScale - targetScale) * (1 - Math.exp(-5 * dt))
        if (settleT > settleDur) {
          app.ticker.remove(onTick)
          kite.setPointer(end.x, end.y)
          onProgress?.({ phase: 'settle', u: 1, phaseT: 1, overall: 1 })
          resolve({
            x: kite.root.x,
            y: kite.root.y,
            scale: kite.root.scale.x,
          })
          return
        }
      }

      kite.setPointer(mouse.x, mouse.y)

      const lerpK = scaleStyle === 'grow' ? 3.2 : 5.5
      const sc =
        kite.root.scale.x +
        (targetScale - kite.root.scale.x) * (1 - Math.exp(-lerpK * dt))
      kite.root.scale.set(sc)

      onProgress?.({
        phase,
        u: mouse.u,
        phaseT,
        overall,
        edgeX: phase === 'edgeChase' ? edgeX : undefined,
        exitSide,
      })
    }

    app.ticker.add(onTick)
  })
}
