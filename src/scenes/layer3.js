import { mountPlaceholderPage } from '../ui/placeholderPage.js'

/** 第三层详情（空壳）：点击彩窗进入 */
export function createLayer3Scene() {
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
          title: '第三层',
          subtitle: '猫岛详情页。内容稍后接入。',
          backLabel: '返回猫岛',
          backTo: 'layer2',
          sceneClass: 'placeholder-page--explore',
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
