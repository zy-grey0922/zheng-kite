import './style.css'
import { registerScene, startRouter, go, resetRouter } from './router.js'
import { createOpeningScene } from './scenes/opening.js'
import { createExploreScene } from './scenes/explore.js'
import { createEntryScene } from './scenes/entry.js'
import { createAboutScene } from './scenes/about.js'
import { createLayer2Scene } from './scenes/layer2.js'
import { createLayer3Scene } from './scenes/layer3.js'
import { createWorkEggScene } from './scenes/workEgg.js'
import { createWorkEggL3Scene } from './scenes/workEggL3.js'
import { createWorkVoiceScene } from './scenes/workVoice.js'
import { createKaleidoProtoScene } from './scenes/kaleidoProto.js'

registerScene('opening', createOpeningScene)
registerScene('explore', createExploreScene)
registerScene('entry', createEntryScene)
registerScene('about', createAboutScene)
registerScene('layer2', createLayer2Scene)
registerScene('layer3', createLayer3Scene)
registerScene('work-egg', createWorkEggScene)
registerScene('work-egg-l3', createWorkEggL3Scene)
registerScene('work-voice', createWorkVoiceScene)
registerScene('kaleido-proto', createKaleidoProtoScene)

const root = document.querySelector('#app')
if (!root) {
  throw new Error('#app not found')
}

function resolveBootScene() {
  const scene = new URLSearchParams(window.location.search).get('scene')
  if (scene && registryHas(scene)) return scene
  return 'opening'
}

/** @param {string} name */
function registryHas(name) {
  try {
    // go() 会抛未知场景；这里只认已 register 的调试入口
    return [
      'opening',
      'explore',
      'entry',
      'about',
      'layer2',
      'layer3',
      'work-egg',
      'work-egg-l3',
      'work-voice',
      'kaleido-proto',
    ].includes(name)
  } catch {
    return false
  }
}

startRouter(root, resolveBootScene())

if (import.meta.hot) {
  import.meta.hot.accept(() => {
    try {
      resetRouter()
    } catch {
      /* ignore */
    }
    go(resolveBootScene()).catch(() => {
      window.location.reload()
    })
  })
  import.meta.hot.dispose(() => {
    try {
      resetRouter()
    } catch {
      /* ignore */
    }
  })
}

window.addEventListener('beforeunload', () => {
  resetRouter()
})
