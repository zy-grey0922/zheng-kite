import { playBirdEyeFlight } from './birdEyeFlight.js'
import { openingTipDir, runOpeningKitePathFlight } from './pathFlight.js'

/**
 * @typedef {{
 *   assembled: true,
 *   x: number,
 *   y: number,
 *   scale: number,
 *   mode?: 'path' | 'birdEye' | 'birdEyeKaleido',
 * }} OpeningHandoff
 */

/** @type {OpeningHandoff | null} */
let handoff = null

/** @param {OpeningHandoff} state */
export function saveOpeningHandoff(state) {
  handoff = { ...state }
}

/** @returns {OpeningHandoff | null} */
export function takeOpeningHandoff() {
  const next = handoff
  handoff = null
  return next
}

export function clearOpeningHandoff() {
  handoff = null
}

/**
 * 方案一：继续用开场风筝本体（透视不变），虚拟鼠标跑路径 → 出画 → 斜下弧线入场
 * @param {import('pixi.js').Application} app
 * @param {ReturnType<import('../kite.js').createKite>} kite
 * @returns {Promise<{ x: number, y: number, scale: number }>}
 */
export async function playOpeningPathFlight(app, kite) {
  const end = {
    x: app.screen.width * 0.5,
    y: app.screen.height * 0.46,
  }

  kite.setPointer(kite.bodyState.x, kite.bodyState.y)
  kite.setPointerInputEnabled(false)

  return runOpeningKitePathFlight(app, kite, {
    screen: { width: app.screen.width, height: app.screen.height },
    end,
  })
}

/**
 * 方案二：撞女孩 → 聚成大风筝 → 同画布融进万花筒（换色/入口由 opening 接管）
 * @param {import('pixi.js').Application} app
 * @param {ReturnType<import('../kite.js').createKite>} kite
 * @param {ReturnType<import('../birds.js').createBirdFlock>} birds
 * @param {Awaited<ReturnType<import('../girl.js').createGirl>> | null} [girl]
 * @param {{
 *   onMeltProgress?: (t: number) => void,
 * }} [hooks]
 */
export async function playOpeningBirdEyeFlight(app, kite, birds, girl, hooks) {
  return playBirdEyeFlight(app, kite, birds, girl ?? undefined, hooks)
}

export { openingTipDir }
