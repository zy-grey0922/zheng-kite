import { Container, Graphics, Sprite } from 'pixi.js'
import { createCrayonTexture } from '../paperTexture.js'

/** 较浅蓝菱形「眼睛」——轮廓比例与正面风筝一致 */
const DEFAULT = {
  iris: 0xb8d4f0,
  shade: 0x9ec4e4,
  edge: 0x8eb4d4,
}

/**
 * 菱形眼睛（彩铅质感）；外形与风筝同比例（半宽 / 上尖 / 下尖）
 * @param {{ halfW: number, topH: number, bottomH: number }} kiteGeom
 * @param {{ scale?: number }} [opts] scale 相对风筝帆面的缩小比
 */
export async function createEye(kiteGeom, opts = {}) {
  const root = new Container()
  root.eventMode = 'none'

  const s = opts.scale ?? 0.4
  const halfW = kiteGeom.halfW * s
  const topH = kiteGeom.topH * s
  const bottomH = kiteGeom.bottomH * s

  /** @type {typeof DEFAULT} */
  let colors = { ...DEFAULT }

  /** @type {import('pixi.js').Texture | null} */
  let tex = null

  const sail = new Container()
  const softHalo = new Graphics()
  const shade = new Graphics()
  const paper = new Sprite()
  const mask = new Graphics()
  const edge = new Graphics()

  paper.anchor.set(0.5)
  paper.alpha = 0.92
  paper.mask = mask
  // 与风筝一致：纹理中心偏下尖
  paper.y = (bottomH - topH) / 2

  sail.addChild(softHalo, shade, paper, mask)
  root.addChild(sail, edge)

  function verts(sx = 1, sy = 1) {
    return [
      { x: 0, y: -topH * sy },
      { x: halfW * sx, y: 0 },
      { x: 0, y: bottomH * sy },
      { x: -halfW * sx, y: 0 },
    ]
  }

  /**
   * @param {Graphics} g
   * @param {{ x: number, y: number }[]} v
   */
  function path(g, v) {
    g.moveTo(v[0].x, v[0].y)
    for (let i = 1; i < v.length; i++) g.lineTo(v[i].x, v[i].y)
    g.closePath()
  }

  function rebuildTex() {
    if (tex) {
      tex.destroy(true)
      tex = null
    }
    tex = createCrayonTexture(hexToGrain(colors.iris), 128)
    paper.texture = tex
  }

  function redraw() {
    softHalo.clear()
    shade.clear()
    mask.clear()
    edge.clear()

    const v = verts()
    const vHalo = verts(1.05, 1.05)

    softHalo.scale.set(1)
    path(softHalo, vHalo)
    softHalo.fill({ color: colors.iris, alpha: 0.2 })

    path(mask, v)
    mask.fill({ color: 0xffffff })

    paper.width = halfW * 2 + 6
    paper.height = topH + bottomH + 6
    paper.y = (bottomH - topH) / 2

    // 上半面略亮、下半面阴影（同风筝分层）
    shade.moveTo(v[0].x, v[0].y)
    shade.lineTo(v[1].x, v[1].y)
    shade.lineTo(0, 0)
    shade.lineTo(v[3].x, v[3].y)
    shade.closePath()
    shade.fill({ color: colors.iris, alpha: 0.35 })

    shade.moveTo(v[1].x, v[1].y)
    shade.lineTo(v[2].x, v[2].y)
    shade.lineTo(v[3].x, v[3].y)
    shade.lineTo(0, 0)
    shade.closePath()
    shade.fill({ color: colors.shade, alpha: 0.4 })

    path(edge, v)
    edge.stroke({ width: 1.4, color: colors.edge, alpha: 0.48 })
  }

  rebuildTex()
  redraw()

  return {
    root,
    halfW,
    topH,
    bottomH,
    usingSprites: false,
    setFrame(_name) {},
    setCloseAmount(_t) {},
    /**
     * @param {{ iris?: number, kite?: number }} c
     */
    setColors(c) {
      const base = c.iris ?? c.kite ?? colors.iris
      colors = {
        iris: mixHex(base, DEFAULT.iris, 0.72),
        shade: mixHex(base, DEFAULT.shade, 0.68),
        edge: mixHex(base, DEFAULT.edge, 0.62),
      }
      colors.iris = mixHex(colors.iris, DEFAULT.iris, 0.5)
      colors.shade = mixHex(colors.shade, DEFAULT.shade, 0.5)
      rebuildTex()
      redraw()
    },
    destroy() {
      paper.mask = null
      if (tex) {
        tex.destroy(true)
        tex = null
      }
      root.destroy({ children: true })
    },
  }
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
  const r = Math.round(ar + (br - ar) * t)
  const g = Math.round(ag + (bg - ag) * t)
  const bl = Math.round(ab + (bb - ab) * t)
  return (r << 16) | (g << 8) | bl
}
