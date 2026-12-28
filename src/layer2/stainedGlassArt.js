import gsap from 'gsap'
import { Assets, Container, Graphics, Rectangle, Sprite } from 'pixi.js'
import { createCrayonTexture } from '../paperTexture.js'
import { loadMosaicSource } from './mosaicSource.js'
import { buildGlassShards, jitterNearColor } from './glassMesh.js'

const DEFAULT_SOURCE_URL = `${import.meta.env.BASE_URL}assets/layer-2/mao-dao/mosaic-source.png`
const LEAD = 0x1a2e24

/**
 * 左侧主视觉：静止整图 → 悬停切开飞成小风筝 → 点击进第三层接口
 *
 * @param {import('pixi.js').Application} app
 * @param {{
 *   sourceUrl?: string,
 *   glassStyle?: 'grid' | 'organic',
 *   onEnterLayer3?: () => void,
 * }} [hooks]
 */
export async function createStainedGlassArt(app, hooks = {}) {
  const sourceUrl = hooks.sourceUrl || DEFAULT_SOURCE_URL
  const glassStyle = hooks.glassStyle ?? 'grid'
  const organic = glassStyle === 'organic'
  const root = new Container()
  root.eventMode = 'static'
  root.interactiveChildren = false
  root.cursor = hooks.onEnterLayer3 ? 'pointer' : 'default'

  const art = new Container()
  root.addChild(art)

  const source = await loadMosaicSource(sourceUrl)
  const mosaicTex = await Assets.load(sourceUrl)
  const shardData = buildGlassShards(
    source,
    organic
      ? { style: 'organic', cols: 8, rows: 9 }
      : { style: 'organic', cols: 8, rows: 9 },
  )

  /** 相近色共用一张彩铅贴图（飞起后帆面） */
  /** @type {Map<number, import('pixi.js').Texture>} */
  const crayonCache = new Map()
  /** @param {number} hex */
  function crayonFor(hex) {
    const key = hex >> 4
    let tex = crayonCache.get(key)
    if (!tex) {
      tex = createCrayonTexture(hexToGrain(hex), 128)
      crayonCache.set(key, tex)
    }
    return tex
  }

  /** @type {ShardView[]} */
  const views = []
  let layoutW = 0
  let layoutH = 0
  let layoutScale = 1
  /** 所有风筝线汇到这一点（art 本地坐标） */
  const stringAnchor = { x: 0, y: 0 }
  let hovering = false
  let morphTl = /** @type {gsap.core.Timeline | null} */ (null)
  let destroyed = false

  for (const data of shardData) {
    const view = createShardView(data, crayonFor, () => stringAnchor, mosaicTex, {
      organic,
    })
    view.root.visible = false
    art.addChild(view.root)
    views.push(view)
  }

  // 静止：完整原图 + 每块色偏罩色 + 软彩铅分缝/杂色；遮罩限制在图内
  const whole = new Sprite(mosaicTex)
  whole.anchor.set(0.5)
  art.addChild(whole)
  const paneFills = new Graphics()
  art.addChild(paneFills)
  const flecks = new Graphics()
  art.addChild(flecks)
  const paneLines = new Graphics()
  art.addChild(paneLines)
  const edgeFringe = new Graphics()
  art.addChild(edgeFringe)
  const clipMask = new Sprite(mosaicTex)
  clipMask.anchor.set(0.5)
  clipMask.renderable = false
  art.addChild(clipMask)
  paneFills.mask = clipMask
  flecks.mask = clipMask
  paneLines.mask = clipMask

  // 大约 1/5 带线，按 seed 抽，不要每块都有
  const stringCount = Math.max(3, Math.round(views.length / 5))
  ;[...views]
    .sort((a, b) => a.data.seed - b.data.seed)
    .slice(0, stringCount)
    .forEach((v) => {
      v.hasString = true
    })

  layout()

  const enterLayer3 = () => {
    if (hooks.onEnterLayer3) hooks.onEnterLayer3()
  }
  root.on('pointerover', () => setHover(true))
  root.on('pointerout', () => setHover(false))
  root.on('pointertap', enterLayer3)
  root.on('click', enterLayer3)

  function layout() {
    const sw = app.screen.width
    const sh = app.screen.height
    // 左侧展示区
    const areaW = Math.min(sw * 0.48, sh * 0.78)
    const areaH = areaW * (source.height / source.width)
    layoutW = areaW
    layoutH = Math.min(areaH, sh * 0.72)

    const bw = source.bounds.x1 - source.bounds.x0
    const bh = source.bounds.y1 - source.bounds.y0
    const midX = (source.bounds.x0 + source.bounds.x1) * 0.5
    const midY = (source.bounds.y0 + source.bounds.y1) * 0.5
    const scale = Math.min(layoutW / bw, layoutH / bh) * 0.92
    layoutScale = scale

    // 整图偏左下一点
    art.position.set(sw * 0.22, sh * 0.58)
    art.pivot.set(0, 0)

    // 整图：纹理 0..1 映射到 scale×scale，中心对齐内容中点
    const imgX = (0.5 - midX) * scale
    const imgY = (0.5 - midY) * scale
    for (const spr of [whole, clipMask]) {
      spr.width = scale
      spr.height = scale
      spr.position.set(imgX, imgY)
    }
    whole.alpha = hovering ? 0 : 1
    paneFills.alpha = hovering ? 0 : 1
    flecks.alpha = hovering ? 0 : 1
    paneLines.alpha = hovering ? 0 : 1
    edgeFringe.alpha = hovering ? 0 : 1

    let maxHomeY = -Infinity
    for (const v of views) {
      const hx = (v.data.cx - midX) * scale
      const hy = (v.data.cy - midY) * scale
      v.homeX = hx
      v.homeY = hy
      v.scalePx = scale
      if (hy > maxHomeY) maxHomeY = hy
      v.root.position.set(hx, hy)
      v.root.rotation = 0
      v.root.scale.set(1)
      v.morph = hovering ? 1 : 0
      v.root.visible = hovering
      if (hovering) v.redraw()
    }
    redrawPaneFills(scale)
    redrawPaneLines(scale, midX, midY)
    redrawFlecks(scale)
    redrawEdgeFringe(scale, midX, midY)
    // 线汇到画面偏左、略上
    stringAnchor.x = -layoutW * 0.22
    stringAnchor.y = (Number.isFinite(maxHomeY) ? maxHomeY : layoutH * 0.35) - 36

    // 命中区域对齐实际整图矩形（root 本地坐标）
    const pad = scale * 0.04
    root.hitArea = new Rectangle(
      art.x + imgX - scale * 0.5 - pad,
      art.y + imgY - scale * 0.5 - pad,
      scale + pad * 2,
      scale + pad * 2,
    )
  }

  /**
   * @param {boolean} on
   */
  function setHover(on) {
    if (destroyed || hovering === on) return
    hovering = on
    morphTl?.kill()
    morphTl = gsap.timeline()

    if (on) {
      for (const v of views) {
        v.root.visible = true
        v.root.alpha = 1
        v.morph = 0
        v.root.position.set(v.homeX, v.homeY)
        v.root.rotation = 0
        v.root.scale.set(1)
        v.redraw()
      }
      morphTl.to(whole, { alpha: 0, duration: 0.28, ease: 'power1.out' }, 0)
      morphTl.to(paneFills, { alpha: 0, duration: 0.22, ease: 'power1.out' }, 0)
      morphTl.to(flecks, { alpha: 0, duration: 0.22, ease: 'power1.out' }, 0)
      morphTl.to(paneLines, { alpha: 0, duration: 0.22, ease: 'power1.out' }, 0)
      morphTl.to(edgeFringe, { alpha: 0, duration: 0.22, ease: 'power1.out' }, 0)
    } else {
      morphTl.to(
        whole,
        {
          alpha: 1,
          duration: 0.45,
          ease: 'power2.inOut',
          onComplete: () => {
            if (destroyed || hovering) return
            for (const v of views) v.root.visible = false
          },
        },
        0.15,
      )
      morphTl.to(paneFills, { alpha: 1, duration: 0.4, ease: 'power2.inOut' }, 0.15)
      morphTl.to(flecks, { alpha: 1, duration: 0.4, ease: 'power2.inOut' }, 0.15)
      morphTl.to(
        paneLines,
        { alpha: 1, duration: 0.4, ease: 'power2.inOut' },
        0.15,
      )
      morphTl.to(edgeFringe, { alpha: 1, duration: 0.4, ease: 'power2.inOut' }, 0.15)
    }

    for (let i = 0; i < views.length; i++) {
      const v = views[i]
      // 向上（短一点）、略向右，只散开一点点
      const delay = (v.data.seed * 0.28 + (i % 7) * 0.018) * (on ? 1 : 0.55)
      const lift = (28 + v.data.seed * 42) * (0.75 + layoutW / 640)
      const right = (22 + v.data.seed * 34) * (0.8 + layoutW / 560)
      const scatter = (v.data.seed - 0.5) * 14
      const flyX = v.homeX + right + scatter
      const flyY = v.homeY - lift
      const flyRot = (v.data.seed - 0.5) * 0.22
      const flyScale = 0.92 + v.data.seed * 0.16

      if (on) {
        morphTl.to(
          v,
          {
            morph: 1,
            duration: 0.7,
            ease: 'power2.out',
            onUpdate: () => v.redraw(),
          },
          delay,
        )
        morphTl.to(
          v.root,
          {
            x: flyX,
            y: flyY,
            rotation: flyRot,
            duration: 0.95,
            ease: 'power2.out',
          },
          delay,
        )
        morphTl.to(
          v.root.scale,
          {
            x: flyScale,
            y: flyScale,
            duration: 0.95,
            ease: 'power2.out',
          },
          delay,
        )
      } else {
        morphTl.to(
          v,
          {
            morph: 0,
            duration: 0.55,
            ease: 'power2.inOut',
            onUpdate: () => v.redraw(),
          },
          delay * 0.5,
        )
        morphTl.to(
          v.root,
          {
            x: v.homeX,
            y: v.homeY,
            rotation: 0,
            duration: 0.7,
            ease: 'power3.inOut',
          },
          delay * 0.5,
        )
        morphTl.to(
          v.root.scale,
          {
            x: 1,
            y: 1,
            duration: 0.7,
            ease: 'power3.inOut',
          },
          delay * 0.5,
        )
      }
    }
  }

  /**
   * 每一块相对原色做色偏罩色（半透明，底下原图还在）
   * @param {number} scale
   */
  function redrawPaneFills(scale) {
    paneFills.clear()
    for (let vi = 0; vi < views.length; vi++) {
      const v = views[vi]
      const pts = v.data.verts.map((p) => ({
        x: v.homeX + p.x * scale,
        y: v.homeY + p.y * scale,
      }))
      if (pts.length < 3) continue
      const base = v.data.colors.base ?? v.data.colors.main
      // 块与块偏移幅度不同：多数轻偏，少数偏多一点
      const amp = v.data.seed > 0.68 ? 38 : 22
      const wash = jitterNearColor(base, v.data.seed, amp)
      const wash2 = jitterNearColor(base, (v.data.seed + 0.37) % 1, amp * 0.7)
      pathPoly(paneFills, pts)
      paneFills.fill({
        color: wash,
        alpha: 0.22 + v.data.seed * 0.16,
      })
      pathPoly(paneFills, pts)
      paneFills.fill({
        color: wash2,
        alpha: 0.08 + (1 - v.data.seed) * 0.1,
      })
    }
  }

  /**
   * 在整图上画软彩铅分缝（略深、非黑、断续），遮罩限制在图内
   * @param {number} scale
   * @param {number} midX
   * @param {number} midY
   */
  function redrawPaneLines(scale, midX, midY) {
    paneLines.clear()
    /** @type {Set<string>} */
    const seen = new Set()
    // 略深的灰青/灰蓝/暖灰，不是黑
    const softColors = [0x6e8f86, 0x7a8fa0, 0x8a8174, 0x5f7d76, 0x7d7388]

    for (let vi = 0; vi < views.length; vi++) {
      const v = views[vi]
      const pts = v.data.verts.map((p) => ({
        x: v.homeX + p.x * scale,
        y: v.homeY + p.y * scale,
      }))
      if (pts.length < 2) continue
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]
        const b = pts[(i + 1) % pts.length]
        const mx = (a.x + b.x) * 0.5
        const my = (a.y + b.y) * 0.5
        // 边中点若不在图内容上，跳过（再加遮罩双保险）
        if (!isInsideContent(mx, my, scale, midX, midY)) continue
        const key = edgeKey(a, b)
        if (seen.has(key)) continue
        seen.add(key)
        drawCrayonSeg(paneLines, a, b, softColors, v.data.seed, i + vi)
      }
    }
  }

  /**
   * 图面杂色：邻近色蜡笔小点
   * @param {number} scale
   */
  function redrawFlecks(scale) {
    flecks.clear()
    for (let vi = 0; vi < views.length; vi++) {
      const v = views[vi]
      const base = v.data.colors.main
      const n = 3 + Math.floor(v.data.seed * 5)
      for (let k = 0; k < n; k++) {
        const u = hash01(vi * 19 + k, 3)
        const w = hash01(vi * 23 + k, 5)
        const t = hash01(vi * 29 + k, 7)
        // 三角形重心坐标随机点
        const verts = v.data.verts
        if (verts.length < 3) continue
        const p0 = verts[0]
        const p1 = verts[1]
        const p2 = verts[Math.min(2, verts.length - 1)]
        let a = u
        let b = w
        if (a + b > 1) {
          a = 1 - a
          b = 1 - b
        }
        const c = 1 - a - b
        const lx = p0.x * a + p1.x * b + p2.x * c
        const ly = p0.y * a + p1.y * b + p2.y * c
        const x = v.homeX + lx * scale
        const y = v.homeY + ly * scale
        const col = jitterNearColor(base, t, 28 + v.data.seed * 18)
        const r = 0.8 + t * 2.2
        flecks.circle(x, y, r)
        flecks.fill({ color: col, alpha: 0.14 + t * 0.12 })
        if (t > 0.55) {
          flecks.moveTo(x - r * 1.2, y + r * 0.3)
          flecks.lineTo(x + r * 1.4, y - r * 0.4)
          flecks.stroke({
            width: 0.7,
            color: jitterNearColor(base, 1 - t, 22),
            alpha: 0.18,
          })
        }
      }
    }
  }

  /**
   * 图外轮廓毛边：沿剪影向外戳短蜡笔毛刺
   * @param {number} scale
   * @param {number} midX
   * @param {number} midY
   */
  function redrawEdgeFringe(scale, midX, midY) {
    edgeFringe.clear()
    const fringeColors = [0x6e8f86, 0x7a8fa0, 0x8a8174, 0x5f7d76]
    const steps = 160
    for (let k = 0; k < steps; k++) {
      const ang = (k / steps) * Math.PI * 2 + hash01(k, 2) * 0.04
      const cos = Math.cos(ang)
      const sin = Math.sin(ang)
      // 从内容中心向外找边界
      let lo = 0
      let hi = 0.55
      for (let iter = 0; iter < 14; iter++) {
        const mid = (lo + hi) * 0.5
        const nx = midX + cos * mid
        const ny = midY + sin * mid
        if (sampleContent(nx, ny)) lo = mid
        else hi = mid
      }
      if (lo < 0.01) continue
      // art: (nx - midX) * scale
      const ex = cos * lo * scale
      const ey = sin * lo * scale
      const tick = 2.2 + hash01(k, 4) * 4.5
      const spread = (hash01(k, 6) - 0.5) * 0.5
      const ox = cos * tick + (-sin) * spread
      const oy = sin * tick + cos * spread
      const col = fringeColors[k % fringeColors.length]
      // 外向毛刺
      edgeFringe.moveTo(ex - cos * 0.8, ey - sin * 0.8)
      edgeFringe.lineTo(ex + ox, ey + oy)
      edgeFringe.stroke({
        width: 0.9 + hash01(k, 8) * 0.8,
        color: col,
        alpha: 0.34 + hash01(k, 9) * 0.2,
      })
      // 内侧一点碎毛，更像撕边
      if (hash01(k, 11) > 0.45) {
        const ix = ex - cos * (1.2 + hash01(k, 12) * 2)
        const iy = ey - sin * (1.2 + hash01(k, 12) * 2)
        edgeFringe.moveTo(ex, ey)
        edgeFringe.lineTo(ix + (-sin) * spread * 2, iy + cos * spread * 2)
        edgeFringe.stroke({
          width: 0.7,
          color: col,
          alpha: 0.22,
        })
      }
    }
  }

  /**
   * @param {number} ax
   * @param {number} ay
   * @param {number} scale
   * @param {number} midX
   * @param {number} midY
   */
  function isInsideContent(ax, ay, scale, midX, midY) {
    const nx = ax / scale + midX
    const ny = ay / scale + midY
    const c = sampleContent(nx, ny)
    return Boolean(c)
  }

  /**
   * @param {number} nx
   * @param {number} ny
   */
  function sampleContent(nx, ny) {
    const { width: iw, height: ih, imageData } = source
    const x = Math.max(0, Math.min(iw - 1, Math.floor(nx * iw)))
    const y = Math.max(0, Math.min(ih - 1, Math.floor(ny * ih)))
    const i = (y * iw + x) * 4
    const px = imageData.data
    if (px[i + 3] < 24) return null
    if (px[i] + px[i + 1] + px[i + 2] < 40) return null
    return { r: px[i], g: px[i + 1], b: px[i + 2] }
  }

  // 飞起后的色块呼吸；静止整图时不跑切块
  let breathFrame = 0
  const onTick = () => {
    if (destroyed) return
    if (!hovering && whole.alpha > 0.85) return
    const t = performance.now() * 0.001
    breathFrame += 1
    const pulseEdge = breathFrame % 2 === 0
    for (const v of views) {
      if (!v.root.visible) continue
      if (v.morph >= 0.12) {
        if (hovering && v.morph >= 0.4) {
          const wobble = Math.sin(t * (1.2 + v.data.seed) + v.data.seed * 8) * 0.012
          v.root.rotation += wobble * 0.012
        }
        if (v.hasString) v.redrawString?.(t)
      }
      if (pulseEdge || v.morph > 0.02) {
        v.redraw(t)
      }
    }
  }
  app.ticker.add(onTick)

  return {
    root,
    resize: layout,
    /**
     * 预留：进入第三层
     * @param {() => void} fn
     */
    setOnEnterLayer3(fn) {
      hooks.onEnterLayer3 = fn
    },
    destroy() {
      destroyed = true
      morphTl?.kill()
      morphTl = null
      app.ticker.remove(onTick)
      root.removeAllListeners()
      for (const v of views) v.destroy()
      for (const tex of crayonCache.values()) tex.destroy(true)
      crayonCache.clear()
      root.destroy({ children: true })
    },
  }
}

/**
 * @typedef {{
 *   data: ReturnType<import('./glassMesh.js').buildGlassShards>[number],
 *   root: Container,
 *   homeX: number,
 *   homeY: number,
 *   scalePx: number,
 *   morph: number,
 *   hasString: boolean,
 *   redraw: (time?: number) => void,
 *   redrawString?: (t: number) => void,
 *   destroy: () => void,
 * }} ShardView
 */

/**
 * @param {ReturnType<import('./glassMesh.js').buildGlassShards>[number]} data
 * @param {(hex: number) => import('pixi.js').Texture} crayonFor
 * @param {() => { x: number, y: number }} getStringAnchor
 * @param {import('pixi.js').Texture} mosaicTex
 * @param {{ organic?: boolean }} [style]
 * @returns {ShardView}
 */
function createShardView(data, crayonFor, getStringAnchor, mosaicTex, style = {}) {
  const organic = Boolean(style.organic)
  // 有机：软边细线，保住彩铅发光质感，不要硬铅条掏缝
  const leadColor = organic ? 0x2a3a52 : LEAD
  const leadW = organic ? 1.15 : 1.7
  const leadHiW = organic ? 0.55 : 0.7
  const root = new Container()
  const stringG = new Graphics()
  const sail = new Container()
  const softHalo = new Graphics()
  const shade = new Graphics()
  const mosaic = new Sprite(mosaicTex)
  const paper = new Sprite(crayonFor(data.colors.main))
  const mask = new Graphics()
  const edge = new Graphics()
  // 乘色微调：在原图上叠一层非常接近的色偏
  const paneTint = jitterNearColor(0xf4f2ef, data.seed, 28)

  mosaic.anchor.set(0.5)
  mosaic.alpha = 0.9
  mosaic.tint = paneTint
  mosaic.mask = mask
  paper.anchor.set(0.5)
  paper.alpha = 0
  paper.mask = mask

  sail.addChild(softHalo, mosaic, shade, paper, mask)
  root.addChild(stringG, sail, edge)

  /** @type {ShardView} */
  const view = {
    data,
    root,
    homeX: 0,
    homeY: 0,
    scalePx: 200,
    morph: 0,
    hasString: false,
    /**
     * @param {number} [timeSec]
     */
    redraw(timeSec) {
      const time = timeSec ?? performance.now() * 0.001
      const t = view.morph
      const s = view.scalePx
      const glass = data.verts.map((p) => ({ x: p.x * s, y: p.y * s }))
      const kite = kiteVerts(glass)
      const morphT = smooth(t)
      const verts = lerpPoly(glass, kite, morphT)

      softHalo.clear()
      shade.clear()
      mask.clear()
      edge.clear()
      if (verts.length < 3) return

      const rest = 1 - morphT
      // 静止时外扩，三角互相压住接缝
      const seal =
        organic && rest > 0.2 ? 1 + 0.028 * rest : 1
      const fillVerts =
        seal === 1
          ? verts
          : verts.map((p) => ({ x: p.x * seal, y: p.y * seal }))

      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const p of fillVerts) {
        if (p.x < minX) minX = p.x
        if (p.y < minY) minY = p.y
        if (p.x > maxX) maxX = p.x
        if (p.y > maxY) maxY = p.y
      }
      const pad = 8
      const kiteW = Math.max(12, maxX - minX + pad * 2)
      const kiteH = Math.max(12, maxY - minY + pad * 2)
      mosaic.width = s
      mosaic.height = s
      mosaic.position.set((0.5 - data.cx) * s, (0.5 - data.cy) * s)
      // 原图彩铅质感为主；罩色很轻
      mosaic.alpha = (organic ? 0.98 : 0.94) * rest + 0.08 * (1 - rest)
      paper.width = kiteW
      paper.height = kiteH
      paper.position.set((minX + maxX) * 0.5, (minY + maxY) * 0.5)
      paper.alpha = 0.92 * morphT

      softHalo.scale.set(1)
      pathPoly(softHalo, fillVerts)
      softHalo.fill({
        color: data.colors.main,
        alpha: (organic ? 0.12 : 0.2) * rest + 0.1 * (1 - rest),
      })
      if (!organic) {
        pathPoly(softHalo, fillVerts)
        softHalo.fill({
          color: data.colors.hi,
          alpha: 0.1 * rest,
        })
      } else if (rest > 0.2) {
        // 软光晕，贴近参考的发光边缘
        pathPoly(softHalo, fillVerts)
        softHalo.fill({
          color: 0xf7f2e8,
          alpha: 0.06 * rest,
        })
      }

      if (t > 0.2 && verts.length >= 3) {
        const mid = {
          x: (verts[0].x + verts[Math.floor(verts.length / 2)].x) * 0.5,
          y: (verts[0].y + verts[Math.floor(verts.length / 2)].y) * 0.5,
        }
        shade.moveTo(verts[0].x, verts[0].y)
        shade.lineTo(verts[1].x, verts[1].y)
        shade.lineTo(mid.x, mid.y)
        shade.closePath()
        shade.fill({
          color: data.colors.shade,
          alpha: 0.38 * morphT,
        })
      }

      if (t > 0.4 && verts.length >= 4) {
        shade.moveTo(verts[0].x, verts[0].y)
        shade.lineTo(verts[1].x, verts[1].y)
        shade.lineTo(0, 0)
        shade.closePath()
        shade.fill({ color: data.colors.hi, alpha: 0.26 * t })
      }

      const breath = Math.sin(time * 1.05 + data.seed * 6.3)
      const breath2 = Math.sin(time * 0.62 + data.seed * 3.1)
      const edgePhase = time * 1.55 + data.seed * 9
      // 有机静止：完全不抖边，避免扯出空隙
      const ampBase = organic
        ? (1.35 + breath * 0.55 + breath2 * 0.2) * (1 - rest)
        : (0.18 + breath * 0.08) * rest +
          (1.35 + breath * 0.55 + breath2 * 0.2) * (1 - rest)

      /** @type {{ x: number, y: number }[]} */
      let softEdge
      if (organic && rest > 0.55) {
        softEdge = fillVerts.map((p) => ({ x: p.x, y: p.y }))
      } else {
        const wobbleVerts = fillVerts.map((p, i) => {
          const ph = edgePhase + i * 1.85
          const local = 1 + Math.sin(ph * 1.4 + i) * 0.18 * (1 - rest)
          const amp = ampBase * local
          return {
            x: p.x + Math.sin(ph) * amp + Math.cos(ph * 0.7) * amp * 0.35,
            y: p.y + Math.cos(ph * 1.25) * amp * 0.9 + Math.sin(ph * 0.55) * amp * 0.3,
          }
        })
        softEdge = []
        for (let i = 0; i < wobbleVerts.length; i++) {
          const a = wobbleVerts[i]
          const b = wobbleVerts[(i + 1) % wobbleVerts.length]
          softEdge.push(a)
          if (rest < 0.85) {
            const mx = (a.x + b.x) * 0.5
            const my = (a.y + b.y) * 0.5
            const mph = edgePhase + i * 2.4
            softEdge.push({
              x: mx + Math.sin(mph) * ampBase * 0.55,
              y: my + Math.cos(mph * 1.1) * ampBase * 0.5,
            })
          }
        }
      }

      pathPoly(mask, softEdge)
      mask.fill({ color: 0xffffff })

      // 铅条：有机模式很淡，只勾切分，不抢彩铅质感
      if (rest > 0.15) {
        pathPoly(edge, softEdge)
        edge.stroke({
          width: leadW,
          color: leadColor,
          alpha: (organic ? 0.28 : 0.5) * rest,
        })
        pathPoly(edge, softEdge)
        edge.stroke({
          width: leadHiW,
          color: organic ? 0xf2efe6 : 0xe8eee6,
          alpha: (organic ? 0.2 : 0.22) * rest,
        })
      }

      // 飞起后：彩铅断续边
      if (1 - rest > 0.12) {
        const fly = 1 - rest
        const edgeAlphaBoost = 1 + breath * 0.12
        for (let i = 0; i < softEdge.length; i++) {
          const a = softEdge[i]
          const b = softEdge[(i + 1) % softEdge.length]
          const dx = b.x - a.x
          const dy = b.y - a.y
          const steps = Math.max(2, Math.ceil(Math.hypot(dx, dy) / 4.5))
          for (let sStep = 0; sStep < steps; sStep++) {
            if ((sStep + i) % 3 === 2) continue
            const t0 = sStep / steps
            const t1 = Math.min(1, (sStep + 0.7) / steps)
            const jx = Math.sin(edgePhase + i + sStep) * 0.35
            const jy = Math.cos(edgePhase * 0.8 + i * 1.2 + sStep) * 0.3
            edge.moveTo(a.x + dx * t0 + jx, a.y + dy * t0 + jy)
            edge.lineTo(a.x + dx * t1 - jx * 0.3, a.y + dy * t1 - jy * 0.3)
            edge.stroke({
              width: 1.1 + (sStep % 2) * 0.3,
              color: data.colors.hi,
              alpha: 0.34 * fly * edgeAlphaBoost,
            })
          }
        }
      }

      if (view.hasString) view.redrawString?.(time)
      else stringG.clear()
    },
    redrawString(time) {
      const t = view.morph
      stringG.clear()
      if (!view.hasString || t < 0.12) return
      const a = Math.min(1, (t - 0.12) / 0.4)
      // 线接左角，汇到共用锚点
      const s = view.scalePx
      const glass = data.verts.map((p) => ({ x: p.x * s, y: p.y * s }))
      const tip = kiteVerts(glass)[0]
      const tipX = tip.x
      const tipY = tip.y
      const anchor = getStringAnchor()
      const ax = anchor.x - view.root.x
      const ay = anchor.y - view.root.y
      const sway =
        Math.sin(time * 1.9 + data.seed * 10) * Math.min(10, Math.hypot(ax, ay) * 0.05) * a
      stringG.moveTo(tipX, tipY)
      stringG.quadraticCurveTo(
        tipX + (ax - tipX) * 0.3 + sway,
        tipY + (ay - tipY) * 0.42,
        ax,
        ay,
      )
      stringG.stroke({ width: 1.15, color: 0xd7e2d8, alpha: 0.55 * a })
      stringG.moveTo(tipX, tipY)
      stringG.quadraticCurveTo(
        tipX + (ax - tipX) * 0.3 + sway * 0.85,
        tipY + (ay - tipY) * 0.42,
        ax,
        ay,
      )
      stringG.stroke({ width: 0.7, color: LEAD, alpha: 0.28 * a })
    },
    destroy() {
      mosaic.mask = null
      paper.mask = null
      root.destroy({ children: true })
    },
  }

  view.redraw()
  return view
}

/**
 * @param {{ x: number, y: number }} a
 * @param {{ x: number, y: number }} b
 */
function edgeKey(a, b) {
  const aFirst = a.x < b.x || (a.x === b.x && a.y <= b.y)
  const p = aFirst ? a : b
  const q = aFirst ? b : a
  return `${p.x.toFixed(4)},${p.y.toFixed(4)}|${q.x.toFixed(4)},${q.y.toFixed(4)}`
}

/**
 * 基本连贯的蜡笔描边：轻微毛刺，不断成一截一截
 * @param {Graphics} g
 * @param {{ x: number, y: number }} a
 * @param {{ x: number, y: number }} b
 * @param {number[]} softColors
 * @param {number} seed
 * @param {number} salt
 */
function drawCrayonSeg(g, a, b, softColors, seed, salt) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  if (len < 2) return
  const color = softColors[Math.floor((seed * 17 + salt) % softColors.length)]
  const hi = softColors[(Math.floor(seed * 17 + salt) + 2) % softColors.length]
  const steps = Math.max(4, Math.ceil(len / 4.2))

  // 主线：连续折线，只抖一点
  /** @type {{ x: number, y: number }[]} */
  const path = []
  for (let s = 0; s <= steps; s++) {
    const t = s / steps
    const ph = seed * 12 + salt + s * 1.35
    path.push({
      x: a.x + dx * t + Math.sin(ph) * 0.35,
      y: a.y + dy * t + Math.cos(ph * 1.1) * 0.3,
    })
  }
  g.moveTo(path[0].x, path[0].y)
  for (let s = 1; s < path.length; s++) g.lineTo(path[s].x, path[s].y)
  g.stroke({ width: 1.35, color: hi, alpha: 0.4 })

  g.moveTo(path[0].x + 0.25, path[0].y - 0.2)
  for (let s = 1; s < path.length; s++) {
    g.lineTo(path[s].x - 0.1, path[s].y + 0.1)
  }
  g.stroke({ width: 0.8, color, alpha: 0.52 })

  // 偶发短毛刺，不打断主线
  for (let s = 1; s < steps; s++) {
    if ((s + salt) % 7 !== 0) continue
    const p = path[s]
    const ph = seed * 9 + s
    const nx = -dy / len
    const ny = dx / len
    const tick = 1.1 + (ph % 1) * 1.4
    g.moveTo(p.x, p.y)
    g.lineTo(p.x + nx * tick, p.y + ny * tick)
    g.stroke({ width: 0.65, color, alpha: 0.28 })
  }
}

/** @param {number} i @param {number} salt */
function hash01(i, salt) {
  const n = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453
  return n - Math.floor(n)
}

/** @param {number} hex */
function hexToGrain(hex) {
  return {
    r: (hex >> 16) & 255,
    g: (hex >> 8) & 255,
    b: hex & 255,
  }
}

/**
 * @param {{ x: number, y: number }[]} glass
 */
function kiteVerts(glass) {
  let maxR = 8
  for (const p of glass) {
    const r = Math.hypot(p.x, p.y)
    if (r > maxR) maxR = r
  }
  // 横菱形：左右尖、上下扁，飞起后横着
  const halfH = maxR * 0.42
  const leftW = maxR * 0.95
  const rightW = maxR * 1.05
  return [
    { x: -leftW, y: 0 },
    { x: 0, y: -halfH },
    { x: rightW, y: 0 },
    { x: 0, y: halfH },
  ]
}

/**
 * @param {{ x: number, y: number }[]} a
 * @param {{ x: number, y: number }[]} b
 * @param {number} t
 */
function lerpPoly(a, b, t) {
  const n = Math.max(a.length, b.length)
  const aa = resample(a, n)
  const bb = resample(b, n)
  return aa.map((p, i) => ({
    x: p.x + (bb[i].x - p.x) * t,
    y: p.y + (bb[i].y - p.y) * t,
  }))
}

/**
 * @param {{ x: number, y: number }[]} poly
 * @param {number} n
 */
function resample(poly, n) {
  if (poly.length === n) return poly.map((p) => ({ ...p }))
  /** @type {{ x: number, y: number }[]} */
  const out = []
  for (let i = 0; i < n; i++) {
    const f = (i / n) * poly.length
    const i0 = Math.floor(f) % poly.length
    const i1 = (i0 + 1) % poly.length
    const u = f - Math.floor(f)
    out.push({
      x: poly[i0].x + (poly[i1].x - poly[i0].x) * u,
      y: poly[i0].y + (poly[i1].y - poly[i0].y) * u,
    })
  }
  return out
}

/**
 * @param {Graphics} g
 * @param {{ x: number, y: number }[]} verts
 */
function pathPoly(g, verts) {
  g.moveTo(verts[0].x, verts[0].y)
  for (let i = 1; i < verts.length; i++) g.lineTo(verts[i].x, verts[i].y)
  g.closePath()
}

/** @param {number} t */
function smooth(t) {
  return t * t * (3 - 2 * t)
}
