/**
 * 轻量场景路由：opening / explore / entry / about
 * 只负责挂载与销毁，具体内容由各 scene 提供。
 */

import { peekLiveApp } from './explore/liveAppHandoff.js'

/** @typedef {{ mount: (root: HTMLElement, api: SceneApi) => void | Promise<void>, unmount?: () => void }} Scene */
/** @typedef {{ go: (name: string) => Promise<void>, current: () => string | null }} SceneApi */

/** @type {Record<string, () => Scene>} */
const registry = {}

/** @type {string | null} */
let currentName = null
/** @type {Scene | null} */
let currentScene = null
/** @type {HTMLElement | null} */
let host = null

/**
 * @param {string} name
 * @param {() => Scene} factory
 */
export function registerScene(name, factory) {
  registry[name] = factory
}

/**
 * @param {HTMLElement} root
 * @param {string} [initial]
 */
export async function startRouter(root, initial = 'opening') {
  host = root
  await go(initial)
}

/**
 * @param {string} name
 */
export async function go(name) {
  if (!host) {
    throw new Error('Router not started')
  }
  if (!registry[name]) {
    throw new Error(`Unknown scene: ${name}`)
  }
  if (currentName === name && currentScene) return

  // 开场→探索同画布交接：先把 canvas 挂到 host，避免 replaceChildren 空帧
  const softCanvas =
    name === 'explore' && currentName === 'opening'
      ? peekLiveApp()?.canvas
      : null
  if (softCanvas && host) {
    host.appendChild(softCanvas)
  }

  if (currentScene?.unmount) {
    currentScene.unmount()
  }
  currentScene = null
  currentName = null

  if (softCanvas && softCanvas.isConnected) {
    for (const ch of [...host.children]) {
      if (ch !== softCanvas) ch.remove()
    }
  } else {
    host.replaceChildren()
  }

  const scene = registry[name]()
  currentScene = scene
  currentName = name

  /** @type {SceneApi} */
  const api = {
    go,
    current: () => currentName,
  }

  await scene.mount(host, api)
}

export function currentSceneName() {
  return currentName
}

/** 强制卸载当前场景（HMR / 离开页） */
export function resetRouter() {
  if (currentScene?.unmount) {
    currentScene.unmount()
  }
  currentScene = null
  currentName = null
  host?.replaceChildren()
}
