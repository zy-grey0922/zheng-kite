import { Application } from 'pixi.js'
import { createKaleidoscope } from '../explore/kaleidoscope.js'
import { createStainedGlassArt } from '../layer2/stainedGlassArt.js'
import { unlockChimes } from '../audio/chimes.js'

/** 三个作品简介循环：猫岛 → 保护煎蛋 → 声音交互游戏 → 猫岛。 */
const WORK_INTRO_CYCLE = [
  { id: 'mao-dao', scene: 'layer2', label: '猫岛' },
  { id: 'egg', scene: 'work-egg', label: '保护煎蛋' },
  { id: 'voice', scene: 'work-voice', label: '声音交互游戏' },
]

/**
 * @param {string} id
 * @returns {{ scene: string, label: string }}
 */
function nextWorkIntro(id) {
  const i = WORK_INTRO_CYCLE.findIndex((w) => w.id === id)
  const next = WORK_INTRO_CYCLE[(i >= 0 ? i + 1 : 0) % WORK_INTRO_CYCLE.length]
  return { scene: next.scene, label: next.label }
}

/**
 * 作品第二层共用壳：稀疏背景万花筒 + 左侧切分图 + 右侧文案
 * @param {{
 *   id: string,
 *   title: string,
 *   lead: string,
 *   body: string[],
 *   mosaicUrl: string,
 *   palette: {
 *     bg: number,
 *     kite: number,
 *     kiteShade: number,
 *     kiteEdge: number,
 *     iris?: number,
 *     accent?: number,
 *   },
 *   dark?: boolean,
 *   layer3?: string | null,
 *   glassStyle?: 'grid' | 'organic',
 * }} config
 */
export function createWorkLayer2Scene(config) {
  const dark = config.dark !== false
  const layer3 = config.layer3 ?? null
  const glassStyle = config.glassStyle ?? 'organic'
  const next = nextWorkIntro(config.id)

  /** @type {Application | null} */
  let app = null
  /** @type {ReturnType<typeof createKaleidoscope> | null} */
  let kaleido = null
  /** @type {Awaited<ReturnType<typeof createStainedGlassArt>> | null} */
  let art = null
  /** @type {HTMLElement | null} */
  let mountEl = null
  /** @type {HTMLElement | null} */
  let ui = null
  /** @type {HTMLElement | null} */
  let host = null
  /** @type {(() => void) | null} */
  let cleanup = null
  let destroyed = false

  function hexToCss(hex) {
    return `#${hex.toString(16).padStart(6, '0')}`
  }

  return {
    /**
     * @param {HTMLElement} root
     * @param {{ go: (name: string) => void }} api
     */
    async mount(root, api) {
      destroyed = false
      host = root
      root.classList.add('scene-layer2')
      if (dark) root.classList.add('scene-layer2--dark')

      mountEl = document.createElement('div')
      mountEl.className = 'layer2-stage'
      root.appendChild(mountEl)

      document.body.style.background = hexToCss(config.palette.bg)

      app = new Application()
      await app.init({
        resizeTo: window,
        background: config.palette.bg,
        antialias: true,
        autoDensity: true,
        resolution: window.devicePixelRatio || 1,
      })
      if (destroyed) {
        app.destroy(true, { children: true })
        app = null
        return
      }
      mountEl.appendChild(app.canvas)

      // 背景万花筒：刻意稀疏，别抢左侧主视觉
      kaleido = createKaleidoscope(app, {
        softEdges: true,
        breath: false,
        darkSurface: dark,
        edgeAmp: dark ? 1.2 : 0.9,
        centerYRatio: 0.46,
      })
      kaleido.setColors({ ...config.palette, id: `layer2-${config.id}` })
      kaleido.setProgress(0.42)
      kaleido.setAlphaCap(0.32)
      for (let i = 0; i < 18; i++) kaleido.tick(1)

      try {
        art = await createStainedGlassArt(app, {
          sourceUrl: config.mosaicUrl,
          glassStyle,
          onEnterLayer3: layer3
            ? () => {
                api.go(layer3)
              }
            : undefined,
        })
        if (destroyed) {
          art.destroy()
          art = null
          return
        }
        app.stage.addChild(art.root)
      } catch (err) {
        console.error(`[layer2:${config.id}] stained glass failed`, err)
      }

      const onTick = () => {
        if (destroyed || !kaleido || !app) return
        const dt = Math.min(app.ticker.deltaMS / 1000, 0.05)
        kaleido.tick(dt)
      }
      app.ticker.add(onTick)

      const onResize = () => {
        kaleido?.resize()
        art?.resize()
      }
      window.addEventListener('resize', onResize)

      const bodyHtml = config.body.map((p) => `<p>${p}</p>`).join('')
      const enterHtml = layer3
        ? `<button type="button" class="layer2-enter" data-action="enter">进入下一层</button>`
        : ''
      ui = document.createElement('div')
      ui.className = `layer2-ui${dark ? ' layer2-ui--dark' : ''}`
      ui.innerHTML = `
        <button type="button" class="layer2-back" data-action="back">返回</button>
        <nav class="layer2-top-nav" aria-label="作品导航">
          <button type="button" class="layer2-nav-link" data-action="next">${next.label}</button>
          <span class="layer2-nav-sep" aria-hidden="true">|</span>
          <button type="button" class="layer2-nav-link" data-action="about">关于我</button>
        </nav>
        <aside class="layer2-copy">
          <h1 class="layer2-title">${config.title}</h1>
          <p class="layer2-lead">${config.lead}</p>
          <div class="layer2-body">${bodyHtml}</div>
          ${enterHtml}
        </aside>
      `
      ui.querySelector('[data-action="back"]')?.addEventListener('click', () => {
        // 进入作品时已 saveExploreResume；回到开场万花筒同进度
        unlockChimes()
        api.go('opening')
      })
      ui.querySelector('[data-action="next"]')?.addEventListener('click', () => {
        api.go(next.scene)
      })
      ui.querySelector('[data-action="about"]')?.addEventListener('click', () => {
        api.go('about')
      })
      ui.querySelector('[data-action="enter"]')?.addEventListener('click', () => {
        if (layer3) api.go(layer3)
      })
      root.appendChild(ui)

      requestAnimationFrame(() => {
        ui?.classList.add('is-ready')
      })

      cleanup = () => {
        window.removeEventListener('resize', onResize)
        app?.ticker.remove(onTick)
      }
    },
    unmount() {
      destroyed = true
      cleanup?.()
      cleanup = null
      art?.destroy()
      art = null
      kaleido?.destroy()
      kaleido = null
      if (app) {
        try {
          app.destroy(true, { children: true })
        } catch {
          /* HMR */
        }
        app = null
      }
      ui?.remove()
      ui = null
      mountEl?.remove()
      mountEl = null
      host?.classList.remove('scene-layer2', 'scene-layer2--dark')
      host = null
    },
  }
}
