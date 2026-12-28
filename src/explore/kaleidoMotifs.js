/**
 * 万花筒图案目录 —— 往后加新图主要改这里（或告诉我文件名/用法，我来登记）
 *
 * 命名约定：
 * - p*.svg  可复用池：随机、可多个同时、2/4/12 重对称、染色、可缩放/少量拉伸
 * - m*.svg  定时/特殊用法：先放着，等你说明再接
 *
 * 画布：1000×1000 viewBox、白剪影即可；形状大致放在画面中心（不必绝对死中）。
 */

/**
 * @typedef {Object} MotifColors
 * @property {number} kite
 * @property {number} kiteShade
 * @property {number} kiteEdge
 * @property {number} iris
 * @property {number} accent
 *
 * @typedef {Object} MotifPaintCtx
 * @property {number} y0
 * @property {number} y1
 * @property {number} mid
 * @property {number} band
 * @property {number} w
 * @property {number} seed
 * @property {number} liveAmp
 * @property {boolean} solid
 * @property {number} alpha
 * @property {MotifColors} colors
 * @property {(a: number, b: number, t: number) => number} mixHex
 * @property {(x: number, y: number, seed: number, amp: number) => {x: number, y: number}} wobble
 * @property {Function} fillSoft
 * @property {Function} crayonStroke
 *
 * @typedef {Object} ProcMotif
 * @property {string} id
 * @property {number} unlockAt
 * @property {'proc'} type
 * @property {(ctx: MotifPaintCtx) => void} paint
 *
 * @typedef {Object} SpriteMotif
 * @property {string} id
 * @property {number} unlockAt
 * @property {'sprite'} type
 * @property {string} src
 * @property {boolean} [pool] 可复用池：由 pool 层随机摆
 * @property {'kite'|'kiteShade'|'kiteEdge'|'iris'|'accent'|'none'|'keep'} [tintKey] keep=保留原色
 * @property {number} [scale]
 *
 * @typedef {ProcMotif|SpriteMotif} KaleidoMotif
 */

const MOTIF_DIR = `${import.meta.env.BASE_URL}assets/layer-1/kaleido-motifs`

/**
 * @param {string} id 如 p1
 * @param {number} unlockAt
 * @param {Partial<SpriteMotif>} [extra]
 * @returns {SpriteMotif}
 */
function poolSprite(id, unlockAt, extra = {}) {
  return {
    id,
    unlockAt,
    type: 'sprite',
    pool: true,
    src: `${MOTIF_DIR}/${id}.svg`,
    tintKey: 'kiteEdge',
    scale: 1,
    ...extra,
  }
}

/** @param {MotifPaintCtx} ctx */
function paintDiamond(ctx) {
  const { y0, y1, mid, w, seed, liveAmp, solid, alpha, colors, wobble, fillSoft, crayonStroke } =
    ctx
  const a = alpha
  const corners = [
    wobble(0, y0, seed, liveAmp),
    wobble(w * 0.8, mid, seed + 1, liveAmp),
    wobble(0, y1, seed + 2, liveAmp),
    wobble(-w * 0.8, mid, seed + 3, liveAmp),
  ]
  const edge = fillSoft(corners, seed, liveAmp, colors.kite, solid ? 1 : a)
  fillSoft(
    [corners[0], corners[1], wobble(0, mid, seed + 4, liveAmp * 0.6)],
    seed + 5,
    liveAmp * 0.7,
    colors.kiteShade,
    solid ? 1 : 0.48 * a,
  )
  crayonStroke([...edge, edge[0]], colors.kiteEdge, solid ? 0.82 : 0.58 * a)
}

/** @param {MotifPaintCtx} ctx */
function paintTriangle(ctx) {
  const {
    y0,
    y1,
    mid,
    band,
    w,
    seed,
    liveAmp,
    solid,
    alpha,
    colors,
    wobble,
    fillSoft,
    crayonStroke,
  } = ctx
  const a = alpha
  const corners = [
    wobble(0, y1, seed, liveAmp),
    wobble(w * 0.9, y0 + band * 0.2, seed + 1, liveAmp),
    wobble(-w * 0.9, y0 + band * 0.2, seed + 2, liveAmp),
  ]
  const edge = fillSoft(corners, seed, liveAmp, colors.accent, solid ? 1 : a)
  fillSoft(
    [
      corners[0],
      wobble(w * 0.45, mid, seed + 4, liveAmp),
      wobble(0, mid, seed + 3, liveAmp * 0.7),
    ],
    seed + 6,
    liveAmp * 0.65,
    colors.kiteEdge,
    solid ? 1 : 0.42 * a,
  )
  crayonStroke([...edge, edge[0]], colors.kiteEdge, solid ? 0.78 : 0.52 * a)
}

/** @param {MotifPaintCtx} ctx */
function paintTrapezoid(ctx) {
  const { y0, y1, w, seed, liveAmp, solid, alpha, colors, wobble, fillSoft, crayonStroke } =
    ctx
  const a = alpha
  const inner = w * 0.35
  const outer = w * 0.95
  const corners = [
    wobble(-inner, y0, seed, liveAmp),
    wobble(inner, y0, seed + 1, liveAmp),
    wobble(outer, y1, seed + 2, liveAmp),
    wobble(-outer, y1, seed + 3, liveAmp),
  ]
  const edge = fillSoft(corners, seed, liveAmp, colors.kiteShade, solid ? 1 : a)
  crayonStroke([...edge, edge[0]], colors.kiteEdge, solid ? 0.76 : 0.5 * a)
}

/** @param {MotifPaintCtx} ctx */
function paintStar(ctx) {
  const {
    mid,
    w,
    seed,
    liveAmp,
    solid,
    alpha,
    colors,
    mixHex,
    wobble,
    fillSoft,
    crayonStroke,
  } = ctx
  const a = alpha
  const s = w * 0.42
  const corners = [
    wobble(0, mid - s, seed, liveAmp),
    wobble(s * 0.45, mid, seed + 1, liveAmp),
    wobble(0, mid + s, seed + 2, liveAmp),
    wobble(-s * 0.45, mid, seed + 3, liveAmp),
  ]
  const edge = fillSoft(corners, seed, liveAmp, colors.kite, solid ? 1 : a)
  fillSoft(
    [
      wobble(s * 0.2, mid - s * 0.35, seed + 5, liveAmp),
      wobble(w * 0.85, mid, seed + 6, liveAmp),
      wobble(s * 0.2, mid + s * 0.35, seed + 7, liveAmp),
    ],
    seed + 8,
    liveAmp,
    colors.kiteEdge,
    solid ? 1 : 0.52 * a,
  )
  fillSoft(
    [
      wobble(-s * 0.2, mid - s * 0.35, seed + 9, liveAmp),
      wobble(-w * 0.85, mid, seed + 10, liveAmp),
      wobble(-s * 0.2, mid + s * 0.35, seed + 11, liveAmp),
    ],
    seed + 12,
    liveAmp,
    mixHex(colors.kiteShade, colors.iris, 0.3),
    solid ? 1 : 0.48 * a,
  )
  crayonStroke([...edge, edge[0]], colors.kiteEdge, solid ? 0.74 : 0.48 * a)
}

/**
 * 内置几何 + p 复用池（m 暂不登记）
 * @type {KaleidoMotif[]}
 */
export const KALEIDO_MOTIFS = [
  { id: 'diamond', unlockAt: 0, type: 'proc', paint: paintDiamond },
  { id: 'triangle', unlockAt: 0.15, type: 'proc', paint: paintTriangle },
  { id: 'trapezoid', unlockAt: 0.35, type: 'proc', paint: paintTrapezoid },
  { id: 'star', unlockAt: 0.55, type: 'proc', paint: paintStar },

  // p 复用池（文件夹 kaleido-motifs/p*.svg）
  poolSprite('p1', 0.2),
  poolSprite('p2', 0.35),
  poolSprite('p3', 0.5),
  poolSprite('p4', 0.65),
  poolSprite('p5', 0.8),
  poolSprite('p6', 0.9),
  poolSprite('p7', 1.0),
  poolSprite('p8', 1.1),
  poolSprite('p9', 1.2),
  poolSprite('p10', 1.3),
  poolSprite('p11', 1.4),
  poolSprite('p12', 1.5),
  poolSprite('p13', 1.6),
  poolSprite('p14', 1.7),
  poolSprite('p15', 1.8),
  poolSprite('p16', 1.9),
  poolSprite('p17', 2.0),
  poolSprite('p18', 2.1),
  poolSprite('p19', 2.2),
  poolSprite('p20', 2.3),
  poolSprite('p21', 2.4),
  poolSprite('p22', 2.5),
  poolSprite('p23', 2.6),
  poolSprite('p24', 2.7),
]

/** 只含可复用池（p*） */
export function listPoolMotifs(motifs = KALEIDO_MOTIFS) {
  return /** @type {SpriteMotif[]} */ (
    motifs.filter((m) => m.type === 'sprite' && m.pool)
  )
}

/** 扇区模板用的结构图案（不含 pool） */
export function listSectorMotifs(motifs = KALEIDO_MOTIFS) {
  return motifs.filter((m) => !(m.type === 'sprite' && m.pool))
}

/**
 * 进度视觉上限：目录越长、unlock 越晚，滚轮越能继续长出新花样
 * @param {KaleidoMotif[]} [motifs]
 */
export function motifProgressCap(motifs = KALEIDO_MOTIFS) {
  let lastUnlock = 0
  for (const m of motifs) lastUnlock = Math.max(lastUnlock, m.unlockAt)
  return Math.max(2.45, lastUnlock + 1.2 + motifs.length * 0.28)
}

/**
 * 当前进度下已解锁的图案
 * @param {number} progress
 * @param {KaleidoMotif[]} [motifs]
 */
export function unlockedMotifs(progress, motifs = KALEIDO_MOTIFS) {
  const p = Math.max(0, progress)
  const list = motifs.filter((m) => m.unlockAt <= p)
  if (list.length) return list
  return motifs.length ? [motifs[0]] : []
}

/**
 * 扇区模板选图（只用非 pool 图案）
 * 按环序号稳定选取，不随 progress 取整跳换（避免形状突然换导致「瞬移感」）
 * @param {number} ringIndex
 * @param {number} rings
 * @param {number} progress
 * @param {KaleidoMotif[]} [motifs]
 */
export function pickMotif(ringIndex, rings, progress, motifs = KALEIDO_MOTIFS) {
  const unlocked = unlockedMotifs(progress, listSectorMotifs(motifs))
  const n = unlocked.length
  if (!n) return listSectorMotifs(motifs)[0]
  if (n === 1) return unlocked[0]
  // 外环偏向较新的解锁项，但仍是连续下标，无 floor(progress) 跳变
  const outer = ringIndex / Math.max(1, rings - 1)
  const preferNew = Math.min(n - 1, Math.floor(outer * (n - 1)))
  const idx = (ringIndex + preferNew) % n
  return unlocked[idx]
}

/**
 * 稳定伪随机（同一 seed 结果固定，滚轮推进才换布局）
 * @param {number} seed
 */
export function mulberry32(seed) {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * @param {KaleidoMotif[]} [motifs]
 */
export function listSpriteSources(motifs = KALEIDO_MOTIFS) {
  /** @type {string[]} */
  const out = []
  for (const m of motifs) {
    if (m.type === 'sprite' && m.src) out.push(m.src)
  }
  return out
}
