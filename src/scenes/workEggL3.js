/** 保护煎蛋 · 第三层：预渲染页图整页滚动（避免 iframe / PDF.js 卡顿看不全） */

const PAGES_BASE = `${import.meta.env.BASE_URL}assets/layer-3/egg/pages`
const MANIFEST_URL = `${PAGES_BASE}/manifest.json`
const PDF_URL = `${import.meta.env.BASE_URL}assets/layer-3/egg/intro.pdf`
const VIDEO_URL = 'https://b23.tv/MaqSnF0'
const DOC_CLASS = 'is-egg-l3'

export function createWorkEggL3Scene() {
  /** @type {HTMLElement | null} */
  let page = null

  return {
    /**
     * @param {HTMLElement} root
     * @param {{ go: (name: string) => void }} api
     */
    mount(root, api) {
      document.documentElement.classList.add(DOC_CLASS)
      document.body.classList.add(DOC_CLASS)
      window.scrollTo(0, 0)

      page = document.createElement('div')
      page.className = 'egg-l3'
      page.innerHTML = `
        <p class="egg-l3__status" data-status>加载作品集…</p>
        <div class="egg-l3__pages" data-pages></div>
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
      void mountPages(page)
    },
    unmount() {
      document.documentElement.classList.remove(DOC_CLASS)
      document.body.classList.remove(DOC_CLASS)
      page?.remove()
      page = null
    },
  }
}

/**
 * @param {HTMLElement} page
 */
async function mountPages(page) {
  const status = page.querySelector('[data-status]')
  const pagesEl = page.querySelector('[data-pages]')
  if (!(pagesEl instanceof HTMLElement)) return

  try {
    const res = await fetch(MANIFEST_URL)
    if (!res.ok) throw new Error(`manifest ${res.status}`)
    /** @type {{ pages: { file: string, width: number, height: number }[] }} */
    const manifest = await res.json()
    if (!manifest.pages?.length) throw new Error('empty manifest')

    status?.remove()

    for (const item of manifest.pages) {
      const img = document.createElement('img')
      img.className = 'egg-l3__page'
      img.src = `${PAGES_BASE}/${item.file}`
      img.alt = '保护煎蛋作品集'
      img.loading = 'eager'
      img.decoding = 'async'
      img.width = item.width
      img.height = item.height
      pagesEl.appendChild(img)
    }
  } catch (err) {
    console.error('[work-egg-l3] pages failed', err)
    if (status) {
      status.innerHTML = `作品集加载失败。<a href="${PDF_URL}" target="_blank" rel="noopener noreferrer">打开 PDF</a>`
    }
  }
}
