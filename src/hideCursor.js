/** 使用 public 下 32×32 透明 PNG（比 data-uri / cursor:none 在 Windows 上更稳） */
const HIDDEN_CURSOR = `url("${import.meta.env.BASE_URL}hidden-cursor.png") 0 0, none`

/**
 * 强制隐藏页面光标（含 Pixi 事件系统改写）
 * @param {import('pixi.js').Application} app
 */
export function hideCursor(app) {
  let raf = 0
  let applying = false

  const apply = () => {
    if (applying) return
    applying = true
    try {
      const nodes = [
        document.documentElement,
        document.body,
        document.querySelector('#app'),
        app.canvas,
      ]
      for (const node of nodes) {
        if (!(node instanceof HTMLElement)) continue
        node.style.setProperty('cursor', HIDDEN_CURSOR, 'important')
      }
    } finally {
      applying = false
    }
  }

  apply()

  if (app.renderer.events) {
    const events = app.renderer.events
    for (const key of Object.keys(events.cursorStyles)) {
      events.cursorStyles[key] = HIDDEN_CURSOR
    }
    events.cursorStyles.default = HIDDEN_CURSOR
    events.cursorStyles.pointer = HIDDEN_CURSOR
    events.cursorStyles.hover = HIDDEN_CURSOR
    events.cursorStyles.none = HIDDEN_CURSOR

    // 彻底接管：Pixi 之后再怎么 setCursor 都只会藏光标
    events.setCursor = () => {
      apply()
    }
    events.setCursor('none')
  }

  if (app.stage) {
    app.stage.cursor = 'none'
  }

  const observer = new MutationObserver(() => {
    apply()
  })
  if (app.canvas) {
    observer.observe(app.canvas, {
      attributes: true,
      attributeFilter: ['style'],
    })
  }

  const onPointer = () => apply()
  window.addEventListener('pointermove', onPointer, true)
  window.addEventListener('pointerdown', onPointer, true)
  window.addEventListener('pointerenter', onPointer, true)
  document.addEventListener('mouseover', onPointer, true)

  const tick = () => {
    apply()
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)

  return () => {
    cancelAnimationFrame(raf)
    observer.disconnect()
    window.removeEventListener('pointermove', onPointer, true)
    window.removeEventListener('pointerdown', onPointer, true)
    window.removeEventListener('pointerenter', onPointer, true)
    document.removeEventListener('mouseover', onPointer, true)

    const nodes = [
      document.documentElement,
      document.body,
      document.querySelector('#app'),
      app.canvas,
    ]
    for (const node of nodes) {
      if (!(node instanceof HTMLElement)) continue
      node.style.removeProperty('cursor')
    }
  }
}
