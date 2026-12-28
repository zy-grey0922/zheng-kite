/**
 * 空壳占位页：标题 + 一句说明 + 返回
 * @param {{
 *   title: string,
 *   subtitle?: string,
 *   backLabel?: string,
 *   backTo?: string,
 *   sceneClass?: string,
 * }} opts
 * @param {{ go: (name: string) => void }} api
 */
export function mountPlaceholderPage(opts, api) {
  const {
    title,
    subtitle = '内容稍后补上，先留入口。',
    backLabel = '返回开场',
    backTo = 'opening',
    sceneClass = '',
  } = opts

  const page = document.createElement('div')
  page.className = `placeholder-page ${sceneClass}`.trim()
  page.innerHTML = `
    <button type="button" class="placeholder-page__back" data-action="back">${backLabel}</button>
    <div class="placeholder-page__body">
      <h1 class="placeholder-page__title">${title}</h1>
      <p class="placeholder-page__subtitle">${subtitle}</p>
    </div>
  `

  page.querySelector('[data-action="back"]')?.addEventListener('click', () => {
    api.go(backTo)
  })

  return page
}
