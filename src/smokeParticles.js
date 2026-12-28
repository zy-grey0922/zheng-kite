import { Particle, ParticleContainer, Sprite, Texture } from 'pixi.js'

/**
 * 可调参数（改这里即可）
 * - maxInfluenceRange：控制点半径上限；点与点之间线性插值，各点半径可差很多
 * - 靠近路径头/尾：影响「概率」线性归零（半径不因此变小）
 * - pullStrength / alongStrength：聚拢 / 沿线带动
 */
export const smokeFieldTuning = {
  maxInfluenceRange: 130,
  /** 朝线聚拢力度（低：少堆成带，主要靠沿线移动） */
  pullStrength: 2.2,
  /** 沿线带动力度 */
  alongStrength: 220,
  /**
   * 在影响范围内，沿线力有多少是「每帧必加」的底噪（0～1）
   */
  alongAlways: 0.92,
  /**
   * 速度朝切向对齐的强度（0～1）
   */
  alongAlign: 0.16,
  /**
   * 路径条数：最多 2 条同时存在
   * 若设为 0/1/2 则固定；设为 'random' 则按权重随机（含 0 条）
   */
  pathCount: 'random',
  /** 随机时：0 条 / 1 条 / 2 条 的概率（和为 1） */
  pathCountWeights: [0.08, 0.48, 0.44],
  /**
   * 0 条路径时：自由游走 + 偶尔与周围粒子结伴
   */
  freeWander: 18,
  freeFlockRadius: 56,
  freeFlockAlign: 0.22,
  freeFlockCohesion: 0.12,
  /** 每帧有多大概率加强结伴（0～1） */
  freeFlockChance: 0.35,
  /**
   * 粒子数基准：参考窗乘数=1
   * N = base × min(√(面积比), sizeMulMax) × min(dpr, dprCap)
   * （大屏不再按面积×dpr² 猛涨）
   */
  /** Cursor 参考窗下的数量 */
  particleCountBase: 28000,
  /** Cursor 演示窗参考尺寸（已测约 489×674；乘数在此为 1） */
  particleRefWidth: 489,
  particleRefHeight: 674,
  particleCountMin: 12000,
  particleCountMax: 48000,
  /** 大屏面积倍率上限（√面积比封顶） */
  particleSizeMulMax: 2,
  /** dpr 参与倍率的上限（不再 dpr²） */
  particleDprCap: 1.5,
  /** 路径自身流动/变形速度 */
  pathFlowSpeed: 22,
  /** 自由游走扰动：略高可减轻长期堆块，太大容易冲散沿线感 */
  wander: 16,
  /** 整体扩缩幅度（相对质心） */
  globalExpandAmp: 6,
  /** 亮点粒子视觉尺寸（Texture.WHITE 基准为 1px） */
  dotScale: 1.85,
  /** 调试：红色画路径 + 浅红峰值半径（默认关，按 P 开） */
  debugShowPaths: false,
  /** 影响概率相对标定曲线的倍率 */
  chanceScale: 2.0,
  /**
   * 速度随屏幕缩放：以 ref 对角线为 1，按当前对角线比例放大
   * （大屏粒子/路径移动更快）
   */
  speedScaleMin: 0.75,
  speedScaleMax: 2.4,
  /**
   * 距线越远，粒子越容易被随机删掉（真减数量，不是只跳过绘制）
   * - farKeepInside：当地影响半径内，此比例以内几乎不删
   * - farCullPerSec：完全在半径外时，大约每秒被删的概率强度
   * - farCullFloor：相对 target 数量的下限，防止删光
   */
  farCullEnabled: true,
  farKeepInside: 0.72,
  farCullPerSec: 1.15,
  farCullFloor: 0.45,
  /**
   * 线已出现在屏幕上时：额外抽一批粒子主动靠进影响带
   * （与线内原有拉力叠加；比例每次加载在 min～max 间随机）
   */
  seekShareMin: 0.16,
  seekShareMax: 0.28,
  /** 寻线拉力（把线外粒子拽到约 0.52×当地半径，避开概率峰环） */
  seekPullStrength: 9,
  /**
   * 概率峰附近：减弱径向聚拢 / 影响概率
   * - PullCut=1：峰心拉力可降至 0
   * - DeadZone：|距峰|/当地半径 小于此值时径向完全不吸
   */
  peakRingPullCut: 1,
  peakRingChanceCut: 0.55,
  peakRingDeadZone: 0.09,
  /**
   * 局部密度散开（默认关：容易把沿线撕成一簇簇）
   */
  densDisperseEnabled: false,
  densCellSize: 34,
  densSoftMul: 1.55,
  densHardMul: 2.9,
  densStrength: 14,
  /**
   * 风筝撞散（四散飞开）+ 散开后尾随一小段
   */
  kiteScatterEnabled: true,
  kiteScatterOuter: 3.4,
  kiteScatterBurst: 175,
  kiteScatterChaos: 0.9,
  kiteScatterSweep: 1.4,
  kiteScatterPathMute: 0.85,
  /** 被撞后，沿风筝移动方向被带着冲一小段的时长（秒） */
  kiteChaseTime: 0.6,
  /** 撞散粒子中，获得这股前冲的比例 */
  kiteChaseChance: 0.2,
  /** 前冲力度（只加移动方向速度，不往尾部聚） */
  kiteChaseDrift: 55,
  /** 前冲结束时再弹散一下 */
  kiteChaseEndBurst: 55,
  /**
   * 影响范围随窗口放大：
   * - 参考窗（particleRefWidth×Height，约 Cursor）→ ×1
   * - 浏览器锚点（默认 1920×1080）→ ×rangeScaleAtBrowser
   * 中间按面积线性插值
   */
  rangeScaleAtBrowser: 3,
  rangeScaleBrowserWidth: 1920,
  rangeScaleBrowserHeight: 1080,
  /**
   * 渲染风格（烟雾场本体；整屏 GLSL 水墨见 inkAtmosphere.js）：
   * - smoke：旧版气团亮点粒子（默认）
   * - ink：保留的粒子晕染实验路径
   */
  fieldStyle: 'smoke',
}

/** 原标定半径 700 → 现 200，所有距离锚点等比缩放 */
const RANGE_SCALE = 200 / 700
/** 概率曲线标定用的参考半径（与 maxInfluenceRange 对齐） */
const CHANCE_REF_RANGE = 200
/** 参考半径下概率峰值所在距离（原 500 → ≈142.9） */
const CHANCE_PEAK_DIST = 500 * RANGE_SCALE
/**
 * 曲线折点（按原 700 尺度）
 * - 峰两侧上凸段默认更宽，掉峰更慢
 * - 当地半径越短，峰宽再按比例横向拉大
 */
const K0 = 0
const K_LEFT = 420 * RANGE_SCALE
const K_PEAK = 500 * RANGE_SCALE
const K_RIGHT = 650 * RANGE_SCALE
const K_EDGE = 700 * RANGE_SCALE // = 200

/** 下凸幂次：越接近 1 越平缓，中间值区间更长（原为 2） */
const CONVEX_POWER = 1.25

/**
 * 当地半径偏小时，额外钝化峰值形状
 * @param {number} localRange
 */
function peakSoftForSmallRange(localRange) {
  const full = CHANCE_REF_RANGE
  const start = full * 0.9
  if (localRange >= start) return 1
  // ~180→1，~40→约 4.2
  return 1 + (start - localRange) / Math.max(24, full * 0.12)
}

/**
 * 峰宽倍率：半径越短，上凸段横向拉得越大
 * @param {number} localRange
 */
function peakWidthMulForRange(localRange) {
  const full = CHANCE_REF_RANGE
  const t = Math.max(0, Math.min(1, 1 - localRange / full))
  // full→1；约半半径→1.7；很短→约 2.4
  return 1 + t * 0.55 + t * t * 0.85
}

/**
 * 距线距离 → 影响概率（标定在半径=CHANCE_REF_RANGE 上）
 * @param {number} dist 到路径的像素距离
 * @param {number} localRange 该处影响半径
 * @param {number} [scale]
 * @param {number} [peakSoft=1] 峰值平滑：>1 时峰两侧更钝（小窗 / 小半径会再加大）
 */
export function influenceChanceAt(
  dist,
  localRange,
  scale = smokeFieldTuning.chanceScale,
  peakSoft = 1,
) {
  if (localRange <= 1e-6 || dist < 0 || dist >= localRange) return 0
  const soft = Math.max(peakSoft, peakSoftForSmallRange(localRange))
  const widthMul = peakWidthMulForRange(localRange)
  const dRef = (dist / localRange) * CHANCE_REF_RANGE
  return Math.min(1, chanceCurveRef(dRef, soft, widthMul) * scale)
}

/**
 * 靠近概率峰距离时的衰减（1 = 满力度，0 = 完全不吸）
 * @param {number} dist
 * @param {number} range
 * @param {number} cut 峰心最大削减量 0～1
 * @param {number} [deadZone=0] |距峰|/range 小于此值时直接返回 0
 */
function peakRingAtten(dist, range, cut, deadZone = 0) {
  if (range <= 1e-6) return 1
  const peak = range * (CHANCE_PEAK_DIST / CHANCE_REF_RANGE)
  const d = Math.abs(dist - peak)
  const dead = Math.max(0, deadZone) * range
  if (d <= dead) return 0
  if (cut <= 0) return 1
  const half = Math.max(8, range * 0.2)
  const u = (d - dead) / half
  if (u >= 1) return 1
  const t = 1 - u * u * (3 - 2 * u)
  return 1 - Math.max(0, Math.min(1, cut)) * t
}

/**
 * 半径抽样：小半径概率更低，偏向中大
 * @param {number} maxR
 */
function rollInfluenceRange(maxR) {
  const lo = maxR * 0.18
  const hi = maxR
  const u = Math.random()
  // 1-(1-u)^k：k>1 时更常落到较大值（略放缓，避免都贴上限）
  const t = 1 - Math.pow(1 - u, 1.85)
  return lo + (hi - lo) * t
}

/**
 * 上凸缓入缓出（两端导数更平，峰值更钝）
 * @param {number} t 0～1
 * @param {number} soft ≥1，越大越钝
 */
function easePeak(t, soft) {
  const s = Math.max(1, soft)
  // cosine ease，再做 soft 次平滑
  let u = 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, t)))
  for (let i = 1; i < s; i++) {
    u = 0.5 - 0.5 * Math.cos(Math.PI * u)
  }
  return u
}

/**
 * @param {number} d 等效距离 ∈ [0, CHANCE_REF_RANGE]
 * @param {number} [peakSoft=1]
 * @param {number} [widthMul=1] 峰两侧上凸段横向拉宽倍率
 */
function chanceCurveRef(d, peakSoft = 1, widthMul = 1) {
  const x = Math.max(K0, Math.min(CHANCE_REF_RANGE, d))
  const p0 = 0.5
  const pLeft = 0.72
  const pPeak = 0.8
  const pRight = 0.79
  const pEdge = 0.3

  const mul = Math.max(1, widthMul)
  const left = Math.max(K0 + 6, K_PEAK - (K_PEAK - K_LEFT) * mul)
  const right = Math.min(K_EDGE - 10, K_PEAK + (K_RIGHT - K_PEAK) * mul)

  // [0, left] 下凸更平缓：中间影响力占更长一段
  if (x <= left) {
    const t = x / Math.max(1e-6, left)
    return p0 + (pLeft - p0) * Math.pow(t, CONVEX_POWER)
  }
  // [left, peak] 上凸抬峰（平滑）
  if (x <= K_PEAK) {
    const t = (x - left) / Math.max(1e-6, K_PEAK - left)
    return pLeft + (pPeak - pLeft) * easePeak(t, peakSoft)
  }
  // [peak, right] 上凸过峰：横向更宽 → 掉峰更慢
  if (x <= right) {
    const t = (x - K_PEAK) / Math.max(1e-6, right - K_PEAK)
    return pPeak + (pRight - pPeak) * easePeak(t, peakSoft)
  }
  // [right, edge] 下凸收边
  const t = (x - right) / Math.max(1e-6, K_EDGE - right)
  return pRight + (pEdge - pRight) * Math.pow(t, CONVEX_POWER)
}

/**
 * 自由粒子 + 不可见流动路径吸引
 * - 每条路径有明确流动方向
 * - 半径：若干控制点（可差很多）+ 两点间线性插值
 * - 概率：距线曲线 × 头尾线性归零包络
 * - 附近粒子有概率被聚拢 / 沿线带动
 *
 * @param {import('pixi.js').Application} app
 * @param {import('pixi.js').Container} parent
 * @param {Partial<typeof smokeFieldTuning>} [overrides]
 */
export function createSmokeParticleField(app, parent, overrides = {}) {
  const cfg = { ...smokeFieldTuning, ...overrides }

  // 软面仍走 Canvas；亮点改 Pixi ParticleContainer（GPU）
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { alpha: true, willReadFrequently: false })
  const texture = Texture.from(canvas)
  const softSprite = new Sprite(texture)
  softSprite.eventMode = 'none'
  parent.addChild(softSprite)

  const dotTexture = Texture.WHITE
  const dotsLayer = new ParticleContainer({
    texture: dotTexture,
    dynamicProperties: {
      position: true,
      color: false,
      rotation: false,
      vertex: false,
      uvs: false,
    },
    roundPixels: true,
  })
  dotsLayer.eventMode = 'none'
  parent.addChild(dotsLayer)

  /** @type {import('pixi.js').Particle[]} */
  let dotPool = []
  let dotsBoundCount = -1

  /** 粒子 SoA（比对象数组轻：少 GC、更好缓存） */
  let particleCount = 0
  let particleCap = 0
  /** @type {Float32Array} */
  let px = new Float32Array(0)
  /** @type {Float32Array} */
  let py = new Float32Array(0)
  /** @type {Float32Array} */
  let pvx = new Float32Array(0)
  /** @type {Float32Array} */
  let pvy = new Float32Array(0)
  /** @type {Float32Array} */
  let pturn = new Float32Array(0)
  /** @type {Uint8Array} */
  let pcool = new Uint8Array(0)
  /** 寻线标记：1 = 会被拉向影响带 */
  /** @type {Uint8Array} */
  let pseek = new Uint8Array(0)
  /** 被风筝撞散后的尾随剩余时间（秒） */
  /** @type {Float32Array} */
  let pchase = new Float32Array(0)
  /** 本次加载抽出的寻线占比 */
  let seekShareRolled = 0.5
  /** @type {FlowPath[]} */
  let paths = []

  /** 软面密度网格边长（随窗口变，避免大屏被拉伸稀薄） */
  let DG = 160
  /** 长路径多采样，保证整条线都能被查到 */
  const PATH_SAMPLES = 64
  /** 半径控制点数量（绿点）；两点间线性插值 */
  const RANGE_KNOTS = 7

  let time = 0
  /** 开场加速：1 秒内从 4× 衰减到 1× */
  const INTRO_BOOST = 4
  const INTRO_DURATION = 1
  let globalPulse = Math.random() * Math.PI * 2
  const noise = makeValueNoise(mulberry32(7721))

  /** @type {Float32Array} */
  let density = new Float32Array(DG * DG)
  /** @type {Float32Array} */
  let densityTmp = new Float32Array(DG * DG)

  const softCanvas = document.createElement('canvas')
  softCanvas.width = DG
  softCanvas.height = DG
  const softCtx = softCanvas.getContext('2d', { willReadFrequently: true })
  /** @type {ImageData | null} */
  let softImage = null

  /** ink 模式：斜向蜡笔排线遮罩（随密度叠在晕染上） */
  const hatchCanvas = document.createElement('canvas')
  hatchCanvas.width = 256
  hatchCanvas.height = 256
  const hatchCtx = hatchCanvas.getContext('2d')
  paintInkHatchMask(hatchCtx, 256)
  /** ink 模式临时密度缓冲（晕染多趟模糊） */
  /** @type {Float32Array} */
  let inkBlurA = new Float32Array(0)
  /** @type {Float32Array} */
  let inkBlurB = new Float32Array(0)

  /**
   * 风筝本体碰撞态（由 kite 每帧写入）
   * @type {{
   *   x: number, y: number, rotation: number,
   *   vx: number, vy: number,
   *   halfW: number, topH: number, bottomH: number,
   * } | null}
   */
  let kiteBody = null
  /** 上一帧风筝椭圆内命中的粒子数（鸟群触发用） */
  let lastKiteHits = 0

  /**
   * 摊平线段缓存：每段 14 floats
   * ax ay bx by abx aby invAb2 rangeA rangeB txA tyA txB tyB tA  — 末尾另存 tB 用第 15？
   * 用 16：ax,ay,bx,by,abx,aby,invAb2,rA,rB,txA,tyA,txB,tyB,tA,tB,pad
   */
  const SEG_STRIDE = 16
  /** @type {Float32Array} */
  let segData = new Float32Array(0)
  let segCount = 0

  /** 0 路径时局部结伴用的粗网格（复用，避免每帧分配） */
  /** @type {Float32Array} */
  let flockSumX = new Float32Array(0)
  /** @type {Float32Array} */
  let flockSumY = new Float32Array(0)
  /** @type {Float32Array} */
  let flockSumVx = new Float32Array(0)
  /** @type {Float32Array} */
  let flockSumVy = new Float32Array(0)
  /** @type {Uint16Array} */
  let flockCount = new Uint16Array(0)
  let flockGw = 0
  let flockGh = 0

  /** 复用命中结果，避免每粒子 alloc */
  const hitOut = {
    dist: 0,
    range: 0,
    tx: 0,
    ty: 0,
    nx: 0,
    ny: 0,
    t: 0,
    ok: false,
  }

  /** 粒子 / 软面颜色（可由背景按钮 / C 键对换） */
  let tintMain = 0xffffff
  let tintAlt = 0xeaf3fa
  let alphaMain = 0.34
  let alphaAlt = 0.26
  /** @type {[number, number, number]} */
  let softBase = [248, 252, 255]
  /** @type {[number, number, number]} */
  let softLift = [7, 3, 0]
  let softMaxA = 130

  /**
   * 大窗提高密度图分辨率，聚合软面不被拉糊
   * @param {number} w
   * @param {number} h
   */
  function syncDensityGrid(w, h) {
    const next = Math.max(140, Math.min(360, Math.round(Math.sqrt(w * h) / 7)))
    if (next === DG && softImage) return
    DG = next
    density = new Float32Array(DG * DG)
    densityTmp = new Float32Array(DG * DG)
    inkBlurA = new Float32Array(DG * DG)
    inkBlurB = new Float32Array(DG * DG)
    softCanvas.width = DG
    softCanvas.height = DG
    softImage = softCtx.createImageData(DG, DG)
  }

  function isInkStyle() {
    return cfg.fieldStyle !== 'smoke'
  }

  /**
   * @param {import('pixi.js').Particle} dot
   * @param {number} cool
   */
  function styleDot(dot, cool) {
    if (cool) {
      dot.tint = tintAlt
      dot.alpha = alphaAlt
    } else {
      dot.tint = tintMain
      dot.alpha = alphaMain
    }
  }

  /** @param {number} n */
  function ensureDotPool(n) {
    const s = Math.max(0.5, cfg.dotScale || 1)
    while (dotPool.length < n) {
      const dot = new Particle({
        texture: dotTexture,
        x: 0,
        y: 0,
        scaleX: s,
        scaleY: s,
        anchorX: 0.5,
        anchorY: 0.5,
        tint: tintMain,
        alpha: alphaMain,
      })
      dotPool.push(dot)
    }
  }

  /**
   * @param {{
   *   softBase?: [number, number, number],
   *   softLift?: [number, number, number],
   *   softMaxA?: number,
   *   particleMain?: { tint: number, alpha: number },
   *   particleAlt?: { tint: number, alpha: number },
   * }} next
   */
  function setColors(next) {
    if (next.softBase) softBase = next.softBase
    if (next.softLift) softLift = next.softLift
    if (typeof next.softMaxA === 'number') softMaxA = next.softMaxA
    if (next.particleMain) {
      tintMain = next.particleMain.tint
      alphaMain = next.particleMain.alpha
    }
    if (next.particleAlt) {
      tintAlt = next.particleAlt.tint
      alphaAlt = next.particleAlt.alpha
    }
    for (let i = 0; i < dotPool.length; i++) {
      styleDot(dotPool[i], pcool[i] || 0)
    }
    dotsBoundCount = -1
    dotsLayer.update()
  }

  /** 数量变化时重建 ParticleContainer 子列表；每帧只改坐标 */
  function syncDotsLayer(n) {
    ensureDotPool(n)
    if (dotsBoundCount !== n) {
      const children = dotsLayer.particleChildren
      children.length = 0
      for (let i = 0; i < n; i++) {
        styleDot(dotPool[i], pcool[i])
        children.push(dotPool[i])
      }
      dotsLayer.update()
      dotsBoundCount = n
    }
    const dots = dotPool
    const xs = px
    const ys = py
    for (let i = 0; i < n; i++) {
      dots[i].x = xs[i]
      dots[i].y = ys[i]
    }
  }

  function resizeCanvas() {
    const w = Math.max(1, Math.floor(app.screen.width))
    const h = Math.max(1, Math.floor(app.screen.height))
    const sizeChanged = canvas.width !== w || canvas.height !== h
    if (sizeChanged) {
      canvas.width = w
      canvas.height = h
      texture.source.update()
      softSprite.width = w
      softSprite.height = h
      syncDensityGrid(w, h)
    }
    if (particleCount === 0) {
      syncDensityGrid(w, h)
      bootstrap(w, h)
    } else {
      if (sizeChanged) reseedIfNeeded(w, h)
      syncParticleCount(w, h)
    }
  }

  /**
   * N = base × min(√面积比, sizeMulMax) × min(dpr, dprCap)
   * @param {number} w
   * @param {number} h
   */
  function targetParticleCount(w, h) {
    const area = Math.max(1, w * h)
    const refArea = Math.max(
      1,
      cfg.particleRefWidth * cfg.particleRefHeight,
    )
    const dpr = Math.max(1, window.devicePixelRatio || 1)
    const sizeMul = Math.min(
      Math.sqrt(area / refArea),
      Math.max(1, cfg.particleSizeMulMax),
    )
    const dprMul = Math.min(dpr, Math.max(1, cfg.particleDprCap))
    const n = Math.round(cfg.particleCountBase * sizeMul * dprMul)
    return Math.max(cfg.particleCountMin, Math.min(cfg.particleCountMax, n))
  }

  /**
   * @param {number} w
   * @param {number} h
   */
  /**
   * 屏幕越大速度倍率越高（∝ 对角线 / 参考对角线）
   * @param {number} w
   * @param {number} h
   */
  function screenSpeedScale(w, h) {
    const refDiag = Math.hypot(1920, 1080)
    const diag = Math.hypot(w, h)
    const s = diag / Math.max(1, refDiag)
    return clamp(s, cfg.speedScaleMin, cfg.speedScaleMax)
  }

  /**
   * 影响半径屏幕倍率：参考窗=1，1920×1080=rangeScaleAtBrowser（默认 3）
   * @param {number} w
   * @param {number} h
   */
  function influenceRangeScale(w, h) {
    const refArea = Math.max(1, cfg.particleRefWidth * cfg.particleRefHeight)
    const browserArea = Math.max(
      refArea + 1,
      cfg.rangeScaleBrowserWidth * cfg.rangeScaleBrowserHeight,
    )
    const area = Math.max(1, w * h)
    const t = clamp((area - refArea) / (browserArea - refArea), 0, 1)
    const atBrowser = Math.max(1, cfg.rangeScaleAtBrowser)
    return 1 + t * (atBrowser - 1)
  }

  /**
   * @param {number} cap
   */
  function ensureParticleCap(cap) {
    if (cap <= particleCap) return
    const next = Math.max(cap, particleCap ? particleCap * 2 : 4096)
    const nx = new Float32Array(next)
    const ny = new Float32Array(next)
    const nvx = new Float32Array(next)
    const nvy = new Float32Array(next)
    const nturn = new Float32Array(next)
    const ncool = new Uint8Array(next)
    const nseek = new Uint8Array(next)
    const nchase = new Float32Array(next)
    if (particleCount > 0) {
      nx.set(px.subarray(0, particleCount))
      ny.set(py.subarray(0, particleCount))
      nvx.set(pvx.subarray(0, particleCount))
      nvy.set(pvy.subarray(0, particleCount))
      nturn.set(pturn.subarray(0, particleCount))
      ncool.set(pcool.subarray(0, particleCount))
      nseek.set(pseek.subarray(0, particleCount))
      nchase.set(pchase.subarray(0, particleCount))
    }
    px = nx
    py = ny
    pvx = nvx
    pvy = nvy
    pturn = nturn
    pcool = ncool
    pseek = nseek
    pchase = nchase
    particleCap = next
  }

  /**
   * @param {number} i
   * @param {number} w
   * @param {number} h
   * @param {boolean} [preferNearPath]
   */
  function writeSpawn(i, w, h, preferNearPath = false) {
    const ang = Math.random() * Math.PI * 2
    const ss = screenSpeedScale(w, h)
    // 生成时带上开场 4×，随后 1 秒内衰减到正常
    const spd = (8 + Math.random() * 22) * ss * INTRO_BOOST
    let x = Math.random() * w
    let y = Math.random() * h
    if (preferNearPath && paths.length > 0 && segCount > 0) {
      // 多试几次，偏向落在影响带内（远处少生）
      for (let tryN = 0; tryN < 6; tryN++) {
        const path = paths[(Math.random() * paths.length) | 0]
        const samples = path.samples
        if (!samples.length) break
        const s = samples[(Math.random() * samples.length) | 0]
        const rad = s.range * (0.15 + Math.random() * 0.85)
        const a = Math.random() * Math.PI * 2
        x = s.x + Math.cos(a) * rad
        y = s.y + Math.sin(a) * rad
        if (x >= 0 && x < w && y >= 0 && y < h) break
        x = ((x % w) + w) % w
        y = ((y % h) + h) % h
        break
      }
    }
    px[i] = x
    py[i] = y
    pvx[i] = Math.cos(ang) * spd
    pvy[i] = Math.sin(ang) * spd
    pturn[i] = (Math.random() - 0.5) * 1.4
    pcool[i] = Math.random() > 0.5 ? 1 : 0
    pseek[i] = Math.random() < seekShareRolled ? 1 : 0
    pchase[i] = 0
  }

  /** 交换删除下标 i 的粒子 */
  function removeParticleAt(i) {
    const last = particleCount - 1
    if (i < last) {
      px[i] = px[last]
      py[i] = py[last]
      pvx[i] = pvx[last]
      pvy[i] = pvy[last]
      pturn[i] = pturn[last]
      pcool[i] = pcool[last]
      pseek[i] = pseek[last]
      pchase[i] = pchase[last]
      if (dotPool[i]) styleDot(dotPool[i], pcool[i])
    }
    particleCount = last
    dotsBoundCount = -1
  }

  /** 路径是否已有采样点落在屏幕内 */
  function pathsVisibleOnScreen(w, h) {
    for (const path of paths) {
      const samples = path.samples
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i]
        if (s.x >= 0 && s.x < w && s.y >= 0 && s.y < h) return true
      }
    }
    return false
  }

  /**
   * 距线越远，被删概率越高（按当地 range 归一）
   * @param {number} dist
   * @param {number} range
   * @param {number} dt
   */
  function shouldCullFar(dist, range, dt) {
    if (!cfg.farCullEnabled) return false
    const rate = cfg.farCullPerSec
    if (rate <= 0) return false
    const r = Math.max(1, range)
    const keep = Math.max(0, Math.min(0.95, cfg.farKeepInside))
    const u = dist / r
    let intensity = 0
    if (u <= keep) intensity = 0
    else if (u >= 1) intensity = 1
    else {
      const t = (u - keep) / (1 - keep)
      intensity = t * t
    }
    if (intensity <= 0) return false
    // 1 - exp(-λ dt) ≈ 稳定的每秒概率
    const p = 1 - Math.exp(-rate * intensity * dt)
    return Math.random() < p
  }

  /**
   * @param {number} w
   * @param {number} h
   */
  function syncParticleCount(w, h) {
    const target = targetParticleCount(w, h)
    // 有路径且开启远距删减：不强制回填满额
    if (cfg.farCullEnabled && paths.length > 0) {
      const floor = Math.max(
        1,
        Math.floor(target * Math.max(0.05, Math.min(1, cfg.farCullFloor))),
      )
      if (particleCount < floor) {
        ensureParticleCap(floor)
        rebuildSegCache()
        for (let i = particleCount; i < floor; i++) {
          writeSpawn(i, w, h, true)
        }
        particleCount = floor
        dotsBoundCount = -1
      } else if (particleCount > target) {
        particleCount = target
        dotsBoundCount = -1
      }
      return
    }
    if (target > particleCount) {
      ensureParticleCap(target)
      for (let i = particleCount; i < target; i++) {
        writeSpawn(i, w, h, paths.length > 0)
      }
    }
    if (particleCount !== target) dotsBoundCount = -1
    particleCount = target
  }

  /**
   * 决定本次路径条数：1～3，默认 20% / 55% / 25%
   */
  function rollPathCount() {
    const raw = cfg.pathCount
    if (raw === 0 || raw === 1 || raw === 2) return raw
    // 兼容旧配置写 3 → 当作 2
    if (raw === 3) return 2
    const w = cfg.pathCountWeights || [0.22, 0.43, 0.35]
    const r = Math.random()
    if (r < w[0]) return 0
    if (r < w[0] + w[1]) return 1
    return 2
  }

  /**
   * @param {number} w
   * @param {number} h
   */
  function bootstrap(w, h) {
    particleCount = 0
    paths = []

    const nPaths = rollPathCount()
    for (let i = 0; i < nPaths; i++) {
      paths.push(makePath(w, h, i))
    }
    // 路径采样立刻就绪，首帧就能影响粒子
    for (const path of paths) {
      refreshPathSamples(path, w, h)
    }
    rebuildSegCache()

    // 全屏均匀随机，不要热点圆团；随后立刻被线牵引
    const lo = Math.min(cfg.seekShareMin, cfg.seekShareMax)
    const hi = Math.max(cfg.seekShareMin, cfg.seekShareMax)
    seekShareRolled = lo + Math.random() * (hi - lo || 0)
    const n = targetParticleCount(w, h)
    ensureParticleCap(n)
    for (let i = 0; i < n; i++) {
      writeSpawn(i, w, h, false)
    }
    particleCount = n
    dotsBoundCount = -1

    // 有路径时：开场砍远处；0 条路径不砍（全体自由游走）
    if (cfg.farCullEnabled && paths.length > 0) {
      const floor = Math.max(
        1,
        Math.floor(n * Math.max(0.05, Math.min(1, cfg.farCullFloor))),
      )
      for (let i = 0; i < particleCount; ) {
        if (pseek[i]) {
          i++
          continue
        }
        const hit = nearestPathInfluence(px[i], py[i])
        const dist = hit ? hit.dist : 1e9
        const range =
          hit && hit.range > 1
            ? hit.range
            : cfg.maxInfluenceRange * influenceRangeScale(w, h)
        // 用较大 dt 模拟「瞬间」减量
        if (particleCount > floor && shouldCullFar(dist, range, 0.85)) {
          removeParticleAt(i)
          continue
        }
        i++
      }
    }
  }

  /**
   * 一条不可见流动路径：样条中心线 + 沿程弯曲/漂移
   * @param {number} w
   * @param {number} h
   * @param {number} index
   * @returns {FlowPath}
   */
  function makePath(w, h, index) {
    const ang = (-55 + index * 20 + (Math.random() - 0.5) * 35) * (Math.PI / 180)
    const len = Math.hypot(w, h) * (1.1 + Math.random() * 0.6)
    const rangeKnots = new Float32Array(RANGE_KNOTS)
    const rangeBases = new Float32Array(RANGE_KNOTS)
    const rangeTargets = new Float32Array(RANGE_KNOTS)
    const rangeHold = new Float32Array(RANGE_KNOTS)
    for (let k = 0; k < RANGE_KNOTS; k++) {
      // 各点半径仍可差很多，但小半径更少见
      const r = rollInfluenceRange(cfg.maxInfluenceRange)
      rangeBases[k] = r
      rangeKnots[k] = r
      rangeTargets[k] = r
      // 一开始先静一会儿
      rangeHold[k] = 1.5 + Math.random() * 4
    }
    return {
      cx: w * (0.2 + Math.random() * 0.6),
      cy: h * (0.2 + Math.random() * 0.6),
      ang,
      len,
      bend: 0.08 + Math.random() * 0.16,
      bendFreq: 1.2 + Math.random() * 2.4,
      bendPhase: Math.random() * Math.PI * 2,
      flowDir: Math.random() > 0.5 ? 1 : -1,
      flow: cfg.pathFlowSpeed * (0.65 + Math.random() * 0.7),
      driftX: (Math.random() - 0.5) * 10,
      driftY: (Math.random() - 0.5) * 8,
      spin: (Math.random() - 0.5) * 0.035,
      seed: Math.random() * 100,
      rangeKnots,
      rangeBases,
      rangeTargets,
      rangeHold,
      /** 呼吸速度很慢（像素/秒） */
      rangeLerpSpeed: 6 + Math.random() * 8,
      /** @type {{ x: number, y: number, tx: number, ty: number, range: number, t: number }[]} */
      samples: [],
    }
  }

  /**
   * 半径呼吸：相对初始 base 小幅偏移；可长时间几乎不变
   * @param {FlowPath} path
   * @param {number} dt
   */
  function updatePathRanges(path, dt) {
    const maxR = cfg.maxInfluenceRange
    const minR = maxR * 0.18
    // 相对 base 的最大偏移（像素），呼吸范围小
    const breathAmp = Math.max(8, maxR * 0.08)
    for (let k = 0; k < RANGE_KNOTS; k++) {
      const base = path.rangeBases[k]
      const cur = path.rangeKnots[k]

      if (path.rangeHold[k] > 0) {
        path.rangeHold[k] -= dt
        // 静止期：微微贴回 base，几乎看不出变化
        path.rangeKnots[k] = cur + (base - cur) * Math.min(1, 0.15 * dt)
        continue
      }

      let tgt = path.rangeTargets[k]
      if (Math.abs(tgt - cur) < 0.8) {
        // 一半时间再进入静止；一半时间选 base 附近的新目标
        if (Math.random() < 0.55) {
          path.rangeHold[k] = 2 + Math.random() * 6
          path.rangeTargets[k] = base
          continue
        }
        const delta = (Math.random() * 2 - 1) * breathAmp
        tgt = clamp(base + delta, minR, maxR)
        path.rangeTargets[k] = tgt
      }

      const step =
        Math.sign(tgt - cur) *
        Math.min(Math.abs(tgt - cur), path.rangeLerpSpeed * dt)
      path.rangeKnots[k] = clamp(cur + step, minR, maxR)
    }
  }

  /**
   * 两点间半径插值（smoothstep，减轻「一节一节」折感）
   * @param {FlowPath} path
   * @param {number} t 0～1
   */
  function rangeAt(path, t) {
    const u = Math.max(0, Math.min(1, t)) * (RANGE_KNOTS - 1)
    const i = Math.min(RANGE_KNOTS - 2, u | 0)
    let f = u - i
    f = f * f * (3 - 2 * f)
    return path.rangeKnots[i] * (1 - f) + path.rangeKnots[i + 1] * f
  }

  /**
   * 头尾影响渐灭：中间大段保持满影响，只在两端约 18% 线性收束
   * （比「中点帐篷」更容易形成连续一段）
   * @param {number} t 0～1
   */
  function chanceEndTaper(t) {
    const u = Math.max(0, Math.min(1, t))
    const edge = 0.18
    if (u < edge) return u / edge
    if (u > 1 - edge) return (1 - u) / edge
    return 1
  }

  /**
   * 刷新路径采样点（位置、切向、当地影响半径）
   * @param {FlowPath} path
   * @param {number} w
   * @param {number} h
   */
  function refreshPathSamples(path, w, h) {
    const samples = path.samples
    samples.length = 0
    const c = Math.cos(path.ang)
    const s = Math.sin(path.ang)
    const half = path.len * 0.5
    const rangeMul = influenceRangeScale(w, h)

    for (let i = 0; i < PATH_SAMPLES; i++) {
      const t = i / (PATH_SAMPLES - 1)
      const u = t * 2 - 1
      const along = u * half
      const bend =
        Math.sin(u * Math.PI * path.bendFreq + path.bendPhase + time * 0.2) *
          path.bend *
          path.len +
        noise.sample(u * 3 + path.seed, time * 0.1 + path.seed) * path.bend * path.len * 0.7

      const x = path.cx + c * along - s * bend
      const y = path.cy + s * along + c * bend

      // 切向（沿路径 + 弯曲导数近似）
      const du = 0.02
      const u2 = Math.min(1, u + du)
      const along2 = u2 * half
      const bend2 =
        Math.sin(u2 * Math.PI * path.bendFreq + path.bendPhase + time * 0.2) *
          path.bend *
          path.len +
        noise.sample(u2 * 3 + path.seed, time * 0.1 + path.seed) * path.bend * path.len * 0.7
      const x2 = path.cx + c * along2 - s * bend2
      const y2 = path.cy + s * along2 + c * bend2
      let tx = x2 - x
      let ty = y2 - y
      const tl = Math.hypot(tx, ty) || 1
      tx /= tl
      ty /= tl

      // 半径：控制点插值 × 屏幕倍率（参考窗×1，浏览器×3）
      samples.push({
        x,
        y,
        tx: tx * path.flowDir,
        ty: ty * path.flowDir,
        range: rangeAt(path, t) * rangeMul,
        t,
      })
    }
  }

  /** 路径刷新后重建线段 flat buffer（采样数不变，查询更快） */
  function rebuildSegCache() {
    let n = 0
    for (const path of paths) {
      n += Math.max(0, path.samples.length - 1)
    }
    if (segData.length < n * SEG_STRIDE) {
      segData = new Float32Array(n * SEG_STRIDE)
    }
    segCount = n
    let o = 0
    for (const path of paths) {
      const samples = path.samples
      for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i]
        const b = samples[i + 1]
        const abx = b.x - a.x
        const aby = b.y - a.y
        const ab2 = abx * abx + aby * aby
        segData[o++] = a.x
        segData[o++] = a.y
        segData[o++] = b.x
        segData[o++] = b.y
        segData[o++] = abx
        segData[o++] = aby
        segData[o++] = ab2 > 1e-8 ? 1 / ab2 : 0
        segData[o++] = a.range
        segData[o++] = b.range
        segData[o++] = a.tx
        segData[o++] = a.ty
        segData[o++] = b.tx
        segData[o++] = b.ty
        segData[o++] = a.t
        segData[o++] = b.t
        segData[o++] = 0
      }
    }
  }

  /**
   * 投影到路径折线最近线段（读 flat 缓存；比对象采样链更快）
   * @param {number} px
   * @param {number} py
   */
  function nearestPathInfluence(px, py) {
    let bestDistSq = Infinity
    hitOut.ok = false
    const data = segData
    const n = segCount
    for (let s = 0; s < n; s++) {
      const o = s * SEG_STRIDE
      const ax = data[o]
      const ay = data[o + 1]
      const abx = data[o + 4]
      const aby = data[o + 5]
      const invAb2 = data[o + 6]
      let u = ((px - ax) * abx + (py - ay) * aby) * invAb2
      if (u < 0) u = 0
      else if (u > 1) u = 1
      const qx = ax + abx * u
      const qy = ay + aby * u
      const dx = px - qx
      const dy = py - qy
      const distSq = dx * dx + dy * dy
      if (distSq >= bestDistSq) continue
      bestDistSq = distSq
      const dist = Math.sqrt(distSq)
      const inv = dist > 1e-4 ? 1 / dist : 0
      const u1 = 1 - u
      let tx = data[o + 9] * u1 + data[o + 11] * u
      let ty = data[o + 10] * u1 + data[o + 12] * u
      const tl = Math.sqrt(tx * tx + ty * ty) || 1
      hitOut.dist = dist
      hitOut.range = data[o + 7] * u1 + data[o + 8] * u
      hitOut.tx = tx / tl
      hitOut.ty = ty / tl
      hitOut.nx = dx * inv
      hitOut.ny = dy * inv
      hitOut.t = data[o + 13] * u1 + data[o + 14] * u
      hitOut.ok = true
    }
    return hitOut.ok ? hitOut : null
  }

  /**
   * @param {number} w
   * @param {number} h
   */
  function reseedIfNeeded(w, h) {
    const n = particleCount
    for (let i = 0; i < n; i++) {
      if (px[i] > w) px[i] = Math.random() * w
      if (py[i] > h) py[i] = Math.random() * h
    }
  }

  /**
   * @param {number} dt
   */
  function step(dt) {
    const w = canvas.width
    const h = canvas.height
    const n = particleCount
    if (w < 2 || h < 2 || n === 0) return
    time += dt
    const ss = screenSpeedScale(w, h)
    // 开场：1 秒内 4× → 1×（ease-out，前快后慢收）
    const introT = Math.min(1, time / INTRO_DURATION)
    const introBoost =
      1 + (INTRO_BOOST - 1) * (1 - introT) * (1 - introT)
    const spdMul = ss * introBoost

    const hasPaths = paths.length > 0

    // 路径缓流、变形（大屏更快；开场同样加速）
    if (hasPaths) {
      for (const path of paths) {
        path.cx += path.driftX * dt * 0.2 * spdMul
        path.cy += path.driftY * dt * 0.2 * spdMul
        path.ang += path.spin * dt * spdMul
        path.bendPhase += 0.15 * dt
        path.cx +=
          Math.cos(path.ang) * path.flowDir * path.flow * dt * 0.15 * spdMul
        path.cy +=
          Math.sin(path.ang) * path.flowDir * path.flow * dt * 0.15 * spdMul

        if (path.cx < -path.len * 0.2) path.cx = w + path.len * 0.2
        if (path.cx > w + path.len * 0.2) path.cx = -path.len * 0.2
        if (path.cy < -path.len * 0.2) path.cy = h + path.len * 0.2
        if (path.cy > h + path.len * 0.2) path.cy = -path.len * 0.2

        updatePathRanges(path, dt)
        refreshPathSamples(path, w, h)
      }
      rebuildSegCache()
    } else {
      segCount = 0
    }

    const xs = px
    const ys = py
    const vxs = pvx
    const vys = pvy
    const turns = pturn

    let cx = 0
    let cy = 0
    for (let i = 0; i < n; i++) {
      cx += xs[i]
      cy += ys[i]
    }
    cx /= n
    cy /= n
    globalPulse += 0.18 * dt
    const globalExpand = Math.sin(globalPulse) * cfg.globalExpandAmp * spdMul

    const wanderAmp =
      (hasPaths ? cfg.wander : cfg.freeWander) * spdMul * dt
    const pull = cfg.pullStrength
    const along = cfg.alongStrength
    const always = Math.max(0, Math.min(1, cfg.alongAlways))
    const alignBase = Math.max(0, Math.min(1, cfg.alongAlign))
    const chanceScale = cfg.chanceScale
    const shortSide = Math.min(w, h)
    const peakSoft = shortSide < 900 ? 1 + (900 - shortSide) / 450 : 1
    const forceScale = dt * 60 * spdMul
    const maxSpd = 42 * spdMul
    const minSpd = 4 * spdMul
    const targetN = targetParticleCount(w, h)
    const cullFloor = Math.max(
      1,
      Math.floor(targetN * Math.max(0.05, Math.min(1, cfg.farCullFloor))),
    )
    const doFarCull = cfg.farCullEnabled && hasPaths
    const pathsOnScreen = hasPaths && pathsVisibleOnScreen(w, h)
    const seekPull = cfg.seekPullStrength
    const seeks = pseek
    const rangeMul = influenceRangeScale(w, h)
    const fallbackRange = cfg.maxInfluenceRange * rangeMul

    const kiteOn = !!(cfg.kiteScatterEnabled && kiteBody)
    const kiteOuter = Math.max(1.05, cfg.kiteScatterOuter || 3.4)
    const kiteBurst = cfg.kiteScatterBurst || 0
    const kiteChaos = Math.max(0, Math.min(1, cfg.kiteScatterChaos ?? 0.9))
    const kiteSweep = cfg.kiteScatterSweep || 0
    const kiteMute = Math.max(0, Math.min(1, cfg.kiteScatterPathMute ?? 0.85))
    const chaseTimeMax = Math.max(0.05, cfg.kiteChaseTime || 0.6)
    const chaseChance = Math.max(0, Math.min(1, cfg.kiteChaseChance ?? 0.2))
    const chaseDrift = cfg.kiteChaseDrift || 0
    const chaseEndBurst = cfg.kiteChaseEndBurst || 0
    let kiteCos = 1
    let kiteSin = 0
    let kiteSpd = 0
    let kiteFx = 0
    let kiteFy = 0
    let kiteHits = 0
    let kiteRx = 1
    let kiteRy = 1
    if (kiteOn) {
      kiteCos = Math.cos(kiteBody.rotation)
      kiteSin = Math.sin(kiteBody.rotation)
      kiteSpd = Math.hypot(kiteBody.vx, kiteBody.vy)
      if (kiteSpd > 1e-4) {
        kiteFx = kiteBody.vx / kiteSpd
        kiteFy = kiteBody.vy / kiteSpd
      }
      kiteRx = Math.max(8, kiteBody.halfW * kiteOuter)
      kiteRy = Math.max(
        8,
        Math.max(kiteBody.topH, kiteBody.bottomH) * kiteOuter,
      )
    }

    // 0 路径：粗网格结伴（对齐 + 轻微聚拢），比两两距离便宜
    let flockCell = 0
    let flockInvCell = 0
    if (!hasPaths) {
      flockCell = Math.max(24, cfg.freeFlockRadius)
      flockInvCell = 1 / flockCell
      const gw = Math.max(1, Math.ceil(w * flockInvCell))
      const gh = Math.max(1, Math.ceil(h * flockInvCell))
      const cells = gw * gh
      if (gw !== flockGw || gh !== flockGh || flockCount.length < cells) {
        flockGw = gw
        flockGh = gh
        flockSumX = new Float32Array(cells)
        flockSumY = new Float32Array(cells)
        flockSumVx = new Float32Array(cells)
        flockSumVy = new Float32Array(cells)
        flockCount = new Uint16Array(cells)
      } else {
        flockSumX.fill(0)
        flockSumY.fill(0)
        flockSumVx.fill(0)
        flockSumVy.fill(0)
        flockCount.fill(0)
      }
      for (let i = 0; i < n; i++) {
        const gx = Math.min(gw - 1, Math.max(0, (xs[i] * flockInvCell) | 0))
        const gy = Math.min(gh - 1, Math.max(0, (ys[i] * flockInvCell) | 0))
        const ci = gy * gw + gx
        flockSumX[ci] += xs[i]
        flockSumY[ci] += ys[i]
        flockSumVx[ci] += vxs[i]
        flockSumVy[ci] += vys[i]
        flockCount[ci]++
      }
    }

    const flockAlign = cfg.freeFlockAlign
    const flockCoh = cfg.freeFlockCohesion
    const flockChance = cfg.freeFlockChance

    for (let i = 0; i < particleCount; ) {
      let vx = vxs[i]
      let vy = vys[i]
      let turn = turns[i]
      let x = xs[i]
      let y = ys[i]
      const isSeeker = seeks[i] !== 0

      // 1) 随机游走 + 曲线转弯
      vx += (Math.random() - 0.5) * wanderAmp
      vy += (Math.random() - 0.5) * wanderAmp
      turn += (Math.random() - 0.5) * 2.2 * dt
      if (turn < -2.2) turn = -2.2
      else if (turn > 2.2) turn = 2.2
      {
        const c = Math.cos(turn * dt)
        const s = Math.sin(turn * dt)
        const nx = vx * c - vy * s
        const ny = vx * s + vy * c
        vx = nx
        vy = ny
      }

      // 风筝撞散 + 散开后尾随一小段
      let kiteFall = 0
      let chaseLeft = pchase[i] || 0
      if (kiteOn) {
        const rdx = x - kiteBody.x
        const rdy = y - kiteBody.y
        const lx = rdx * kiteCos + rdy * kiteSin
        const ly = -rdx * kiteSin + rdy * kiteCos
        const eu = Math.hypot(lx / kiteRx, ly / kiteRy)

        if (eu < 1) {
          kiteHits++
          kiteFall = 1 - eu
          kiteFall = kiteFall * kiteFall * (3 - 2 * kiteFall)

          let ox = rdx
          let oy = rdy
          const oLen = Math.hypot(ox, oy)
          if (oLen > 1e-4) {
            ox /= oLen
            oy /= oLen
          } else {
            const a0 = Math.random() * Math.PI * 2
            ox = Math.cos(a0)
            oy = Math.sin(a0)
          }
          const a = Math.random() * Math.PI * 2
          let bx = Math.cos(a)
          let by = Math.sin(a)
          bx = bx * kiteChaos + ox * (1 - kiteChaos)
          by = by * kiteChaos + oy * (1 - kiteChaos)
          const bLen = Math.hypot(bx, by) || 1
          bx /= bLen
          by /= bLen

          const kick =
            kiteBurst *
            kiteFall *
            (0.75 + Math.random() * 0.85) *
            (eu < 0.55 ? 1.5 : 1) *
            forceScale
          vx += bx * kick
          vy += by * kick

          const shatter = kiteFall * (0.55 + Math.random() * 0.4)
          const oldSpd = Math.hypot(vx, vy) || 1
          vx = vx * (1 - shatter) + bx * oldSpd * shatter
          vy = vy * (1 - shatter) + by * oldSpd * shatter

          if (kiteSpd > 40 && kiteSweep > 0) {
            const spray =
              kiteSweep * kiteFall * kiteSpd * dt * (8 + Math.random() * 10)
            vx += (kiteFx * 0.45 + bx * 0.55) * spray
            vy += (kiteFy * 0.45 + by * 0.55) * spray
          }

          turn += (Math.random() - 0.5) * 4.2 * kiteFall
          // 少数粒子获得一段前冲（只跟移动方向，不往尾部聚）
          if (chaseLeft <= 0 && kiteSpd > 25 && Math.random() < chaseChance) {
            chaseLeft = chaseTimeMax
          }
        }

        // 前冲：约 0.6s 只加风筝前进方向速度，然后弹散
        if (chaseLeft > 0) {
          const prevChase = chaseLeft
          if (kiteSpd > 25 && chaseDrift > 0) {
            const life = Math.min(1, chaseLeft / chaseTimeMax)
            // 前半段更明显，后半段衰减
            const wgt = life * life
            const drift = chaseDrift * wgt * forceScale
            vx += kiteFx * drift
            vy += kiteFy * drift
            kiteFall = Math.max(kiteFall, wgt * 0.35)
          }

          chaseLeft = Math.max(0, chaseLeft - dt)
          if (prevChase > 0 && chaseLeft <= 0 && chaseEndBurst > 0) {
            const a = Math.random() * Math.PI * 2
            const kick =
              chaseEndBurst * (0.65 + Math.random() * 0.55) * forceScale
            vx += Math.cos(a) * kick
            vy += Math.sin(a) * kick
            turn += (Math.random() - 0.5) * 2.8
          }
        }
      } else if (chaseLeft > 0) {
        const prevChase = chaseLeft
        chaseLeft = Math.max(0, chaseLeft - dt)
        if (prevChase > 0 && chaseLeft <= 0 && chaseEndBurst > 0) {
          const a = Math.random() * Math.PI * 2
          const kick = chaseEndBurst * (0.65 + Math.random() * 0.55) * forceScale
          vx += Math.cos(a) * kick
          vy += Math.sin(a) * kick
        }
      }
      pchase[i] = chaseLeft
      const pathMul = 1 - Math.max(kiteFall, chaseLeft > 0 ? 0.22 : 0) * kiteMute

      if (hasPaths) {
        // 2) 路径吸引：连续贴线 + 切向对齐
        const hit = nearestPathInfluence(x, y)
        if (hit && hit.range > 0.5 && hit.dist < hit.range && pathMul > 0.04) {
          const falloff = 1 - hit.dist / hit.range
          const wgt = falloff * falloff * (3 - 2 * falloff)
          const endT = chanceEndTaper(hit.t)
          const deadZone = cfg.peakRingDeadZone
          const ringPull = peakRingAtten(
            hit.dist,
            hit.range,
            cfg.peakRingPullCut,
            deadZone,
          )
          const ringChance = peakRingAtten(
            hit.dist,
            hit.range,
            cfg.peakRingChanceCut,
            deadZone * 0.45,
          )
          const chance =
            influenceChanceAt(hit.dist, hit.range, chanceScale, peakSoft) *
            endT *
            ringChance *
            pathMul
          const cohes = wgt * endT * pathMul

          // ringPull=0 时径向完全不吸
          if (ringPull > 1e-4) {
            vx -= hit.nx * pull * cohes * ringPull * 0.7 * forceScale
            vy -= hit.ny * pull * cohes * ringPull * 0.7 * forceScale
          }

          const alongAmp = along * cohes
          vx += hit.tx * alongAmp * always * forceScale
          vy += hit.ty * alongAmp * always * forceScale
          if (Math.random() < chance) {
            vx += hit.tx * alongAmp * (1 - always) * spdMul
            vy += hit.ty * alongAmp * (1 - always) * spdMul
          }

          const align = alignBase * cohes
          if (align > 0) {
            const spd = Math.sqrt(vx * vx + vy * vy) || 1
            vx += (hit.tx * spd - vx) * align
            vy += (hit.ty * spd - vy) * align
          }

          const damp = 1 - 0.045 * cohes * Math.max(ringPull, 0.25)
          vx *= damp
          vy *= damp
          turn *= 1 - 0.08 * cohes
        } else if (
          pathsOnScreen &&
          isSeeker &&
          hit &&
          hit.range > 0.5 &&
          pathMul > 0.04
        ) {
          // 2b) 寻线：目标靠内；已进入峰死区则不再径向吸
          const target = hit.range * 0.48
          const seekPullMul = peakRingAtten(
            hit.dist,
            hit.range,
            1,
            cfg.peakRingDeadZone,
          )
          const gap = hit.dist - target
          if (gap > 0 && seekPullMul > 1e-4) {
            const amp =
              seekPull *
              seekPullMul *
              pathMul *
              Math.min(1.25, gap / (hit.range * 0.55 + 40)) *
              forceScale
            vx -= hit.nx * amp
            vy -= hit.ny * amp
          }
        }

        // 远处随机减量；寻线粒子不删
        if (doFarCull && !isSeeker && particleCount > cullFloor) {
          const dist = hit ? hit.dist : 1e9
          const range = hit && hit.range > 1 ? hit.range : fallbackRange
          if (shouldCullFar(dist, range, dt)) {
            removeParticleAt(i)
            continue
          }
        }
      } else if (Math.random() < flockChance) {
        // 2c) 无路径：随机与周围一坨对齐 / 轻微聚拢
        const gx = Math.min(
          flockGw - 1,
          Math.max(0, (x * flockInvCell) | 0),
        )
        const gy = Math.min(
          flockGh - 1,
          Math.max(0, (y * flockInvCell) | 0),
        )
        let sx = 0
        let sy = 0
        let svx = 0
        let svy = 0
        let sc = 0
        for (let oy = -1; oy <= 1; oy++) {
          const yy = gy + oy
          if (yy < 0 || yy >= flockGh) continue
          for (let ox = -1; ox <= 1; ox++) {
            const xx = gx + ox
            if (xx < 0 || xx >= flockGw) continue
            const ci = yy * flockGw + xx
            const c = flockCount[ci]
            if (!c) continue
            sx += flockSumX[ci]
            sy += flockSumY[ci]
            svx += flockSumVx[ci]
            svy += flockSumVy[ci]
            sc += c
          }
        }
        if (sc > 1) {
          const inv = 1 / sc
          const ax = svx * inv
          const ay = svy * inv
          const mx = sx * inv
          const my = sy * inv
          vx += (ax - vx) * flockAlign
          vy += (ay - vy) * flockAlign
          vx += (mx - x) * flockCoh * forceScale * 0.15
          vy += (my - y) * flockCoh * forceScale * 0.15
        }
      }

      // 3) 整体轻扩缩
      {
        const dx = x - cx
        const dy = y - cy
        const dist = Math.sqrt(dx * dx + dy * dy) || 1
        vx += (dx / dist) * globalExpand * dt
        vy += (dy / dist) * globalExpand * dt
      }

      const spd = Math.sqrt(vx * vx + vy * vy)
      // 被风筝撞散时允许短暂超速，否则冲量被立刻夹掉
      const spdCap = maxSpd * (1 + kiteFall * 1.4)
      if (spd > spdCap) {
        const s = spdCap / spd
        vx *= s
        vy *= s
      } else if (spd < minSpd && spd > 0.001 && kiteFall < 0.2) {
        const s = minSpd / spd
        vx *= s
        vy *= s
      }

      x += vx * dt
      y += vy * dt

      if (x < 0) x += w
      else if (x >= w) x -= w
      if (y < 0) y += h
      else if (y >= h) y -= h

      xs[i] = x
      ys[i] = y
      vxs[i] = vx
      vys[i] = vy
      turns[i] = turn
      i++
    }

    lastKiteHits = kiteHits

    if (import.meta.env.DEV) {
      window.__kiteScatter = {
        on: kiteOn,
        hits: kiteHits,
        x: kiteBody?.x,
        y: kiteBody?.y,
        outer: kiteOuter,
      }
    }

    draw(w, h)
  }

  /**
   * @param {number} w
   * @param {number} h
   */
  function draw(w, h) {
    const n = particleCount
    const xs = px
    const ys = py
    const ink = isInkStyle()

    density.fill(0)
    const dg = DG
    const invW = dg / w
    const invH = dg / h
    // ink：单格沉积略低，靠多趟模糊拉出晕染团块
    const deposit = ink ? 0.72 : 0.85
    const spread = ink ? 0.32 : 0.25
    for (let pi = 0; pi < n; pi++) {
      const gx = Math.min(dg - 1, Math.max(0, (xs[pi] * invW) | 0))
      const gy = Math.min(dg - 1, Math.max(0, (ys[pi] * invH) | 0))
      const i = gy * dg + gx
      density[i] += deposit
      if (gx + 1 < dg) density[i + 1] += spread
      if (gx > 0) density[i - 1] += spread
      if (gy + 1 < dg) density[i + dg] += spread
      if (gy > 0) density[i - dg] += spread
    }

    if (ink) {
      if (inkBlurA.length !== density.length) {
        inkBlurA = new Float32Array(density.length)
        inkBlurB = new Float32Array(density.length)
      }
      boxBlur(density, inkBlurA, dg)
      boxBlur(inkBlurA, inkBlurB, dg)
      boxBlur(inkBlurB, inkBlurA, dg)
      boxBlur(inkBlurA, density, dg)
    } else {
      boxBlur(density, densityTmp, dg)
      boxBlur(densityTmp, density, dg)
    }

    if (!softImage) softImage = softCtx.createImageData(dg, dg)
    const sdata = softImage.data
    const densGain = ink ? 0.145 : 0.09
    for (let i = 0; i < density.length; i++) {
      let d = Math.min(1, density[i] * densGain)
      const idx = i * 4
      if (d < (ink ? 0.014 : 0.03)) {
        sdata[idx + 3] = 0
        continue
      }
      if (ink) {
        // 水墨边缘：中间实、外缘更虚，带一点纸面斑驳
        const gy = (i / dg) | 0
        const gx = i - gy * dg
        const mott =
          0.82 +
          0.18 *
            Math.sin(gx * 0.37 + time * 0.7) *
            Math.cos(gy * 0.29 - time * 0.45)
        d = Math.min(1, d * mott)
        const t = Math.pow(d, 0.68)
        const edge = Math.pow(d, 1.15)
        // 略压暗核、抬亮边，避免融进天蓝底
        sdata[idx] = Math.max(0, softBase[0] - 8 + t * (softLift[0] + 10))
        sdata[idx + 1] = Math.max(0, softBase[1] - 4 + t * (softLift[1] + 6))
        sdata[idx + 2] = Math.min(255, softBase[2] + t * (softLift[2] + 2))
        sdata[idx + 3] = Math.min(
          softMaxA + 46,
          (edge * (softMaxA + 52)) | 0,
        )
      } else {
        const t = Math.pow(d, 0.85)
        sdata[idx] = softBase[0] + t * softLift[0]
        sdata[idx + 1] = softBase[1] + t * softLift[1]
        sdata[idx + 2] = softBase[2] + t * softLift[2]
        sdata[idx + 3] = Math.min(softMaxA, (t * (softMaxA + 5)) | 0)
      }
    }
    softCtx.putImageData(softImage, 0, 0)

    // 软面 + 调试画在 Canvas；亮点走 GPU ParticleContainer
    ctx.clearRect(0, 0, w, h)
    ctx.imageSmoothingEnabled = true
    ctx.globalAlpha = ink ? 1 : 0.88
    ctx.drawImage(softCanvas, 0, 0, w, h)

    if (ink) {
      // 彩铅排线只在晕染上显形（source-atop）
      ctx.save()
      ctx.globalAlpha = 0.55
      ctx.globalCompositeOperation = 'source-atop'
      const tile = 220
      for (let ty = -tile; ty < h + tile; ty += tile) {
        for (let tx = -tile; tx < w + tile; tx += tile) {
          ctx.drawImage(hatchCanvas, tx + (time * 6) % tile, ty + (time * 3.5) % tile, tile, tile)
        }
      }
      ctx.restore()
      ctx.globalCompositeOperation = 'source-over'
    }
    ctx.globalAlpha = 1

    if (cfg.debugShowPaths) {
      drawPathDebug(ctx)
    }

    texture.source.update()
    syncDotsLayer(n)

    // 亮点观感随风格：ink 细密蜡笔砂；smoke 恢复原尺寸
    {
      const children = dotsLayer.particleChildren
      const len = children.length
      const base = Math.max(0.5, cfg.dotScale || 1)
      const s = ink ? Math.max(0.45, base * 0.72) : base
      const aMul = ink ? 0.6 : 1
      for (let i = 0; i < len; i++) {
        const dot = children[i]
        const cool = pcool[i]
        styleDot(dot, cool)
        dot.alpha *= aMul
        dot.scaleX = s
        dot.scaleY = s
      }
      dotsLayer.update()
    }
  }

  /**
   * 调试可视化：
   * - 大红 = 路径中心线 + 流向
   * - 浅红 = 各地概率峰值距离（随线性插值的当地 range）
   * - 绿点 = 半径控制点（数值可差很多）
   * @param {CanvasRenderingContext2D} c
   */
  function drawPathDebug(c) {
    const w = canvas.width
    const h = canvas.height
    const refArea = Math.max(1, cfg.particleRefWidth * cfg.particleRefHeight)
    const sizeMul = (w * h) / refArea
    c.font = '13px sans-serif'
    c.fillStyle = 'rgba(0,0,0,0.55)'
    c.fillRect(8, 8, 320, 52)
    c.fillStyle = 'rgba(255,255,255,0.95)'
    c.fillText(`窗口 ${w}×${h}  dpr=${(window.devicePixelRatio || 1).toFixed(2)}`, 16, 28)
    c.fillText(
      `粒子 ${particleCount}  路径 ${paths.length}条  面积×${sizeMul.toFixed(2)}（参考窗=1）`,
      16,
      48,
    )

    for (const path of paths) {
      const samples = path.samples
      if (samples.length < 2) continue
      const peakRatio = CHANCE_PEAK_DIST / CHANCE_REF_RANGE

      // 浅红：概率最高处（按当地插值半径）
      c.strokeStyle = 'rgba(255, 80, 80, 0.35)'
      c.lineWidth = 1.5
      c.lineJoin = 'round'
      c.lineCap = 'round'
      for (const side of [-1, 1]) {
        c.beginPath()
        for (let i = 0; i < samples.length; i++) {
          const s = samples[i]
          const peakDist = s.range * peakRatio
          const nx = -s.ty
          const ny = s.tx
          const px = s.x + nx * peakDist * side
          const py = s.y + ny * peakDist * side
          if (i === 0) c.moveTo(px, py)
          else c.lineTo(px, py)
        }
        c.stroke()
      }

      // 大红中心线
      c.strokeStyle = 'rgba(255, 0, 0, 0.95)'
      c.lineWidth = 3
      c.beginPath()
      c.moveTo(samples[0].x, samples[0].y)
      for (let i = 1; i < samples.length; i++) {
        c.lineTo(samples[i].x, samples[i].y)
      }
      c.stroke()

      // 绿色控制点：标出各 knot 半径（可差很多）
      for (let k = 0; k < RANGE_KNOTS; k++) {
        const t = k / (RANGE_KNOTS - 1)
        const idx = Math.min(
          samples.length - 1,
          Math.round(t * (samples.length - 1)),
        )
        const s = samples[idx]
        const R = path.rangeKnots[k]
        const r = 4 + (R / Math.max(1, cfg.maxInfluenceRange)) * 8
        c.beginPath()
        c.fillStyle = 'rgba(0, 220, 80, 0.95)'
        c.arc(s.x, s.y, r, 0, Math.PI * 2)
        c.fill()
        c.strokeStyle = 'rgba(0, 100, 40, 0.9)'
        c.lineWidth = 1
        c.stroke()
        c.font = 'bold 12px sans-serif'
        c.fillStyle = 'rgba(0, 120, 40, 1)'
        c.fillText(`R=${R.toFixed(0)}`, s.x + 10, s.y - 8)
      }

      // 流向箭头
      c.fillStyle = 'rgba(255, 0, 0, 0.95)'
      const step = Math.max(1, (samples.length / 8) | 0)
      for (let i = step; i < samples.length - 1; i += step) {
        const s = samples[i]
        const ang = Math.atan2(s.ty, s.tx)
        const size = 10
        c.save()
        c.translate(s.x, s.y)
        c.rotate(ang)
        c.beginPath()
        c.moveTo(size, 0)
        c.lineTo(-size * 0.55, size * 0.55)
        c.lineTo(-size * 0.55, -size * 0.55)
        c.closePath()
        c.fill()
        c.restore()
      }
    }
  }

  let fieldActive = true

  function onTick() {
    if (!fieldActive) return
    const dt = Math.min(app.ticker.deltaMS / 1000, 0.05)
    step(dt)
  }

  /**
   * P：路径调试；B：水墨 ↔ 旧版烟雾（也可由 background 调用 setFieldStyle）
   * @param {KeyboardEvent} event
   */
  function onKeyDown(event) {
    if (event.repeat) return
    if (event.key === 'p' || event.key === 'P') {
      cfg.debugShowPaths = !cfg.debugShowPaths
      smokeFieldTuning.debugShowPaths = cfg.debugShowPaths
      return
    }
  }

  resizeCanvas()
  app.renderer.on('resize', resizeCanvas)
  app.ticker.add(onTick)
  window.addEventListener('keydown', onKeyDown)

  return {
    sprite: softSprite,
    dotsLayer,
    /** 运行时改调参（例如 maxInfluenceRange） */
    tuning: cfg,
    /**
     * @param {Partial<typeof smokeFieldTuning>} next
     */
    setTuning(next) {
      Object.assign(cfg, next)
    },
    setColors,
    /**
     * @param {'ink' | 'smoke'} style
     */
    setFieldStyle(style) {
      const next = style === 'ink' ? 'ink' : 'smoke'
      cfg.fieldStyle = next
      smokeFieldTuning.fieldStyle = next
      dotsBoundCount = -1
      return next
    },
    getFieldStyle() {
      return isInkStyle() ? 'ink' : 'smoke'
    },
    /** 水墨 ↔ 旧版烟雾（粒子场内实验路径） */
    toggleFieldStyle() {
      const next = isInkStyle() ? 'smoke' : 'ink'
      cfg.fieldStyle = next
      smokeFieldTuning.fieldStyle = next
      dotsBoundCount = -1
      return next
    },
    /** @param {boolean} on */
    setActive(on) {
      fieldActive = !!on
      softSprite.visible = fieldActive
      dotsLayer.visible = fieldActive
      if (!fieldActive) lastKiteHits = 0
    },
    /**
     * @param {{
     *   x: number, y: number, rotation: number,
     *   vx: number, vy: number,
     *   halfW: number, topH: number, bottomH: number,
     * } | null} body
     */
    setKiteBody(body) {
      kiteBody = body
    },
    /** 上一帧风筝碰撞区内粒子数 */
    getKiteHits() {
      return lastKiteHits
    },
    /** 切换路径调试显示 */
    togglePathDebug() {
      cfg.debugShowPaths = !cfg.debugShowPaths
      smokeFieldTuning.debugShowPaths = cfg.debugShowPaths
      return cfg.debugShowPaths
    },
    destroy() {
      kiteBody = null
      lastKiteHits = 0
      window.removeEventListener('keydown', onKeyDown)
      app.ticker.remove(onTick)
      app.renderer.off('resize', resizeCanvas)
      texture.destroy(true)
      softSprite.destroy()
      dotsLayer.destroy()
      dotPool = []
      dotsBoundCount = -1
      particleCount = 0
      paths = []
    },
  }
}

/**
 * ink 模式用的斜向蜡笔排线（画在透明底上，source-atop 叠到晕染）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} size
 */
function paintInkHatchMask(ctx, size) {
  ctx.clearRect(0, 0, size, size)
  const rnd = mulberry32(91011)
  const angle = Math.PI / 4
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const spacing = 2.35
  const span = size * 1.55
  const count = Math.ceil((size * 2.5) / spacing)

  for (let i = 0; i < count; i++) {
    const along = i * spacing - size * 0.75
    const ox = -sin * along
    const oy = cos * along
    const dark = rnd() > 0.4
    const a = dark ? 0.2 + rnd() * 0.3 : 0.09 + rnd() * 0.16
    ctx.strokeStyle = dark
      ? `rgba(255,255,255,${a})`
      : `rgba(210,230,245,${a * 0.85})`
    ctx.lineWidth = 0.55 + rnd() * 1.05
    ctx.lineCap = 'butt'
    const wobble = (rnd() - 0.5) * 1.1
    ctx.beginPath()
    ctx.moveTo(
      size * 0.5 + ox - cos * span + wobble,
      size * 0.5 + oy - sin * span,
    )
    ctx.lineTo(
      size * 0.5 + ox + cos * span + wobble,
      size * 0.5 + oy + sin * span,
    )
    ctx.stroke()
  }

  for (let i = 0; i < 160; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const len = 4 + rnd() * 14
    ctx.strokeStyle = `rgba(255,255,255,${0.08 + rnd() * 0.18})`
    ctx.lineWidth = 0.5 + rnd() * 1.15
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + cos * len, y + sin * len)
    ctx.stroke()
  }
}

/**
 * @param {Float32Array} src
 * @param {Float32Array} dst
 * @param {number} n
 */
function boxBlur(src, dst, n) {
  dst.fill(0)
  for (let y = 1; y < n - 1; y++) {
    for (let x = 1; x < n - 1; x++) {
      const i = y * n + x
      dst[i] =
        (src[i] +
          src[i - 1] +
          src[i + 1] +
          src[i - n] +
          src[i + n] +
          src[i - n - 1] +
          src[i - n + 1] +
          src[i + n - 1] +
          src[i + n + 1]) /
        9
    }
  }
}

/** @param {() => number} rnd */
function makeValueNoise(rnd) {
  const SIZE = 256
  const grid = new Float32Array(SIZE * SIZE)
  for (let i = 0; i < grid.length; i++) grid[i] = rnd() * 2 - 1

  /**
   * @param {number} x
   * @param {number} y
   */
  function sample(x, y) {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const xf = x - xi
    const yf = y - yi
    const u = xf * xf * (3 - 2 * xf)
    const v = yf * yf * (3 - 2 * yf)
    const i00 = (yi & (SIZE - 1)) * SIZE + (xi & (SIZE - 1))
    const i10 = (yi & (SIZE - 1)) * SIZE + ((xi + 1) & (SIZE - 1))
    const i01 = ((yi + 1) & (SIZE - 1)) * SIZE + (xi & (SIZE - 1))
    const i11 = ((yi + 1) & (SIZE - 1)) * SIZE + ((xi + 1) & (SIZE - 1))
    const a = grid[i00] + (grid[i10] - grid[i00]) * u
    const b = grid[i01] + (grid[i11] - grid[i01]) * u
    return a + (b - a) * v
  }

  return { sample }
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

/** @param {number} v @param {number} lo @param {number} hi */
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v))
}

/**
 * @typedef {{
 *   cx: number, cy: number, ang: number, len: number,
 *   bend: number, bendFreq: number, bendPhase: number,
 *   flowDir: number, flow: number, driftX: number, driftY: number, spin: number, seed: number,
 *   rangeKnots: Float32Array, rangeBases: Float32Array, rangeTargets: Float32Array,
 *   rangeHold: Float32Array, rangeLerpSpeed: number,
 *   samples: { x: number, y: number, tx: number, ty: number, range: number, t: number }[]
 * }} FlowPath
 */
