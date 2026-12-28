import { Application } from 'pixi.js'
import { createExploreDirector } from '../explore/director.js'
import { explorePaletteA, explorePaletteB } from '../explore/palettes.js'
import { takeLiveApp } from '../explore/liveAppHandoff.js'

/** 第一层 Explore：眼睛 / 万花筒 */
export function createExploreScene() {
  /** @type {Application | null} */
  let app = null
  /** @type {{ destroy: () => void } | null} */
  let director = null
  /** @type {HTMLElement | null} */
  let mountEl = null
  /** @type {HTMLElement | null} */
  let host = null

  return {
    /**
     * @param {HTMLElement} root
     * @param {{ go: (name: string) => void }} api
     */
    async mount(root, api) {
      host = root
      root.classList.add('scene-explore')
      mountEl = document.createElement('div')
      mountEl.className = 'explore-stage'
      root.appendChild(mountEl)

      const handed = takeLiveApp()
      /** @type {import('pixi.js').Container[]} */
      let stale = []
      if (handed) {
        app = handed
        // 开场残留万花筒先留着；canvas 可能已在 host 上，挪进 explore-stage
        stale = app.stage.children.slice()
        app.renderer.background.color = explorePaletteB.bg
        document.body.style.background = `#${explorePaletteB.bg.toString(16).padStart(6, '0')}`
        mountEl.appendChild(app.canvas)
      } else {
        app = new Application()
        await app.init({
          resizeTo: window,
          background: explorePaletteA.bg,
          antialias: true,
          autoDensity: true,
          resolution: window.devicePixelRatio || 1,
        })
        mountEl.appendChild(app.canvas)
      }

      director = await createExploreDirector(app, {
        onBack: () => api.go('opening'),
        onEnterLayer2: () => api.go('layer2'),
        onEnterWorkEgg: () => api.go('work-egg'),
        onEnterWorkVoice: () => api.go('work-voice'),
      })

      // 导演就绪后再拆开场残留（含过渡万花筒）
      for (const ch of stale) {
        if (!ch || ch.destroyed) continue
        try {
          ch.parent?.removeChild(ch)
          ch.destroy({ children: true })
        } catch {
          /* ignore */
        }
      }
    },
    unmount() {
      director?.destroy()
      director = null
      if (app) {
        try {
          app.destroy(true, { children: true })
        } catch {
          /* HMR 时 ResizePlugin 可能已半销毁 */
        }
        app = null
      }
      mountEl?.remove()
      mountEl = null
      host?.classList.remove('scene-explore')
      host = null
    },
  }
}
