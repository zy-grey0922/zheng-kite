/**
 * 读取色块原图 → ImageData + 内容包围盒
 * @param {string} url
 */
export async function loadMosaicSource(url) {
  const img = await loadImage(url)
  const w = img.naturalWidth || img.width
  const h = img.naturalHeight || img.height
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('2d context unavailable')
  ctx.drawImage(img, 0, 0)
  const imageData = ctx.getImageData(0, 0, w, h)
  const bounds = findContentBounds(imageData)
  return { width: w, height: h, imageData, bounds }
}

/**
 * @param {string} url
 * @returns {Promise<HTMLImageElement>}
 */
function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Failed to load ${url}`))
    img.src = url
  })
}

/**
 * 非近黑像素的包围盒（归一化 0..1）
 * @param {ImageData} data
 */
function findContentBounds(data) {
  const { width: w, height: h, data: px } = data
  let minX = w
  let minY = h
  let maxX = 0
  let maxY = 0
  let found = false
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const r = px[i]
      const g = px[i + 1]
      const b = px[i + 2]
      const a = px[i + 3]
      if (a < 20) continue
      if (r + g + b < 40) continue
      found = true
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (!found) {
    return { x0: 0, y0: 0, x1: 1, y1: 1 }
  }
  const padX = (maxX - minX) * 0.04
  const padY = (maxY - minY) * 0.04
  return {
    x0: Math.max(0, (minX - padX) / w),
    y0: Math.max(0, (minY - padY) / h),
    x1: Math.min(1, (maxX + padX) / w),
    y1: Math.min(1, (maxY + padY) / h),
  }
}
