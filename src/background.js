import { Container, TilingSprite } from 'pixi.js'
import { createPaperTexture } from './paperTexture.js'
import { createWashTexture } from './smokeTextures.js'
import {
  createSmokeParticleField,
  smokeFieldTuning,
  influenceChanceAt,
} from './smokeParticles.js'
import { createInkAtmosphere } from './inkAtmosphere.js'
import { paletteMood, paletteSwapped } from './bgPalette.js'

/** 粒子场调参入口（与 smokeFieldTuning 同一对象） */
export { smokeFieldTuning, influenceChanceAt }

/** 开场底色（mood/1） */
export const BG_BASE = paletteMood.bg

/** 自动对换间隔（秒） */
const AUTO_SWAP_MIN = 5
const AUTO_SWAP_MAX = 7
/** 颜色渐变时长（秒） */
const BLEND_DURATION_MIN = 1.5
const BLEND_DURATION_MAX = 3

/**
 * @param {number} hex
 */
function hexToCss(hex) {
  return `#${hex.toString(16).padStart(6, '0')}`
}

/**
 * @param {number} a
 * @param {number} b
 * @param {number} t
 */
function lerp(a, b, t) {
  return a + (b - a) * t
}

/**
 * @param {number} a
 * @param {number} b
 * @param {number} t
 */
function lerpHex(a, b, t) {
  const ar = (a >> 16) & 255
  const ag = (a >> 8) & 255
  const ab = a & 255
  const br = (b >> 16) & 255
  const bg = (b >> 8) & 255
  const bb = b & 255
  const r = Math.round(lerp(ar, br, t))
  const g = Math.round(lerp(ag, bg, t))
  const bl = Math.round(lerp(ab, bb, t))
  return (r << 16) | (g << 8) | bl
}

/**
 * @param {{ r: number, g: number, b: number }} a
 * @param {{ r: number, g: number, b: number }} b
 * @param {number} t
 */
function lerpRgb(a, b, t) {
  return {
    r: Math.round(lerp(a.r, b.r, t)),
    g: Math.round(lerp(a.g, b.g, t)),
    b: Math.round(lerp(a.b, b.b, t)),
  }
}

/**
 * @param {number[]} a
 * @param {number[]} b
 * @param {number} t
 */
function lerpArr(a, b, t) {
  return a.map((v, i) => Math.round(lerp(v, b[i], t)))
}

/**
 * @param {typeof paletteMood} a
 * @param {typeof paletteMood} b
 * @param {number} t
 */
function mixPalette(a, b, t) {
  const u = t * t * (3 - 2 * t)
  return {
    id: 'blend',
    bg: lerpHex(a.bg, b.bg, u),
    grain: lerpRgb(a.grain, b.grain, u),
    washDark: lerpRgb(a.washDark, b.washDark, u),
    washLight: lerpRgb(a.washLight, b.washLight, u),
    softBase: lerpArr(a.softBase, b.softBase, u),
    softLift: lerpArr(a.softLift, b.softLift, u),
    softMaxA: Math.round(lerp(a.softMaxA, b.softMaxA, u)),
    particleMain: {
      tint: lerpHex(a.particleMain.tint, b.particleMain.tint, u),
      alpha: lerp(a.particleMain.alpha, b.particleMain.alpha, u),
    },
    particleAlt: {
      tint: lerpHex(a.particleAlt.tint, b.particleAlt.tint, u),
      alpha: lerp(a.particleAlt.alpha, b.particleAlt.alpha, u),
    },
  }
}

/**
 * 默认：旧站 openingAtmosphere 式 GLSL 水墨 + 彩铅刷纹
 * B：切回旧版烟雾粒子场（完整保留）
 * 右下角按钮 / C：背景 ↔ 粒子颜色对换（渐变）
 * 另：每 3～5 秒自动渐变对换（女孩除外）
 * @param {import('pixi.js').Application} app
 * @param {{
 *   onColorSwap?: (swapped: boolean) => void,
 *   onColorBlend?: (t: number) => void,
 * }} [opts]
 */
export function createBackground(app, opts = {}) {
  const onColorSwap = opts.onColorSwap
  const onColorBlend = opts.onColorBlend
  const root = new Container()
  root.eventMode = 'none'
  app.stage.addChildAt(root, 0)

  /** 0 = mood，1 = swapped */
  let blend = 0
  let blendTarget = 0
  let colorsSwapped = false
  let settled = true
  /** 万花筒阶段关掉，避免和滚轮配色抢 body/renderer 背景 */
  let autoSwapEnabled = true
  /** 距下次自动对换的秒数（仅在 settled 时倒数） */
  let autoSwapIn = AUTO_SWAP_MIN + Math.random() * (AUTO_SWAP_MAX - AUTO_SWAP_MIN)
  /** 本次渐变时长（每次对换重抽 1.5～3s） */
  let blendDuration =
    BLEND_DURATION_MIN +
    Math.random() * (BLEND_DURATION_MAX - BLEND_DURATION_MIN)
  /** @type {'ink' | 'smoke'} */
  let mode = 'ink'

  function rollAutoSwapDelay() {
    autoSwapIn =
      AUTO_SWAP_MIN + Math.random() * (AUTO_SWAP_MAX - AUTO_SWAP_MIN)
  }

  function rollBlendDuration() {
    blendDuration =
      BLEND_DURATION_MIN +
      Math.random() * (BLEND_DURATION_MAX - BLEND_DURATION_MIN)
  }

  // —— 烟雾模式底纹（仅 smoke 可见）——
  const washMoodTex = createWashTexture(
    160,
    paletteMood.washDark,
    paletteMood.washLight,
  )
  const washSwapTex = createWashTexture(
    160,
    paletteSwapped.washDark,
    paletteSwapped.washLight,
  )
  const washMood = new TilingSprite({
    texture: washMoodTex,
    width: app.screen.width,
    height: app.screen.height,
  })
  const washSwap = new TilingSprite({
    texture: washSwapTex,
    width: app.screen.width,
    height: app.screen.height,
  })
  washMood.tileScale.set(1)
  washSwap.tileScale.set(1)
  washMood.eventMode = 'none'
  washSwap.eventMode = 'none'
  washSwap.alpha = 0

  const paperMoodTex = createPaperTexture(paletteMood.grain, 256)
  const paperSwapTex = createPaperTexture(paletteSwapped.grain, 256)
  const paperMood = new TilingSprite({
    texture: paperMoodTex,
    width: app.screen.width,
    height: app.screen.height,
  })
  const paperSwap = new TilingSprite({
    texture: paperSwapTex,
    width: app.screen.width,
    height: app.screen.height,
  })
  paperMood.tileScale.set(1)
  paperSwap.tileScale.set(1)
  paperMood.alpha = 0.003
  paperSwap.alpha = 0
  paperMood.eventMode = 'none'
  paperSwap.eventMode = 'none'

  root.addChild(washMood, washSwap, paperMood, paperSwap)

  // —— 水墨大气（默认）——
  const ink = createInkAtmosphere(app, root, {
    washDark: paletteMood.washDark,
    washLight: paletteMood.washLight,
  })

  // —— 旧版烟雾粒子（B 切换）——
  smokeFieldTuning.fieldStyle = 'smoke'
  const field = createSmokeParticleField(app, root)
  field.setFieldStyle('smoke')
  field.setColors(paletteMood)

  app.renderer.background.color = paletteMood.bg

  const swapBtn = document.createElement('button')
  swapBtn.type = 'button'
  swapBtn.className = 'color-swap-btn'
  swapBtn.title = '对换背景与粒子颜色（C）· 水墨/烟雾（B）'
  swapBtn.innerHTML =
    '<span class="color-swap-btn__swatch" aria-hidden="true"><span></span><span></span></span><span class="color-swap-btn__label">对换颜色</span>'
  document.body.appendChild(swapBtn)

  /**
   * @param {'ink' | 'smoke'} next
   */
  function applyMode(next) {
    mode = next === 'smoke' ? 'smoke' : 'ink'
    const smokeOn = mode === 'smoke'
    ink.setActive(!smokeOn)
    field.setActive(smokeOn)
    washMood.visible = smokeOn
    washSwap.visible = smokeOn
    paperMood.visible = smokeOn
    paperSwap.visible = smokeOn
    if (smokeOn) applyBlend(blend)
  }

  /**
   * @param {ReturnType<typeof mixPalette>} palette
   * @param {boolean} swappedFlag
   */
  function syncSwapUi(palette, swappedFlag) {
    swapBtn.classList.toggle('is-swapped', swappedFlag)
    swapBtn.style.setProperty('--swap-bg', hexToCss(palette.bg))
    swapBtn.style.setProperty(
      '--swap-fg',
      hexToCss(palette.particleMain.tint),
    )
    document.body.style.background = hexToCss(palette.bg)
  }

  /**
   * @param {number} t
   */
  function applyBlend(t) {
    const u = t * t * (3 - 2 * t)
    washMood.alpha = 1 - u
    washSwap.alpha = u
    paperMood.alpha = 0.003 * (1 - u)
    paperSwap.alpha = 0.003 * u

    const mixed = mixPalette(paletteMood, paletteSwapped, t)
    field.setColors(mixed)
    ink.setSwapBlend(u)
    // 万花筒接管后不再改 renderer/body，避免浅蓝↔白来回抢色
    if (autoSwapEnabled) {
      app.renderer.background.color = mixed.bg
      syncSwapUi(mixed, t >= 0.5)
    }
    onColorBlend?.(t)
  }

  function toggleColorSwap() {
    rollBlendDuration()
    blendTarget = blendTarget < 0.5 ? 1 : 0
    colorsSwapped = blendTarget >= 0.5
    settled = false
    onColorSwap?.(colorsSwapped)
    return colorsSwapped
  }

  /** 瞬间切到对换/原配色（眨眼睁开瞬间用） */
  function snapColorSwap(swapped) {
    const on = !!swapped
    blend = on ? 1 : 0
    blendTarget = blend
    colorsSwapped = on
    settled = true
    applyBlend(blend)
    onColorSwap?.(on)
    return on
  }

  function toggleFieldStyle() {
    applyMode(mode === 'ink' ? 'smoke' : 'ink')
    return mode
  }

  /**
   * @param {KeyboardEvent} event
   */
  function onKeyDown(event) {
    if (event.repeat) return
    if (event.key === 'b' || event.key === 'B') {
      toggleFieldStyle()
      return
    }
    if (!autoSwapEnabled) return
    if (event.key !== 'c' && event.key !== 'C') return
    toggleColorSwap()
  }

  function onSwapClick(event) {
    event.preventDefault()
    if (!autoSwapEnabled) return
    toggleColorSwap()
  }

  function resize() {
    const w = app.screen.width
    const h = app.screen.height
    for (const s of [washMood, washSwap, paperMood, paperSwap]) {
      s.width = w
      s.height = h
    }
  }

  let time = 0
  function onTick() {
    const dt = Math.min(app.ticker.deltaMS / 1000, 0.05)
    time += dt
    if (mode === 'smoke') {
      const tx = time * 1.8
      const ty = time * 1.1
      washMood.tilePosition.x = tx
      washMood.tilePosition.y = ty
      washSwap.tilePosition.x = tx
      washSwap.tilePosition.y = ty
    }

    if (Math.abs(blend - blendTarget) > 1e-4) {
      const step = dt / Math.max(0.05, blendDuration)
      if (blend < blendTarget) blend = Math.min(blendTarget, blend + step)
      else blend = Math.max(blendTarget, blend - step)
      applyBlend(blend)
      if (Math.abs(blend - blendTarget) <= 1e-4) {
        blend = blendTarget
        applyBlend(blend)
        settled = true
        rollAutoSwapDelay()
      }
    } else if (settled && autoSwapEnabled) {
      autoSwapIn -= dt
      if (autoSwapIn <= 0) {
        toggleColorSwap()
      }
    }
  }

  applyMode('ink')
  resize()
  syncSwapUi(paletteMood, false)
  applyBlend(0)
  app.renderer.on('resize', resize)
  app.ticker.add(onTick)
  window.addEventListener('keydown', onKeyDown)
  swapBtn.addEventListener('click', onSwapClick)

  return {
    root,
    toggleColorSwap,
    snapColorSwap,
    toggleFieldStyle,
    /**
     * @param {boolean} on
     */
    setAutoSwapEnabled(on) {
      autoSwapEnabled = !!on
      if (!autoSwapEnabled) {
        // 立刻停在当前色，取消进行中的对换动画
        blendTarget = blend
        settled = true
        autoSwapIn = 1e9
        swapBtn.classList.add('is-hidden')
      } else {
        rollAutoSwapDelay()
        swapBtn.classList.remove('is-hidden')
      }
    },
    getFieldStyle() {
      return mode
    },
    /**
     * @param {{
     *   x: number, y: number, rotation: number,
     *   vx: number, vy: number,
     *   halfW: number, topH: number, bottomH: number,
     * } | null} body
     */
    setKiteBody(body) {
      ink.setKiteBody(body)
      field.setKiteBody(body)
    },
    getKiteHits() {
      return mode === 'ink' ? ink.getKiteHits() : field.getKiteHits()
    },
    destroy() {
      ink.setKiteBody(null)
      field.setKiteBody(null)
      window.removeEventListener('keydown', onKeyDown)
      swapBtn.removeEventListener('click', onSwapClick)
      swapBtn.remove()
      app.ticker.remove(onTick)
      app.renderer.off('resize', resize)
      ink.destroy()
      field.destroy()
      washMoodTex.destroy(true)
      washSwapTex.destroy(true)
      paperMoodTex.destroy(true)
      paperSwapTex.destroy(true)
      root.destroy({ children: true })
    },
  }
}
