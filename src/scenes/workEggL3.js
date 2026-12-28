import * as pdfjs from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.mjs?url'

/** 保护煎蛋 · 第三层：用 PDF.js 把页面画出来（iframe 在部分浏览器里空白） */

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker

const PDF_URL = `${import.meta.env.BASE_URL}assets/layer-3/egg/intro.pdf`
const VIDEO_URL = 'https://b23.tv/MaqSnF0'

export function createWorkEggL3Scene() {
  /** @type {HTMLElement | null} */
  let page = null
  /** @type {AbortController | null} */
  let abort = null

  return {
    /**
     * @param {HTMLElement} root
     * @param {{ go: (name: string) => void }} api
     */
    mount(root, api) {
      abort = new AbortController()
      const { signal } = abort

      page = document.createElement('div')
      page.className = 'egg-l3'
      page.innerHTML = `
        <div class="egg-l3__scroll" data-scroll>
          <p class="egg-l3__status" data-status>加载作品集…</p>
          <div class="egg-l3__pages" data-pages></div>
        </div>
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
      void renderPdf(page, signal)
    },
    unmount() {
      abort?.abort()
      abort = null
      page?.remove()
      page = null
    },
  }
}

/**
 * @param {HTMLElement} page
 * @param {AbortSignal} signal
 */
async function renderPdf(page, signal) {
  const status = page.querySelector('[data-status]')
  const pagesEl = page.querySelector('[data-pages]')
  if (!(pagesEl instanceof HTMLElement)) return

  try {
    const loadingTask = pdfjs.getDocument({
      url: PDF_URL,
      withCredentials: false,
    })
    signal.addEventListener('abort', () => {
      try {
        loadingTask.destroy()
      } catch {
        /* ignore */
      }
    })

    const pdf = await loadingTask.promise
    if (signal.aborted) {
      await pdf.destroy()
      return
    }

    status?.remove()

    for (let n = 1; n <= pdf.numPages; n++) {
      if (signal.aborted) break
      const pdfPage = await pdf.getPage(n)
      if (signal.aborted) {
        pdfPage.cleanup()
        break
      }

      const base = pdfPage.getViewport({ scale: 1 })
      const cssWidth = Math.min(window.innerWidth, 1100)
      const scale = (cssWidth * (window.devicePixelRatio || 1)) / base.width
      const viewport = pdfPage.getViewport({ scale })

      const canvas = document.createElement('canvas')
      canvas.className = 'egg-l3__page'
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      canvas.style.width = `${Math.floor(viewport.width / (window.devicePixelRatio || 1))}px`
      canvas.style.height = `${Math.floor(viewport.height / (window.devicePixelRatio || 1))}px`

      const ctx = canvas.getContext('2d')
      if (!ctx) continue
      await pdfPage.render({ canvasContext: ctx, viewport, canvas }).promise
      pdfPage.cleanup()
      if (signal.aborted) break
      pagesEl.appendChild(canvas)
    }

    if (!signal.aborted && !pagesEl.childElementCount) {
      pagesEl.innerHTML =
        `<p class="egg-l3__status">作品集未能显示。<a href="${PDF_URL}" target="_blank" rel="noopener noreferrer">打开 PDF</a></p>`
    }

    await pdf.destroy()
  } catch (err) {
    if (signal.aborted) return
    console.error('[work-egg-l3] pdf render failed', err)
    if (status) {
      status.innerHTML = `作品集加载失败。<a href="${PDF_URL}" target="_blank" rel="noopener noreferrer">打开 PDF</a>`
    }
  }
}
