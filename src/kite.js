import { Container, Graphics, Sprite } from 'pixi.js'
import { PALETTE_ORDER, PALETTES } from './palettes.js'
import { createCrayonTexture } from './paperTexture.js'

/** 平视时竹骨常不明显；需要看结构时再打开 */
const SHOW_SPARS = false

/** 飘带开关：默认关；按 R 切换 */
let showRibbons = false

/** 风筝线（尾尖 → 女孩）：默认关；按 L 切换 */
let showString = false

/** 配色：coldWhite | lightBlue；按 1 / 2 切换 */
let paletteIndex = 0

const STRING_COLOR = 0xffffff
const STRING_WIDTH = 1
const STRING_ALPHA = 0.72
/** 垂度：相对弦长比例 */
const STRING_SAG = 0.12

/**
 * 菱形局部坐标：原点在十字交点。
 * 竖脊更长、横骨更短 → 偏竖向、更不扁。
 */
const HALF_W = 34
const TOP_H = 56
const BOTTOM_H = 108

/** 跟随：越大越贴鼠标；用指数衰减，跟帧率无关 */
const FOLLOW_SPEED = 7.5
/**
 * Z 轴（纸面转向）：向上 = 0°
 * 仅允许：60°～110°、250°～300°
 * 60–110：相对鼠标方向 -5°；变小延迟更小、变大延迟更大
 * 250–300：相对鼠标方向 +5°；变大延迟更小、变小延迟更大
 * 跨波段：先转到 90°/270°（长度不变），只在这两处做长轴挤压换向
 */
const Z_BANDS = [
  [(60 * Math.PI) / 180, (110 * Math.PI) / 180],
  [(-110 * Math.PI) / 180, (-60 * Math.PI) / 180], // 250°～300°
]
/** 各波段「平」：90° / 270°，挤压只发生在这里 */
const Z_FLAT = [Math.PI / 2, -Math.PI / 2]
const Z_BIAS = (5 * Math.PI) / 180
const Z_MOVE_EPS = 0.08
const Z_TURN_SPEED = 4.2
/** 同波段不对称延迟：快侧 / 慢侧倍率 */
const Z_TURN_FAST = 1.35
const Z_TURN_SLOW = 0.62
const Z_RESIST_AT_EDGE = 3.2
/** 对齐到 90°/270°：左右换向不拖延，直接靠拢 */
const Z_ALIGN_SPEED = 28
/** 在 90°/270° 上透视翻转速度（0→1 一轮） */
const Z_FLIP_SPEED = 5.2
/**
 * 左右换向时：Z 向长度不能变大，只允许少量变小。
 * 1 = 原长；0.9 = 最多缩到 90%
 */
const Z_FLIP_MIN_LONG = 0.9
const Z_ALIGN_EPS = (2.5 * Math.PI) / 180
const IDLE_SWAY = 0.012
const IDLE_SWAY_SPEED = 1.6
/** 侧倾（假 Y）追随速度，与 Z 分开 */
const BANK_TURN_SPEED = 5.5
/** 横移时额外侧倾 */
const BANK_AMOUNT = 0.05
const BANK_MAX = 0.55
/** 静止侧视要够明显 */
const REST_BANK = 0.62
/** 帆面左右近大远小 */
const SAIL_PERSPECTIVE = 0.88
/** 左右翼前后错位（像素） */
const SAIL_DEPTH_SHIFT = 28

/** 飘带暂不做透视，等宽片状 */
const RIBBON_HALF_WIDTH = 4
const RIBBON_SPACING = 10
/** 偏软拖曳；移动时少拉直，多留弯曲 */
const RIBBON_LAG = 0.32
const RIBBON_LAG_TAIL = 0.2
const RIBBON_CONSTRAINT = 0.55
const RIBBON_STRAIGHTEN = 0.1
/** 双频微波动：幅度更小，频率差非常小 */
const RIBBON_WAVE_A = 1.15
const RIBBON_WAVE_B = 0.7
const RIBBON_FREQ_A = 1.72
const RIBBON_FREQ_B = 1.58
const RIBBON_LENGTHS = [16, 22]

/**
 * @param {import('pixi.js').Application} app
 * @param {{
 *   getStringEnd?: () => ({ x: number, y: number } | null),
 * }} [deps]
 */
export function createKite(app, deps = {}) {
  const root = new Container()
  const body = new Container()
  const sail = new Container()
  const softHalo = new Graphics()
  const paperSprite = new Sprite()
  const shade = new Graphics()
  const outline = new Graphics()
  const spars = new Graphics()
  const mask = new Graphics()
  const ribbonsGfx = new Graphics()
  const stringGfx = new Graphics()
  stringGfx.eventMode = 'none'

  paperSprite.anchor.set(0.5)
  paperSprite.width = HALF_W * 2 + 8
  paperSprite.height = TOP_H + BOTTOM_H + 8
  // 十字交点约在纹理垂直方向偏上
  paperSprite.y = (BOTTOM_H - TOP_H) / 2

  // 明暗在下、蜡笔纹理在上；蓝边在蒙版外，轻轻贴轮廓
  sail.addChild(softHalo, shade, paperSprite, mask)
  body.addChild(sail, outline, spars)
  root.addChild(body)
  // 线在风筝之下、飘带同级：先画线再画筝身
  app.stage.addChild(stringGfx, root, ribbonsGfx)
  paperSprite.mask = mask
  // 纹理略透明，透出下层明暗
  paperSprite.alpha = 0.82

  /** @type {import('pixi.js').Texture | null} */
  let paperTexture = null
  /**
   * 随机蓝边参数（换色时重抽，重绘时只跟 verts 走，避免每帧闪）
   * @type {{ edge: number, t0: number, t1: number, out: number, width: number, alpha: number, alt: boolean }[]}
   */
  let blueEdgeMarks = []

  const pointer = { x: app.screen.width * 0.5, y: app.screen.height * 0.35 }
  /** false 时忽略真鼠标，改由 setPointer 驱动（路径飞入） */
  let pointerInputEnabled = true
  root.position.set(pointer.x, pointer.y)
  // 默认尖朝右（90°），落在允许波段内
  body.rotation = Math.PI / 2

  /** @type {{ x: number, y: number }[][]} */
  const ribbons = RIBBON_LENGTHS.map((count, index) => {
    const side = index === 0 ? -8 : 8
    return Array.from({ length: count }, (_, i) => ({
      x: root.x + side,
      y: root.y + BOTTOM_H + i * RIBBON_SPACING,
    }))
  })

  const velocity = { x: 0, y: 0 }
  /** 粒子打散用的本体状态（每帧同步） */
  const bodyState = {
    x: root.x,
    y: root.y,
    rotation: body.rotation,
    vx: 0,
    vy: 0,
    halfW: HALF_W,
    topH: TOP_H,
    bottomH: BOTTOM_H,
  }
  let smoothSpeed = 0
  let smoothBank = REST_BANK
  let time = 0
  /**
   * 跨波段：align = 先转到 90°/270°（不挤压）
   * flip = 只在平角上挤压换向
   */
  let flipPhase = /** @type {'idle' | 'align' | 'flip'} */ ('idle')
  let flipProgress = 0
  let flipSwapped = false
  let flipFromFlat = Math.PI / 2
  let flipToFlat = -Math.PI / 2
  let flipFinalTarget = Math.PI / 2

  function applyPalette() {
    const palette = PALETTES[PALETTE_ORDER[paletteIndex]]

    if (paperTexture) {
      paperTexture.destroy(true)
      paperTexture = null
    }

    paperTexture = createCrayonTexture(palette.grain)
    paperSprite.texture = paperTexture
    blueEdgeMarks = rollBlueEdgeMarks()
    redrawSail(smoothBank)
  }

  function redrawSail(bank) {
    const palette = PALETTES[PALETTE_ORDER[paletteIndex]]
    const verts = perspectiveVerts(bank)

    drawSoftHalo(softHalo, palette, verts, bank)
    drawShade(shade, palette, verts, bank)
    drawMask(mask, verts)
    drawBlueEdges(outline, palette, verts, blueEdgeMarks)

    if (SHOW_SPARS) drawSpars(spars, palette, verts, bank)
    else spars.clear()
  }

  applyPalette()

  app.stage.eventMode = 'static'
  app.stage.cursor = 'none'
  app.stage.hitArea = app.screen
  app.stage.on('pointermove', (event) => {
    if (!pointerInputEnabled) return
    pointer.x = event.global.x
    pointer.y = event.global.y
  })

  const onTick = () => {
    const dt = Math.min(app.ticker.deltaMS / 1000, 0.05)
    time += dt

    const prevX = root.x
    const prevY = root.y
    const follow = 1 - Math.exp(-FOLLOW_SPEED * dt)

    root.x += (pointer.x - root.x) * follow
    root.y += (pointer.y - root.y) * follow

    velocity.x = root.x - prevX
    velocity.y = root.y - prevY

    const speed = Math.hypot(velocity.x, velocity.y)
    smoothSpeed += (speed - smoothSpeed) * (1 - Math.exp(-10 * dt))

    // —— Z：同波段延迟追随；跨波段用透视长宽翻转，不经过中间角度 ——
    const idleMix = 1 - Math.min(smoothSpeed / 0.45, 1)
    const idleZ = Math.sin(time * IDLE_SWAY_SPEED) * IDLE_SWAY * idleMix

    let mouseZ = body.rotation
    if (smoothSpeed > Z_MOVE_EPS) {
      mouseZ = Math.atan2(velocity.x, -velocity.y)
    }
    // 先看鼠标方向更靠近哪一侧波段，再套用 ±5°，最后钳回合法范围
    const probeBand = zBandIndex(nearestAllowedZ(mouseZ))
    const biasedZ =
      mouseZ + idleZ + (probeBand === 0 ? -Z_BIAS : Z_BIAS)
    const zTarget = nearestAllowedZ(biasedZ)
    const currentBand = zBandIndex(body.rotation)
    const targetBand = zBandIndex(zTarget)

    if (flipPhase === 'idle' && targetBand !== currentBand && currentBand >= 0 && targetBand >= 0) {
      // 左右换向不延迟：立刻落到 90°/270°，马上开始挤压
      flipFromFlat = Z_FLAT[currentBand]
      flipToFlat = Z_FLAT[targetBand]
      flipFinalTarget = zTarget
      body.rotation = flipFromFlat
      flipPhase = 'flip'
      flipProgress = 0
      flipSwapped = false
    }

    if (flipPhase === 'flip') {
      // 锁定在平角上快速挤压换向（均匀进度，不加两端减速）
      if (targetBand === zBandIndex(flipToFlat)) {
        flipFinalTarget = zTarget
      }
      flipProgress = Math.min(1, flipProgress + Z_FLIP_SPEED * dt)

      const squashGate = Math.pow(Math.sin(Math.PI * clamp(flipProgress, 0, 1)), 2)
      if (!flipSwapped && squashGate >= 0.9) {
        body.rotation = flipToFlat
        flipSwapped = true
      } else if (!flipSwapped) {
        body.rotation = flipFromFlat
      } else {
        body.rotation = flipToFlat
      }

      if (flipProgress >= 1) {
        body.rotation = flipToFlat
        flipPhase = 'idle'
        flipProgress = 0
        flipSwapped = false
      }
    } else {
      const bandEdge = zBandEdgeFactor(body.rotation)
      const delta = angleDiff(zTarget, body.rotation)
      const increasing = delta > 0
      let asym = 1
      if (currentBand === 0) {
        asym = increasing ? Z_TURN_SLOW : Z_TURN_FAST
      } else if (currentBand === 1) {
        asym = increasing ? Z_TURN_FAST : Z_TURN_SLOW
      }
      const pushingOut =
        Math.sign(delta) !== 0 &&
        bandEdge > 0.35 &&
        Math.abs(delta) > 0.01
          ? 1 + bandEdge * 1.1
          : 1
      const zResist = 1 + bandEdge * bandEdge * (Z_RESIST_AT_EDGE - 1)
      const zTurn =
        1 - Math.exp((-Z_TURN_SPEED * asym * dt) / (zResist * pushingOut))
      body.rotation = lerpAngle(body.rotation, zTarget, zTurn)
      body.rotation = nearestAllowedZ(body.rotation)
    }

    // —— 侧倾（假 Y）：向左 = 向右的左右镜像 ——
    let perspectiveSign = currentBand === 1 ? -1 : 1
    if (flipPhase === 'flip') {
      const fromSign = zBandIndex(flipFromFlat) === 1 ? -1 : 1
      const toSign = zBandIndex(flipToFlat) === 1 ? -1 : 1
      perspectiveSign = lerp(fromSign, toSign, smootherstep(clamp(flipProgress, 0, 1)))
    }
    const restMag = Math.abs(REST_BANK)
    const motionMag = clamp(velocity.x * BANK_AMOUNT * 60, -BANK_MAX, BANK_MAX)
    const targetBank = clamp(
      perspectiveSign * restMag + perspectiveSign * motionMag,
      -BANK_MAX,
      BANK_MAX,
    )
    const bankTurn = 1 - Math.exp(-BANK_TURN_SPEED * dt)
    smoothBank = lerp(smoothBank, targetBank, bankTurn)

    // 只有在 90°/270° 的 flip 阶段才动长轴：只允许少量变小，绝不大于 1
    const squash =
      flipPhase === 'flip'
        ? Math.pow(Math.sin(Math.PI * clamp(flipProgress, 0, 1)), 2)
        : 0
    const flipLong = Math.min(1, 1 - squash * (1 - Z_FLIP_MIN_LONG))
    const bankScaleX = 1 - Math.abs(smoothBank) * 0.2

    sail.skew.y = lerp(sail.skew.y, smoothBank * 1.35, bankTurn)
    // 换向时不加宽，避免整体「变大」
    sail.scale.x = bankScaleX
    sail.scale.y = flipLong
    redrawSail(smoothBank)

    const palette = PALETTES[PALETTE_ORDER[paletteIndex]]
    const tipAttach =
      flipPhase === 'flip'
        ? ribbonTipDuringFlip(
            root.x,
            root.y,
            flipFromFlat,
            flipToFlat,
            flipProgress,
            flipLong,
          )
        : ribbonTipFromAngle(root.x, root.y, body.rotation, 1)

    if (showRibbons) {
      ribbonsGfx.visible = true
      updateRibbons(ribbons, tipAttach, time, smoothSpeed)
      drawRibbons(ribbonsGfx, ribbons, palette, smoothBank)
    } else {
      ribbonsGfx.visible = false
      ribbonsGfx.clear()
    }

    drawKiteString(stringGfx, tipAttach, deps.getStringEnd?.() ?? null, showString)

    bodyState.x = root.x
    bodyState.y = root.y
    bodyState.rotation = body.rotation
    bodyState.vx = velocity.x / Math.max(dt, 1e-4)
    bodyState.vy = velocity.y / Math.max(dt, 1e-4)
    bodyState.halfW = HALF_W * Math.max(0.55, bankScaleX)
    bodyState.topH = TOP_H * flipLong
    bodyState.bottomH = BOTTOM_H * flipLong
  }

  const onKeyDown = (event) => {
    if (event.key === 'r' || event.key === 'R') {
      showRibbons = !showRibbons
    }
    if (event.key === 'l' || event.key === 'L') {
      showString = !showString
    }
    // C 留给背景 ↔ 粒子对换；风筝配色用 1 / 2
    if (event.key === '1') {
      paletteIndex = 0
      applyPalette()
    }
    if (event.key === '2') {
      paletteIndex = 1
      applyPalette()
    }
  }

  window.addEventListener('keydown', onKeyDown)
  app.ticker.add(onTick)

  return {
    root,
    /** 粒子打散读取的本体状态（每帧更新） */
    bodyState,
    setRibbonsVisible(visible) {
      showRibbons = visible
    },
    setStringVisible(visible) {
      showString = visible
    },
    /**
     * @param {boolean} on
     */
    setPointerInputEnabled(on) {
      pointerInputEnabled = !!on
    },
    /**
     * 虚拟鼠标目标（路径飞入时用）
     * @param {number} x
     * @param {number} y
     */
    setPointer(x, y) {
      pointer.x = x
      pointer.y = y
    },
    /**
     * 立刻落到目标（出画后再从对侧入画，避免插值横穿/同侧滑回）
     * @param {number} x
     * @param {number} y
     */
    snapTo(x, y) {
      pointer.x = x
      pointer.y = y
      root.x = x
      root.y = y
      velocity.x = 0
      velocity.y = 0
      bodyState.x = x
      bodyState.y = y
      bodyState.vx = 0
      bodyState.vy = 0
    },
    getPointer() {
      return { x: pointer.x, y: pointer.y }
    },
    setPalette(id) {
      const index = PALETTE_ORDER.indexOf(id)
      if (index >= 0) {
        paletteIndex = index
        applyPalette()
      }
    },
    destroy() {
      app.ticker.remove(onTick)
      app.stage.off('pointermove')
      window.removeEventListener('keydown', onKeyDown)
      if (paperTexture) {
        paperTexture.destroy(true)
        paperTexture = null
      }
      stringGfx.destroy()
      ribbonsGfx.destroy()
      root.destroy({ children: true })
    },
  }
}

/**
 * 尾尖 → 地面端（女孩手）的细白线，略下垂
 * @param {Graphics} g
 * @param {{ tipX: number, tipY: number }} tip
 * @param {{ x: number, y: number } | null} end
 * @param {boolean} visible
 */
function drawKiteString(g, tip, end, visible) {
  g.clear()
  if (!visible || !end) {
    g.visible = false
    return
  }
  g.visible = true

  const x0 = tip.tipX
  const y0 = tip.tipY
  const x1 = end.x
  const y1 = end.y
  const dx = x1 - x0
  const dy = y1 - y0
  const len = Math.hypot(dx, dy) || 1
  // 中点向「下」垂一点（世界 +y）
  const midX = (x0 + x1) * 0.5
  const midY = (y0 + y1) * 0.5 + len * STRING_SAG

  g.moveTo(x0, y0)
  g.quadraticCurveTo(midX, midY, x1, y1)
  g.stroke({
    width: STRING_WIDTH,
    color: STRING_COLOR,
    alpha: STRING_ALPHA,
    cap: 'round',
    join: 'round',
  })
}

/**
 * 侧视暗示：近侧翼略大、远侧翼略收，并做一点点前后错位。
 * verts: [topX, topY, rightX, rightY, bottomX, bottomY, leftX, leftY]
 * @param {number} bank
 */
function perspectiveVerts(bank) {
  const b = clamp(bank, -1, 1)
  const leftW = HALF_W * (1 - b * SAIL_PERSPECTIVE)
  const rightW = HALF_W * (1 + b * SAIL_PERSPECTIVE)
  const leftY = b * SAIL_DEPTH_SHIFT
  const rightY = -b * SAIL_DEPTH_SHIFT
  const topY = -TOP_H * (1 - Math.abs(b) * 0.04)
  const bottomY = BOTTOM_H * (1 - Math.abs(b) * 0.03)

  return [0, topY, rightW, rightY, 0, bottomY, -leftW, leftY]
}

/**
 * @param {Graphics} g
 * @param {number[]} verts
 */
function drawMask(g, verts) {
  g.clear()
  g.poly(verts, true)
  g.fill({ color: 0xffffff })
}

/**
 * @param {Graphics} g
 * @param {(typeof PALETTES)[string]} palette
 * @param {number[]} verts
 * @param {number} bank
 */
function drawSoftHalo(g, palette, verts, bank) {
  g.clear()
  const pad = 2 + Math.abs(bank) * 1.2
  const halo = [
    verts[0],
    verts[1] - pad,
    verts[2] + pad,
    verts[3],
    verts[4],
    verts[5] + pad,
    verts[6] - pad,
    verts[7],
  ]
  g.poly(halo, true)
  // 只用帆面亮色，绝不走深色 edge
  g.fill({ color: palette.sailLight, alpha: 0.28 })
}

/**
 * @param {Graphics} g
 * @param {(typeof PALETTES)[string]} palette
 * @param {number[]} verts
 * @param {number} bank
 */
function drawShade(g, palette, verts, bank) {
  g.clear()
  const [tx, ty, rx, ry, bx, by, lx, ly] = verts
  const nearIsRight = bank >= 0

  // 轻面明暗，避免抢过干净的纸感
  g.poly([tx, ty, rx, ry, lx, ly], true)
  g.fill({ color: palette.sailLight, alpha: 0.1 })
  g.poly([tx, ty, rx, ry, bx, by], true)
  g.fill({
    color: nearIsRight ? palette.sailLight : palette.sailShade,
    alpha: nearIsRight ? 0.06 : 0.1,
  })
  g.poly([rx, ry, bx, by, lx, ly], true)
  g.fill({ color: palette.sailShade, alpha: 0.07 })
  g.poly([tx, ty, lx, ly, bx, by], true)
  g.fill({
    color: nearIsRight ? palette.sailShade : palette.sailLight,
    alpha: nearIsRight ? 0.09 : 0.05,
  })
}

/**
 * 抽一批不规则蓝边短线（四边稀疏分布）
 */
function rollBlueEdgeMarks() {
  /** @type {{ edge: number, t0: number, t1: number, out: number, width: number, alpha: number, alt: boolean }[]} */
  const marks = []
  const count = 9 + ((Math.random() * 7) | 0)
  for (let i = 0; i < count; i++) {
    const edge = (Math.random() * 4) | 0
    const t0 = Math.random() * 0.78
    const span = 0.1 + Math.random() * 0.28
    marks.push({
      edge,
      t0,
      t1: Math.min(1, t0 + span),
      out: 0.2 + Math.random() * 1.8,
      width: 1.2 + Math.random() * 2.1,
      alpha: 0.16 + Math.random() * 0.28,
      alt: Math.random() > 0.45,
    })
  }
  return marks
}

/**
 * 沿菱形边画随机浅蓝短线（蜡笔边缘感）
 * @param {Graphics} g
 * @param {(typeof PALETTES)[string]} palette
 * @param {number[]} verts
 * @param {{ edge: number, t0: number, t1: number, out: number, width: number, alpha: number, alt: boolean }[]} marks
 */
function drawBlueEdges(g, palette, verts, marks) {
  g.clear()
  if (!marks.length) return

  const corners = [
    [verts[0], verts[1]],
    [verts[2], verts[3]],
    [verts[4], verts[5]],
    [verts[6], verts[7]],
  ]

  for (const m of marks) {
    const a = corners[m.edge]
    const b = corners[(m.edge + 1) % 4]
    const x0 = a[0] + (b[0] - a[0]) * m.t0
    const y0 = a[1] + (b[1] - a[1]) * m.t0
    const x1 = a[0] + (b[0] - a[0]) * m.t1
    const y1 = a[1] + (b[1] - a[1]) * m.t1

    let nx = -(y1 - y0)
    let ny = x1 - x0
    const nLen = Math.hypot(nx, ny) || 1
    nx = (nx / nLen) * m.out
    ny = (ny / nLen) * m.out

    const color = m.alt ? palette.edgeAlt : palette.edge
    g.moveTo(x0 + nx, y0 + ny)
    g.lineTo(x1 + nx, y1 + ny)
    g.stroke({
      width: m.width,
      color,
      alpha: m.alpha,
      cap: 'round',
      join: 'round',
    })
  }
}

/**
 * @param {Graphics} g
 * @param {(typeof PALETTES)[string]} palette
 * @param {number[]} verts
 * @param {number} bank
 */
function drawSpars(g, palette, verts, bank) {
  g.clear()
  const [, ty, rx, ry, , by, lx, ly] = verts
  g.moveTo(0, ty)
  g.lineTo(0, by)
  g.moveTo(lx, ly)
  g.lineTo(rx, ry)
  // 近侧竹骨略粗一点
  const nearBoost = 1 + Math.abs(bank) * 0.15
  g.stroke({ width: 2.25 * nearBoost, color: palette.spar, alpha: 0.85 })
}

/**
 * @param {number} kiteX
 * @param {number} kiteY
 * @param {number} rotation
 * @param {number} longScale
 */
function ribbonTipFromAngle(kiteX, kiteY, rotation, longScale) {
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  const axisX = -sin
  const axisY = cos
  return {
    tipX: kiteX + axisX * BOTTOM_H * longScale,
    tipY: kiteY + axisY * BOTTOM_H * longScale,
    cos,
    sin,
    axisX,
    axisY,
  }
}

/**
 * 翻转时连接点随挤压沿「旧尖 → 中心 → 新尖」滑动，不瞬移
 * @param {number} kiteX
 * @param {number} kiteY
 * @param {number} fromAngle
 * @param {number} toAngle
 * @param {number} progress
 * @param {number} longScale
 */
function ribbonTipDuringFlip(
  kiteX,
  kiteY,
  fromAngle,
  toAngle,
  progress,
  longScale,
) {
  const from = ribbonTipFromAngle(kiteX, kiteY, fromAngle, 1)
  const to = ribbonTipFromAngle(kiteX, kiteY, toAngle, 1)
  // smootherstep：两端速度更接近 0，收尾少「顺移」感
  const t = smootherstep(clamp(progress, 0, 1))

  // 二次贝塞尔：旧连接点 → 风筝中心 → 新连接点
  const omt = 1 - t
  const tipX = omt * omt * from.tipX + 2 * omt * t * kiteX + t * t * to.tipX
  const tipY = omt * omt * from.tipY + 2 * omt * t * kiteY + t * t * to.tipY

  const cos = lerp(from.cos, to.cos, t)
  const sin = lerp(from.sin, to.sin, t)
  const axisX = lerp(from.axisX, to.axisX, t)
  const axisY = lerp(from.axisY, to.axisY, t)

  // 与帆面挤压同步：越扁，连接点越靠近中心
  return {
    tipX: kiteX + (tipX - kiteX) * longScale,
    tipY: kiteY + (tipY - kiteY) * longScale,
    cos,
    sin,
    axisX,
    axisY,
  }
}

/**
 * @param {{ x: number, y: number }[][]} ribbons
 * @param {{ tipX: number, tipY: number, cos: number, sin: number, axisX: number, axisY: number }} tipAttach
 * @param {number} time
 * @param {number} speed
 */
function updateRibbons(ribbons, tipAttach, time, speed) {
  const { tipX, tipY, cos, sin, axisX, axisY } = tipAttach
  const side = 8
  const motion = Math.min(speed / 0.55, 1)
  const idle = 1 - motion
  const waveScale = 0.55 + idle * 0.35
  const straighten = RIBBON_STRAIGHTEN * (0.15 + idle * 1.1)

  for (let r = 0; r < ribbons.length; r++) {
    const points = ribbons[r]
    const rootOffset = r === 0 ? -side : side
    const phase = r * 1.1
    points[0].x = tipX + rootOffset * cos
    points[0].y = tipY + rootOffset * sin

    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1]
      const point = points[i]
      const t = i / (points.length - 1)
      const lag =
        (RIBBON_LAG + (RIBBON_LAG_TAIL - RIBBON_LAG) * t) * (1 - motion * 0.42)

      const idealX = tipX + axisX * i * RIBBON_SPACING + rootOffset * 0.2
      const idealY = tipY + axisY * i * RIBBON_SPACING
      point.x += (idealX - point.x) * straighten
      point.y += (idealY - point.y) * straighten
      point.x += (prev.x - point.x) * lag
      point.y += (prev.y - point.y) * lag

      const dx = point.x - prev.x
      const dy = point.y - prev.y
      const dist = Math.hypot(dx, dy) || 1
      const fix = (dist - RIBBON_SPACING) / dist
      point.x -= dx * fix * RIBBON_CONSTRAINT
      point.y -= dy * fix * RIBBON_CONSTRAINT

      const wave =
        (Math.sin(time * RIBBON_FREQ_A + i * 0.32 + phase) * RIBBON_WAVE_A +
          Math.sin(time * RIBBON_FREQ_B + i * 0.3 + phase * 0.85) *
            RIBBON_WAVE_B) *
        waveScale *
        (0.3 + t * 0.7)
      point.x += -axisY * wave
      point.y += axisX * wave
    }
  }
}

/** @param {number} value @param {number} min @param {number} max */
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

/** @param {number} a @param {number} b @param {number} t */
function lerp(a, b, t) {
  return a + (b - a) * t
}

/** @param {number} t */
function smootherstep(t) {
  return t * t * t * (t * (t * 6 - 15) + 10)
}

/** @param {number} a */
function normalizeAngle(a) {
  let x = a
  while (x > Math.PI) x -= Math.PI * 2
  while (x < -Math.PI) x += Math.PI * 2
  return x
}

/** @param {number} a @param {number} b */
function angleDiff(a, b) {
  return normalizeAngle(a - b)
}

/** @param {number} a @param {number} b @param {number} t */
function lerpAngle(a, b, t) {
  return a + angleDiff(b, a) * t
}

/**
 * @param {number} angle
 * @returns {number} 波段索引，不在波段内则返回最近波段
 */
function zBandIndex(angle) {
  const a = normalizeAngle(angle)
  for (let i = 0; i < Z_BANDS.length; i++) {
    const [lo, hi] = Z_BANDS[i]
    if (a >= lo - 1e-4 && a <= hi + 1e-4) return i
  }
  const nearest = nearestAllowedZ(a)
  for (let i = 0; i < Z_BANDS.length; i++) {
    const [lo, hi] = Z_BANDS[i]
    if (nearest >= lo - 1e-4 && nearest <= hi + 1e-4) return i
  }
  return 0
}

/**
 * 将任意角落到最近的合法 Z 角：60–110° 或 250–300°
 * @param {number} angle
 */
function nearestAllowedZ(angle) {
  const a = normalizeAngle(angle)
  let best = a
  let bestDist = Infinity

  for (const [lo, hi] of Z_BANDS) {
    let candidate
    if (a >= lo && a <= hi) {
      candidate = a
    } else if (Math.abs(angleDiff(a, lo)) <= Math.abs(angleDiff(a, hi))) {
      candidate = lo
    } else {
      candidate = hi
    }
    const dist = Math.abs(angleDiff(a, candidate))
    if (dist < bestDist) {
      bestDist = dist
      best = candidate
    }
  }

  return best
}

/**
 * 0 = 波段中心附近，1 = 贴着波段边缘；不在波段内时为 0（切换途中不加边缘阻力）
 * @param {number} angle
 */
function zBandEdgeFactor(angle) {
  const a = normalizeAngle(angle)
  for (const [lo, hi] of Z_BANDS) {
    if (a >= lo - 1e-4 && a <= hi + 1e-4) {
      const mid = (lo + hi) / 2
      const half = (hi - lo) / 2
      return half > 0 ? Math.min(Math.abs(a - mid) / half, 1) : 0
    }
  }
  return 0
}

/**
 * @param {Graphics} g
 * @param {{ x: number, y: number }[][]} ribbons
 * @param {(typeof PALETTES)[string]} palette
 * @param {number} bank
 */
function drawRibbons(g, ribbons, palette, _bank) {
  g.clear()

  for (const points of ribbons) {
    if (points.length < 2) continue

    /** @type {number[]} */
    const left = []
    /** @type {number[]} */
    const right = []

    for (let i = 0; i < points.length; i++) {
      const prev = points[Math.max(0, i - 1)]
      const next = points[Math.min(points.length - 1, i + 1)]
      let tx = next.x - prev.x
      let ty = next.y - prev.y
      const len = Math.hypot(tx, ty) || 1
      tx /= len
      ty /= len

      const nx = -ty * RIBBON_HALF_WIDTH
      const ny = tx * RIBBON_HALF_WIDTH
      left.push(points[i].x + nx, points[i].y + ny)
      right.push(points[i].x - nx, points[i].y - ny)
    }

    /** @type {number[]} */
    const rightReversed = []
    for (let i = right.length - 2; i >= 0; i -= 2) {
      rightReversed.push(right[i], right[i + 1])
    }

    g.poly(left.concat(rightReversed), true)
    g.fill({ color: palette.ribbon, alpha: 0.95 })
  }
}
