/**
 * 开场 → 探索：交接同一 Pixi Application，避免重建画布硬切
 */

/** @type {import('pixi.js').Application | null} */
let liveApp = null

/** @param {import('pixi.js').Application} app */
export function saveLiveApp(app) {
  liveApp = app
}

/** @returns {import('pixi.js').Application | null} */
export function takeLiveApp() {
  const next = liveApp
  liveApp = null
  return next
}

/** @returns {import('pixi.js').Application | null} */
export function peekLiveApp() {
  return liveApp
}

export function clearLiveApp() {
  liveApp = null
}
