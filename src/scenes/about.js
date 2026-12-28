import { unlockChimes } from '../audio/chimes.js'

/** 关于我 */
export function createAboutScene() {
  /** @type {HTMLElement | null} */
  let page = null

  return {
    /**
     * @param {HTMLElement} root
     * @param {{ go: (name: string) => void }} api
     */
    mount(root, api) {
      page = document.createElement('div')
      page.className = 'about-page'
      page.innerHTML = `
        <button type="button" class="about-page__back" data-action="back">返回</button>
        <div class="about-page__scroll">
          <article class="about-page__article">
            <header class="about-page__hero">
              <h1 class="about-page__greeting">你好，很高兴认识你。</h1>
              <p>我是一个喜欢观察、想象和不断尝试的人。</p>
              <p>目前就读于工业设计专业，主要关注游戏设计、视觉表达与交互体验。比起局限在某一种创作形式里，我更喜欢在不同领域之间寻找联系，把一些看似平常的事物变成新的想法。</p>
              <p>有时是一个奇怪的念头，有时是一种颜色、一段声音，或者一个偶然注意到的细节。我喜欢顺着这些灵感继续探索，看看它们最终能够变成什么。</p>
            </header>

            <section class="about-page__section">
              <p class="about-page__eyebrow">WHAT I LOVE</p>
              <h2>我感兴趣的事物</h2>

              <h3>Games &amp; Animation｜游戏与动画</h3>
              <p>喜欢游戏和动画带来的沉浸感，也着迷于角色、故事、场景与世界观的构建。我尤其喜欢那些拥有独特氛围、细腻情感和鲜明视觉语言的作品。</p>

              <h3>Visual Arts｜视觉艺术</h3>
              <p>喜欢色彩丰富、富有想象力的视觉表达。从绘画、插画到几何图案与不同形式的视觉实验，我总是很容易被有趣的形态和氛围吸引。</p>

              <h3>Interaction &amp; Experiment｜交互与实验</h3>
              <p>对人与物、声音、动作之间的关系感兴趣。喜欢尝试不同的媒介和交互方式，探索一个想法除了被观看，还能如何被体验。</p>
            </section>

            <section class="about-page__section">
              <p class="about-page__eyebrow">HOW I CREATE</p>
              <h2>我的创作方式</h2>
              <p>我喜欢从观察和联想开始，再通过不断尝试，让模糊的想法逐渐变成具体的作品。</p>
              <p>有时从一个游戏机制出发，有时从一个视觉意象开始，也可能只是想验证一个有趣的可能性。</p>
              <p>我享受从构思、实验到实现的过程，也愿意在过程中不断调整方向。</p>
            </section>

            <section class="about-page__section">
              <p class="about-page__eyebrow">A FEW THINGS I LIKE</p>
              <h2>一些喜欢的东西</h2>
              <ul class="about-page__list">
                <li><strong>Animation</strong>：喜欢《利兹与青鸟》《NANA》等作品。</li>
                <li><strong>Art</strong>：喜欢莫奈、毕沙罗的绘画，以及色彩和光影带来的感受。</li>
                <li><strong>Stories</strong>：喜欢有细腻人物关系、复杂情感和独特叙事氛围的故事。</li>
                <li><strong>Little Discoveries</strong>：喜欢那些偶然发现、难以归类，却让人忍不住想继续探索的事物。</li>
              </ul>
            </section>

            <section class="about-page__section">
              <p class="about-page__eyebrow">CURRENTLY EXPLORING</p>
              <h2>正在探索</h2>
              <p>游戏设计、交互叙事、角色与场景创作，以及不同媒介之间的结合。</p>
              <p>我还在寻找自己最喜欢的表达方式，也期待把更多想法变成真实的作品。</p>
              <p class="about-page__closing">Always curious, always exploring.</p>
            </section>
          </article>
        </div>
      `

      page.querySelector('[data-action="back"]')?.addEventListener('click', () => {
        unlockChimes()
        api.go('opening')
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
