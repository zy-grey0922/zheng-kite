import { Container, Graphics, Sprite, Texture } from 'pixi.js'

/**
 * 追风筝的小女孩 — 贴图版
 * - public/assets/layer-0/girl/girl-{front,left,right}.png
 * - 黑底自动抠透；移动方向切朝向；G 切换白/蓝色 + 随机描边
 */

const FOLLOW_SPEED = 0.85
/** 单帧最大追赶位移，避免目标瞬移（对侧入画）时速度爆冲 */
const FOLLOW_MAX_STEP = 4.2
const GROUND_Y_RATIO = 0.97
const RUN_CYCLE = 6.0
/** 左右跑时身体倾角（弧度）；右=顺时针，左=逆时针 */
const LEAN_RAD = (10 * Math.PI) / 180

/** 显示高度（脚到头，屏幕像素） */
const DISPLAY_HEIGHT = 118

const BLUE = 0x9ac4f0
const WHITE = 0xffffff
const EDGE = 0xa8d8f2
const EDGE_ALT = 0xc5e6f8
const ALPHA_BLUE = 0.62
const ALPHA_WHITE = 0.78

const BASE = import.meta.env.BASE_URL
const ASSET = {
  front: `${BASE}assets/layer-0/girl/girl-front.png`,
  left: `${BASE}assets/layer-0/girl/girl-left.png`,
  right: `${BASE}assets/layer-0/girl/girl-right.png`,
}

/**
 * 黑底 → 透明；非黑像素收成白色底 + alpha（便于 tint 成蓝/白）
 * @param {HTMLImageElement} img
 */
function processGirlImage(img) {
  const w = img.naturalWidth || img.width
  const h = img.naturalHeight || img.height
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('2d context unavailable')
  ctx.drawImage(img, 0, 0)
  const imageData = ctx.getImageData(0, 0, w, h)
  const px = imageData.data

  let minX = w
  let minY = h
  let maxX = 0
  let maxY = 0
  let found = false

  for (let i = 0; i < px.length; i += 4) {
    const r = px[i]
    const g = px[i + 1]
    const b = px[i + 2]
    const lum = Math.max(r, g, b)
    // 近黑当透明；其余按亮度作 alpha，RGB 收成白以便 tint
    if (lum < 28) {
      px[i] = 255
      px[i + 1] = 255
      px[i + 2] = 255
      px[i + 3] = 0
      continue
    }
    const a = Math.min(255, Math.round((lum / 255) * 255))
    px[i] = 255
    px[i + 1] = 255
    px[i + 2] = 255
    px[i + 3] = a

    if (a > 40) {
      const p = (i / 4) | 0
      const x = p % w
      const y = (p / w) | 0
      found = true
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }

  ctx.putImageData(imageData, 0, 0)

  if (!found) {
    minX = 0
    minY = 0
    maxX = w - 1
    maxY = h - 1
  }

  const texture = Texture.from(canvas)
  texture.source.scaleMode = 'linear'

  /** @type {number[]} 轮廓采样（画布坐标，闭合折线） */
  const outline = sampleOutline(px, w, h, minX, minY, maxX, maxY)

  return {
    texture,
    bounds: { minX, minY, maxX, maxY, width: maxX - minX + 1, height: maxY - minY + 1 },
    outline,
    canvasW: w,
    canvasH: h,
  }
}

/**
 * 外轮廓点：四向扫描后按绕质心角度排序，避免弦切进体内
 * @param {Uint8ClampedArray} px
 * @param {number} w
 * @param {number} h
 * @param {number} minX
 * @param {number} minY
 * @param {number} maxX
 * @param {number} maxY
 */
function sampleOutline(px, w, h, minX, minY, maxX, maxY) {
  const step = Math.max(2, Math.round(Math.min(maxX - minX, maxY - minY) / 56))
  const alphaAt = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return 0
    return px[((y * w + x) << 2) + 3]
  }

  /** @type {Map<string, { x: number, y: number }>} */
  const edgeMap = new Map()
  const addEdge = (x, y) => {
    if (alphaAt(x, y) < 40) return
    if (
      alphaAt(x - 1, y) >= 40 &&
      alphaAt(x + 1, y) >= 40 &&
      alphaAt(x, y - 1) >= 40 &&
      alphaAt(x, y + 1) >= 40
    ) {
      return
    }
    edgeMap.set(`${x},${y}`, { x, y })
  }

  for (let x = minX; x <= maxX; x += step) {
    for (let y = minY; y <= maxY; y++) {
      if (alphaAt(x, y) >= 40) {
        addEdge(x, y)
        break
      }
    }
    for (let y = maxY; y >= minY; y--) {
      if (alphaAt(x, y) >= 40) {
        addEdge(x, y)
        break
      }
    }
  }
  for (let y = minY; y <= maxY; y += step) {
    for (let x = minX; x <= maxX; x++) {
      if (alphaAt(x, y) >= 40) {
        addEdge(x, y)
        break
      }
    }
    for (let x = maxX; x >= minX; x--) {
      if (alphaAt(x, y) >= 40) {
        addEdge(x, y)
        break
      }
    }
  }

  const cx = (minX + maxX) * 0.5
  const cy = (minY + maxY) * 0.5
  const ordered = [...edgeMap.values()].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
  )

  /** @type {number[]} */
  const pts = []
  for (const p of ordered) pts.push(p.x, p.y)
  return pts
}

/**
 * @returns {{ t: number, span: number, out: number, width: number, alpha: number, alt: boolean }[]}
 */
function rollEdgeMarks() {
  const count = 5 + ((Math.random() * 5) | 0)
  /** @type {{ t: number, span: number, out: number, width: number, alpha: number, alt: boolean }[]} */
  const marks = []
  for (let i = 0; i < count; i++) {
    marks.push({
      t: Math.random(),
      span: 0.01 + Math.random() * 0.025,
      out: 1.2 + Math.random() * 2.2,
      width: 0.7 + Math.random() * 1.1,
      alpha: 0.22 + Math.random() * 0.32,
      alt: Math.random() > 0.45,
    })
  }
  return marks
}

/**
 * 短线只画在轮廓外侧（朝质心反方向推）
 * @param {Graphics} gfx
 * @param {number[]} pts 本地坐标（已减锚点）
 * @param {{ t: number, span: number, out: number, width: number, alpha: number, alt: boolean }[]} marks
 * @param {number} scale
 */
function drawEdgeMarks(gfx, pts, marks, scale) {
  const n = (pts.length / 2) | 0
  if (n < 6 || !marks.length) return

  let cx = 0
  let cy = 0
  for (let i = 0; i < n; i++) {
    cx += pts[i * 2]
    cy += pts[i * 2 + 1]
  }
  cx /= n
  cy /= n

  /** @type {number[]} */
  const cum = [0]
  let total = 0
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const dx = pts[j * 2] - pts[i * 2]
    const dy = pts[j * 2 + 1] - pts[i * 2 + 1]
    total += Math.hypot(dx, dy)
    cum.push(total)
  }
  if (total < 1e-3) return

  const pointOn = (s) => {
    const target = (((s % 1) + 1) % 1) * total
    let i = 0
    while (i < n && cum[i + 1] < target) i++
    const i1 = (i + 1) % n
    const seg = cum[i + 1] - cum[i] || 1
    const u = (target - cum[i]) / seg
    const x = pts[i * 2] + (pts[i1 * 2] - pts[i * 2]) * u
    const y = pts[i * 2 + 1] + (pts[i1 * 2 + 1] - pts[i * 2 + 1]) * u
    const tx = pts[i1 * 2] - pts[i * 2]
    const ty = pts[i1 * 2 + 1] - pts[i * 2 + 1]
    return { x, y, tx, ty }
  }

  for (const m of marks) {
    const p0 = pointOn(m.t)
    const p1 = pointOn(m.t + m.span)
    // 切线法线，并强制朝外（远离质心）
    let nx = -(p1.y - p0.y)
    let ny = p1.x - p0.x
    const nLen = Math.hypot(nx, ny) || 1
    nx /= nLen
    ny /= nLen
    const mx = (p0.x + p1.x) * 0.5
    const my = (p0.y + p1.y) * 0.5
    if (nx * (mx - cx) + ny * (my - cy) < 0) {
      nx = -nx
      ny = -ny
    }
    // out / width 按屏幕像素；轮廓点按贴图像素 × scale
    gfx.moveTo(p0.x * scale + nx * m.out, p0.y * scale + ny * m.out)
    gfx.lineTo(p1.x * scale + nx * m.out, p1.y * scale + ny * m.out)
    gfx.stroke({
      width: m.width,
      color: m.alt ? EDGE_ALT : EDGE,
      alpha: m.alpha,
      cap: 'round',
      join: 'round',
    })
  }
}

/**
 * @param {string} url
 */
async function loadProcessed(url) {
  const el = await loadHtmlImage(url)
  return processGirlImage(el)
}

/**
 * @param {string} url
 * @returns {Promise<HTMLImageElement>}
 */
function loadHtmlImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`Failed to load ${url}`))
    image.src = url
  })
}

/**
 * @param {import('pixi.js').Application} app
 * @param {{
 *   getKiteBody: () => ({ x: number, y: number, vx?: number, vy?: number } | null),
 * }} deps
 */
export async function createGirl(app, deps) {
  const root = new Container()
  root.eventMode = 'none'
  root.alpha = ALPHA_WHITE
  app.stage.addChild(root)

  // 描边在身体之下：只会从轮廓外露出来，不会画进白色里面
  const edgeG = new Graphics()
  root.addChild(edgeG)

  const sprite = new Sprite()
  sprite.anchor.set(0.5, 1)
  root.addChild(sprite)

  const [front, left, right] = await Promise.all([
    loadProcessed(ASSET.front),
    loadProcessed(ASSET.left),
    loadProcessed(ASSET.right),
  ])

  /** @type {Record<'front' | 'left' | 'right', typeof front>} */
  const poses = { front, left, right }

  /** @type {'front' | 'left' | 'right'} */
  let pose = 'front'
  /** false = 蓝；true = 白 + 描边 */
  let whiteMode = true
  /** @type {ReturnType<typeof rollEdgeMarks> | null} */
  let edgeMarks = null

  let x = app.screen.width * 0.5
  let y = app.screen.height * GROUND_Y_RATIO
  let vx = 0
  let axSmooth = 0
  /** -1 左 … 0 停 … 1 右 */
  let face = 0
  let runPhase = 0
  let time = 0
  let destroyed = false
  /** false 时停在原地（撞击演出） */
  let followEnabled = true
  /** 追赶速度倍率（相向冲撞时可临时提高） */
  let followBoost = 1
  /** 非 null 时追这个 X，不跟风筝（出画侧边等） */
  let followTargetX = /** @type {number | null} */ (null)

  function groundY() {
    return app.screen.height * GROUND_Y_RATIO
  }

  function displayScale() {
    const h = poses[pose].bounds.height || 1
    return DISPLAY_HEIGHT / h
  }

  function applyPose() {
    const data = poses[pose]
    sprite.texture = data.texture
    // 锚点：水平用画布中心，垂直用脚底（内容底边）
    const { canvasW, canvasH, bounds } = data
    sprite.anchor.set(
      (bounds.minX + bounds.maxX) * 0.5 / canvasW,
      bounds.maxY / canvasH,
    )
    const s = displayScale()
    sprite.scale.set(s)
    sprite.tint = whiteMode ? WHITE : BLUE
    root.alpha = whiteMode ? ALPHA_WHITE : ALPHA_BLUE
    redrawEdges()
  }

  function redrawEdges() {
    edgeG.clear()
    if (!whiteMode) return
    if (!edgeMarks) edgeMarks = rollEdgeMarks()
    const data = poses[pose]
    // outline 是画布像素坐标；转到以锚点为原点的本地坐标
    const { canvasW, canvasH, bounds, outline } = data
    const ax = (bounds.minX + bounds.maxX) * 0.5
    const ay = bounds.maxY
    /** @type {number[]} */
    const local = []
    for (let i = 0; i < outline.length; i += 2) {
      local.push(outline[i] - ax, outline[i + 1] - ay)
    }
    drawEdgeMarks(edgeG, local, edgeMarks, displayScale())
  }

  /**
   * @param {boolean} on
   */
  function setWhiteMode(on) {
    whiteMode = !!on
    if (whiteMode) edgeMarks = null
    applyPose()
  }

  /**
   * @param {'front' | 'left' | 'right'} next
   */
  function setPose(next) {
    if (pose === next) return
    pose = next
    applyPose()
  }

  const onTick = () => {
    if (destroyed) return
    const dt = Math.min(app.ticker.deltaMS / 1000, 0.05)
    time += dt

    const kite = deps.getKiteBody()
    y = groundY()

    const prevVx = vx
    if (followEnabled) {
      const targetX =
        followTargetX != null
          ? followTargetX
          : kite
            ? kite.x
            : app.screen.width * 0.5
      const speed = FOLLOW_SPEED * Math.max(0.4, followBoost)
      const follow = 1 - Math.exp(-speed * dt)
      let frameDx = (targetX - x) * follow
      // 目标大跳时只改方向，速度保持跑步感
      const maxStep = FOLLOW_MAX_STEP * Math.max(0.4, followBoost)
      if (frameDx > maxStep) frameDx = maxStep
      else if (frameDx < -maxStep) frameDx = -maxStep
      x += frameDx
      // 出画追边时别跟出屏幕太远
      const margin = app.screen.width * 0.04
      x = Math.max(margin, Math.min(app.screen.width - margin, x))
      vx = frameDx / Math.max(dt, 1e-4)
    } else {
      vx *= Math.exp(-6 * dt)
    }

    const ax = (vx - prevVx) / Math.max(dt, 1e-4)
    axSmooth += (ax - axSmooth) * (1 - Math.exp(-8 * dt))

    const faceTarget =
      Math.abs(vx) < 18 ? 0 : Math.max(-1, Math.min(1, vx / 90))
    face += (faceTarget - face) * (1 - Math.exp(-5 * dt))

    // 朝向：按速度；阈值避免抖
    if (face < -0.35) setPose('left')
    else if (face > 0.35) setPose('right')
    else if (Math.abs(face) < 0.18) setPose('front')

    if (Math.abs(vx) > 14) {
      runPhase += dt * RUN_CYCLE * (0.7 + Math.min(1.2, Math.abs(vx) / 150))
    } else {
      runPhase += dt * 0.65
    }

    const running = Math.abs(vx) > 14
    const bob = running
      ? Math.abs(Math.sin(runPhase * 2)) * 2.2
      : Math.sin(time * 1.5) * 0.4

    root.position.set(x, y - bob)
    root.skew.x = Math.max(-0.04, Math.min(0.04, vx / 1600))
    // 往右顺时针 +10°，往左逆时针 -10°（Pixi y 向下，正角为顺时针）
    const leanTarget =
      pose === 'right' ? LEAN_RAD : pose === 'left' ? -LEAN_RAD : 0
    root.rotation += (leanTarget - root.rotation) * (1 - Math.exp(-10 * dt))
  }

  applyPose()
  x = app.screen.width * 0.5
  y = groundY()
  root.position.set(x, y)
  app.ticker.add(onTick)

  /** @param {KeyboardEvent} event */
  const onKeyDown = (event) => {
    if (event.key === 'g' || event.key === 'G') {
      setWhiteMode(!whiteMode)
    }
  }
  window.addEventListener('keydown', onKeyDown)

  try {
    const idx = Math.min(1, app.stage.children.length - 1)
    app.stage.setChildIndex(root, idx)
  } catch {
    /* ignore */
  }

  return {
    root,
    getHandPoint() {
      return { x: root.x, y: root.y - DISPLAY_HEIGHT * 0.55 }
    },
    /** 胸口附近，作撞击目标 */
    getHitPoint() {
      return { x: root.x, y: root.y - DISPLAY_HEIGHT * 0.42 }
    },
    setFollowEnabled(on) {
      followEnabled = !!on
      if (!followEnabled) vx = 0
    },
    /**
     * @param {number} mul
     */
    setFollowBoost(mul) {
      followBoost = Math.max(0.4, Math.min(4, mul))
    },
    /**
     * @param {number | null} x 指定追赶 X；null 恢复跟风筝
     */
    setFollowTarget(x) {
      followTargetX = x == null ? null : x
    },
    setWhiteMode,
    toggleWhiteMode() {
      setWhiteMode(!whiteMode)
    },
    destroy() {
      destroyed = true
      app.ticker.remove(onTick)
      window.removeEventListener('keydown', onKeyDown)
      for (const key of /** @type {const} */ (['front', 'left', 'right'])) {
        poses[key].texture.destroy(true)
      }
      root.destroy({ children: true })
    },
  }
}
