import { mountPlaceholderPage } from '../ui/placeholderPage.js'

/** 快速入口（空壳） */
export function createEntryScene() {
  /** @type {HTMLElement | null} */
  let page = null

  return {
    /**
     * @param {HTMLElement} root
     * @param {{ go: (name: string) => void }} api
     */
    mount(root, api) {
      page = mountPlaceholderPage(
        {
          title: '快速入口',
          subtitle: '作品与章节快捷跳转，稍后接入。',
          sceneClass: 'placeholder-page--entry',
        },
        api,
      )
      root.appendChild(page)
    },
    unmount() {
      page?.remove()
      page = null
    },
  }
}
