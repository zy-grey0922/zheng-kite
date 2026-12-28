import { Application } from 'pixi.js'
import { createKaleidoMirrorProto } from '../explore/kaleidoMirrorProto.js'
import { explorePaletteB } from '../explore/palettes.js'

/**
 * 独立预览页：十二重镜像万花筒运动原型（扇区数同探索层）
 * 打开方式：http://localhost:5173/?scene=kaleido-proto
 */
export function createKaleidoProtoScene() {
  /** @type {Application | null} */
  let app = null
  /** @type {ReturnType<typeof createKaleidoMirrorProto> | null} */
  let kaleido = null
  /** @type {HTMLElement | null} */
  let ui = null
  /** @type {(() => void) | null} */
  let cleanup = null
  let destroyed = false
  let mountToken = 0

  function hexToCss(hex) {
    return `#${hex.toString(16).padStart(6, '0')}`
  }

  function safeDestroyApp(target) {
    if (!target) return
    try {
      target.ticker?.stop()
    } catch {
      /* ignore */
    }
    try {
      target.canvas?.remove()
    } catch {
      /* ignore */
    }
    try {
      target.destroy(true, { children: true })
    } catch {
      /* Pixi ResizePlugin 在热更新时偶发 _cancelResize */
    }
  }

  return {
    /**
     * @param {HTMLElement} root
     * @param {{ go: (name: string) => void }} api
     */
    async mount(root, api) {
      const token = ++mountToken
      destroyed = false
      root.classList.add('scene-kaleido-proto')
      document.body.style.background = hexToCss(explorePaletteB.bg)

      const stage = document.createElement('div')
      stage.className = 'kaleido-proto-stage'
      stage.style.cssText =
        'position:fixed;inset:0;overflow:hidden;background:#12141a;'
      root.appendChild(stage)

      const next = new Application()
      try {
        await next.init({
          width: window.innerWidth,
          height: window.innerHeight,
          background: explorePaletteB.bg,
          antialias: true,
          autoDensity: true,
          resolution: window.devicePixelRatio || 1,
        })
      } catch (err) {
        console.error('[kaleido-proto] app.init failed', err)
        safeDestroyApp(next)
        return
      }

      if (destroyed || token !== mountToken) {
        safeDestroyApp(next)
        return
      }

      app = next
      stage.appendChild(app.canvas)

      try {
        kaleido = createKaleidoMirrorProto(app, { palette: explorePaletteB })
      } catch (err) {
        console.error('[kaleido-proto] create failed', err)
        return
      }

      const onTick = () => {
        if (!kaleido || !app || destroyed) return
        const dt = Math.min(app.ticker.deltaMS / 1000, 0.05)
        kaleido.tick(dt)
      }
      app.ticker.add(onTick)

      const syncSize = () => {
        if (!app || destroyed) return
        const w = window.innerWidth
        const h = window.innerHeight
        app.renderer.resize(w, h)
        kaleido?.resize()
      }
      window.addEventListener('resize', syncSize)

      ui = document.createElement('div')
      ui.className = 'kaleido-proto-ui'
      ui.style.cssText =
        'position:fixed;left:16px;top:16px;z-index:20;display:flex;flex-direction:column;gap:8px;pointer-events:none;'
      ui.innerHTML = `
        <button type="button" data-action="back" style="pointer-events:auto;padding:8px 14px;border:0;border-radius:6px;background:rgba(255,255,255,.12);color:#eef2f0;cursor:pointer;font:14px/1.2 sans-serif;">返回开场</button>
        <p style="margin:0;color:rgba(238,242,240,.7);font:12px/1.4 sans-serif;max-width:280px;">十二重镜像预览（同探索层）· 刷新可重看「中心扩散 → 到位旋转」</p>
      `
      ui.querySelector('[data-action="back"]')?.addEventListener('click', () => {
        api.go('opening')
      })
      root.appendChild(ui)

      cleanup = () => {
        window.removeEventListener('resize', syncSize)
        try {
          app?.ticker.remove(onTick)
        } catch {
          /* ignore */
        }
      }
    },

    unmount() {
      destroyed = true
      mountToken += 1
      cleanup?.()
      cleanup = null
      try {
        kaleido?.destroy()
      } catch {
        /* HMR 时可能已拆 */
      }
      kaleido = null
      const dying = app
      app = null
      safeDestroyApp(dying)
      ui?.remove()
      ui = null
    },
  }
}
