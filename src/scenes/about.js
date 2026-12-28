import { mountPlaceholderPage } from '../ui/placeholderPage.js'

/** 关于我（空壳） */
export function createAboutScene() {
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
          title: '关于我',
          subtitle: '个人简介与联系方式，稍后接入。',
          sceneClass: 'placeholder-page--about',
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
