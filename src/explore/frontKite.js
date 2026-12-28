import { Container, Graphics, Sprite } from 'pixi.js'
import { createCrayonTexture } from '../paperTexture.js'

const SAIL_PERSPECTIVE = 0.82
const SAIL_DEPTH_SHIFT = 22

/**
 * 正面菱形风筝（第 1 层）— 与第 0 层同系蜡笔/彩铅帆面
 * 支持 yaw（正→侧透视压窄）+ bank（侧倾明暗/错位）
 * @param {{ halfW?: number, topH?: number, bottomH?: number }} [opts]
 */
export function createFrontKite(opts = {}) {
  const halfW = opts.halfW ?? 40
  const topH = opts.topH ?? 64
  const bottomH = opts.bottomH ?? 118

  const root = new Container()
  const sail = new Container()
  const softHalo = new Graphics()
  const shade = new Graphics()
  const paperSprite = new Sprite()
  const mask = new Graphics()
  const edge = new Graphics()
  const stringG = new Graphics()
  stringG.eventMode = 'none'

  paperSprite.anchor.set(0.5)
  paperSprite.width = halfW * 2 + 8
  paperSprite.height = topH + bottomH + 8
  paperSprite.y = (bottomH - topH) / 2
  paperSprite.alpha = 0.94

  sail.addChild(softHalo, shade, paperSprite, mask)
  paperSprite.mask = mask
  root.addChild(stringG, sail, edge)

  /** @type {{ kite: number, kiteShade: number, kiteEdge: number }} */
  let colors = {
    kite: 0xffffff,
    kiteShade: 0xf7fafc,
    kiteEdge: 0xdce8f2,
  }

  /** @type {import('pixi.js').Texture | null} */
  let paperTexture = null

  /** 0 = 正面观众，1 = 接近纯侧面（轮廓压窄） */
  let yaw = 0
  /** -1..1 侧倾（风力倾斜） */
  let bank = 0
  let showString = false
  /** @type {(() => ({ x: number, y: number } | null)) | null} */
  let getStringEnd = null

  /**
   * @param {number} hex
   */
  function hexToGrain(hex) {
    return {
      r: (hex >> 16) & 255,
      g: (hex >> 8) & 255,
      b: hex & 255,
    }
  }

  function rebuildPaper() {
    if (paperTexture) {
      paperTexture.destroy(true)
      paperTexture = null
    }
    paperTexture = createCrayonTexture(hexToGrain(colors.kite), 192)
    paperSprite.texture = paperTexture
  }

  /**
   * 透视顶点：bank 控制左右近大远小 + 前后错位；yaw 再压窄横向
   * @returns {{ x: number, y: number }[]}
   */
  function perspectiveVerts() {
    const b = Math.max(-1, Math.min(1, bank))
    const yAmt = Math.max(0, Math.min(1, Math.abs(yaw)))
    const widthScale = Math.max(0.1, 1 - yAmt * 0.9)
    const leftW = halfW * (1 - b * SAIL_PERSPECTIVE) * widthScale
    const rightW = halfW * (1 + b * SAIL_PERSPECTIVE) * widthScale
    const depth = b * SAIL_DEPTH_SHIFT * (0.35 + yAmt * 0.65)
    const leftY = depth
    const rightY = -depth
    const topY = -topH * (1 - Math.abs(b) * 0.04 - yAmt * 0.02)
    const botY = bottomH * (1 - Math.abs(b) * 0.03 - yAmt * 0.015)
    return [
      { x: 0, y: topY },
      { x: rightW, y: rightY },
      { x: 0, y: botY },
      { x: -leftW, y: leftY },
    ]
  }

  function redraw() {
    const verts = perspectiveVerts()
    const b = Math.max(-1, Math.min(1, bank))
    const yAmt = Math.max(0, Math.min(1, Math.abs(yaw)))

    softHalo.clear()
    softHalo.scale.set(1)
    softHalo.moveTo(verts[0].x, verts[0].y)
    for (let i = 1; i < verts.length; i++) softHalo.lineTo(verts[i].x, verts[i].y)
    softHalo.closePath()
    softHalo.fill({ color: colors.kite, alpha: 0.28 })
    softHalo.scale.set(1.05)

    shade.clear()
    shade.moveTo(verts[0].x, verts[0].y)
    shade.lineTo(verts[1].x, verts[1].y)
    shade.lineTo(0, 0)
    shade.lineTo(verts[3].x, verts[3].y)
    shade.closePath()
    shade.fill({
      color: b >= 0 ? colors.kite : colors.kiteShade,
      alpha: 1,
    })

    shade.moveTo(verts[1].x, verts[1].y)
    shade.lineTo(verts[2].x, verts[2].y)
    shade.lineTo(verts[3].x, verts[3].y)
    shade.lineTo(0, 0)
    shade.closePath()
    shade.fill({
      color: b >= 0 ? colors.kiteShade : colors.kite,
      alpha: 1,
    })

    mask.clear()
    mask.moveTo(verts[0].x, verts[0].y)
    for (let i = 1; i < verts.length; i++) mask.lineTo(verts[i].x, verts[i].y)
    mask.closePath()
    mask.fill({ color: 0xffffff })

    edge.clear()
    edge.moveTo(verts[0].x, verts[0].y)
    for (let i = 1; i < verts.length; i++) edge.lineTo(verts[i].x, verts[i].y)
    edge.closePath()
    edge.stroke({
      width: 1.6 - yAmt * 0.4,
      color: colors.kiteEdge,
      alpha: 0.55 - yAmt * 0.12,
    })

    // 帆面容器：侧面时再略压 scale.x，增强「刃」感；bank 带 skew
    sail.scale.x = Math.max(0.14, 1 - yAmt * 0.12)
    sail.scale.y = 1
    sail.skew.y = b * (0.35 + yAmt * 0.45)

    paperSprite.width = halfW * 2 * Math.max(0.2, 1 - yAmt * 0.75) + 8
    paperSprite.height = topH + bottomH + 8

    redrawString(verts[2])
  }

  /**
   * @param {{ x: number, y: number }} tipLocal 尾尖（本地）
   */
  function redrawString(tipLocal) {
    stringG.clear()
    if (!showString) return
    const end = getStringEnd?.()
    if (!end) return

    // tip 本地 → 与 root 同空间：stringG 是 root 子节点，用本地坐标
    const x0 = tipLocal.x
    const y0 = tipLocal.y
    // end 是舞台坐标，需转到 root 本地
    const x1 = end.x - root.x
    const y1 = end.y - root.y
    const len = Math.hypot(x1 - x0, y1 - y0) || 1
    const midX = (x0 + x1) * 0.5
    const midY = (y0 + y1) * 0.5 + len * 0.1

    stringG.moveTo(x0, y0)
    stringG.quadraticCurveTo(midX, midY, x1, y1)
    stringG.stroke({
      width: 1,
      color: 0xffffff,
      alpha: 0.65,
      cap: 'round',
    })
  }

  rebuildPaper()
  redraw()

  return {
    root,
    halfW,
    topH,
    bottomH,
    getEyeLocal() {
      return { x: 0, y: (bottomH - topH) * 0.12 }
    },
    getViewPose() {
      return { yaw, bank }
    },
    /**
     * @param {{ yaw?: number, bank?: number }} pose
     */
    setViewPose(pose) {
      if (pose.yaw != null) yaw = pose.yaw
      if (pose.bank != null) bank = pose.bank
      redraw()
    },
    /**
     * @param {boolean} on
     * @param {(() => ({ x: number, y: number } | null)) | null} [endFn]
     */
    setString(on, endFn = null) {
      showString = !!on
      getStringEnd = endFn
      redraw()
    },
    /** 线端移动时重画（飞行动画每帧可调） */
    refreshString() {
      redrawString(perspectiveVerts()[2])
    },
    /**
     * @param {{ kite: number, kiteShade: number, kiteEdge: number }} c
     */
    setColors(c) {
      colors = { ...colors, ...c }
      rebuildPaper()
      redraw()
    },
    destroy() {
      if (paperTexture) {
        paperTexture.destroy(true)
        paperTexture = null
      }
      root.destroy({ children: true })
    },
  }
}
