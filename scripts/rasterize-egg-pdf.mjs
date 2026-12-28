/**
 * 把保护煎蛋作品集 PDF 预渲染成页面图片，供站点直接滚动浏览。
 * 用法：node scripts/rasterize-egg-pdf.mjs
 */
import { mkdir, writeFile, readdir, unlink } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createCanvas } from '@napi-rs/canvas'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const pdfPath = path.join(root, 'public/assets/layer-3/egg/intro.pdf')
const outDir = path.join(root, 'public/assets/layer-3/egg/pages')
const TARGET_WIDTH = 1400
const MANIFEST = 'manifest.json'

const canvasFactory = {
  create(width, height) {
    const canvas = createCanvas(Math.ceil(width), Math.ceil(height))
    return {
      canvas,
      context: canvas.getContext('2d'),
    }
  },
  reset(canvasAndContext, width, height) {
    canvasAndContext.canvas.width = Math.ceil(width)
    canvasAndContext.canvas.height = Math.ceil(height)
  },
  destroy(canvasAndContext) {
    canvasAndContext.canvas.width = 0
    canvasAndContext.canvas.height = 0
  },
}

await mkdir(outDir, { recursive: true })
for (const name of await readdir(outDir)) {
  if (/\.(png|webp|json)$/i.test(name)) {
    await unlink(path.join(outDir, name))
  }
}

const cMapUrl = pathToFileURL(path.join(root, 'node_modules/pdfjs-dist/cmaps/')).href
const standardFontDataUrl = pathToFileURL(
  path.join(root, 'node_modules/pdfjs-dist/standard_fonts/'),
).href
const data = new Uint8Array(await (await import('node:fs/promises')).readFile(pdfPath))
const pdf = await getDocument({
  data,
  canvasFactory,
  disableWorker: true,
  useSystemFonts: true,
  cMapUrl: cMapUrl.endsWith('/') ? cMapUrl : `${cMapUrl}/`,
  cMapPacked: true,
  standardFontDataUrl: standardFontDataUrl.endsWith('/')
    ? standardFontDataUrl
    : `${standardFontDataUrl}/`,
}).promise

/** @type {{ pages: { file: string, width: number, height: number }[] }} */
const manifest = { pages: [] }

console.log(`PDF pages: ${pdf.numPages}`)

for (let n = 1; n <= pdf.numPages; n++) {
  const page = await pdf.getPage(n)
  const base = page.getViewport({ scale: 1 })
  const scale = TARGET_WIDTH / base.width
  const viewport = page.getViewport({ scale })
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  await page.render({
    canvasContext: ctx,
    viewport,
    canvas,
    canvasFactory,
  }).promise

  const file = `page-${String(n).padStart(2, '0')}.png`
  const buf = canvas.toBuffer('image/png')
  await writeFile(path.join(outDir, file), buf)
  manifest.pages.push({
    file,
    width: canvas.width,
    height: canvas.height,
  })
  console.log(`wrote ${file} (${canvas.width}x${canvas.height}, ${(buf.length / 1024).toFixed(0)} KB)`)
  page.cleanup()
}

await writeFile(path.join(outDir, MANIFEST), JSON.stringify(manifest, null, 2))
try {
  pdf.cleanup?.()
} catch {
  /* ignore */
}
console.log(`done → ${path.relative(root, outDir)}/${MANIFEST}`)
console.log(`source kept: ${path.relative(root, pdfPath)}`)
