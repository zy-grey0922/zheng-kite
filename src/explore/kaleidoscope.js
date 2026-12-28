import { Assets, Container, Graphics, Sprite, TilingSprite } from 'pixi.js'
import { createBrushedCrayonWash } from '../paperTexture.js'
import {
  KALEIDO_MOTIFS,
  listPoolMotifs,
  listSectorMotifs,
  listSpriteSources,
  motifProgressCap,
  mulberry32,
  pickMotif,
} from './kaleidoMotifs.js'
import { pickMotifColors } from './palettes.js'

/**
 * 万花筒：12 扇镜像 + 原型运动（扩散→分层旋转/开合/生成消失）
 * 保留彩铅材质、几何/pool 图案；滚轮进度控制密度与展开范围
 *
 * @param {import('pixi.js').Application} app
 * @param {{
 *   softEdges?: boolean,
 *   breath?: boolean,
 *   darkSurface?: boolean,
 *   edgeAmp?: number,
 *   breathAmp?: number,
 * }} [opts]
 */
export function createKaleidoscope(app, opts = {}) {
  const softEdges = opts.softEdges !== false
  const breathOn = opts.breath !== false
  const darkSurface = !!opts.darkSurface
  const edgeAmpScale = opts.edgeAmp ?? (darkSurface ? 1.75 : 1)
  const breathAmp = opts.breathAmp ?? (darkSurface ? 0.012 : 0.004)
  /** 与开场大风筝/构图中心对齐（默认略偏上，避免和 0.5 再叠一套中心） */
  const centerYRatio = opts.centerYRatio ?? 0.46

  const SECTOR = Math.PI / 6
  const FOLDS = 12
  const TWO_PI = Math.PI * 2

  /** @typedef {'core' | 'inner' | 'mid' | 'outer'} Layer */

  const root = new Container()
  root.eventMode = 'none'
  root.visible = false
  root.alpha = 0
  app.stage.addChild(root)

  const pattern = new Container()
  pattern.rotation = -Math.PI / 2 + SECTOR * 0.5
  root.addChild(pattern)

  /** @type {{ wedge: Container, gfx: Graphics, mask: Graphics }[]} */
  const wedges = []
  for (let i = 0; i < FOLDS; i++) {
    const wedge = new Container()
    const gfx = new Graphics()
    const mask = new Graphics()
    wedge.addChild(gfx)
    wedge.addChild(mask)
    wedge.mask = mask
    wedge.scale.x = i % 2 === 0 ? 1 : -1
    wedge.rotation = i * SECTOR
    pattern.addChild(wedge)
    wedges.push({ wedge, gfx, mask })
  }

  const poolLayer = new Container()
  poolLayer.eventMode = 'none'
  pattern.addChild(poolLayer)
  /** pool 图案蜡笔描边（叠在 sprite 之上） */
  const poolEdgeGfx = new Graphics()
  poolEdgeGfx.eventMode = 'none'
  pattern.addChild(poolEdgeGfx)
  /** @type {Sprite[]} */
  const poolSprites = []

  /** @type {Map<string, import('pixi.js').Texture>} */
  const spriteTex = new Map()
  let spritesReady = false

  const spriteSources = listSpriteSources(KALEIDO_MOTIFS)
  if (spriteSources.length) {
    Promise.all(
      spriteSources.map(async (src) => {
        try {
          const tex = await Assets.load(src)
          spriteTex.set(src, tex)
        } catch (err) {
          console.warn('[kaleido] motif asset missing:', src, err)
        }
      }),
    ).then(() => {
      spritesReady = true
    })
  } else {
    spritesReady = true
  }

  /** @type {import('pixi.js').Texture | null} */
  let crayonTex = null
  /** @type {TilingSprite | null} */
  let crayon = null

  /** 当前「出生」配色：新图案用这套，旧图案保留各自快照 */
  /** @type {Record<string, any>} */
  let colors = {
    kite: 0xffffff,
    kiteShade: 0xe8eef4,
    kiteEdge: 0xa8d8f2,
    iris: 0x6b8eb6,
    accent: 0x7eb4ea,
    bg: 0xaccff3,
  }

  let progress = 0
  let displayProgress = 0
  let lastCrayonKey = ''
  let breath = 0
  let edgePhase = 0
  let alphaCap = 1

  /**
   * 全部位移只由滚轮 progress 增量驱动，不随时间自转/自扩
   * @typedef {{
   *   kind: number,
   *   worldAng: number,
   *   r: number,
   *   spin: number,
   *   orbitSign: number,
   *   spinSign: number,
   *   orbitMul: number,
   *   spinMul: number,
   *   outMul: number,
   *   size: number,
   *   seed: number,
   *   alpha: number,
   *   scaleMul: number,
   *   isPool: boolean,
   *   poolSrc: string | null,
   *   poolFold: number,
   *   poolTintKey: string,
   *   poolScale: number,
   *   stretchX: number,
   *   stretchY: number,
   *   colors: import('./kaleidoMotifs.js').MotifColors,
   * }} MotionShape
   */

  /** 外扩仍快于旋转；整体再放慢，跟慢滚轮匹配 */
  const OUT_PER_P = 0.36
  const ROT_PER_P = 0.1
  const SPIN_PER_P = 0.07
  const EXIT_R = 1.06
  const FADE_R = 0.86
  /** 图案整体缩放（曾 2×，现为当时的 0.8 → 1.6×） */
  const SIZE_MUL = 1.6
  /** 每帧最多消化的 progress，把滚轮脉冲摊成连续位移 */
  const MAX_MOTION_STEP = 0.011
  /** 累计多少 progress 才在中心补 1 个新图（越大越稀；略加密） */
  const SPAWN_EVERY = 0.2

  /** @type {MotionShape[]} */
  let shapes = []
  let idSeq = 0
  let initialSeeded = false
  let poolSpawnSeq = 0
  /** 已消化进位移的进度；tick 里平滑追赶 displayProgress */
  let motionProgress = 0
  let spawnCredit = 0
  /** 静止时只做呼吸/铺底，避免每帧重画全部 Graphics */
  let paintDirty = true

  /**
   * @param {number} hex
   */
  function hexToRgb(hex) {
    return {
      r: (hex >> 16) & 255,
      g: (hex >> 8) & 255,
      b: hex & 255,
    }
  }

  function rebuildCrayon() {
    if (crayon) {
      root.removeChild(crayon)
      crayon.destroy()
      crayon = null
    }
    if (crayonTex) {
      crayonTex.destroy(true)
      crayonTex = null
    }
    const dark = hexToRgb(colors.kiteShade ?? 0xe8eef4)
    const light = hexToRgb(colors.kite ?? 0xffffff)
    dark.r = Math.max(0, dark.r - 52)
    dark.g = Math.max(0, dark.g - 46)
    dark.b = Math.max(0, dark.b - 40)
    crayonTex = createBrushedCrayonWash(dark, light, 256)
    const span = Math.max(app.screen.width, app.screen.height) * 1.4
    crayon = new TilingSprite({ texture: crayonTex, width: span, height: span })
    crayon.anchor.set(0.5)
    crayon.eventMode = 'none'
    crayon.blendMode = darkSurface ? 'soft-light' : 'multiply'
    // 铺底略轻，背景更浅、GPU 也更省
    crayon.alpha = darkSurface ? 0.62 : 0.38
    crayon.tileScale.set(darkSurface ? 1.28 : 1.05)
    // 垫在镜像图案下面，避免蜡笔铺底自己另成一层「中心」
    root.addChildAt(crayon, 0)
  }

  rebuildCrayon()
  lastCrayonKey = `${colors.kite >> 4}_${colors.kiteShade >> 4}`

  /**
   * @param {number} a
   * @param {number} b
   * @param {number} t
   */
  function mixHex(a, b, t) {
    const ar = (a >> 16) & 255
    const ag = (a >> 8) & 255
    const ab = a & 255
    const br = (b >> 16) & 255
    const bg = (b >> 8) & 255
    const bb = b & 255
    return (
      (Math.round(ar + (br - ar) * t) << 16) |
      (Math.round(ag + (bg - ag) * t) << 8) |
      Math.round(ab + (bb - ab) * t)
    )
  }

  function screenR() {
    return Math.hypot(app.screen.width, app.screen.height) * 0.5
  }

  /** @param {number} ang */
  function normAng(ang) {
    let a = ang % TWO_PI
    if (a < 0) a += TWO_PI
    return a
  }

  /** @param {number} worldAng */
  function worldToLocal(worldAng) {
    let a = normAng(worldAng)
    let sector = Math.floor(a / SECTOR + 1e-9)
    let local = a - sector * SECTOR
    if (sector % 2 === 1) local = SECTOR - local
    return local - SECTOR * 0.5
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} seed
   * @param {number} amp
   */
  function wobble(x, y, seed, amp) {
    if (!softEdges || amp < 0.05) return { x, y }
    const ph = seed * 0.37 + edgePhase * (darkSurface ? 1 : 0.12)
    const n1 = Math.sin(x * 0.09 + seed * 1.7 + ph) * amp
    const n2 = Math.cos(y * 0.07 + seed * 2.1 + ph * 0.85) * amp
    const n3 = Math.sin((x + y) * 0.045 + seed + ph * 0.5) * amp * 0.55
    const n4 = Math.sin(x * 0.28 + y * 0.22 + seed * 4.1 + ph * 1.6) * amp * 0.28
    const n5 = Math.cos(seed * 9.3 + ph * 2.2) * amp * 0.18
    return {
      x: x + n1 + n3 + n4 + n5,
      y: y + n2 - n3 * 0.65 + n4 * 0.7 - n5,
    }
  }

  /**
   * @param {{ x: number, y: number }[]} corners
   * @param {number} seed
   * @param {number} amp
   */
  function softPoly(corners, seed, amp) {
    if (!softEdges || corners.length < 2) return corners
    /** @type {{ x: number, y: number }[]} */
    const out = []
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i]
      const b = corners[(i + 1) % corners.length]
      out.push(a)
      const mx = (a.x + b.x) * 0.5
      const my = (a.y + b.y) * 0.5
      out.push(wobble(mx, my, seed + i * 3.7, amp * 0.85))
    }
    return out
  }

  /**
   * @param {Graphics} g
   * @param {{ x: number, y: number }[]} pts
   */
  function pathPts(g, pts) {
    if (pts.length < 2) return
    g.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y)
  }

  /**
   * 彩铅填充：底色 + 浅色透叠 + 少量颗粒（控制 draw call，避免 12 扇卡死）
   * @param {Graphics} g
   * @param {{ x: number, y: number }[]} corners
   * @param {number} seed
   * @param {number} amp
   * @param {number} color
   * @param {number} alpha
   */
  function fillSoft(g, corners, seed, amp, color, alpha) {
    const pts = softPoly(corners, seed, amp)
    const a = Math.max(0, alpha)
    pathPts(g, pts)
    g.closePath()
    g.fill({ color, alpha: a * 0.7 })

    // 浅色透底
    pathPts(g, pts)
    g.closePath()
    g.fill({ color: mixHex(color, 0xffffff, 0.48), alpha: a * 0.26 })

    // 只撒很少几点浅色，表达纸纹即可
    let minX = pts[0].x
    let maxX = pts[0].x
    let minY = pts[0].y
    let maxY = pts[0].y
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i]
      if (p.x < minX) minX = p.x
      if (p.x > maxX) maxX = p.x
      if (p.y < minY) minY = p.y
      if (p.y > maxY) maxY = p.y
    }
    const bw = Math.max(4, maxX - minX)
    const bh = Math.max(4, maxY - minY)
    for (let i = 0; i < 5; i++) {
      const rx = (Math.sin(seed * 1.7 + i * 12.9) * 0.5 + 0.5) % 1
      const ry = (Math.cos(seed * 2.1 + i * 7.3) * 0.5 + 0.5) % 1
      const px = minX + Math.abs(rx) * bw
      const py = minY + Math.abs(ry) * bh
      g.circle(px, py, 1.1 + (i % 3) * 0.5)
      g.fill({
        color: mixHex(color, 0xffffff, 0.35 + i * 0.08),
        alpha: a * 0.16,
      })
    }
    return pts
  }

  /**
   * 彩铅描边：断续、偏白；段数收紧保帧率
   * @param {Graphics} g
   * @param {{ x: number, y: number }[]} pts
   * @param {number} color
   * @param {number} alpha
   */
  function crayonStroke(g, pts, color, alpha) {
    if (pts.length < 2) return
    const a = Math.max(0, alpha)
    if (a < 0.02) return
    const edgeSoft = mixHex(color, 0xffffff, darkSurface ? 0.35 : 0.62)
    const edgeWhite = mixHex(color, 0xffffff, darkSurface ? 0.55 : 0.82)
    if (!softEdges) {
      pathPts(g, pts)
      g.stroke({ width: 1.05, color: edgeSoft, alpha: a * 0.75 })
      return
    }

    pathPts(g, pts)
    g.stroke({ width: 2.8, color: edgeWhite, alpha: a * 0.12 })

    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i]
      const p1 = pts[i + 1]
      const dx = p1.x - p0.x
      const dy = p1.y - p0.y
      const segLen = Math.hypot(dx, dy) || 1
      const steps = Math.max(2, Math.ceil(segLen / 7.5))
      for (let s = 0; s < steps; s++) {
        // 更稀的断续
        if (((i * 5 + s * 3) % 7) > 3) continue
        const skipGate = Math.sin(i * 5.1 + s * 9.7)
        if (skipGate > 0.35) continue
        const t0 = s / steps
        const t1 = Math.min(1, (s + 0.7) / steps)
        const jx = Math.sin(i * 2.1 + s * 1.7) * 0.7
        const jy = Math.cos(i * 1.4 + s * 1.3) * 0.65
        const col = skipGate < -0.1 ? edgeWhite : edgeSoft
        g.moveTo(p0.x + dx * t0 + jx, p0.y + dy * t0 + jy)
        g.lineTo(p0.x + dx * t1 - jx * 0.35, p0.y + dy * t1 - jy * 0.35)
        g.stroke({
          width: 1.2 + (s % 2) * 0.35,
          color: col,
          alpha: a * (0.4 + (s % 2) * 0.1),
        })
      }
    }

    // 少量白边碎痕
    const speckN = Math.min(8, Math.max(3, pts.length))
    for (let h = 0; h < speckN; h++) {
      if ((h + pts.length) % 2 === 0) continue
      const i = h % Math.max(1, pts.length - 1)
      const p0 = pts[i]
      const p1 = pts[i + 1] ?? pts[0]
      const t = (h * 0.37) % 1
      const px = p0.x + (p1.x - p0.x) * t
      const py = p0.y + (p1.y - p0.y) * t
      const ang = Math.PI / 4 + (h % 3) * 0.2
      const len = 2.6 + (h % 3)
      g.moveTo(px - Math.cos(ang) * len * 0.25, py - Math.sin(ang) * len * 0.25)
      g.lineTo(px + Math.cos(ang) * len * 0.85, py + Math.sin(ang) * len * 0.85)
      g.stroke({ width: 0.8, color: edgeWhite, alpha: a * 0.28 })
    }
  }

  /**
   * 按当前半径分层（飞出过程中会换层）
   * @param {number} rNorm
   * @returns {Layer}
   */
  function layerFromR(rNorm) {
    if (rNorm < 0.12) return 'core'
    if (rNorm < 0.3) return 'inner'
    if (rNorm < 0.58) return 'mid'
    return 'outer'
  }

  /**
   * 三层旋向：内/核心顺时针，中圈逆时针，外圈顺时针
   * @param {Layer} layer
   */
  function orbitSignFor(layer) {
    if (layer === 'mid') return -1
    return 1
  }

  /**
   * 绕心转速倍率：内慢、中中、外快（相对滚轮增量）
   * @param {Layer} layer
   */
  function layerOrbitMul(layer) {
    if (layer === 'core') return 0.4
    if (layer === 'inner') return 0.65
    if (layer === 'mid') return 1.1
    return 1.65
  }

  /**
   * 自转倍率
   * @param {Layer} layer
   */
  function layerSpinMul(layer) {
    if (layer === 'core') return 0.45
    if (layer === 'inner') return 0.7
    if (layer === 'mid') return 1.0
    return 1.25
  }

  function aliveCount() {
    return shapes.length
  }

  /**
   * 滚轮进度 → 数量上限 / 是否可见
   */
  function densState() {
    const maxP = motifProgressCap(KALEIDO_MOTIFS)
    const dens = Math.min(maxP, displayProgress)
    const maxAlive = Math.min(20, 5 + Math.floor(dens * 7))
    const active = dens > 0.04
    return { dens, maxP, maxAlive, active }
  }

  /**
   * @param {import('./kaleidoMotifs.js').MotifColors} palette
   * @param {string} [key]
   */
  function tintFor(palette, key) {
    if (!key || key === 'none' || key === 'keep') return 0xffffff
    if (key === 'kite') return palette.kite
    if (key === 'kiteShade') return palette.kiteShade
    if (key === 'iris') return palette.iris
    if (key === 'accent') return palette.accent
    return palette.kiteEdge
  }

  /** @param {number} need */
  function ensurePoolSprites(need) {
    while (poolSprites.length < need) {
      const s = new Sprite()
      s.anchor.set(0.5)
      s.eventMode = 'none'
      s.visible = false
      poolLayer.addChild(s)
      poolSprites.push(s)
    }
  }

  /**
   * @param {{
   *   r?: number,
   *   worldAng?: number,
   *   kind?: number,
   *   isPool?: boolean,
   *   poolSrc?: string,
   *   poolFold?: number,
   *   poolTintKey?: string,
   * }} [cfg]
   */
  function spawnShape(cfg = {}) {
    const r0 = cfg.r ?? 0.02 + Math.random() * 0.04
    const layer = layerFromR(r0)
    const isPool = !!cfg.isPool
    const worldAng = normAng(
      cfg.worldAng ?? Math.random() * SECTOR * 0.9 + SECTOR * 0.05,
    )

    /** @type {MotionShape} */
    const s = {
      kind: cfg.kind ?? idSeq++ % 4,
      worldAng,
      r: r0,
      spin: (Math.random() - 0.5) * 0.4,
      orbitSign: orbitSignFor(layer),
      spinSign: Math.random() > 0.5 ? 1 : -1,
      // 同层内略有快慢差，保持「各自」旋转
      orbitMul: 0.85 + Math.random() * 0.35,
      spinMul: 0.75 + Math.random() * 0.5,
      outMul: 0.92 + Math.random() * 0.16,
      size: 0.55 + Math.random() * 0.55,
      seed: Math.random() * 1000,
      alpha: 0.35,
      scaleMul: 0.35,
      isPool,
      poolSrc: cfg.poolSrc ?? null,
      poolFold: cfg.poolFold ?? 12,
      poolTintKey: cfg.poolTintKey ?? 'kiteEdge',
      // 文件夹 p* 图案：相对当前尺寸随机 0.5～0.7
      poolScale: isPool ? 0.5 + Math.random() * 0.2 : 1,
      stretchX: 0.92 + Math.random() * 0.16,
      stretchY: 0.92 + Math.random() * 0.16,
      // 出生时冻结配色，换色后旧图不跟着改
      colors: pickMotifColors(colors),
    }
    shapes.push(s)
    return s
  }

  function seedFromProgress() {
    if (initialSeeded) return
    initialSeeded = true
    const n = 5
    for (let i = 0; i < n; i++) {
      spawnShape({
        r: 0.025 + (i / n) * 0.08,
        worldAng: ((i + 0.4) / n) * SECTOR * 0.92 + SECTOR * 0.04,
        kind: i % 4,
      })
    }
  }

  /**
   * resume 等大跳进度：直接按 dens 铺一圈可见图案
   * @param {number} dens
   */
  function snapShapesToProgress(dens) {
    initialSeeded = true
    shapes = []
    const reach = Math.min(0.88, 0.1 + dens * 0.3)
    const n = Math.min(22, 6 + Math.floor(dens * 9))
    for (let i = 0; i < n; i++) {
      const s = spawnShape({
        r: 0.04 + (i / Math.max(1, n - 1)) * reach,
        worldAng: ((i + 0.35) / n) * SECTOR * 0.94 + SECTOR * 0.03,
        kind: i % 4,
      })
      s.alpha = 1
      s.scaleMul = 1
    }
    if (dens > 0.25) maybeSpawnPool(dens)
  }

  /**
   * @param {number} dens
   */
  function maybeSpawnPool(dens) {
    const pool = listPoolMotifs().filter((m) => m.unlockAt <= dens)
    if (!pool.length || !spritesReady) return
    const existing = shapes.filter((s) => s.isPool).length
    const target = Math.min(2, Math.floor(dens * 0.7))
    if (existing >= target) return

    const rand = mulberry32(91011 + poolSpawnSeq * 4243)
    poolSpawnSeq += 1
    const motif = pool[Math.floor(rand() * pool.length)]
    // 少用 12 重，减轻每帧描边量
    const folds = [2, 4, 4, 2, 6]
    // 边缘优先浅色角色（白 / shade / edge），少用深 iris
    const tints = ['kite', 'kiteShade', 'kiteEdge', 'accent']
    spawnShape({
      r: 0.03 + rand() * 0.05,
      worldAng: rand() * SECTOR * 0.9 + SECTOR * 0.05,
      isPool: true,
      poolSrc: motif.src,
      poolFold: folds[Math.floor(rand() * folds.length)],
      poolTintKey: tints[Math.floor(rand() * tints.length)],
    })
  }

  /**
   * 只用 progress 增量驱动：下滚外飞+慢旋，上滚回收；出屏删除
   * @param {number} delta
   * @param {number} dens
   * @param {number} maxAlive
   */
  function applyScrollMotion(delta, dens, maxAlive) {
    if (Math.abs(delta) < 1e-6) return

    const outStep = delta * OUT_PER_P
    const rotStep = delta * ROT_PER_P
    const spinStep = delta * SPIN_PER_P

    for (const s of shapes) {
      // 先按当前层旋转，再外扩（飞出换层后旋向/转速跟着变）
      const layer = layerFromR(Math.max(0, s.r))
      s.orbitSign = orbitSignFor(layer)
      s.worldAng +=
        rotStep * s.orbitSign * layerOrbitMul(layer) * s.orbitMul
      s.spin += spinStep * s.spinSign * layerSpinMul(layer) * s.spinMul
      s.r += outStep * s.outMul
      if (delta > 0) {
        s.alpha = Math.min(1, s.alpha + Math.abs(delta) * 2.2)
        s.scaleMul = Math.min(1, s.scaleMul + Math.abs(delta) * 1.8)
      } else if (s.r < 0.07) {
        s.alpha = Math.max(0, s.alpha + delta * 2)
        s.scaleMul = Math.max(0.12, s.scaleMul + delta * 1.5)
      }
    }

    // 出画删除（飞出屏幕外的彻底扔掉）
    shapes = shapes.filter((s) => {
      if (s.r > EXIT_R) return false
      if (s.r < 0.008 && delta < 0) return false
      if (s.alpha < 0.02 && delta < 0) return false
      return true
    })

    // 超员时优先丢掉最外圈，防止残留拖垮
    if (shapes.length > maxAlive) {
      shapes.sort((a, b) => b.r - a.r)
      shapes.length = maxAlive
    }

    // 往外滚：慢慢攒信用，一次只补靠近中心的 1 个，避免一格蹦出一串
    if (delta > 0) {
      spawnCredit += delta
      while (spawnCredit >= SPAWN_EVERY && aliveCount() < maxAlive) {
        spawnCredit -= SPAWN_EVERY
        spawnShape({
          r: 0.012 + Math.random() * 0.018,
          worldAng: Math.random() * SECTOR * 0.9 + SECTOR * 0.05,
          kind: idSeq++ % 4,
        })
        if (dens > 0.35 && Math.random() > 0.86) maybeSpawnPool(dens)
      }
    } else {
      spawnCredit = Math.max(0, spawnCredit + delta)
    }
  }

  /**
   * @param {Graphics} mask
   * @param {number} R
   */
  function paintWedgeMask(mask, R) {
    const half = SECTOR * 0.5
    const reach = R * 1.08
    mask.clear()
    mask.moveTo(0, 0)
    for (let i = 0; i <= 12; i++) {
      const a = -half + (half * 2 * i) / 12
      mask.lineTo(Math.sin(a) * reach, Math.cos(a) * reach)
    }
    mask.closePath()
    mask.fill({ color: 0xffffff })
  }

  /**
   * @param {Graphics} g
   * @param {MotionShape} s
   * @param {number} R
   * @param {number} dens
   * @param {import('./kaleidoMotifs.js').MotifColors} palette
   */
  function paintProcInWedge(g, s, R, dens, palette) {
    if (s.isPool || s.alpha < 0.02) return
    const edgeFade =
      s.r < FADE_R ? 1 : Math.max(0, 1 - (s.r - FADE_R) / (EXIT_R - FADE_R))
    if (edgeFade < 0.03) return

    const localAng = worldToLocal(s.worldAng)
    const rad = s.r * R
    const ox = Math.sin(localAng) * rad
    const oy = Math.cos(localAng) * rad
    const rot = localAng + s.spin
    const cos = Math.cos(rot)
    const sin = Math.sin(rot)

    const sz =
      s.size *
      s.scaleMul *
      SIZE_MUL *
      (0.85 + Math.min(1.2, s.r) * 0.95) *
      (18 + Math.min(2.2, dens) * 12)

    const solid = !darkSurface
    const a = Math.min(1, s.alpha) * edgeFade * (solid ? 1 : 0.85)
    const liveAmp =
      (2.0 + Math.min(3.4, dens) * 1.25) * edgeAmpScale * (softEdges ? 1 : 0)

    /**
     * 图案局部：-Y 朝外 → 映射到楔形坐标
     * @param {number} lx
     * @param {number} ly
     */
    const mapPt = (lx, ly) => {
      const mx = lx
      const my = -ly
      return {
        x: ox + mx * cos - my * sin,
        y: oy + mx * sin + my * cos,
      }
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} seed
     * @param {number} amp
     */
    const wobbleMapped = (x, y, seed, amp) => {
      const p = mapPt(x, y)
      return wobble(p.x, p.y, seed, amp)
    }

    const half = sz * 0.55
    const y0 = -half
    const y1 = half * 0.85
    const mid = (y0 + y1) * 0.5
    const band = Math.abs(y1 - y0)
    const w = sz * 0.75

    const motif = pickMotif(s.kind, 4, dens, KALEIDO_MOTIFS)
    if (!motif || motif.type !== 'proc') {
      // 回退菱形
      const fallback = listSectorMotifs().find((m) => m.type === 'proc')
      if (!fallback || fallback.type !== 'proc') return
      fallback.paint({
        y0,
        y1,
        mid,
        band,
        w,
        seed: s.seed,
        liveAmp,
        solid,
        alpha: a,
        colors: palette,
        mixHex,
        wobble: wobbleMapped,
        fillSoft: (corners, seed, amp, color, alpha) =>
          fillSoft(g, corners, seed, amp, color, alpha),
        crayonStroke: (pts, color, alpha) => crayonStroke(g, pts, color, alpha),
      })
      return
    }

    motif.paint({
      y0,
      y1,
      mid,
      band,
      w,
      seed: s.seed,
      liveAmp,
      solid,
      alpha: a,
      colors: palette,
      mixHex,
      wobble: wobbleMapped,
      fillSoft: (corners, seed, amp, color, alpha) =>
        fillSoft(g, corners, seed, amp, color, alpha),
      crayonStroke: (pts, color, alpha) => crayonStroke(g, pts, color, alpha),
    })
  }

  /**
   * p* 剪影外轮廓：抖动椭圆 + 彩铅断续描边
   * @param {number} ox
   * @param {number} oy
   * @param {number} rot
   * @param {number} hw
   * @param {number} hh
   * @param {number} seed
   * @param {number} amp
   * @param {number} edgeColor
   * @param {number} alpha
   */
  function paintPoolCrayonEdge(ox, oy, rot, hw, hh, seed, amp, edgeColor, alpha) {
    const cos = Math.cos(rot)
    const sin = Math.sin(rot)
    const n = 12
    /** @type {{ x: number, y: number }[]} */
    const pts = []
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const lx = Math.cos(a) * hw * (0.92 + Math.sin(seed + i * 1.7) * 0.08)
      const ly = Math.sin(a) * hh * (0.92 + Math.cos(seed + i * 1.3) * 0.08)
      const px = ox + lx * cos - ly * sin
      const py = oy + lx * sin + ly * cos
      pts.push(wobble(px, py, seed + i * 2.1, amp))
    }
    pts.push(pts[0])
    crayonStroke(poolEdgeGfx, pts, edgeColor, alpha)
  }

  /**
   * @param {number} dens
   * @param {number} R
   */
  function layoutPoolSprites(dens, R) {
    let used = 0
    const solid = !darkSurface
    poolEdgeGfx.clear()
    const edgeAmp =
      (1.8 + Math.min(3.2, dens) * 1.15) * edgeAmpScale * (softEdges ? 1 : 0.35)

    for (const s of shapes) {
      if (!s.isPool || !s.poolSrc || s.alpha < 0.02) continue
      const edgeFade =
        s.r < FADE_R ? 1 : Math.max(0, 1 - (s.r - FADE_R) / (EXIT_R - FADE_R))
      if (edgeFade < 0.03) continue
      const tex = spriteTex.get(s.poolSrc)
      if (!tex) continue
      const palette = s.colors ?? {
        kite: colors.kite,
        kiteShade: colors.kiteShade,
        kiteEdge: colors.kiteEdge,
        iris: colors.iris ?? colors.kiteEdge,
        accent: colors.accent ?? colors.kiteEdge,
      }
      const rad = s.r * R
      const baseSize =
        (90 + s.size * 80) *
        s.scaleMul *
        SIZE_MUL *
        s.poolScale *
        (0.8 + Math.min(1.2, s.r) * 0.85) *
        (0.85 + Math.min(1, dens) * 0.25)
      const unit = baseSize / Math.max(1, Math.max(tex.width, tex.height))
      const tint = mixHex(tintFor(palette, s.poolTintKey), 0xffffff, 0.12)
      // 略透，让底下蜡笔纸纹透出来，避免剪影纯色块
      const alpha = (solid ? 0.82 : 0.72) * s.alpha * edgeFade
      const tw = Math.max(1, tex.width) * unit * s.stretchX
      const th = Math.max(1, tex.height) * unit * s.stretchY

      ensurePoolSprites(used + s.poolFold)
      for (let i = 0; i < s.poolFold; i++) {
        const ang = s.worldAng + (i / s.poolFold) * TWO_PI
        const sprite = poolSprites[used++]
        sprite.texture = tex
        sprite.visible = true
        sprite.tint = tint
        sprite.alpha = alpha
        // pattern 已旋转；pool 层与 wedge 同坐标系（+Y 外）
        const px = Math.sin(ang) * rad
        const py = Math.cos(ang) * rad
        const rot = ang + s.spin
        sprite.position.set(px, py)
        sprite.rotation = rot
        const mirror = i % 2 === 1 ? -1 : 1
        sprite.scale.set(unit * s.stretchX * mirror, unit * s.stretchY)

        // 蜡笔边缘偏白、断续（每个镜像副本都描）
        paintPoolCrayonEdge(
          px,
          py,
          rot,
          Math.abs(tw) * 0.48,
          Math.abs(th) * 0.48,
          s.seed + i * 11.3,
          edgeAmp,
          mixHex(palette.kiteEdge, 0xffffff, 0.55),
          alpha * (solid ? 0.78 : 0.52),
        )
      }
    }
    for (let i = used; i < poolSprites.length; i++) {
      poolSprites[i].visible = false
    }
  }

  function redraw() {
    const { dens, active } = densState()
    const cx = app.screen.width * 0.5
    const cy = app.screen.height * centerYRatio
    root.position.set(cx, cy)

    const breathWave = breathOn ? Math.sin(breath * 0.48) : 0
    const breathScale = breathOn ? 1 + breathWave * breathAmp : 1
    pattern.scale.set(breathScale)

    const baseA = Math.min(1, dens * 1.15) * alphaCap
    root.alpha = breathOn
      ? baseA * (1 + breathWave * (darkSurface ? 0.04 : 0.01))
      : baseA
    root.visible = active

    if (!active) {
      for (const { gfx, mask } of wedges) {
        gfx.clear()
        mask.clear()
      }
      poolEdgeGfx.clear()
      for (const s of poolSprites) s.visible = false
      return
    }

    const R = screenR()

    for (const { gfx, mask } of wedges) {
      paintWedgeMask(mask, R)
      gfx.clear()
      for (const s of shapes) {
        const palette = s.colors ?? {
          kite: colors.kite,
          kiteShade: colors.kiteShade,
          kiteEdge: colors.kiteEdge,
          iris: colors.iris ?? colors.kiteEdge,
          accent: colors.accent ?? mixHex(colors.kite, colors.iris ?? colors.kiteEdge, 0.4),
        }
        paintProcInWedge(gfx, s, R, dens, palette)
      }
    }

    layoutPoolSprites(dens, R)

    if (crayon) {
      const span = Math.max(app.screen.width, app.screen.height) * 1.4
      crayon.width = span
      crayon.height = span
      // 铺底透明度固定，不跟呼吸脉冲（否则滚动重绘时像背景在闪）
      crayon.alpha = darkSurface
        ? Math.min(0.62, 0.4 + dens * 0.12)
        : Math.min(0.36, 0.26 + dens * 0.08)
    }
  }

  return {
    root,
    getMaxProgress() {
      return motifProgressCap(KALEIDO_MOTIFS)
    },
    /**
     * @param {number} p
     */
    setProgress(p) {
      progress = Math.max(0, p)
      // 只更新目标；位移在 tick 里平滑追赶，避免滚轮一格跳一下
      displayProgress = progress
      const state = densState()

      if (!state.active) {
        motionProgress = displayProgress
        spawnCredit = 0
        if (displayProgress < 0.02) {
          shapes = []
          initialSeeded = false
        }
        paintDirty = true
        redraw()
        return
      }

      if (!initialSeeded) {
        const gap = displayProgress - motionProgress
        if (Math.abs(gap) > 0.2) {
          snapShapesToProgress(state.dens)
          motionProgress = displayProgress
          spawnCredit = 0
        } else {
          seedFromProgress()
        }
      }
      paintDirty = true
      redraw()
    },
    /**
     * 滚轮增量直接推运动（出画删除 + 中心补新），不依赖 progress 是否封顶
     * @param {number} deltaProgress 约等于 progress 增量
     */
    pushScrollMotion(deltaProgress) {
      const d = deltaProgress
      if (!Number.isFinite(d) || Math.abs(d) < 1e-6) return
      const state = densState()
      if (!state.active) return
      if (!initialSeeded) seedFromProgress()
      applyScrollMotion(d, state.dens, state.maxAlive)
      // 同步追赶，避免 setProgress 又把 gap 拉回去猛冲
      motionProgress = displayProgress
      paintDirty = true
    },
    getProgress() {
      return progress
    },
    /**
     * @param {number} a
     */
    setAlphaCap(a) {
      alphaCap = Math.max(0, Math.min(1, a))
      paintDirty = true
    },
    /**
     * @param {number} dt
     */
    tick(dt) {
      const step = Math.min(Math.max(0, dt), 0.05)
      const state = densState()
      const { dens, active, maxAlive } = state
      let moved = false

      // 把滚轮脉冲摊到多帧：仍只由 progress 驱动，但不瞬移
      if (active && step > 0) {
        let gap = displayProgress - motionProgress
        if (Math.abs(gap) > 1e-5) {
          // 指数追赶 + 单帧上限 → 连续滑动感
          let move = gap * Math.min(1, step * 9)
          if (Math.abs(move) > MAX_MOTION_STEP) {
            move = Math.sign(move) * MAX_MOTION_STEP
          }
          applyScrollMotion(move, dens, maxAlive)
          motionProgress += move
          moved = true
          paintDirty = true
        }
      }

      if (breathOn && step > 0) {
        breath += step
        if (softEdges) edgePhase += step * (darkSurface ? 0.22 : 0.08)
        if (crayon && dens > 0.02) {
          const drift = 1 + Math.sin(breath * 0.28) * 0.2
          crayon.tilePosition.x += step * (darkSurface ? 5 : 2.2) * drift
          crayon.tilePosition.y += step * (darkSurface ? 3 : 1.2) * drift
        }
      }

      if (!(active || root.visible)) return

      if (paintDirty || moved) {
        paintDirty = false
        redraw()
        return
      }

      // 静止：只更新呼吸缩放 / 透明度，不重画全部路径
      if (breathOn) {
        const breathWave = Math.sin(breath * 0.48)
        pattern.scale.set(1 + breathWave * breathAmp)
        const densA = densState().dens
        const baseA = Math.min(1, densA * 1.15) * alphaCap
        root.alpha = baseA * (1 + breathWave * (darkSurface ? 0.04 : 0.01))
      }
    },
    /**
     * @param {{ kite: number, kiteShade: number, kiteEdge: number, iris?: number, bg?: number }} c
     */
    /**
     * @param {Record<string, any>} c
     * @param {{ rebuildWash?: boolean }} [opts]
     */
    setColors(c, opts = {}) {
      colors = { ...colors, ...c }
      // 默认只在配色组切换时重建蜡笔铺底；滚动插值中每帧重建会闪背景
      const force = opts.rebuildWash === true
      const idKey = typeof c.id === 'string' ? c.id : null
      const coarse =
        idKey ??
        `${(colors.bg ?? 0) >> 5}_${colors.kiteShade >> 5}_${colors.kite >> 5}`
      if (force || coarse !== lastCrayonKey) {
        lastCrayonKey = coarse
        rebuildCrayon()
      }
      paintDirty = true
    },
    resize() {
      paintDirty = true
      redraw()
    },
    destroy() {
      if (crayonTex) {
        crayonTex.destroy(true)
        crayonTex = null
      }
      root.destroy({ children: true })
    },
  }
}
