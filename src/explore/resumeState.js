/**
 * 离开探索进入作品页时保存进度；返回时落到同一万花筒位置。
 * @typedef {{ scrollUnits: number }} ExploreResume
 */

/** @type {ExploreResume | null} */
let resume = null

/** @param {ExploreResume} state */
export function saveExploreResume(state) {
  resume = { scrollUnits: state.scrollUnits }
}

/** @returns {ExploreResume | null} */
export function peekExploreResume() {
  return resume
}

/** @returns {ExploreResume | null} */
export function takeExploreResume() {
  const next = resume
  resume = null
  return next
}

export function clearExploreResume() {
  resume = null
}
