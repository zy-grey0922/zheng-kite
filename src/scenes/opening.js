import { Application } from 'pixi.js'
import { createBackground, BG_BASE } from '../background.js'
import { createBirdFlock } from '../birds.js'
import { createGirl } from '../girl.js'
import { hideCursor } from '../hideCursor.js'
import { createKite } from '../kite.js'
import { playOpeningBirdEyeFlight } from '../explore/kiteHandoff.js'
import { attachKaleidoScrollCycle } from '../explore/kaleidoScrollCycle.js'
import { createKaleidoscope } from '../explore/kaleidoscope.js'
import { scrollPaletteBlueWhite } from '../explore/palettes.js'
import { takeExploreResume } from '../explore/resumeState.js'
import { createChimePlayer, unlockChimes } from '../audio/chimes.js'

const PROMPT_DELAY_MS = 1000

/** 第 0 层 Opening */
export function createOpeningScene() {
  /** @type {Application | null} */
  let app = null
  /** @type {{ destroy: () => void, setKiteBody: Function, getKiteHits: () => number, root?: { alpha: number } } | null} */
  let background = null
  /** @type {{ destroy: () => void, bodyState: object, root?: { alpha: number }, setPalette?: Function } | null} */
  let kite = null
  /** @type {{ destroy: () => void, root?: { alpha: number }, setSwapped?: Function, setSwapBlend?: Function } | null} */
  let birds = null
  /** @type {{ destroy: () => void, root?: { alpha: number } } | null} */
  let girl = null
  /** @type {(() => void) | null} */
  let stopHideCursor = null
  /** @type {HTMLElement | null} */
  let hud = null
  /** @type {HTMLElement | null} */
  let sceneRoot = null
  /** @type {ReturnType<typeof setTimeout> | null} */
  let promptTimer = null
  /** @type {((e: MouseEvent) => void) | null} */
  let onExploreClick = null
  /** @type {{ go: (name: string) => void } | null} */
  let navApi = null
  let promptReady = false
  let transitioning = false
  /** @type {ReturnType<import('../explore/kaleidoscope.js').createKaleidoscope> | null} */
  let kaleido = null
  /** @type {(() => void) | null} */
  let stopKaleido = null
  /** @type {ReturnType<typeof createChimePlayer> | null} */
  let chimes = null
  let destroyed = false
  let mountGen = 0

  /**
   * @param {HTMLElement} root
   * @param {{ go: (name: string) => void }} api
   */
  async function mount(root, api) {
    destroyed = false
    const gen = ++mountGen
    navApi = api
    sceneRoot = root
    root.classList.add('scene-opening')

    const mountEl = document.createElement('div')
    mountEl.className = 'opening-stage'
    root.appendChild(mountEl)

    const localApp = new Application()
    app = localApp
    await localApp.init({
      resizeTo: window,
      background: BG_BASE,
      antialias: true,
      autoDensity: true,
      resolution: window.devicePixelRatio || 1,
    })
    // HMR / 快速切页：init 期间已被 unmount
    if (destroyed || gen !== mountGen || app !== localApp || !localApp.canvas) {
      try {
        localApp.destroy(true, { children: true })
      } catch {
        /* ignore */
      }
      if (app === localApp) app = null
      return
    }
    mountEl.appendChild(localApp.canvas)

    // 从作品页返回：跳过开场，直接落到离开时的万花筒进度
    const pendingResume = takeExploreResume()
    if (pendingResume) {
      // 直接进万花筒：保留系统鼠标，便于点作品入口
      hud = createHud()
      root.appendChild(hud)
      const k = createKaleidoscope(localApp, { centerYRatio: 0.46 })
      startOpeningKaleido(k, pendingResume.scrollUnits)
      return
    }

    background = createBackground(localApp, {
      onColorBlend(t) {
        birds?.setSwapBlend?.(t)
        kite?.setPalette?.(t >= 0.5 ? 'lightBlue' : 'coldWhite')
      },
    })
    girl = await createGirl(localApp, {
      getKiteBody: () => kite?.bodyState ?? null,
    })
    if (destroyed || gen !== mountGen) return
    kite = createKite(localApp, {
      getStringEnd: () => girl?.getHandPoint?.() ?? null,
    })
    birds = createBirdFlock(localApp, {
      getKiteBody: () => kite?.bodyState ?? null,
      getKiteHits: () => background?.getKiteHits() ?? 0,
    })
    background.setKiteBody(kite.bodyState)
    birds.setSwapped?.(false)
    if (import.meta.env.DEV) {
      window.__kiteBody = kite.bodyState
    }
    stopHideCursor = hideCursor(localApp)

    hud = createHud()
    root.appendChild(hud)

    promptTimer = setTimeout(() => {
      promptTimer = null
      revealPrompt()
    }, PROMPT_DELAY_MS)
  }

  function createHud() {
    const el = document.createElement('div')
    el.className = 'opening-hud'
    el.innerHTML = `
      <nav class="opening-top-nav" aria-label="站点导航">
        <button type="button" class="opening-nav-link" data-go="layer2">快速入口</button>
        <span class="opening-nav-sep" aria-hidden="true">|</span>
        <button type="button" class="opening-nav-link" data-go="about">关于我</button>
      </nav>
      <p class="opening-continue" aria-live="polite">点击继续探索</p>
    `

    el.querySelectorAll('[data-go]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        const name = btn.getAttribute('data-go')
        if (name) navApi?.go(name)
      })
    })

    return el
  }

  function revealPrompt() {
    if (!hud || promptReady) return
    promptReady = true
    hud.classList.add('is-ready')

    onExploreClick = (e) => {
      if (!(e instanceof MouseEvent)) return
      if (e.button !== 0) return
      if (transitioning) return
      const t = e.target
      if (!(t instanceof Element)) return
      // 排除右上角导航；点别处（含「点击继续探索」）进第一层
      if (t.closest('.opening-nav-link') || t.closest('.opening-nav-sep')) return
      // 对换颜色按钮仍留在开场调色，不误进第一层
      if (t.closest('.color-swap-btn')) return
      // 作品入口由滚动会话自己处理
      if (t.closest('.explore-work-title')) return
      beginExploreTransition()
    }
    // 捕获阶段：画布上的交互也能收到，同时 nav 用 stopPropagation 拦住
    window.addEventListener('click', onExploreClick, true)
  }

  async function beginExploreTransition() {
    if (transitioning || !app || !kite || !birds) return
    transitioning = true
    // 必须在这次点击手势里解锁，否则稍后播风铃会被浏览器拦住
    unlockChimes()
    hud?.classList.add('is-flight')
    document.querySelector('.color-swap-btn')?.classList.add('is-hidden')

    try {
      const result = await playOpeningBirdEyeFlight(app, kite, birds, girl, {
        onMeltProgress(t) {
          // 融进时开场层退干净，避免和水墨中心叠成「两个万花筒」
          if (background?.root) {
            background.root.alpha = Math.max(0, 1 - t)
            if (t > 0.85) background.root.visible = false
          }
        },
      })
      // 不切场景：留在开场画布上继续万花筒 + 换色入口
      if (result?.kaleido) startOpeningKaleido(result.kaleido)
      else transitioning = false
    } catch {
      /* 动画中断则保持开场 */
      transitioning = false
    }
  }

  /**
   * 同画布接管万花筒：滚轮换色 + 作品入口（不跳转 explore）
   * @param {NonNullable<typeof kaleido>} k
   * @param {number} [initialScrollUnits] 从作品页返回时的进度
   */
  function startOpeningKaleido(k, initialScrollUnits = 0) {
    if (!app) return
    stopKaleido?.()
    kaleido = k
    transitioning = true

    // 万花筒阶段恢复系统鼠标（开场动画里藏过光标）
    if (stopHideCursor) {
      stopHideCursor()
      stopHideCursor = null
    }
    sceneRoot?.classList.add('is-kaleido')

    // 彻底关掉开场层 + 停止浅蓝↔白自动对换（否则会跟滚轮配色抢背景）
    background?.setAutoSwapEnabled?.(false)
    if (background?.root) {
      background.root.alpha = 0
      background.root.visible = false
    }
    if (birds?.root) {
      birds.root.alpha = 0
      birds.root.visible = false
    }
    if (girl?.root) {
      girl.root.alpha = 0
      girl.root.visible = false
    }
    if (kite?.root) {
      kite.root.alpha = 0
      kite.root.visible = false
    }

    // 起点：蓝白（若有 resume，随后会被 setScrollUnits 覆盖配色）
    k.setColors(scrollPaletteBlueWhite)
    k.setAlphaCap(1)
    app.renderer.background.color = scrollPaletteBlueWhite.bg
    document.body.style.background = `#${scrollPaletteBlueWhite.bg.toString(16).padStart(6, '0')}`

    // 不再响应「继续探索」整页点击（入口按钮除外）
    if (onExploreClick) {
      window.removeEventListener('click', onExploreClick, true)
      onExploreClick = null
    }
    hud?.classList.add('is-kaleido')
    hud?.classList.remove('is-ready')

    const cycle = attachKaleidoScrollCycle({
      app,
      kaleido: k,
      host: sceneRoot ?? document.body,
      onEnterWork(id) {
        if (id === 'cat') navApi?.go('layer2')
        else if (id === 'egg') navApi?.go('work-egg')
        else if (id === 'voice') navApi?.go('work-voice')
        else if (id === 'about') navApi?.go('about')
      },
    })

    if (initialScrollUnits > 0) {
      cycle.setScrollUnits(initialScrollUnits)
      // 立刻铺满，避免从空再长出来
      for (let i = 0; i < 48; i++) k.tick(1)
    }

    chimes?.stop()
    chimes = createChimePlayer()
    chimes.start()

    stopKaleido = () => {
      cycle.stop()
      chimes?.stop()
      chimes = null
      stopKaleido = null
    }
  }

  function unmount() {
    destroyed = true
    mountGen += 1
    transitioning = false
    stopKaleido?.()
    chimes?.stop()
    chimes = null
    if (promptTimer != null) {
      clearTimeout(promptTimer)
      promptTimer = null
    }
    if (onExploreClick) {
      window.removeEventListener('click', onExploreClick, true)
      onExploreClick = null
    }
    promptReady = false
    navApi = null
    sceneRoot?.classList.remove('is-kaleido')
    sceneRoot = null

    hud?.remove()
    hud = null

    if (stopHideCursor) {
      stopHideCursor()
      stopHideCursor = null
    }
    if (kaleido) {
      try {
        kaleido.destroy()
      } catch {
        /* ignore */
      }
      kaleido = null
    }
    if (birds) {
      birds.destroy()
      birds = null
    }
    if (kite) {
      kite.destroy()
      kite = null
    }
    if (girl) {
      girl.destroy()
      girl = null
    }
    if (background) {
      background.destroy()
      background = null
    }
    if (app) {
      try {
        app.destroy(true, { children: true })
      } catch {
        /* HMR 时 ResizePlugin 可能已半销毁 */
      }
      app = null
    }
    if (import.meta.env.DEV) {
      delete window.__kiteBody
    }
  }

  return { mount, unmount }
}
