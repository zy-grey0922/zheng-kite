import gsap from 'gsap'
import { Container, Graphics, Sprite } from 'pixi.js'
import { createCrayonTexture } from '../paperTexture.js'
import { loadMosaicSource } from './mosaicSource.js'
import { buildGlassShards } from './glassMesh.js'

const DEFAULT_SOURCE_URL = `${import.meta.env.BASE_URL}assets/layer-2/mao-dao/mosaic-source.png`
const LEAD = 0x1a2e24

/**
 * 左侧彩窗主视觉：拼接色块 → 悬停飞成小风筝 → 点击进第三层接口
 * 帆面材质与第 0/1 层风筝同系彩铅蜡笔
 *
 * @param {import('pixi.js').Application} app
 * @param {{
 *   sourceUrl?: string,
 *   onEnterLayer3?: () => void,
 * }} [hooks]
 */
export async function createStainedGlassArt(app, hooks = {}) {
  const sourceUrl = hooks.sourceUrl || DEFAULT_SOURCE_URL
  const root = new Container()
  root.eventMode = 'static'
  root.cursor = hooks.onEnterLayer3 ? 'pointer' : 'default'

  const art = new Container()
  root.addChild(art)

  const source = await loadMosaicSource(sourceUrl)
  const shardData = buildGlassShards(source, { cols: 8, rows: 10 })

  /** 相近色共用一张彩铅贴图 */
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
  let hovering = false
  let morphTl = /** @type {gsap.core.Timeline | null} */ (null)
  let destroyed = false

  for (const data of shardData) {
    const view = createShardView(data, crayonFor)
    art.addChild(view.root)
    views.push(view)
  }

  layout()

  root.on('pointerover', () => setHover(true))
  root.on('pointerout', () => setHover(false))
  root.on('pointertap', () => {
    if (hooks.onEnterLayer3) hooks.onEnterLayer3()
  })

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
    const scale = Math.min(layoutW / bw, layoutH / bh) * 0.92

    art.position.set(sw * 0.28, sh * 0.5)
    art.pivot.set(0, 0)

    for (const v of views) {
      const hx = (v.data.cx - (source.bounds.x0 + source.bounds.x1) * 0.5) * scale
      const hy = (v.data.cy - (source.bounds.y0 + source.bounds.y1) * 0.5) * scale
      v.homeX = hx
      v.homeY = hy
      v.scalePx = scale
      v.root.position.set(hx, hy)
      v.root.rotation = 0
      v.root.scale.set(1)
      v.morph = hovering ? 1 : 0
      v.redraw()
    }

    // 命中区域
    root.hitArea = {
      contains(x, y) {
        const lx = x - art.x
        const ly = y - art.y
        return (
          Math.abs(lx) < layoutW * 0.55 && Math.abs(ly) < layoutH * 0.55
        )
      },
    }
  }

  /**
   * @param {boolean} on
   */
  function setHover(on) {
    if (destroyed || hovering === on) return
    hovering = on
    morphTl?.kill()
    morphTl = gsap.timeline()

    for (let i = 0; i < views.length; i++) {
      const v = views[i]
      const delay = (v.data.seed * 0.35 + (i % 7) * 0.02) * (on ? 1 : 0.6)
      const ang = Math.atan2(v.homeY, v.homeX || 0.001) + (v.data.seed - 0.5) * 0.9
      const dist = (48 + v.data.seed * 90) * (0.7 + layoutW / 420)
      const flyX = v.homeX + Math.cos(ang) * dist
      const flyY = v.homeY + Math.sin(ang) * dist - 20 - v.data.seed * 40
      const flyRot = (v.data.seed - 0.5) * 1.4 + ang * 0.15
      const flyScale = 0.85 + v.data.seed * 0.35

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
            duration: 0.85,
            ease: 'power3.out',
          },
          delay,
        )
        morphTl.to(
          v.root.scale,
          {
            x: flyScale,
            y: flyScale,
            duration: 0.85,
            ease: 'power3.out',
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

  // 色块边缘彩铅呼吸（非背景万花筒）；隔帧重画减轻开销
  let breathFrame = 0
  const onTick = () => {
    if (destroyed) return
    const t = performance.now() * 0.001
    breathFrame += 1
    const pulseEdge = breathFrame % 2 === 0
    for (const v of views) {
      if (hovering && v.morph >= 0.4) {
        const wobble = Math.sin(t * (1.6 + v.data.seed) + v.data.seed * 8) * 0.04
        v.root.rotation += wobble * 0.02
        v.redrawString?.(t)
      }
      // 玻璃态：边缘持续呼吸；变形中也跟时间相位走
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
 *   redraw: (time?: number) => void,
 *   redrawString?: (t: number) => void,
 *   destroy: () => void,
 * }} ShardView
 */

/**
 * @param {ReturnType<import('./glassMesh.js').buildGlassShards>[number]} data
 * @param {(hex: number) => import('pixi.js').Texture} crayonFor
 * @returns {ShardView}
 */
function createShardView(data, crayonFor) {
  const root = new Container()
  const stringG = new Graphics()
  const sail = new Container()
  const softHalo = new Graphics()
  const shade = new Graphics()
  const paper = new Sprite(crayonFor(data.colors.main))
  const mask = new Graphics()
  const edge = new Graphics()

  paper.anchor.set(0.5)
  paper.alpha = 0.9
  paper.mask = mask

  sail.addChild(softHalo, shade, paper, mask)
  root.addChild(stringG, sail, edge)

  /** @type {ShardView} */
  const view = {
    data,
    root,
    homeX: 0,
    homeY: 0,
    scalePx: 200,
    morph: 0,
    /**
     * @param {number} [timeSec]
     */
    redraw(timeSec) {
      const time = timeSec ?? performance.now() * 0.001
      const t = view.morph
      const s = view.scalePx
      const glass = data.verts.map((p) => ({ x: p.x * s, y: p.y * s }))
      const kite = kiteVerts(glass)
      const verts = lerpPoly(glass, kite, smooth(t))

      softHalo.clear()
      shade.clear()
      mask.clear()
      edge.clear()
      if (verts.length < 3) return

      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const p of verts) {
        if (p.x < minX) minX = p.x
        if (p.y < minY) minY = p.y
        if (p.x > maxX) maxX = p.x
        if (p.y > maxY) maxY = p.y
      }
      const pad = 8
      paper.width = Math.max(12, maxX - minX + pad * 2)
      paper.height = Math.max(12, maxY - minY + pad * 2)
      paper.position.set((minX + maxX) * 0.5, (minY + maxY) * 0.5)

      // 轻晕，同正面风筝
      softHalo.scale.set(1)
      pathPoly(softHalo, verts)
      softHalo.fill({ color: data.colors.main, alpha: 0.2 })

      // 半面阴影（蜡笔分层）
      if (verts.length >= 3) {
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
          alpha: 0.42 * (1 - t * 0.35),
        })
      }

      if (t > 0.35 && verts.length >= 4) {
        shade.moveTo(verts[0].x, verts[0].y)
        shade.lineTo(verts[1].x, verts[1].y)
        shade.lineTo(0, 0)
        shade.closePath()
        shade.fill({ color: data.colors.hi, alpha: 0.28 * t })
      }

      // 边缘呼吸：振幅 + 相位随时间游走（色块本身，不是背景）
      const breath = Math.sin(time * 1.05 + data.seed * 6.3)
      const breath2 = Math.sin(time * 0.62 + data.seed * 3.1)
      const edgePhase = time * 1.55 + data.seed * 9
      const ampBase = (1.55 + breath * 0.7 + breath2 * 0.25) * (1 - t * 0.4)

      const wobbleVerts = verts.map((p, i) => {
        const ph = edgePhase + i * 1.85
        const local = 1 + Math.sin(ph * 1.4 + i) * 0.18
        const amp = ampBase * local
        return {
          x: p.x + Math.sin(ph) * amp + Math.cos(ph * 0.7) * amp * 0.35,
          y: p.y + Math.cos(ph * 1.25) * amp * 0.9 + Math.sin(ph * 0.55) * amp * 0.3,
        }
      })

      // 边中点再抖，避免死直线
      /** @type {{ x: number, y: number }[]} */
      const softEdge = []
      for (let i = 0; i < wobbleVerts.length; i++) {
        const a = wobbleVerts[i]
        const b = wobbleVerts[(i + 1) % wobbleVerts.length]
        softEdge.push(a)
        const mx = (a.x + b.x) * 0.5
        const my = (a.y + b.y) * 0.5
        const mph = edgePhase + i * 2.4
        softEdge.push({
          x: mx + Math.sin(mph) * ampBase * 0.55,
          y: my + Math.cos(mph * 1.1) * ampBase * 0.5,
        })
      }

      pathPoly(mask, softEdge)
      mask.fill({ color: 0xffffff })

      // 外晕随呼吸明暗
      const edgeAlphaBoost = 1 + breath * 0.12
      pathPoly(edge, softEdge)
      edge.stroke({
        width: 2.8 + breath * 0.35,
        color: data.colors.hi,
        alpha: (0.15 + (1 - t) * 0.09) * edgeAlphaBoost,
      })

      // 断续主边
      for (let i = 0; i < softEdge.length; i++) {
        const a = softEdge[i]
        const b = softEdge[(i + 1) % softEdge.length]
        const dx = b.x - a.x
        const dy = b.y - a.y
        const steps = Math.max(2, Math.ceil(Math.hypot(dx, dy) / 4.5))
        for (let s = 0; s < steps; s++) {
          if ((s + i) % 3 === 2) continue
          const t0 = s / steps
          const t1 = Math.min(1, (s + 0.7) / steps)
          const jx = Math.sin(edgePhase + i + s) * 0.35
          const jy = Math.cos(edgePhase * 0.8 + i * 1.2 + s) * 0.3
          edge.moveTo(a.x + dx * t0 + jx, a.y + dy * t0 + jy)
          edge.lineTo(a.x + dx * t1 - jx * 0.3, a.y + dy * t1 - jy * 0.3)
          edge.stroke({
            width: 1.1 + (s % 2) * 0.3,
            color: data.colors.hi,
            alpha: (0.3 + (1 - t) * 0.14) * edgeAlphaBoost,
          })
        }
      }

      // 沿边短斜线：长度随呼吸伸缩
      const hatchCount = Math.min(32, softEdge.length * 2)
      for (let h = 0; h < hatchCount; h++) {
        const i = h % softEdge.length
        const a = softEdge[i]
        const b = softEdge[(i + 1) % softEdge.length]
        const u = (h * 0.41 + breath * 0.05) % 1
        const px = a.x + (b.x - a.x) * u
        const py = a.y + (b.y - a.y) * u
        const ang = Math.PI / 4 + Math.sin(data.seed * 8 + h + edgePhase * 0.4) * 0.28
        const len = (2.0 + (h % 3) * 0.65) * (1 + breath * 0.15)
        edge.moveTo(px, py)
        edge.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len)
        edge.stroke({
          width: 0.7,
          color: data.colors.hi,
          alpha: (0.18 + (1 - t) * 0.1) * edgeAlphaBoost,
        })
      }

      view.redrawString?.(time)
    },
    redrawString(time) {
      const t = view.morph
      stringG.clear()
      if (t < 0.2) return
      const a = Math.min(1, (t - 0.2) / 0.5)
      const len = 28 + data.seed * 36
      const sway = Math.sin(time * 2.2 + data.seed * 10) * 6 * a
      stringG.moveTo(0, 8)
      stringG.quadraticCurveTo(sway, len * 0.55, sway * 0.3, len)
      stringG.stroke({ width: 1, color: LEAD, alpha: 0.35 * a })
    },
    destroy() {
      paper.mask = null
      root.destroy({ children: true })
    },
  }

  view.redraw()
  return view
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
  const halfW = maxR * 0.55
  const topH = maxR * 0.7
  const bottomH = maxR * 1.05
  return [
    { x: 0, y: -topH },
    { x: halfW, y: 0 },
    { x: 0, y: bottomH },
    { x: -halfW, y: 0 },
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
