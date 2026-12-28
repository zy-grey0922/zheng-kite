import { Container, Graphics, TilingSprite } from 'pixi.js'
import { createBrushedCrayonWash } from '../paperTexture.js'
import { explorePaletteB } from './palettes.js'

/**
 * 独立预览：六重镜像万花筒运动原型
 *
 * - 对称：与探索层相同，12 扇 × 30°，奇数扇镜像（第一条对称轴水平）
 * - 区域：core 0–12% / inner 12–30% / mid 30–58% / outer 58–102%（半径相对屏角半对角线）
 * - 先中心扩散，到位后再分层旋转；外围更密、核心更疏
 *
 * @param {import('pixi.js').Application} app
 * @param {{ palette?: typeof explorePaletteB }} [opts]
 */
export function createKaleidoMirrorProto(app, opts = {}) {
  const palette = { ...explorePaletteB, ...(opts.palette || {}) }
  const SECTOR = Math.PI / 6
  const FOLDS = 12
  const TWO_PI = Math.PI * 2

  /** @typedef {'core' | 'inner' | 'mid' | 'outer'} Layer */

  const MIN_COUNT = /** @type {Record<Layer, number>} */ ({
    core: 2,
    inner: 3,
    mid: 5,
    outer: 8,
  })
  const MAX_ALIVE = 30

  const root = new Container()
  root.eventMode = 'none'
  app.stage.addChild(root)

  const pattern = new Container()
  // 本地扇区中轴为 +Y；转到使第一条对称轴落在水平 0°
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

  const dark = {
    r: Math.max(0, ((palette.kiteShade >> 16) & 255) - 48),
    g: Math.max(0, ((palette.kiteShade >> 8) & 255) - 42),
    b: Math.max(0, (palette.kiteShade & 255) - 36),
  }
  const light = {
    r: (palette.kite >> 16) & 255,
    g: (palette.kite >> 8) & 255,
    b: palette.kite & 255,
  }
  let crayonTex = createBrushedCrayonWash(dark, light, 256)
  const crayon = new TilingSprite({
    texture: crayonTex,
    width: 100,
    height: 100,
  })
  crayon.anchor.set(0.5)
  crayon.eventMode = 'none'
  crayon.blendMode = 'multiply'
  crayon.alpha = 0.32
  crayon.tileScale.set(1.08)
  root.addChild(crayon)

  /**
   * @typedef {{
   *   kind: number,
   *   worldAng: number,
   *   homeR: number,
   *   r: number,
   *   spin: number,
   *   spinSpeed: number,
   *   layer: Layer,
   *   orbitSpeed: number,
   *   size: number,
   *   age: number,
   *   life: number,
   *   delay: number,
   *   expandDur: number,
   *   phase: 'wait' | 'expand' | 'orbit' | 'exit',
   *   expandT: number,
   *   exitT: number,
   *   bendSign: number,
   *   birthAng: number,
   *   pulseAmp: number,
   *   pulseSpeed: number,
   *   pulsePhase: number,
   *   pulseOn: boolean,
   *   pulseTimer: number,
   *   seed: number,
   *   alpha: number,
   *   scaleMul: number,
   *   persistent: boolean,
   *   refillSpawned: boolean,
   *   exitReadyAt: number,
   * }} ProtoShape
   */

  /** @type {ProtoShape[]} */
  let shapes = []
  let spawnTimer = 1.4
  let idSeq = 0
  let initialDone = false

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

  /** 半对角线：r=1 到达屏角，图案可铺满整屏 */
  function screenR() {
    return Math.hypot(app.screen.width, app.screen.height) * 0.5
  }

  /** @param {number} ang */
  function normAng(ang) {
    let a = ang % TWO_PI
    if (a < 0) a += TWO_PI
    return a
  }

  /**
   * @param {number} worldAng
   */
  function worldToLocal(worldAng) {
    let a = normAng(worldAng)
    let sector = Math.floor(a / SECTOR + 1e-9)
    let local = a - sector * SECTOR
    if (sector % 2 === 1) local = SECTOR - local
    return local - SECTOR * 0.5
  }

  /**
   * Pixi Y-down：worldAng 增大 ≈ 顺时针
   * @param {Layer} layer
   */
  function layerOrbitSpeed(layer) {
    if (layer === 'core') return 0.045 + (Math.random() - 0.5) * 0.02
    if (layer === 'inner') return 0.09 + (Math.random() - 0.5) * 0.03
    if (layer === 'mid') return -(0.17 + (Math.random() - 0.5) * 0.04)
    return 0.28 + (Math.random() - 0.5) * 0.05
  }

  /**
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
   * @param {Layer} layer
   */
  function layerBounds(layer) {
    if (layer === 'core') return { lo: 0.0, hi: 0.12 }
    if (layer === 'inner') return { lo: 0.12, hi: 0.3 }
    if (layer === 'mid') return { lo: 0.3, hi: 0.58 }
    return { lo: 0.58, hi: 1.02 }
  }

  /**
   * @param {Layer} layer
   */
  function randomHomeR(layer) {
    const { lo, hi } = layerBounds(layer)
    const span = hi - lo
    return lo + span * (0.1 + Math.random() * 0.8)
  }

  /**
   * 加权偏向外围：core 10 / inner 18 / mid 30 / outer 42
   * 任一层低于下限时优先补该层（外围优先于中心）
   * @returns {Layer}
   */
  function pickSpawnLayer() {
    if (countLayer('outer') < MIN_COUNT.outer) return 'outer'
    if (countLayer('mid') < MIN_COUNT.mid) return 'mid'
    if (countLayer('inner') < MIN_COUNT.inner) return 'inner'
    if (countLayer('core') < MIN_COUNT.core) return 'core'

    const r = Math.random()
    if (r < 0.1) return 'core'
    if (r < 0.28) return 'inner'
    if (r < 0.58) return 'mid'
    return 'outer'
  }

  /**
   * @param {Layer} layer
   * @param {{ includeExit?: boolean }} [opts]
   */
  function countLayer(layer, opts = {}) {
    const includeExit = !!opts.includeExit
    return shapes.filter(
      (s) => s.layer === layer && (includeExit || s.phase !== 'exit'),
    ).length
  }

  /**
   * @param {Layer} layer
   */
  function countExiting(layer) {
    return shapes.filter((s) => s.layer === layer && s.phase === 'exit').length
  }

  function aliveCount() {
    return shapes.filter((s) => s.phase !== 'exit').length
  }

  /**
   * @param {Layer} layer
   * @param {boolean} persistent
   */
  function lifeFor(layer, persistent) {
    if (persistent) return Infinity
    if (layer === 'core') return 22 + Math.random() * 10
    if (layer === 'inner') return 18 + Math.random() * 10
    if (layer === 'mid') return 12 + Math.random() * 6
    return 10 + Math.random() * 6
  }

  /**
   * @param {{
   *   delay?: number,
   *   homeR?: number,
   *   worldAng?: number,
   *   kind?: number,
   *   mode?: 'center' | 'gap' | 'core',
   *   layer?: Layer,
   *   persistent?: boolean,
   * }} [cfg]
   */
  function spawnShape(cfg = {}) {
    const mode = cfg.mode ?? 'gap'
    const layer = cfg.layer ?? layerFromR(cfg.homeR ?? 0.4)
    const homeR = cfg.homeR ?? randomHomeR(layer)
    const persistent = !!cfg.persistent
    const worldAng = normAng(
      cfg.worldAng ?? Math.random() * SECTOR * 0.9 + SECTOR * 0.05,
    )

    let r0 = homeR
    let scale0 = 0.18
    let expandDur = 0.8 + Math.random() * 0.5
    if (mode === 'center') {
      r0 = 0.015 + Math.random() * 0.02
      scale0 = 0.1
      expandDur = 1.55 + Math.random() * 1.0
    } else if (mode === 'core') {
      r0 = Math.max(0.015, homeR * 0.35)
      scale0 = 0.15
      expandDur = 1.1 + Math.random() * 0.6
    }

    /** @type {ProtoShape} */
    const s = {
      kind: cfg.kind ?? idSeq++ % 4,
      worldAng,
      birthAng: worldAng,
      homeR,
      r: r0,
      spin: (Math.random() - 0.5) * 0.5,
      spinSpeed:
        layer === 'core'
          ? (Math.random() - 0.5) * 0.28
          : (Math.random() - 0.5) * 0.45,
      layer,
      orbitSpeed: layerOrbitSpeed(layer),
      size:
        layer === 'core'
          ? 0.45 + Math.random() * 0.28
          : layer === 'inner'
            ? 0.65 + Math.random() * 0.35
            : layer === 'mid'
              ? 0.8 + Math.random() * 0.4
              : 0.9 + Math.random() * 0.45,
      age: 0,
      life: lifeFor(layer, persistent),
      delay: cfg.delay ?? Math.random() * 0.55,
      expandDur,
      phase: 'wait',
      expandT: 0,
      exitT: 0,
      bendSign: Math.random() > 0.5 ? 1 : -1,
      pulseAmp:
        layer === 'outer'
          ? 0.05 + Math.random() * 0.06
          : layer === 'mid'
            ? 0.03 + Math.random() * 0.04
            : layer === 'inner'
              ? 0.018 + Math.random() * 0.022
              : 0.012 + Math.random() * 0.016,
      pulseSpeed: 0.32 + Math.random() * 0.38,
      pulsePhase: 0,
      pulseOn: layer === 'core' ? Math.random() > 0.15 : Math.random() > 0.28,
      pulseTimer: 1.2 + Math.random() * 3.2,
      seed: Math.random() * 1000,
      alpha: 0,
      scaleMul: scale0,
      persistent,
      refillSpawned: false,
      exitReadyAt: 0,
    }
    shapes.push(s)
    return s
  }

  function seedInitial() {
    // 持久核心只留少量，避免中心星团过密
    const coreHomes = [0.05, 0.095]
    for (let i = 0; i < coreHomes.length; i++) {
      spawnShape({
        mode: 'center',
        layer: 'core',
        persistent: true,
        delay: 0.06 + i * 0.14,
        homeR: coreHomes[i],
        worldAng: SECTOR * (0.25 + i * 0.4),
        kind: i % 2 === 0 ? 0 : 2,
      })
    }
    // 全部从中心扩散；中外圈更密，角度铺满扇区
    const rest = [
      { layer: /** @type {Layer} */ ('inner'), r: 0.17 },
      { layer: /** @type {Layer} */ ('inner'), r: 0.24 },
      { layer: /** @type {Layer} */ ('inner'), r: 0.29 },
      { layer: /** @type {Layer} */ ('mid'), r: 0.34 },
      { layer: /** @type {Layer} */ ('mid'), r: 0.4 },
      { layer: /** @type {Layer} */ ('mid'), r: 0.46 },
      { layer: /** @type {Layer} */ ('mid'), r: 0.52 },
      { layer: /** @type {Layer} */ ('mid'), r: 0.57 },
      { layer: /** @type {Layer} */ ('outer'), r: 0.62 },
      { layer: /** @type {Layer} */ ('outer'), r: 0.68 },
      { layer: /** @type {Layer} */ ('outer'), r: 0.74 },
      { layer: /** @type {Layer} */ ('outer'), r: 0.8 },
      { layer: /** @type {Layer} */ ('outer'), r: 0.86 },
      { layer: /** @type {Layer} */ ('outer'), r: 0.91 },
      { layer: /** @type {Layer} */ ('outer'), r: 0.96 },
      { layer: /** @type {Layer} */ ('outer'), r: 1.0 },
    ]
    for (let i = 0; i < rest.length; i++) {
      const item = rest[i]
      spawnShape({
        mode: 'center',
        layer: item.layer,
        delay: 0.28 + i * 0.09 + Math.random() * 0.05,
        homeR: item.r + (Math.random() - 0.5) * 0.015,
        worldAng: ((i + 0.5) / rest.length) * SECTOR * 0.94 + SECTOR * 0.03,
        kind: (i + 1) % 4,
      })
    }
  }
  seedInitial()

  /**
   * @param {Graphics} mask
   * @param {number} R
   */
  function paintWedgeMask(mask, R) {
    const half = SECTOR * 0.5
    // 略超出半对角线，保证四角也被扇区盖住
    const reach = R * 1.08
    mask.clear()
    mask.moveTo(0, 0)
    const steps = 12
    for (let i = 0; i <= steps; i++) {
      const a = -half + (half * 2 * i) / steps
      mask.lineTo(Math.sin(a) * reach, Math.cos(a) * reach)
    }
    mask.closePath()
    mask.fill({ color: 0xffffff })
  }

  /**
   * @param {Graphics} g
   * @param {ProtoShape} s
   * @param {number} R
   */
  function paintInWedge(g, s, R) {
    if (s.phase === 'wait' || s.alpha < 0.02) return
    const localAng = worldToLocal(s.worldAng)
    const rad = s.r * R
    const x = Math.sin(localAng) * rad
    const y = Math.cos(localAng) * rad
    // 越靠外越大；核心保持克制
    const sizeBoost =
      s.layer === 'outer' ? 1.25 : s.layer === 'mid' ? 1.08 : s.layer === 'inner' ? 1.0 : 0.9
    const radial = 0.85 + Math.min(1.15, s.r) * 0.9
    const size = s.size * s.scaleMul * sizeBoost * radial
    const rot = localAng + s.spin
    paintKind(
      g,
      s.kind,
      size,
      s.seed,
      s.alpha,
      x,
      y,
      Math.cos(rot),
      Math.sin(rot),
    )
  }

  /**
   * @param {Graphics} g
   * @param {number} kind
   * @param {number} size
   * @param {number} seed
   * @param {number} alpha
   * @param {number} ox
   * @param {number} oy
   * @param {number} cos
   * @param {number} sin
   */
  function paintKind(g, kind, size, seed, alpha, ox, oy, cos, sin) {
    const a = Math.max(0, Math.min(1, alpha))
    if (a < 0.02) return
    /**
     * @param {number} lx
     * @param {number} ly
     */
    const xf = (lx, ly) => ({
      x: ox + lx * cos - ly * sin,
      y: oy + lx * sin + ly * cos,
    })
    const c0 = palette.kite
    const c1 = palette.kiteShade
    const c2 = palette.kiteEdge
    const accent = mixHex(c0, palette.iris, 0.4)
    const w = 22 * size
    const h = 34 * size
    const j = (n) => Math.sin(seed * 1.7 + n) * size * 2.2

    /**
     * @param {{ x: number, y: number }[]} pts
     * @param {number} color
     */
    function fillPoly(pts, color) {
      g.moveTo(pts[0].x, pts[0].y)
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y)
      g.closePath()
      g.fill({ color, alpha: a })
    }
    /**
     * @param {{ x: number, y: number }[]} pts
     */
    function strokePoly(pts) {
      g.moveTo(pts[0].x, pts[0].y)
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y)
      g.closePath()
      g.stroke({ width: 1.1, color: c2, alpha: a * 0.7 })
    }

    if (kind === 0) {
      const pts = [
        xf(0 + j(0), -h),
        xf(w * 0.85 + j(1), 0),
        xf(0 + j(2), h * 1.05),
        xf(-w * 0.85 + j(3), 0),
      ]
      fillPoly(pts, c0)
      fillPoly([xf(0, -h), xf(w * 0.85, 0), xf(0, 0)], c1)
      strokePoly(pts)
    } else if (kind === 1) {
      const pts = [xf(0, h), xf(w, -h * 0.55), xf(-w, -h * 0.55)]
      fillPoly(pts, accent)
      strokePoly(pts)
    } else if (kind === 2) {
      const pts = [
        xf(-w * 0.35, -h * 0.7),
        xf(w * 0.35, -h * 0.7),
        xf(w, h * 0.85),
        xf(-w, h * 0.85),
      ]
      fillPoly(pts, c1)
      strokePoly(pts)
    } else {
      const s0 = w * 0.95
      fillPoly(
        [xf(0, -s0), xf(s0 * 0.35, 0), xf(0, s0 * 1.15), xf(-s0 * 0.35, 0)],
        c0,
      )
      fillPoly(
        [xf(s0 * 0.15, -s0 * 0.25), xf(s0 * 1.05, 0), xf(s0 * 0.15, s0 * 0.25)],
        c2,
      )
      fillPoly(
        [
          xf(-s0 * 0.15, -s0 * 0.25),
          xf(-s0 * 1.05, 0),
          xf(-s0 * 0.15, s0 * 0.25),
        ],
        c1,
      )
    }
  }

  function redraw() {
    root.position.set(app.screen.width * 0.5, app.screen.height * 0.5)
    const R = screenR()
    crayon.width = Math.max(app.screen.width, app.screen.height) * 1.4
    crayon.height = crayon.width
    crayon.tilePosition.x += 0.1
    crayon.tilePosition.y += 0.06

    for (const { gfx, mask } of wedges) {
      paintWedgeMask(mask, R)
      gfx.clear()
      for (const s of shapes) paintInWedge(gfx, s, R)
    }
  }

  /**
   * @param {ProtoShape} s
   * @param {number} dt
   */
  function updatePulse(s, dt) {
    if (!s.pulseOn) return 0
    if (s.pulseTimer > 0) {
      s.pulseTimer -= dt
      return 0
    }
    s.pulsePhase += dt * s.pulseSpeed
    const cyc = s.pulsePhase
    const hold = 0.35
    const open = Math.PI
    const closeStart = open + hold
    const closeEnd = closeStart + Math.PI
    let pulse = 0
    if (cyc < open) {
      pulse = Math.sin(cyc) * s.pulseAmp
    } else if (cyc < closeStart) {
      pulse = s.pulseAmp
    } else if (cyc < closeEnd) {
      pulse = Math.sin(closeEnd - cyc) * s.pulseAmp
    } else {
      s.pulsePhase = 0
      s.pulseTimer = 1.5 + Math.random() * 3.8
      pulse = 0
    }
    return pulse
  }

  /**
   * 密度不足时立刻补；偏向外围，不再锁死中心优先
   * @param {number} dt
   */
  function updateSpawns(dt) {
    if (!initialDone) return

    const outerLow = countLayer('outer') < MIN_COUNT.outer
    const midLow = countLayer('mid') < MIN_COUNT.mid
    const urgent = outerLow || midLow || countLayer('inner') < MIN_COUNT.inner

    spawnTimer -= dt
    const needSpawn =
      (urgent && spawnTimer <= 0.3) ||
      (spawnTimer <= 0 && aliveCount() < MAX_ALIVE)

    if (!needSpawn) return
    if (aliveCount() >= MAX_ALIVE && !urgent) {
      spawnTimer = 0.6
      return
    }

    const layer = pickSpawnLayer()
    spawnTimer = urgent ? 0.5 + Math.random() * 0.4 : 2 + Math.random() * 2
    const batch = urgent
      ? 1 + (Math.random() > 0.4 ? 1 : 0)
      : 1 + Math.floor(Math.random() * 2)
    for (let i = 0; i < batch; i++) {
      if (aliveCount() >= MAX_ALIVE && !urgent) break
      spawnShape({
        mode: 'gap',
        layer,
        delay: i * 0.07 + Math.random() * 0.08,
        homeR: randomHomeR(layer),
        worldAng: Math.random() * SECTOR * 0.9 + SECTOR * 0.05,
      })
    }
  }

  /**
   * 寿命到点：先补位再淡出；同层同时退出不超过 1 个
   * @param {ProtoShape} s
   */
  function tryBeginExit(s) {
    if (s.persistent) return
    const pulsing = s.pulseTimer <= 0 && s.pulsePhase > 0.15
    if (pulsing) return

    const n = countLayer(s.layer)
    const exiting = countExiting(s.layer)
    if (exiting >= 1) {
      // 同层已有退出，稍延长
      s.life = s.age + 1.2 + Math.random()
      return
    }

    if (n <= MIN_COUNT[s.layer]) {
      if (!s.refillSpawned) {
        spawnShape({
          mode: s.layer === 'core' ? 'core' : 'gap',
          layer: s.layer,
          delay: 0,
          homeR: randomHomeR(s.layer),
          worldAng: Math.random() * SECTOR * 0.9 + SECTOR * 0.05,
        })
        s.refillSpawned = true
        s.exitReadyAt = s.age + 1.05
      }
      if (s.age < s.exitReadyAt) return
      // 补位已出现一段时间，仍守下限则再等
      if (countLayer(s.layer) <= MIN_COUNT[s.layer]) {
        s.exitReadyAt = s.age + 0.6
        return
      }
    }

    s.phase = 'exit'
    s.exitT = 0
  }

  /**
   * @param {number} dt
   */
  function tick(dt) {
    updateSpawns(dt)

    let booting = false

    for (const s of shapes) {
      s.age += dt

      if (s.phase === 'wait') {
        booting = true
        s.delay -= dt
        if (s.delay <= 0) {
          s.phase = 'expand'
          s.expandT = 0
        }
        continue
      }

      if (s.phase === 'expand') {
        if (!initialDone) booting = true
        s.expandT += dt / s.expandDur
        const t = Math.min(1, s.expandT)
        const ease = 1 - Math.pow(1 - t, 2.35)

        // 略弯扩散；到位前不绕心旋转（orbit 才开始）
        s.worldAng =
          s.birthAng +
          s.bendSign * Math.sin(t * Math.PI) * (s.layer === 'core' ? 0.1 : 0.2)
        s.spin += s.spinSpeed * dt * 0.4

        if (s.expandDur < 1.2) {
          // 后期空隙生成：就地淡入放大
          s.r = s.homeR
          s.scaleMul = Math.min(1, 0.18 + ease * 0.82)
          s.alpha = Math.min(1, ease * 1.15)
        } else {
          // 开场扩散：从中心连续推出到 homeR，远层略两段减速
          const startR = 0.016 + (s.seed % 7) * 0.002
          if (s.homeR > 0.45) {
            const mid = Math.min(0.38, s.homeR * 0.48)
            if (ease < 0.55) s.r = startR + (mid - startR) * (ease / 0.55)
            else {
              const u = (ease - 0.55) / 0.45
              const sm = u * u * (3 - 2 * u)
              s.r = mid + (s.homeR - mid) * sm
            }
          } else {
            s.r = startR + (s.homeR - startR) * ease
          }
          s.scaleMul = Math.min(1, 0.12 + ease * 0.88)
          s.alpha = Math.min(1, ease * 1.2)
        }

        if (t >= 1) {
          s.r = s.homeR
          s.worldAng = s.birthAng
          s.phase = 'orbit'
          s.scaleMul = 1
          s.alpha = 1
        }
        continue
      }

      if (s.phase === 'orbit') {
        s.worldAng += s.orbitSpeed * dt
        s.spin += s.spinSpeed * dt

        const pulse = updatePulse(s, dt)
        const { lo, hi } = layerBounds(s.layer)
        s.r = Math.max(lo, Math.min(hi, s.homeR + pulse))

        // 核心还可轻微缩放呼吸，但不离区
        if (s.layer === 'core' && s.persistent) {
          s.scaleMul = 0.92 + Math.sin(s.age * 0.55 + s.seed) * 0.08
        }

        if (!s.persistent && s.age >= s.life) {
          tryBeginExit(s)
        }
        continue
      }

      if (s.phase === 'exit') {
        s.exitT += dt / 1.4
        const t = Math.min(1, s.exitT)
        s.scaleMul = Math.max(0.04, 1 - t * 0.92)
        s.alpha = 1 - t
        s.worldAng += s.orbitSpeed * dt * 0.35
        s.spin += s.spinSpeed * dt * 0.2
      }
    }

    if (
      !initialDone &&
      !booting &&
      shapes.every((s) => s.phase === 'orbit' || s.phase === 'exit')
    ) {
      initialDone = true
    }

    shapes = shapes.filter((s) => !(s.phase === 'exit' && s.exitT >= 1))
    redraw()
  }

  redraw()

  return {
    root,
    tick,
    /** 调试：各层存活数量 */
    layerCounts() {
      return {
        core: countLayer('core'),
        inner: countLayer('inner'),
        mid: countLayer('mid'),
        outer: countLayer('outer'),
      }
    },
    resize() {
      redraw()
    },
    destroy() {
      try {
        if (crayonTex) {
          crayonTex.destroy(true)
        }
      } catch {
        /* ignore */
      }
      crayonTex = /** @type {any} */ (null)
      try {
        root.destroy({ children: true })
      } catch {
        /* ignore */
      }
    },
  }
}
