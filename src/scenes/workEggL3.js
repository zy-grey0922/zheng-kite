/** 保护煎蛋 · 第三层：作品集 PDF + 演示视频 */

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
        <header class="egg-l3__bar">
          <button type="button" class="egg-l3__back" data-action="back">返回简介</button>
          <div class="egg-l3__heading">
            <p class="egg-l3__eyebrow">保护煎蛋</p>
            <h1 class="egg-l3__title">作品集</h1>
          </div>
          <a
            class="egg-l3__video"
            href="${VIDEO_URL}"
            target="_blank"
            rel="noopener noreferrer"
          >观看视频</a>
        </header>
        <div class="egg-l3__frame-wrap">
          <iframe
            class="egg-l3__frame"
            src="${PDF_URL}#view=FitH"
            title="保护煎蛋作品集 PDF"
          ></iframe>
        </div>
        <p class="egg-l3__hint">
          若预览未显示，可
          <a href="${PDF_URL}" target="_blank" rel="noopener noreferrer">单独打开 PDF</a>
          ，或点击右上角观看演示视频。
        </p>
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
