/** 保护煎蛋 · 第三层：整页贴 PDF，角落保留返回 / 视频 */

const PDF_URL = `${import.meta.env.BASE_URL}assets/layer-3/egg/intro.pdf`
const VIDEO_URL = 'https://b23.tv/MaqSnF0'

export function createWorkEggL3Scene() {
  /** @type {HTMLElement | null} */
  let page = null

  return {
    /**
     * @param {HTMLElement} root
     * @param {{ go: (name: string) => void }} api
     */
    mount(root, api) {
      page = document.createElement('div')
      page.className = 'egg-l3'
      page.innerHTML = `
        <iframe
          class="egg-l3__frame"
          src="${PDF_URL}#toolbar=0&navpanes=0&scrollbar=1&view=FitH"
          title="保护煎蛋作品集"
        ></iframe>
        <button type="button" class="egg-l3__back" data-action="back">返回</button>
        <a
          class="egg-l3__video"
          href="${VIDEO_URL}"
          target="_blank"
          rel="noopener noreferrer"
        >观看视频</a>
      `

      page.querySelector('[data-action="back"]')?.addEventListener('click', () => {
        api.go('work-egg')
      })

      root.appendChild(page)
      requestAnimationFrame(() => page?.classList.add('is-ready'))
    },
    unmount() {
      page?.remove()
      page = null
    },
  }
}
