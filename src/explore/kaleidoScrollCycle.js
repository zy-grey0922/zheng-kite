/**
 * 开场 / 探索共用的万花筒滚轮换色 + 作品入口节奏
 * 蓝白为起点；每段 4 圈慢慢换色（末圈才满）+ 2 圈保持；关于后循环回猫岛
 */

import {
  mixExplorePalette,
  SCROLL_PALETTES,
  scrollPaletteBlueWhite,
} from './palettes.js'
import { saveExploreResume } from './resumeState.js'

/** 更大 = 滚轮更慢（约 12～15 格一圈） */
export const WHEEL_TURN = 1100
/** 换色圈：原 5，减 1 → 4 */
export const TURNS_TRAVEL = 4
export const TURNS_HOLD = 2
export const TRAVEL = WHEEL_TURN * TURNS_TRAVEL
export const HOLD = WHEEL_TURN * TURNS_HOLD
export const CYCLE = TRAVEL + HOLD
export const LOOP_LEN = 4
export const HOLD_GROWTH = 0.055

/**
 * 前几圈慢慢靠拢新色，最后一圈才走到 1
 * @param {number} travelT 0..1
 */
export function colorTravelEase(travelT) {
  const t = Math.max(0, Math.min(1, travelT))
  if (t >= 1) return 1
  const lastStart = (TURNS_TRAVEL - 1) / TURNS_TRAVEL
  if (t <= lastStart) {
    // 前 N-1 圈：最多到约 0.42
    return 0.42 * Math.pow(t / lastStart, 1.2)
  }
  // 最后一圈：0.42 → 1
  const u = (t - lastStart) / (1 - lastStart)
  return 0.42 + 0.58 * u
}

export const WORK_ENTRY = /** @type {const} */ ({
  1: 'cat',
  2: 'egg',
  3: 'voice',
  4: 'about',
})

export const WORK_TITLES = /** @type {const} */ ({
  cat: '猫岛',
  egg: '保护煎蛋',
  voice: '声音交互游戏',
  about: '关于',
})

/**
 * @param {number} units
 */
export function parseScroll(units) {
  const u = Math.max(0, units)
  const cycleIndex = Math.floor(u / CYCLE)
  const local = u - cycleIndex * CYCLE
  const seg = cycleIndex % LOOP_LEN
  const paletteIndex = seg + 1
  const inHold = local >= TRAVEL
  const travelT = Math.min(1, local / TRAVEL)
  const holdT = inHold ? Math.min(1, (local - TRAVEL) / HOLD) : 0
  return {
    seg,
    paletteIndex,
    local,
    inHold,
    travelT,
    holdT,
    showEntry: inHold,
    cycleIndex,
  }
}

/** @param {number} paletteIndex */
export function paletteAt(paletteIndex) {
  return SCROLL_PALETTES[
    Math.max(0, Math.min(SCROLL_PALETTES.length - 1, paletteIndex))
  ]
}

/** @param {number} paletteIndex @param {number} cycleIndex */
export function prevPaletteAt(paletteIndex, cycleIndex) {
  if (paletteIndex === 1) {
    return cycleIndex === 0 ? scrollPaletteBlueWhite : paletteAt(4)
  }
  return paletteAt(paletteIndex - 1)
}

/**
 * @param {number} units
 */
export function paletteForScroll(units) {
  const parsed = parseScroll(units)
  const { paletteIndex, inHold, travelT, cycleIndex } = parsed
  const from = prevPaletteAt(paletteIndex, cycleIndex)
  const to = paletteAt(paletteIndex)
  const rawT = inHold ? 1 : colorTravelEase(travelT)
  const mixed = mixExplorePalette(from, to, rawT)
  return { mixed, to, from, colorT: rawT, ...parsed }
}

/**
 * @param {number} units
 */
export function growthForScroll(units) {
  const { inHold, travelT, holdT, cycleIndex } = parseScroll(units)
  return Math.max(
    0.05,
    cycleIndex + (inHold ? 1 + holdT * HOLD_GROWTH : travelT),
  )
}

/**
 * 滚轮进度：前段爬满图案解锁，之后仍持续增长（不再封顶卡死运动）
 * dens 侧会自行 clamp 到 maxP；这里必须一直涨，否则出画/新生会停
 * @param {number} growth
 * @param {number} maxP
 */
export function kaleidoProgressFromGrowth(growth, maxP) {
  const g = Math.max(0, growth)
  const unlockTarget = Math.max(1.8, maxP * 0.92)
  // 前几段渐近爬到解锁区
  const climb = 1 - Math.exp(-g * 0.9)
  const base = 0.1 + climb * unlockTarget
  // 过了约 1.2 段之后仍按圈追加，保证第三作品/关于段还能动
  const cruise = Math.max(0, g - 1.15) * 0.48
  return base + cruise
}

/** @param {number} hex */
export function hexToCss(hex) {
  return `#${hex.toString(16).padStart(6, '0')}`
}

/**
 * 在开场同画布上挂滚轮换色 + 入口 DOM
 * @param {{
 *   app: import('pixi.js').Application,
 *   kaleido: ReturnType<import('./kaleidoscope.js').createKaleidoscope>,
 *   host?: HTMLElement | null,
 *   onEnterWork?: (id: 'cat' | 'egg' | 'voice' | 'about', scrollUnits: number) => void,
 * }} opts
 */
export function attachKaleidoScrollCycle(opts) {
  const { app, kaleido, onEnterWork } = opts
  const host = opts.host ?? document.body

  let scrollUnits = 0
  let lastMotionUnits = 0
  let lastBg = -1
  let lastWashId = ''
  /** @type {null | 'cat' | 'egg' | 'voice' | 'about'} */
  let activeWork = null
  let stopped = false

  const hint = document.createElement('p')
  hint.className = 'explore-hint is-on-light'
  hint.textContent = '滚动滚轮 · 换色与作品入口'
  hint.hidden = false
  host.appendChild(hint)
  requestAnimationFrame(() => hint.classList.add('is-visible'))

  const workTitle = document.createElement('button')
  workTitle.type = 'button'
  workTitle.className = 'explore-work-title'
  workTitle.hidden = true
  workTitle.addEventListener('click', () => {
    if (!activeWork) return
    saveExploreResume({ scrollUnits })
    onEnterWork?.(activeWork, scrollUnits)
  })
  host.appendChild(workTitle)

  const workCue = document.createElement('p')
  workCue.className = 'explore-work-cue'
  workCue.hidden = true
  host.appendChild(workCue)

  /**
   * @param {number} bgHex
   */
  function syncContrast(bgHex) {
    const r = (bgHex >> 16) & 255
    const g = (bgHex >> 8) & 255
    const b = bgHex & 255
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
    const light = lum > 0.55
    hint.classList.toggle('is-on-light', light)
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
    workTitle.textContent = WORK_TITLES[next]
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

  function applyVisuals() {
    if (stopped || !kaleido) return
    const { mixed, to, inHold, showEntry, paletteIndex } =
      paletteForScroll(scrollUnits)

    // 出生色跟混合色；蜡笔铺底只在换组时重建，避免滚动闪烁
    const washId = to.id ?? String(paletteIndex)
    const washChanged = washId !== lastWashId
    if (washChanged) lastWashId = washId
    kaleido.setColors(
      { ...(inHold ? to : mixed), id: washId },
      { rebuildWash: washChanged },
    )

    // 背景只在色值真的变了再写，减少 DOM/清屏闪
    if (mixed.bg !== lastBg) {
      lastBg = mixed.bg
      app.renderer.background.color = mixed.bg
      document.body.style.background = hexToCss(mixed.bg)
      syncContrast(mixed.bg)
    }

    const growth = growthForScroll(scrollUnits)
    const maxP = kaleido.getMaxProgress?.() ?? 2.45
    kaleido.setProgress(kaleidoProgressFromGrowth(growth, maxP))
    // 额外用滚轮增量推一把运动，避免 progress 映射过平时体感停住
    const dUnits = scrollUnits - lastMotionUnits
    lastMotionUnits = scrollUnits
    if (Math.abs(dUnits) > 0.5) {
      kaleido.pushScrollMotion?.(dUnits * 0.00055)
    }

    if (showEntry) {
      setActiveWork(WORK_ENTRY[/** @type {1|2|3|4} */ (paletteIndex)] ?? null)
    } else {
      setActiveWork(null)
    }

    if (scrollUnits > 80) {
      hint.classList.remove('is-visible')
      hint.hidden = true
    }
  }

  /** @param {WheelEvent} e */
  function onWheel(e) {
    if (stopped || !kaleido) return
    e.preventDefault()
    // 再衰减一点滚轮，体感更慢
    scrollUnits = Math.max(0, scrollUnits + e.deltaY * 0.72)
    applyVisuals()
  }

  const onTick = () => {
    if (stopped || !kaleido) return
    const dt = Math.min(app.ticker.deltaMS / 1000, 0.05)
    kaleido.tick(dt)
  }

  applyVisuals()
  for (let i = 0; i < 36; i++) kaleido.tick(1)

  app.ticker.add(onTick)
  window.addEventListener('wheel', onWheel, { passive: false })

  return {
    getScrollUnits: () => scrollUnits,
    setScrollUnits(u) {
      scrollUnits = Math.max(0, u)
      applyVisuals()
    },
    stop() {
      if (stopped) return
      stopped = true
      app.ticker.remove(onTick)
      window.removeEventListener('wheel', onWheel)
      hint.remove()
      workTitle.remove()
      workCue.remove()
    },
  }
}
