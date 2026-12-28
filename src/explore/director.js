import gsap from 'gsap'
import { Container, Graphics, TilingSprite } from 'pixi.js'
import { createInkAtmosphere } from '../inkAtmosphere.js'
import { paletteMood } from '../bgPalette.js'
import { createBrushedCrayonWash } from '../paperTexture.js'
import { createEye } from './eye.js'
import { createFrontKite } from './frontKite.js'
import {
  addLegacyFlyInTweens,
  appendKiteApproach,
} from './flyApproach.js'
import { createKaleidoscope } from './kaleidoscope.js'
import {
  explorePaletteA,
  explorePaletteB,
  mixExplorePalette,
  SCROLL_PALETTES,
  scrollPaletteBlueWhite,
} from './palettes.js'
import { kaleidoProgressFromGrowth } from './kaleidoScrollCycle.js'
import {
  clearExploreResume,
  peekExploreResume,
  saveExploreResume,
  takeExploreResume,
} from './resumeState.js'
import { takeOpeningHandoff } from './kiteHandoff.js'

/** true = 旧版直线飞入；false = 弧形靠近（与开场过渡同款） */
const USE_LEGACY_FLY_IN = false

/**
 * 第 1 层演出导演：
 * flyIn → eyeOpen → blink(+换色) → awaitScroll → expand → kaleidoscope
 * 滚动：每组约 5 圈换色 + 2 圈保持；入口在保持第 1 圈后出现、第 2 圈后消失
 *
 * @param {import('pixi.js').Application} app
 * @param {{
 *   onBack?: () => void,
 *   onEnterLayer2?: () => void,
 *   onEnterWorkEgg?: () => void,
 *   onEnterWorkVoice?: () => void,
 * }} [hooks]
 */
export async function createExploreDirector(app, hooks = {}) {
  const stage = new Container()
  app.stage.addChild(stage)

  let palette = { ...explorePaletteA }
  app.renderer.background.color = palette.bg
  document.body.style.background = hexToCss(palette.bg)

  // 延续第 0 层水墨氛围（流动保留，眨眼时只改纸色）
  const ink = createInkAtmosphere(app, stage, {
    washDark: paletteMood.washDark,
    washLight: paletteMood.washLight,
  })
  applyInkColors(palette)

  const kite = createFrontKite()
  stage.addChild(kite.root)

  const kiteBody = {
    x: 0,
    y: 0,
    rotation: 0,
    vx: 0,
    vy: 0,
    halfW: kite.halfW,
    topH: kite.topH,
    bottomH: kite.bottomH,
  }
  ink.setKiteBody(kiteBody)

  // 中间菱形与风筝同比例（半宽 / 上尖 / 下尖）
  const eye = await createEye(
    { halfW: kite.halfW, topH: kite.topH, bottomH: kite.bottomH },
    { scale: 0.42 },
  )
  const eyeLocal = kite.getEyeLocal()
  eye.root.position.set(eyeLocal.x, eyeLocal.y)
  eye.root.scale.set(0)
  eye.root.alpha = 0
  kite.root.addChild(eye.root)

  /** 正面风筝帆面始终白色，不跟眨眼/滚轮段染色 */
  const KITE_WHITE = {
    kite: 0xffffff,
    kiteShade: 0xf8fafc,
    kiteEdge: 0xe2eaf2,
  }
  kite.setColors(KITE_WHITE)
  eye.setColors(palette)

  const kaleido = createKaleidoscope(app)
  kaleido.setColors(palette)

  /** @type {Graphics[]} */
  const swarm = []
  const swarmLayer = new Container()
  stage.addChild(swarmLayer)

  // 外飞碎块上也叠一层彩铅 multiply（与第 0 层刷纹同系）
  let swarmCrayonTex = createBrushedCrayonWash(
    { r: 160, g: 170, b: 185 },
    { r: 245, g: 248, b: 252 },
    256,
  )
  const swarmCrayon = new TilingSprite({
    texture: swarmCrayonTex,
    width: app.screen.width,
    height: app.screen.height,
  })
  swarmCrayon.eventMode = 'none'
  swarmCrayon.blendMode = 'multiply'
  swarmCrayon.alpha = 0
  swarmCrayon.tileScale.set(1.05)
  stage.addChild(swarmCrayon)

  let lastSwarmCrayonKey = ''
  function refreshSwarmCrayon(p) {
    const key = `${p.kite >> 4}_${p.kiteShade >> 4}`
    if (key === lastSwarmCrayonKey) return
    lastSwarmCrayonKey = key
    const dark = {
      r: Math.max(0, ((p.kiteShade >> 16) & 255) - 45),
      g: Math.max(0, ((p.kiteShade >> 8) & 255) - 40),
      b: Math.max(0, (p.kiteShade & 255) - 35),
    }
    const light = {
      r: (p.kite >> 16) & 255,
      g: (p.kite >> 8) & 255,
      b: p.kite & 255,
    }
    swarmCrayonTex.destroy(true)
    swarmCrayonTex = createBrushedCrayonWash(dark, light, 256)
    swarmCrayon.texture = swarmCrayonTex
  }

  const startX = app.screen.width * 0.78
  const startY = app.screen.height * 0.12
  kite.root.position.set(startX, startY)
  kite.root.scale.set(0.28)
  kite.root.rotation = Math.PI * 0.62
  kite.root.alpha = 0

  /** @type {'flyIn' | 'eyeOpen' | 'blink' | 'awaitScroll' | 'expand' | 'kaleido'} */
  let phase = 'flyIn'
  /** 累计滚轮位移（约等于 Σ|deltaY|），按「圈」计量 */
  let scrollUnits = 0
  let destroyed = false
  let breathTween = /** @type {gsap.core.Tween | null} */ (null)
  let washTween = /** @type {gsap.core.Tween | null} */ (null)
  /** @type {null | 'cat' | 'egg' | 'voice' | 'about'} */
  let activeWork = null

  /**
   * 约 1 圈滚轮 ≈ WHEEL_TURN；
   * 每段：4 圈慢换色（末圈满）+ 2 圈保持
   * 眨眼后已在蓝白；第一段就蓝白→猫岛，之后猫岛→煎蛋→声语→关于→循环猫岛
   */
  // 约 8～10 格滚轮 ≈ 一圈（触控板更碎，体感仍够）
  const WHEEL_TURN = 1100
  const TURNS_TRAVEL = 4
  const TURNS_HOLD = 2
  const TRAVEL = WHEEL_TURN * TURNS_TRAVEL
  const HOLD = WHEEL_TURN * TURNS_HOLD
  const CYCLE = TRAVEL + HOLD
  /** 目标色组循环：1 猫岛 / 2 煎蛋 / 3 声语 / 4 关于（0 蓝白只作起点） */
  const LOOP_LEN = 4
  /** 滞留段万花筒额外推进（相对一整段 growth），越小越「几乎不动」 */
  const HOLD_GROWTH = 0.055
  const WORK_ENTRY = /** @type {const} */ ({
    1: 'cat',
    2: 'egg',
    3: 'voice',
    4: 'about',
  })

  /**
   * @param {number} units
   * @returns {{
   *   seg: number,
   *   paletteIndex: number,
   *   local: number,
   *   inHold: boolean,
   *   travelT: number,
   *   holdT: number,
   *   showEntry: boolean,
   *   cycleIndex: number,
   * }}
   */
  function parseScroll(units) {
    const u = Math.max(0, units)
    const cycleIndex = Math.floor(u / CYCLE)
    const local = u - cycleIndex * CYCLE
    const seg = cycleIndex % LOOP_LEN
    // SCROLL_PALETTES: 0蓝白 1猫岛 2煎蛋 3声语 4关于 → 目标为 1..4
    const paletteIndex = seg + 1
    const inHold = local >= TRAVEL
    const travelT = Math.min(1, local / TRAVEL)
    const holdT = inHold ? Math.min(1, (local - TRAVEL) / HOLD) : 0
    // 两圈保持段全程显示入口
    const showEntry = inHold
    return {
      seg,
      paletteIndex,
      local,
      inHold,
      travelT,
      holdT,
      showEntry,
      cycleIndex,
    }
  }

  /** @param {number} paletteIndex */
  function paletteAt(paletteIndex) {
    return SCROLL_PALETTES[
      Math.max(0, Math.min(SCROLL_PALETTES.length - 1, paletteIndex))
    ]
  }

  /** @param {number} paletteIndex @param {number} cycleIndex */
  function prevPaletteAt(paletteIndex, cycleIndex) {
    if (paletteIndex === 1) {
      // 首次：蓝白 → 猫岛；循环：关于 → 猫岛
      return cycleIndex === 0 ? scrollPaletteBlueWhite : paletteAt(4)
    }
    return paletteAt(paletteIndex - 1)
  }

  const hint = document.createElement('p')
  hint.className = 'explore-hint'
  hint.textContent = '滚动滚轮继续'
  hint.hidden = true
  document.body.appendChild(hint)

  const workTitle = document.createElement('button')
  workTitle.type = 'button'
  workTitle.className = 'explore-work-title'
  workTitle.hidden = true
  workTitle.addEventListener('click', () => {
    // 进入作品前记下当前位置，返回时落到同一段万花筒
    saveExploreResume({ scrollUnits })
    if (activeWork === 'cat') hooks.onEnterLayer2?.()
    else if (activeWork === 'egg') hooks.onEnterWorkEgg?.()
    else if (activeWork === 'voice') hooks.onEnterWorkVoice?.()
    // about：先占位 / 开场 about 页
  })
  document.body.appendChild(workTitle)

  const workCue = document.createElement('p')
  workCue.className = 'explore-work-cue'
  workCue.textContent = '点击进入 · 或继续滚动'
  workCue.hidden = true
  document.body.appendChild(workCue)

  const backBtn = document.createElement('button')
  backBtn.type = 'button'
  backBtn.className = 'explore-back'
  backBtn.textContent = '返回开场'
  backBtn.addEventListener('click', () => {
    clearExploreResume()
    hooks.onBack?.()
  })
  document.body.appendChild(backBtn)
  syncBackContrast(palette.bg)

  const center = () => ({
    x: app.screen.width * 0.5,
    y: app.screen.height * 0.46,
  })

  // 作品页返回 / 开场小鸟汇聚：先暂停时间轴
  const resumePending = peekExploreResume()
  const openingHandoff = takeOpeningHandoff()
  const tl = gsap.timeline({
    paused: Boolean(resumePending || openingHandoff),
  })

  // —— 1. 飞入 ——
  // 旧版（直线+简单旋转）保留在 addLegacyFlyInTweens；默认用弧形靠近
  if (USE_LEGACY_FLY_IN) {
    addLegacyFlyInTweens(tl, kite.root, center)
  } else {
    appendKiteApproach(tl, 0, kite, {
      getCenter: center,
      screen: { width: app.screen.width, height: app.screen.height },
      endScale: 2.4,
      onUpdate: () => {
        kiteBody.x = kite.root.x
        kiteBody.y = kite.root.y
        kiteBody.rotation = kite.root.rotation
      },
    })
  }

  // —— 2. 菱形出现 ——
  tl.addLabel('eyeOpen')
  tl.add(() => {
    phase = 'eyeOpen'
  })
  tl.to(eye.root, { alpha: 1, duration: 0.45, ease: 'power1.out' })
  tl.to(
    eye.root.scale,
    { x: 1, y: 1, duration: 0.85, ease: 'power2.out' },
    '<',
  )
  tl.to({}, { duration: 0.9 })

  // —— 3. 眨眼：放大 → 缩小 → 放大（缩小时换色）——
  tl.add(() => {
    phase = 'blink'
  })
  // 放大
  tl.to(eye.root.scale, {
    x: 1.28,
    y: 1.28,
    duration: 0.38,
    ease: 'power2.out',
  })
  // 缩小（闭）
  tl.to(eye.root.scale, {
    x: 0.22,
    y: 0.22,
    duration: 0.32,
    ease: 'power2.in',
  })
  // 换色落在最「闭」处
  tl.add(() => {
    tweenWashTo(explorePaletteB, 0.35)
    applyActors(explorePaletteB)
  })
  // 再放大（睁）
  tl.to(eye.root.scale, {
    x: 1.12,
    y: 1.12,
    duration: 0.48,
    ease: 'power2.out',
  })
  tl.to(eye.root.scale, {
    x: 1,
    y: 1,
    duration: 0.35,
    ease: 'sine.inOut',
  })
  tl.to({}, { duration: 0.55 })
  tl.add(() => {
    phase = 'awaitScroll'
    startBreath()
    hint.hidden = false
    hint.classList.add('is-visible')
  })

  /**
   * @param {typeof explorePaletteA} next
   */
  function applyActors(next) {
    palette = { ...next }
    kite.setColors(KITE_WHITE)
    eye.setColors(palette)
    kaleido.setColors(palette)
    applyInkColors(palette)
    syncBackContrast(palette.bg)
  }

  /**
   * @param {typeof explorePaletteA} p
   */
  function applyInkColors(p) {
    ink.setAtmosphereColors({
      paper: p.bg,
      inkMain: p.inkMain ?? 0xffffff,
      inkMid: p.inkMid ?? p.kiteShade,
      inkDeep: p.inkDeep ?? p.iris,
    })
  }

  /**
   * 背景洗色过渡（第二次眨眼 / 滚轮）——水墨流动保留，只改纸色
   * @param {typeof explorePaletteA} next
   * @param {number} duration
   */
  function tweenWashTo(next, duration) {
    washTween?.kill()
    const from = { ...palette }
    const state = { t: 0 }
    washTween = gsap.to(state, {
      t: 1,
      duration,
      ease: 'power1.out',
      onUpdate: () => {
        const mixed = mixExplorePalette(from, next, state.t)
        app.renderer.background.color = mixed.bg
        document.body.style.background = hexToCss(mixed.bg)
        applyInkColors(mixed)
      },
      onComplete: () => {
        palette = { ...next }
        app.renderer.background.color = next.bg
        document.body.style.background = hexToCss(next.bg)
        applyInkColors(next)
      },
    })
  }

  /**
   * 配色：前几圈慢变，末圈才满；新生图案跟混合色走
   * @param {number} units
   */
  function setScrollPalette(units) {
    const { paletteIndex, inHold, travelT, cycleIndex } = parseScroll(units)
    const from = prevPaletteAt(paletteIndex, cycleIndex)
    const to = paletteAt(paletteIndex)
    const lastStart = (TURNS_TRAVEL - 1) / TURNS_TRAVEL
    let rawT
    if (inHold) rawT = 1
    else if (travelT <= lastStart) {
      rawT = 0.42 * Math.pow(travelT / lastStart, 1.2)
    } else {
      const u = (travelT - lastStart) / (1 - lastStart)
      rawT = 0.42 + 0.58 * u
    }
    const mixed = mixExplorePalette(from, to, rawT)
    palette = mixed
    kite.setColors(KITE_WHITE)
    eye.setColors(mixed)
    kaleido.setColors(inHold ? to : mixed)
    app.renderer.background.color = mixed.bg
    document.body.style.background = hexToCss(mixed.bg)
    applyInkColors(mixed)
    refreshSwarmCrayon(mixed)
    syncBackContrast(mixed.bg)
    syncWorkContrast(mixed.bg)
  }

  /** @param {number} units */
  function updateWorkFromScroll(units) {
    const { paletteIndex, showEntry } = parseScroll(units)
    if (!showEntry) {
      setActiveWork(null)
      return
    }
    setActiveWork(WORK_ENTRY[/** @type {1|2|3|4} */ (paletteIndex)] ?? null)
  }

  /**
   * @param {number} bgHex
   */
  function syncWorkContrast(bgHex) {
    const r = (bgHex >> 16) & 255
    const g = (bgHex >> 8) & 255
    const b = bgHex & 255
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
    const light = lum > 0.55
    workTitle.classList.toggle('is-on-light', light)
    workCue.classList.toggle('is-on-light', light)
  }

  /** @param {null | 'cat' | 'egg' | 'voice' | 'about'} next */
  function setActiveWork(next) {
    if (activeWork === next) return
    activeWork = next
    if (!next) {
      workTitle.classList.remove('is-visible')
      workCue.classList.remove('is-visible')
      workTitle.hidden = true
      workCue.hidden = true
      return
    }
    const titles = {
      cat: '猫岛',
      egg: '保护煎蛋',
      voice: '声音交互游戏',
      about: '关于',
    }
    workTitle.textContent = titles[next]
    workCue.textContent =
      next === 'about'
        ? '点击进入 · 或再滚继续'
        : '点击进入 · 或再滚继续'
    workTitle.hidden = false
    workCue.hidden = false
    workTitle.classList.remove('is-visible')
    workCue.classList.remove('is-visible')
    requestAnimationFrame(() => {
      workTitle.classList.add('is-visible')
      workCue.classList.add('is-visible')
    })
  }

  /**
   * @param {number} bgHex
   */
  function syncBackContrast(bgHex) {
    const r = (bgHex >> 16) & 255
    const g = (bgHex >> 8) & 255
    const b = bgHex & 255
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
    const light = lum > 0.55
    backBtn.classList.toggle('is-on-light', light)
    hint.classList.toggle('is-on-light', light)
    workTitle.classList.toggle('is-on-light', light)
  }

  function startBreath() {
    stopBreath()
    breathTween = gsap.to(kite.root.scale, {
      x: 2.48,
      y: 2.48,
      duration: 1.8,
      yoyo: true,
      repeat: -1,
      ease: 'sine.inOut',
    })
  }

  function stopBreath() {
    breathTween?.kill()
    breathTween = null
  }

  /** 外飞碎块：中心出生 → 外扩变大 → 出画淡出 */
  const SWARM_FOLD = 12
  const SWARM_RING_CAP = 14
  /** @param {number} growth 约 0→2+，跨作品持续增长 */
  function spawnSwarm(growth) {
    const ringsFloat = Math.min(SWARM_RING_CAP, 1.2 + growth * 5.5)
    const ringCount = Math.max(1, Math.ceil(ringsFloat))
    const need = ringCount * SWARM_FOLD
    const c = center()
    const reach = Math.min(app.screen.width, app.screen.height)
    const screenR = reach * 0.5

    while (swarm.length < need) {
      const idx = swarm.length
      const ring = Math.floor(idx / SWARM_FOLD)
      const spoke = idx % SWARM_FOLD
      const g = new Graphics()
      swarmLayer.addChild(g)
      swarm.push(g)
      g._swarm = {
        ring,
        spoke,
        kind: ring % 4,
        face0: (spoke / SWARM_FOLD) * Math.PI * 2,
        scale: 0.45 + ring * 0.05,
        lag: 0.18 + ring * 0.1,
      }
    }

    for (const g of swarm) {
      const s = g._swarm
      const age = growth - s.lag
      if (age < 0.02) {
        g.visible = false
        continue
      }
      const born = Math.max(0, Math.min(1, age / 0.45))
      // 持续外推，可过屏缘
      const r = 18 + age * reach * 0.32
      const ang = (s.spoke / SWARM_FOLD) * Math.PI * 2
      const x = c.x + Math.cos(ang) * r
      const y = c.y + Math.sin(ang) * r
      // 越靠外越大
      const outward = 1 + Math.min(2.4, r / Math.max(80, screenR))
      const sc = s.scale * (0.55 + born * 0.5) * outward * 1.15
      const exitFade =
        r < screenR * 0.9
          ? 1
          : Math.max(0, 1 - (r - screenR * 0.9) / (screenR * 0.7))
      if (exitFade < 0.03) {
        g.visible = false
        continue
      }
      g.visible = true
      drawMiniShape(g, palette, sc, s.kind)
      g.position.set(x, y)
      g.rotation = ang + Math.PI * 0.5
      g.scale.x = s.spoke % 2 === 0 ? 1 : -1
      g.alpha = born * exitFade
    }
  }

  /**
   * @param {Graphics} g
   * @param {typeof palette} c
   * @param {number} scale
   * @param {number} kind 0菱 1三角 2梯形 3星
   */
  function drawMiniShape(g, c, scale, kind) {
    const halfW = 14 * scale
    const topH = 22 * scale
    const bottomH = 40 * scale
    g.clear()
    if (kind === 1) {
      g.moveTo(0, bottomH)
      g.lineTo(halfW, -topH * 0.4)
      g.lineTo(-halfW, -topH * 0.4)
      g.closePath()
      g.fill({ color: c.kite })
      g.stroke({ width: 1, color: c.kiteEdge, alpha: 0.5 })
      return
    }
    if (kind === 2) {
      g.moveTo(-halfW * 0.4, -topH)
      g.lineTo(halfW * 0.4, -topH)
      g.lineTo(halfW, bottomH)
      g.lineTo(-halfW, bottomH)
      g.closePath()
      g.fill({ color: c.kiteShade })
      g.stroke({ width: 1, color: c.kiteEdge, alpha: 0.5 })
      return
    }
    if (kind === 3) {
      const s = halfW * 0.9
      g.moveTo(0, -s)
      g.lineTo(s * 0.35, 0)
      g.lineTo(0, s * 1.2)
      g.lineTo(-s * 0.35, 0)
      g.closePath()
      g.fill({ color: c.kite })
      g.moveTo(s * 0.15, -s * 0.25)
      g.lineTo(s * 1.1, 0)
      g.lineTo(s * 0.15, s * 0.25)
      g.closePath()
      g.fill({ color: c.kiteEdge, alpha: 0.7 })
      g.moveTo(-s * 0.15, -s * 0.25)
      g.lineTo(-s * 1.1, 0)
      g.lineTo(-s * 0.15, s * 0.25)
      g.closePath()
      g.fill({ color: c.kiteShade, alpha: 0.75 })
      return
    }
    g.moveTo(0, -topH)
    g.lineTo(halfW, 0)
    g.lineTo(0, bottomH)
    g.lineTo(-halfW, 0)
    g.closePath()
    g.fill({ color: c.kite })
    g.moveTo(0, -topH)
    g.lineTo(halfW, 0)
    g.lineTo(0, 0)
    g.closePath()
    g.fill({ color: c.kiteShade, alpha: 0.65 })
    g.stroke({ width: 1, color: c.kiteEdge, alpha: 0.55 })
  }

  /** 按当前 scrollUnits 刷新万花筒 / 配色 / 作品节点 */
  function applyScrollVisuals() {
    setScrollPalette(scrollUnits)
    const { inHold, travelT, holdT, cycleIndex } = parseScroll(scrollUnits)
    // 用累计圈序做 growth，循环后仍持续变密
    const growthBase = cycleIndex + (inHold ? 1 + holdT * HOLD_GROWTH : travelT)
    const growth = Math.max(0.05, growthBase)
    const maxP = kaleido.getMaxProgress?.() ?? 2.45
    // 不封顶：否则第三作品/关于段 progress 不再涨，万花筒会冻住
    const kaleidoP = kaleidoProgressFromGrowth(growth, maxP)
    spawnSwarm(growth)
    kaleido.setProgress(kaleidoP)
    // 探索层轻铺纹理即可，避免整层发灰半透明
    swarmCrayon.alpha = Math.min(0.26, 0.08 + Math.min(growth, 3) * 0.1)
    swarmCrayon.width = app.screen.width
    swarmCrayon.height = app.screen.height
    if (scrollUnits > TRAVEL * 0.08) phase = 'kaleido'
    updateWorkFromScroll(scrollUnits)
  }

  /**
   * 跳过开场，直接落到保存的万花筒进度（从作品页返回）
   * @param {number} units
   */
  function resumeAtScroll(units) {
    tl.kill()
    stopBreath()
    washTween?.kill()
    hint.classList.remove('is-visible')
    hint.hidden = true
    eye.root.alpha = 0
    kite.root.alpha = 0
    kite.root.scale.set(0.15)
    scrollUnits = Math.max(0, units)
    phase = 'kaleido'
    applyActors(scrollPaletteBlueWhite)
    applyScrollVisuals()
    // 立刻铺满，避免从 0 再 lerp
    for (let i = 0; i < 40; i++) kaleido.tick(1)
  }

  /** @param {WheelEvent} e */
  function onWheel(e) {
    if (destroyed) return
    if (phase !== 'awaitScroll' && phase !== 'expand' && phase !== 'kaleido') {
      return
    }
    e.preventDefault()

    // 直接按 deltaY 累计：约 1000 ≈ 一圈；可循环无上限
    scrollUnits = Math.max(0, scrollUnits + e.deltaY)

    if (phase === 'awaitScroll' && scrollUnits > 40) {
      phase = 'expand'
      stopBreath()
      hint.classList.remove('is-visible')
      hint.hidden = true
      gsap.to(eye.root, { alpha: 0, duration: 0.35, ease: 'power1.in' })
      gsap.to(kite.root.scale, {
        x: 0.15,
        y: 0.15,
        duration: 1.35,
        ease: 'power2.in',
      })
      gsap.to(kite.root, {
        alpha: 0,
        duration: 1.1,
        ease: 'power1.in',
        delay: 0.15,
      })
      gsap.to(kite.root, {
        rotation: 0.4,
        duration: 1.2,
        ease: 'power1.in',
      })
    }

    applyScrollVisuals()
  }

  // 从作品页返回：跳过飞入眨眼，落到离开时的进度
  const pendingResume = takeExploreResume()
  if (pendingResume) {
    resumeAtScroll(pendingResume.scrollUnits)
  } else if (openingHandoff?.assembled && openingHandoff.mode === 'birdEyeKaleido') {
    // 开场大风筝同画布融进：直接落在万花筒滚动态，跳过飞入/睁眼
    const c = center()
    kite.root.position.set(c.x, c.y)
    kite.root.scale.set(2.4)
    kite.root.rotation = 0
    kite.root.alpha = 0
    kite.setViewPose?.({ yaw: 0, bank: 0 })
    kite.setString?.(false)
    eye.root.alpha = 0
    eye.root.scale.set(0)
    applyActors(scrollPaletteBlueWhite)
    app.renderer.background.color = scrollPaletteBlueWhite.bg
    document.body.style.background = hexToCss(scrollPaletteBlueWhite.bg)
    syncBackContrast(scrollPaletteBlueWhite.bg)
    // 直接 kaleido，避免 awaitScroll 提示条造成「切页」感
    phase = 'kaleido'
    // 从蓝白起点开始滚，换色一眼能看出
    scrollUnits = 0
    applyScrollVisuals()
    kaleido.setAlphaCap(1)
    for (let i = 0; i < 48; i++) kaleido.tick(1)
    hint.textContent = '滚动滚轮 · 换色与作品入口'
    hint.hidden = false
    window.setTimeout(() => {
      if (!destroyed) hint.classList.add('is-visible')
    }, 700)
  } else if (openingHandoff?.assembled) {
    // 开场路径飞入已结束：用交接坐标接上，避免位置突变
    const c = center()
    const hx = openingHandoff.x ?? c.x
    const hy = openingHandoff.y ?? c.y
    const hs = openingHandoff.scale ?? 2.4
    kite.root.position.set(hx, hy)
    kite.root.scale.set(hs)
    kite.root.rotation = 0
    kite.root.alpha = 1
    kite.setViewPose?.({ yaw: 0, bank: 0 })
    kite.setString?.(false)
    if (Math.hypot(hx - c.x, hy - c.y) > 2 || Math.abs(hs - 2.4) > 0.02) {
      gsap.to(kite.root, { x: c.x, y: c.y, duration: 0.35, ease: 'sine.out' })
      gsap.to(kite.root.scale, { x: 2.4, y: 2.4, duration: 0.35, ease: 'sine.out' })
    }
    tl.play('eyeOpen')
  } else {
    tl.play()
  }

  let prevKX = kite.root.x
  let prevKY = kite.root.y

  const onTick = () => {
    if (destroyed) return
    const dt = Math.min(app.ticker.deltaMS / 1000, 0.05)
    kiteBody.x = kite.root.x
    kiteBody.y = kite.root.y
    kiteBody.rotation = kite.root.rotation
    kiteBody.vx = (kite.root.x - prevKX) / Math.max(dt, 1e-4)
    kiteBody.vy = (kite.root.y - prevKY) / Math.max(dt, 1e-4)
    prevKX = kite.root.x
    prevKY = kite.root.y
    kaleido.tick(dt)
  }

  const onResize = () => {
    kaleido.resize()
    if (phase !== 'flyIn' && phase !== 'expand' && phase !== 'kaleido') {
      const c = center()
      kite.root.position.set(c.x, c.y)
    }
  }

  window.addEventListener('wheel', onWheel, { passive: false })
  window.addEventListener('resize', onResize)
  app.ticker.add(onTick)

  /** @param {KeyboardEvent} e */
  const onKey = (e) => {
    if (e.code === 'KeyN' && (phase === 'flyIn' || phase === 'eyeOpen' || phase === 'blink')) {
      tl.progress(1)
      applyActors(scrollPaletteBlueWhite)
      app.renderer.background.color = scrollPaletteBlueWhite.bg
      document.body.style.background = hexToCss(scrollPaletteBlueWhite.bg)
      syncBackContrast(scrollPaletteBlueWhite.bg)
    }
  }
  window.addEventListener('keydown', onKey)

  return {
    destroy() {
      destroyed = true
      tl.kill()
      stopBreath()
      washTween?.kill()
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('keydown', onKey)
      app.ticker.remove(onTick)
      hint.remove()
      workTitle.remove()
      workCue.remove()
      backBtn.remove()
      kaleido.destroy()
      eye.destroy()
      kite.destroy()
      ink.destroy()
      swarmCrayonTex.destroy(true)
      stage.destroy({ children: true })
    },
  }
}

/**
 * @param {number} hex
 */
function hexToCss(hex) {
  return `#${hex.toString(16).padStart(6, '0')}`
}
