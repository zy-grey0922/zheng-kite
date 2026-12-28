import { Container, Graphics } from 'pixi.js'

/**
 * 蓝底场景：白色鸟；近白底（对换后）：偏钴蓝的深蓝鸟
 * form: 软边剪影；多列尾迹
 */
const PALETTE_WHITE = {
  deep: 0xf2f6fa,
  mid: 0xffffff,
  pale: 0xffffff,
}
const PALETTE_BLUE = {
  deep: 0x18469a,
  mid: 0x2860b8,
  pale: 0x3a78c8,
}

/** 尾迹节距（更密、更长一串） */
const SPACING = 16
const LAG_HEAD = 0.34
const LAG_TAIL = 0.16
const CONSTRAINT = 0.4
const STRAIGHTEN = 0.03
const WAVE_A = 3.6
const WAVE_B = 2.2
const FREQ_A = 1.55
const FREQ_B = 1.28
/** 速度拉长：静止≈1，飞快可拉到 max */
const STRETCH_REF_SPEED = 220
const STRETCH_MIN = 1
const STRETCH_MAX = 2.15
const STRETCH_LERP_UP = 6.5
const STRETCH_LERP_DOWN = 2.8

/**
 * @param {import('pixi.js').Application} app
 * @param {{
 *   getKiteBody: () => ({
 *     x: number, y: number, rotation: number,
 *     vx: number, vy: number,
 *     halfW: number, topH: number, bottomH: number,
 *   } | null),
 *   getKiteHits: () => number,
 * }} deps
 */
export function createBirdFlock(app, deps) {
  const root = new Container()
  root.eventMode = 'none'
  app.stage.addChild(root)

  /**
   * @typedef {{
   *   g: Graphics,
   *   x: number, y: number,
   *   index: number,
   *   phase: number,
   *   flap: number,
   *   pose: number,
   *   size: number,
   *   tint: number,
   *   colorT?: number,
   *   wash: number,
   *   washJitter?: number,
   *   depthT?: number,
   *   side: number,
   *   sideBase: number,
   *   along: number,
   *   along0: number,
   *   age: number,
   *   life: number,
   *   heading: number,
   *   scatterVx: number,
   *   scatterVy: number,
   * }} Bird
   */

  /** @type {Bird[]} */
  const birds = []

  /**
   * 中脊飘带点：转向时逐节追赶，不跟风筝轴瞬间对齐
   * @type {{ x: number, y: number, along0: number }[]}
   */
  let spine = []

  let cooldown = 0
  let time = 0
  let trailAxisX = 0
  let trailAxisY = 1
  /** 当前飘带拉伸倍率（随风筝速度平滑变化） */
  let stretch = 1
  /** 0 = 蓝底白鸟；1 = 近白底蓝鸟（可渐变） */
  let swapBlend = 0

  /** 编队演出：接管跟随/消散，鸟飞向指定队形 */
  let choreo = false
  /** @type {{ x: number, y: number, jx: number, jy: number, stray: number, lag: number }[]} */
  let formSlots = []
  let formBreath = 10
  let formFollow = 3.2
  /** 转弯甩出强度 0..1 */
  let formScatter = 0

  /**
   * @param {number} colorT
   * @param {typeof PALETTE_WHITE} pal
   * @param {boolean} whiteBirds
   */
  function tintFromPal(colorT, pal, whiteBirds) {
    if (whiteBirds) {
      return colorT < 0.5
        ? lerpColor(pal.deep, pal.mid, 0.55 + colorT)
        : lerpColor(pal.mid, pal.pale, (colorT - 0.5) * 2)
    }
    return colorT < 0.5
      ? lerpColor(pal.deep, pal.mid, colorT * 2)
      : lerpColor(pal.mid, pal.pale, (colorT - 0.5) * 2)
  }

  /**
   * @param {number} t 0..1 沿队深浅
   * @param {number} [colorT]
   */
  function tintAlong(t, colorT) {
    const ct =
      colorT ??
      Math.min(
        1,
        Math.max(0, 0.2 + t * 0.7 + (Math.random() - 0.5) * 0.25),
      )
    const white = tintFromPal(ct, PALETTE_WHITE, true)
    const blue = tintFromPal(ct, PALETTE_BLUE, false)
    return lerpColor(white, blue, swapBlend)
  }

  function mixedPalette() {
    return {
      deep: lerpColor(PALETTE_WHITE.deep, PALETTE_BLUE.deep, swapBlend),
      mid: lerpColor(PALETTE_WHITE.mid, PALETTE_BLUE.mid, swapBlend),
      pale: lerpColor(PALETTE_WHITE.pale, PALETTE_BLUE.pale, swapBlend),
    }
  }

  /**
   * @param {number} t
   * @param {number} [jitter]
   */
  function washAlong(t, jitter = 0) {
    const w = 0.15 + t * 0.25 + jitter
    const b = 0.35 + t * 0.45 + jitter
    return w + (b - w) * swapBlend
  }

  const HIT_THRESHOLD = 420
  const COOLDOWN_SEC = 2.8
  const FLOCK_MIN = 27
  const FLOCK_MAX = 42
  /** 命中后跟随风筝的时长（秒） */
  const FOLLOW_SEC = 4.2
  const FADE_SEC = 1.35
  const SPEED_MIN = 28
  /** 横向列间距 */
  const COL_GAP = 14

  /**
   * @param {number} a
   * @param {number} b
   * @param {number} t
   */
  function lerpColor(a, b, t) {
    const ar = (a >> 16) & 0xff
    const ag = (a >> 8) & 0xff
    const ab = a & 0xff
    const br = (b >> 16) & 0xff
    const bg = (b >> 8) & 0xff
    const bb = b & 0xff
    const r = (ar + (br - ar) * t) | 0
    const g = (ag + (bg - ag) * t) | 0
    const bl = (ab + (bb - ab) * t) | 0
    return (r << 16) | (g << 8) | bl
  }

  /**
   * @param {{
   *   x: number, y: number, rotation: number,
   *   bottomH: number,
   * }} kite
   */
  function kiteTailTip(kite) {
    const cos = Math.cos(kite.rotation)
    const sin = Math.sin(kite.rotation)
    const axisX = -sin
    const axisY = cos
    return {
      tipX: kite.x + axisX * kite.bottomH,
      tipY: kite.y + axisY * kite.bottomH,
      axisX,
      axisY,
    }
  }

  /**
   * 姿态轮廓：头朝 +X，局部坐标，单位约 size
   * 参考：软剪影、尖翼、叉尾 / 展翅变化
   * @param {number} pose 0..3
   * @param {number} size
   * @param {number} flap 0..1
   * @returns {number[]}
   */
  function birdOutline(pose, size, flap) {
    const s = size
    const f = flap
    // pose 轮换：阔翼滑翔 / 上扬拍打 / 侧俯冲 / 收翼前冲
    if (pose === 0) {
      const up = 0.55 + f * 0.35
      const dn = 0.4 + f * 0.2
      return [
        s * 0.95,
        0,
        s * 0.55,
        -s * 0.12,
        s * 0.05,
        -s * up,
        -s * 0.35,
        -s * (up * 0.55),
        -s * 0.15,
        -s * 0.08,
        -s * 0.55,
        -s * 0.18,
        -s * 0.72,
        0,
        -s * 0.55,
        s * 0.18,
        -s * 0.15,
        s * 0.08,
        -s * 0.35,
        s * (dn * 0.55),
        s * 0.05,
        s * dn,
        s * 0.55,
        s * 0.12,
      ]
    }
    if (pose === 1) {
      const lift = 0.75 + f * 0.45
      return [
        s * 0.88,
        0,
        s * 0.4,
        -s * 0.1,
        -s * 0.05,
        -s * lift,
        -s * 0.45,
        -s * 0.35,
        -s * 0.2,
        -s * 0.05,
        -s * 0.7,
        -s * 0.08,
        -s * 0.85,
        0,
        -s * 0.7,
        s * 0.08,
        -s * 0.2,
        s * 0.05,
        -s * 0.45,
        s * 0.32,
        -s * 0.05,
        s * (lift * 0.85),
        s * 0.4,
        s * 0.1,
      ]
    }
    if (pose === 2) {
      // 侧俯：翼前后错开
      const sweep = 0.5 + f * 0.25
      return [
        s * 0.9,
        s * 0.05,
        s * 0.35,
        -s * 0.2,
        -s * 0.15,
        -s * sweep,
        -s * 0.5,
        -s * 0.25,
        -s * 0.35,
        0,
        -s * 0.75,
        s * 0.05,
        -s * 0.4,
        s * 0.15,
        -s * 0.1,
        s * (sweep * 0.7),
        s * 0.45,
        s * 0.22,
      ]
    }
    // pose 3：收翼前冲，身更细长
    const tuck = 0.28 + f * 0.18
    return [
      s * 1.0,
      0,
      s * 0.5,
      -s * 0.08,
      s * 0.1,
      -s * tuck,
      -s * 0.25,
      -s * 0.12,
      -s * 0.65,
      -s * 0.06,
      -s * 0.9,
      0,
      -s * 0.65,
      s * 0.06,
      -s * 0.25,
      s * 0.12,
      s * 0.1,
      s * tuck,
      s * 0.5,
      s * 0.08,
    ]
  }

  /**
   * 软边水彩剪影：外晕 + 主形 + 略深的心
   * @param {Graphics} g
   * @param {number} size
   * @param {number} flap
   * @param {number} pose
   * @param {number} tint
   * @param {number} alpha
   * @param {number} wash 0..1 越接近 1 越淡、越透
   */
  function drawBird(g, size, flap, pose, tint, alpha, wash) {
    g.clear()
    if (alpha < 0.02) return

    const pal = mixedPalette()
    const outline = birdOutline(pose, size, flap)
    const deepMix = 0.7 + (0.45 - 0.7) * swapBlend
    // 蓝鸟少掺淡色，颜色更纯；白鸟仍可软边
    const paleMix = (0.35 + wash * 0.4) * (1 - swapBlend * 0.55)
    const pale = lerpColor(tint, pal.pale, paleMix)
    const deep = lerpColor(pal.deep, tint, deepMix)

    const haloA =
      (0.22 + wash * 0.1) * (1 - swapBlend) +
      (0.18 + wash * 0.12) * swapBlend
    const bodyA =
      0.88 * (1 - swapBlend) + (0.72 + (1 - wash) * 0.2) * swapBlend
    const coreA =
      0.08 * (1 - swapBlend) + (0.16 + (1 - wash) * 0.14) * swapBlend

    // 外晕（软边）
    const halo = scalePoly(outline, 1.12)
    g.poly(halo, true)
    g.fill({
      color: pale,
      alpha: alpha * haloA,
    })

    // 主形
    g.poly(outline, true)
    g.fill({
      color: tint,
      alpha: alpha * bodyA,
    })

    // 心部略深一点，像水彩积色（白鸟很轻）
    const core = scalePoly(outline, 0.55)
    g.poly(core, true)
    g.fill({
      color: deep,
      alpha: alpha * coreA,
    })
  }

  /**
   * @param {number[]} pts
   * @param {number} s
   */
  function scalePoly(pts, s) {
    const out = new Array(pts.length)
    for (let i = 0; i < pts.length; i++) out[i] = pts[i] * s
    return out
  }

  /**
   * @param {{
   *   x: number, y: number, rotation: number,
   *   vx: number, vy: number,
   *   halfW: number, topH: number, bottomH: number,
   * }} kite
   */
  /**
   * 沿尾距离 → 列数：近 1 列，越远越多（最多 4）
   * @param {number} t 0..1
   */
  function columnsAt(t) {
    if (t < 0.18) return 1
    if (t < 0.4) return 2
    if (t < 0.68) return 3
    return 4
  }

  /**
   * 某一排内各列的侧向偏移（居中对称）
   * @param {number} cols
   * @param {number} colIndex
   */
  function columnSide(cols, colIndex) {
    if (cols <= 1) return 0
    const mid = (cols - 1) * 0.5
    return (colIndex - mid) * COL_GAP
  }

  function spawnFlock(kite) {
    const { tipX, tipY, axisX, axisY } = kiteTailTip(kite)
    trailAxisX = axisX
    trailAxisY = axisY
    const px = -axisY
    const py = axisX

    const budget =
      FLOCK_MIN + ((Math.random() * (FLOCK_MAX - FLOCK_MIN + 1)) | 0)

    // 先按「排」铺：越远列越多，再填满预算
    const rows = 9 + ((Math.random() * 4) | 0)
    /** @type {{ along: number, t: number, cols: number }[]} */
    const stations = []
    let alongAcc = SPACING * 0.45
    for (let r = 0; r < rows; r++) {
      const t = rows <= 1 ? 0 : r / (rows - 1)
      alongAcc += SPACING * (0.75 + Math.random() * 0.45)
      stations.push({ along: alongAcc, t, cols: columnsAt(t) })
    }

    // 按站展开成鸟位；若不够预算就在远端加列，若超了就远端抽稀
    /** @type {{ along: number, t: number, side: number }[]} */
    const slots = []
    for (const st of stations) {
      for (let c = 0; c < st.cols; c++) {
        slots.push({
          along: st.along + (Math.random() - 0.5) * SPACING * 0.25,
          t: st.t,
          side:
            columnSide(st.cols, c) +
            (Math.random() - 0.5) * (4 + st.t * 8),
        })
      }
    }

    while (slots.length < budget) {
      const t = 0.55 + Math.random() * 0.45
      const cols = columnsAt(t)
      const c = (Math.random() * cols) | 0
      slots.push({
        along:
          stations[stations.length - 1].along +
          SPACING * (0.4 + Math.random() * 1.2),
        t,
        side: columnSide(cols, c) + (Math.random() - 0.5) * 10,
      })
    }
    while (slots.length > budget) {
      // 优先丢掉最远端的
      let farthest = 0
      for (let i = 1; i < slots.length; i++) {
        if (slots[i].along > slots[farthest].along) farthest = i
      }
      // 远端还有多只时才删，避免删光
      if (slots.length <= FLOCK_MIN) break
      slots.splice(farthest, 1)
    }

    slots.sort((a, b) => a.along - b.along)

    const sizeNear = 6.2 + Math.random() * 1.6
    const sizeFar = 2.4 + Math.random() * 1.1
    const maxAlong = slots[slots.length - 1]?.along || 1

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]
      const t = Math.min(1, slot.along / maxAlong)
      const g = new Graphics()
      root.addChild(g)

      const size =
        sizeNear + (sizeFar - sizeNear) * t + (Math.random() - 0.5) * 0.9
      const colorT = Math.min(
        1,
        Math.max(0, 0.2 + t * 0.7 + (Math.random() - 0.5) * 0.25),
      )
      const washJitter = Math.random() * 0.15
      const tint = tintAlong(t, colorT)

      const side = slot.side
      const along = slot.along

      /** @type {Bird} */
      const bird = {
        g,
        x: tipX + axisX * along + px * side,
        y: tipY + axisY * along + py * side,
        index: i,
        phase: Math.random() * Math.PI * 2 + i * 0.22,
        flap: Math.random(),
        pose: (Math.random() * 4) | 0,
        size: Math.max(2.1, size),
        tint,
        colorT,
        wash: washAlong(t, washJitter),
        washJitter,
        depthT: t,
        side,
        sideBase: side,
        along,
        along0: along,
        age: 0,
        life: FOLLOW_SEC + FADE_SEC + Math.random() * 0.35,
        heading: Math.atan2(-axisY, -axisX),
        scatterVx: 0,
        scatterVy: 0,
      }
      birds.push(bird)
    }
    stretch = 1
    // 中脊：按 along0 去重建链，初始贴在尾后
    const alongSet = [...new Set(birds.map((b) => b.along0))].sort(
      (a, b) => a - b,
    )
    spine = alongSet.map((along0) => ({
      x: tipX + axisX * along0,
      y: tipY + axisY * along0,
      along0,
    }))
  }

  /**
   * 中脊像飘带逐节追赶尾尖；鸟挂在脊上侧偏——转向时弯过去，不被瞬间甩到新轴上
   * @param {{ tipX: number, tipY: number, axisX: number, axisY: number }} tip
   * @param {number} speed
   * @param {number} dt
   */
  function updateRibbonChain(tip, speed, dt) {
    const { tipX, tipY, axisX, axisY } = tip
    const motion = Math.min(speed / 180, 1)
    const idle = 1 - motion
    const waveScale = 0.7 + idle * 0.55

    // 速度 → 目标拉伸
    const stretchT = Math.min(1, Math.max(0, speed / STRETCH_REF_SPEED))
    const stretchEase = stretchT * stretchT * (3 - 2 * stretchT)
    const stretchTarget =
      STRETCH_MIN + (STRETCH_MAX - STRETCH_MIN) * stretchEase
    const stretchRate =
      stretchTarget > stretch ? STRETCH_LERP_UP : STRETCH_LERP_DOWN
    stretch += (stretchTarget - stretch) * (1 - Math.exp(-stretchRate * dt))

    if (!spine.length) return

    // —— 更新中脊：头贴尾尖，后节拖前节（关键：不按当前 axis 重算绝对位置）——
    const headFollow = 1 - Math.exp(-(10 + motion * 6) * dt)
    spine[0].x += (tipX - spine[0].x) * headFollow
    spine[0].y += (tipY - spine[0].y) * headFollow

    for (let i = 1; i < spine.length; i++) {
      const prev = spine[i - 1]
      const cur = spine[i]
      const t = i / (spine.length - 1)
      // 越往后越软；转向时少拉直
      const lag =
        (LAG_HEAD + (LAG_TAIL - LAG_HEAD) * t) *
        (1 - motion * 0.35) *
        (0.92 - (stretch - 1) * 0.08)
      cur.x += (prev.x - cur.x) * lag
      cur.y += (prev.y - cur.y) * lag

      // 节距：休息距 × 拉伸（远端多拉）
      const rest =
        (cur.along0 - prev.along0) *
        (1 + (stretch - 1) * (0.4 + t * 0.7))
      const dx = cur.x - prev.x
      const dy = cur.y - prev.y
      const dist = Math.hypot(dx, dy) || 1
      const fix = (dist - Math.max(rest, SPACING * 0.5)) / dist
      // 约束偏软，转向时允许短暂挤弯
      const constrict = CONSTRAINT * (0.75 + idle * 0.35)
      cur.x -= dx * fix * constrict
      cur.y -= dy * fix * constrict

      // 极轻朝「上一节延伸方向」理顺，绝不用风筝瞬时轴硬拽
      const extend =
        STRAIGHTEN * (0.12 + idle * 0.55) * (1 - motion * 0.5) * (0.3 + t * 0.4)
      if (i >= 2) {
        const p0 = spine[i - 2]
        const ex = prev.x * 2 - p0.x
        const ey = prev.y * 2 - p0.y
        cur.x += (ex - cur.x) * extend
        cur.y += (ey - cur.y) * extend
      }
    }

    // 尾迹轴：脊上「尖 → 远端」，平滑跟随，不跟风筝旋转瞬间跳
    if (spine.length >= 2) {
      let awayX = spine[1].x - spine[0].x
      let awayY = spine[1].y - spine[0].y
      const sl = Math.hypot(awayX, awayY)
      if (sl > 1e-3) {
        awayX /= sl
        awayY /= sl
        trailAxisX = trailAxisX * 0.86 + awayX * 0.11 + axisX * 0.03
        trailAxisY = trailAxisY * 0.86 + awayY * 0.11 + axisY * 0.03
        const tl = Math.hypot(trailAxisX, trailAxisY) || 1
        trailAxisX /= tl
        trailAxisY /= tl
      }
    } else {
      trailAxisX = axisX
      trailAxisY = axisY
    }

    const maxAlong0 = spine[spine.length - 1].along0 || 1

    // —— 鸟挂到最近脊点：侧偏相对「当地切线」（已进入消散的不再拽回挂点）——
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i]
      if (b.age > FOLLOW_SEC) continue

      const t0 = Math.min(1, b.along0 / maxAlong0)
      const localStretch = 1 + (stretch - 1) * (0.35 + t0 * 0.75)
      b.along = b.along0 * localStretch
      const t = t0

      // 找脊点
      let si = 0
      for (let s = 0; s < spine.length; s++) {
        if (spine[s].along0 <= b.along0) si = s
      }
      const sp = spine[si]
      const spPrev = spine[Math.max(0, si - 1)]
      let tx = sp.x - spPrev.x
      let ty = sp.y - spPrev.y
      const tLen = Math.hypot(tx, ty)
      if (tLen > 1e-3) {
        tx /= tLen
        ty /= tLen
      } else {
        tx = trailAxisX
        ty = trailAxisY
      }
      const px = -ty
      const py = tx

      b.side =
        b.sideBase * (0.85 + stretch * 0.15) +
        Math.sin(time * 1.15 + b.phase) * (5 + t * 12) +
        Math.sin(time * 0.7 + b.phase * 1.3) * (2 + t * 7)

      const attachX = sp.x + px * b.side
      const attachY = sp.y + py * b.side

      // 鸟自己再拖一点：追挂点，而不是瞬移
      const birdLag =
        (0.22 + t * 0.2) * (1 - motion * 0.15) * (1.05 - (stretch - 1) * 0.08)
      const follow = 1 - Math.exp(-birdLag * 14 * dt)
      b.x += (attachX - b.x) * follow
      b.y += (attachY - b.y) * follow

      const wave =
        (Math.sin(time * FREQ_A + i * 0.42 + b.phase) * WAVE_A +
          Math.sin(time * FREQ_B + i * 0.28 + b.phase * 0.85) * WAVE_B) *
        waveScale *
        (0.35 + t * 1.0) *
        (1.05 - motion * 0.25)
      b.x += px * wave
      b.y += py * wave

      // 记下近几帧位移，消散时继承滑行速度
      if (b._px != null) {
        b._vx = (b.x - b._px) / Math.max(dt, 1e-4)
        b._vy = (b.y - b._py) / Math.max(dt, 1e-4)
      }
      b._px = b.x
      b._py = b.y
    }
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} [heading]
   */
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} [heading]
   * @param {{ sizeMul?: number }} [opts]
   */
  function spawnExtraAt(x, y, heading = 0, opts = {}) {
    const g = new Graphics()
    root.addChild(g)
    const depthT = Math.random()
    const colorT = Math.min(
      1,
      Math.max(0, 0.25 + depthT * 0.55 + (Math.random() - 0.5) * 0.2),
    )
    const washJitter = Math.random() * 0.15
    const sizeMul = opts.sizeMul ?? 1.35
    /** @type {Bird} */
    const bird = {
      g,
      x: x + (Math.random() - 0.5) * 28,
      y: y + (Math.random() - 0.5) * 28,
      index: birds.length,
      phase: Math.random() * Math.PI * 2,
      flap: Math.random(),
      pose: (Math.random() * 4) | 0,
      size: Math.max(3.2, (4.4 + Math.random() * 3.6) * sizeMul),
      tint: tintAlong(depthT, colorT),
      colorT,
      wash: washAlong(depthT, washJitter),
      washJitter,
      depthT,
      side: 0,
      sideBase: 0,
      along: 0,
      along0: 0,
      age: 0.25,
      life: 1e9,
      heading,
      scatterVx: 0,
      scatterVy: 0,
    }
    birds.push(bird)
    return bird
  }

  /**
   * @param {{ x: number, y: number }[]} pts
   */
  function assignFormation(pts) {
    formSlots = pts.map((p, i) => {
      const prev = formSlots[i]
      const seed = Math.sin(i * 19.17 + 2.3) * 43758.5453
      const r = seed - Math.floor(seed)
      return {
        x: p.x,
        y: p.y,
        jx: prev?.jx ?? (r - 0.5) * 12,
        jy: prev?.jy ?? ((Math.sin(i * 7.1) * 0.5 + 0.5) - 0.5) * 12,
        // 少数鸟转弯时略甩，多数贴队
        stray: prev?.stray ?? (r > 0.9 ? 1 : r > 0.82 ? 0.35 : 0),
        lag: prev?.lag ?? 0.7 + r * 0.45,
      }
    })
  }

  /** 立刻贴槽，避免对侧入画时整群从同侧滑过来 */
  function snapBirdsToSlots() {
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i]
      const slot = formSlots[i % Math.max(1, formSlots.length)]
      if (!slot) continue
      b.x = slot.x + slot.jx
      b.y = slot.y + slot.jy
      b._px = b.x
      b._py = b.y
      b._vx = 0
      b._vy = 0
    }
  }

  function tickChoreo(dt) {
    let cx = 0
    let cy = 0
    const n = formSlots.length || 1
    for (const s of formSlots) {
      cx += s.x
      cy += s.y
    }
    cx /= n
    cy /= n
    const breath =
      Math.sin(time * 1.35) * formBreath +
      Math.sin(time * 2.15 + 0.7) * formBreath * 0.45

    for (let i = 0; i < birds.length; i++) {
      const b = birds[i]
      const slot = formSlots[i % Math.max(1, formSlots.length)]
      if (slot) {
        let dx = slot.x - cx
        let dy = slot.y - cy
        const dist = Math.hypot(dx, dy) || 1
        const nx = dx / dist
        const ny = dy / dist
        // 转弯：stray 鸟额外甩出；非 stray 也略松一点
        const fling =
          formScatter * (10 + slot.stray * 36) * (0.2 + slot.stray)
        const tx =
          slot.x + nx * (breath + fling) + slot.jx * (1 + formScatter * 0.35)
        const ty =
          slot.y + ny * (breath + fling) + slot.jy * (1 + formScatter * 0.35)
        const follow = 1 - Math.exp(-formFollow * slot.lag * dt)
        b.x += (tx - b.x) * follow
        b.y += (ty - b.y) * follow

        const wantX = tx - b.x
        const wantY = ty - b.y
        const wLen = Math.hypot(wantX, wantY)
        if (wLen > 0.6) {
          const want = Math.atan2(wantY, wantX)
          let d = want - b.heading
          while (d > Math.PI) d -= Math.PI * 2
          while (d < -Math.PI) d += Math.PI * 2
          b.heading += d * Math.min(1, (5.5 + formScatter * 3) * dt)
        }
      }

      if (b._px != null) {
        b._vx = (b.x - b._px) / Math.max(dt, 1e-4)
        b._vy = (b.y - b._py) / Math.max(dt, 1e-4)
      }
      b._px = b.x
      b._py = b.y

      b.flap = 0.5 + 0.5 * Math.sin(time * (7.2 + b.phase * 0.3) + b.phase)
      if (Math.random() < 0.01) {
        b.pose = (b.pose + 1 + ((Math.random() * 2) | 0)) % 4
      }

      b.g.position.set(b.x, b.y)
      b.g.rotation = b.heading
      drawBird(b.g, b.size, b.flap, b.pose, b.tint, 0.92, b.wash)
    }
  }

  const onTick = () => {
    const dt = Math.min(app.ticker.deltaMS / 1000, 0.05)
    time += dt
    if (cooldown > 0) cooldown = Math.max(0, cooldown - dt)

    const kite = deps.getKiteBody()
    const hits = deps.getKiteHits()

    if (import.meta.env.DEV) {
      window.__birdFlock = {
        count: birds.length,
        cooldown,
        hits,
        threshold: HIT_THRESHOLD,
        stretch,
        choreo,
      }
    }

    if (choreo) {
      tickChoreo(dt)
      return
    }

    if (
      kite &&
      cooldown <= 0 &&
      birds.length === 0 &&
      hits >= HIT_THRESHOLD
    ) {
      const spd = Math.hypot(kite.vx, kite.vy)
      if (spd > SPEED_MIN) {
        spawnFlock(kite)
        cooldown = COOLDOWN_SEC
      }
    }

    if (!birds.length) {
      spine = []
      stretch = 1
      return
    }

    const kiteSpd = kite ? Math.hypot(kite.vx, kite.vy) : 0
    const following = birds.some((b) => b.age <= FOLLOW_SEC)

    if (kite && following) {
      updateRibbonChain(kiteTailTip(kite), kiteSpd, dt)
    }

    for (let i = birds.length - 1; i >= 0; i--) {
      const b = birds[i]
      b.age += dt
      const dying = b.age > FOLLOW_SEC

      if (dying) {
        // 第一次进入消散：继承跟随动量 + 沿尾迹方向缓缓散开（不要原地淡出）
        if (b.scatterVx === 0 && b.scatterVy === 0) {
          const side = i % 2 === 0 ? 1 : -1
          const inheritX = b._vx ?? 0
          const inheritY = b._vy ?? 0
          const coast = 0.55 + Math.random() * 0.25
          b.scatterVx =
            inheritX * coast +
            trailAxisX * (22 + Math.random() * 36) +
            -trailAxisY * side * (8 + Math.random() * 18)
          b.scatterVy =
            inheritY * coast +
            trailAxisY * (22 + Math.random() * 36) +
            trailAxisX * side * (8 + Math.random() * 18)
          // 保底一点速度，避免完全停住
          const spd0 = Math.hypot(b.scatterVx, b.scatterVy)
          if (spd0 < 28) {
            const s = 28 / Math.max(spd0, 1e-3)
            b.scatterVx *= s
            b.scatterVy *= s
          }
        }
        b.x += b.scatterVx * dt
        b.y += b.scatterVy * dt
        // 轻减速：边飞边淡，不要很快刹停
        b.scatterVx *= 1 - 0.35 * dt
        b.scatterVy *= 1 - 0.35 * dt
      }

      let wantX
      let wantY
      if (!dying && kite) {
        // 沿中脊朝尾尖追，转向时朝向跟着弯，不瞬间掉头
        wantX = -trailAxisX * 0.65 + (kite.x - b.x) * 0.35
        wantY = -trailAxisY * 0.65 + (kite.y - b.y) * 0.35
      } else {
        wantX = -b.scatterVx || -trailAxisX
        wantY = -b.scatterVy || -trailAxisY
      }
      const wLen = Math.hypot(wantX, wantY)
      if (wLen > 1e-3) {
        const want = Math.atan2(wantY, wantX)
        let d = want - b.heading
        while (d > Math.PI) d -= Math.PI * 2
        while (d < -Math.PI) d += Math.PI * 2
        b.heading += d * Math.min(1, 9 * dt)
      }

      // 拍翅相位；偶尔换姿态，接近参考里的多种展翅
      b.flap = 0.5 + 0.5 * Math.sin(time * (7.5 + b.phase * 0.3) + b.phase)
      if (Math.random() < 0.008) {
        b.pose = (b.pose + 1 + ((Math.random() * 2) | 0)) % 4
      }

      let alpha = 0.9
      if (b.age < 0.22) alpha *= b.age / 0.22
      if (dying) {
        const fadeT = Math.min(1, (b.age - FOLLOW_SEC) / FADE_SEC)
        alpha *= 1 - fadeT * fadeT
      }

      b.g.position.set(b.x, b.y)
      b.g.rotation = b.heading
      drawBird(b.g, b.size, b.flap, b.pose, b.tint, alpha, b.wash)

      if (b.age >= b.life || alpha < 0.02) {
        b.g.destroy()
        birds.splice(i, 1)
      }
    }
  }

  app.ticker.add(onTick)

  /**
   * @param {number} t 0..1 对换渐变
   */
  function applySwapBlend(t) {
    swapBlend = Math.max(0, Math.min(1, t))
    for (const b of birds) {
      const depth = b.depthT ?? 0
      b.tint = tintAlong(depth, b.colorT)
      b.wash = washAlong(depth, b.washJitter ?? 0)
    }
  }

  return {
    root,
    /**
     * @param {boolean} swapped 对换后为近白底；未对换为蓝底
     */
    setSwapped(swapped) {
      applySwapBlend(swapped ? 1 : 0)
    },
    /**
     * @param {number} t 0 = 蓝底白鸟，1 = 近白底蓝鸟
     */
    setSwapBlend(t) {
      applySwapBlend(t)
    },
    /**
     * 进入编队：冻结消散，补足数量，后续用 setFormation 驱动
     * @param {{ count?: number, breath?: number, follow?: number }} [opts]
     */
    startChoreography(opts = {}) {
      const want = opts.count ?? 52
      const sizeMul = opts.sizeMul ?? 1.35
      choreo = true
      formBreath = opts.breath ?? 10
      formFollow = opts.follow ?? 3.2
      spine = []

      for (const b of birds) {
        b.age = 0.3
        b.life = 1e9
        b.scatterVx = 0
        b.scatterVy = 0
        b.size = Math.max(b.size * 1.25, 3.4)
      }

      const kite = deps.getKiteBody()
      const cx = kite?.x ?? app.screen.width * 0.5
      const cy = kite?.y ?? app.screen.height * 0.4
      const heading = kite ? kite.rotation - Math.PI / 2 : 0
      while (birds.length < want) {
        spawnExtraAt(cx, cy, heading, { sizeMul })
      }
      if (!formSlots.length) {
        assignFormation(birds.map((b) => ({ x: b.x, y: b.y })))
      }
    },
    /**
     * 编队中逐步补鸟（队形变大主要靠数量）
     * @param {number} count
     * @param {{ sizeMul?: number }} [opts]
     */
    ensureCount(count, opts = {}) {
      if (!choreo) return
      const want = Math.max(0, count | 0)
      const kite = deps.getKiteBody()
      const cx = kite?.x ?? app.screen.width * 0.5
      const cy = kite?.y ?? app.screen.height * 0.4
      const heading = kite ? kite.rotation - Math.PI / 2 : 0
      while (birds.length < want) {
        spawnExtraAt(cx, cy, heading, { sizeMul: opts.sizeMul ?? 1.35 })
      }
    },
    getCount() {
      return birds.length
    },
    /**
     * @param {{ x: number, y: number }[]} pts
     * @param {{ breath?: number, follow?: number, scatter?: number }} [opts]
     */
    setFormation(pts, opts = {}) {
      if (!pts.length) return
      if (opts.breath != null) formBreath = opts.breath
      if (opts.follow != null) formFollow = opts.follow
      if (opts.scatter != null) formScatter = Math.max(0, Math.min(1, opts.scatter))
      // 一一对应；点不够就循环（抖动由 slot 稳定噪声承担）
      if (pts.length >= birds.length) {
        const step = pts.length / Math.max(1, birds.length)
        const picked = []
        for (let i = 0; i < birds.length; i++) {
          picked.push(pts[Math.min(pts.length - 1, (i * step) | 0)])
        }
        assignFormation(picked)
      } else {
        const expanded = []
        for (let i = 0; i < birds.length; i++) {
          expanded.push(pts[i % pts.length])
        }
        assignFormation(expanded)
      }
      if (opts.snap) snapBirdsToSlots()
    },
    /** 编队鸟立刻贴到当前槽位（对侧入画时用） */
    snapFormation() {
      snapBirdsToSlots()
    },
    endChoreography() {
      choreo = false
      formSlots = []
    },
    destroy() {
      app.ticker.remove(onTick)
      for (const b of birds) b.g.destroy()
      birds.length = 0
      spine = []
      root.destroy({ children: true })
    },
  }
}
