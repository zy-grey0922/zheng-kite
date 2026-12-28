/**
 * 万花筒风铃：进入后安静随机响，同一时间只播一条。
 * 须在用户点击「继续探索」时先 unlock，否则浏览器会拦自动播放。
 */

const CHIME_FILES = [
  '1.mp3',
  '2.mp3',
  '3.mp3',
  '12月28日.mp3',
  '12月28日(1).mp3',
  '12月28日(2).mp3',
  '12月28日(3).mp3',
]

const base = `${import.meta.env.BASE_URL}assets/audio/chimes/`
const urls = CHIME_FILES.map((name) => {
  // 只编码中文等，保留括号，避免静态服务路径对不上
  return `${base}${encodeURI(name)}`
})

let gestureUnlocked = false

/** 在用户点击开场时调用，解锁音频自动播放 */
export function unlockChimes() {
  if (gestureUnlocked) return
  gestureUnlocked = true
  try {
    const warm = new Audio(urls[0])
    warm.volume = 0.001
    void warm.play().then(() => {
      warm.pause()
      warm.removeAttribute('src')
      warm.load()
    }).catch(() => {
      gestureUnlocked = false
    })
  } catch {
    gestureUnlocked = false
  }
}

/**
 * @param {{
 *   volume?: number,
 *   minGapMs?: number,
 *   maxGapMs?: number,
 *   firstDelayMs?: number,
 * }} [opts]
 */
export function createChimePlayer(opts = {}) {
  const volume = opts.volume ?? 0.55
  const minGapMs = opts.minGapMs ?? 3500
  const maxGapMs = opts.maxGapMs ?? 9000
  const firstDelayMs = opts.firstDelayMs ?? 400

  let stopped = true
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null
  /** @type {HTMLAudioElement | null} */
  let current = null
  let lastIndex = -1
  /** @type {(() => void) | null} */
  let unlockHook = null

  function clearTimer() {
    if (timer != null) {
      clearTimeout(timer)
      timer = null
    }
  }

  function stopCurrent() {
    if (!current) return
    try {
      current.pause()
      current.removeAttribute('src')
      current.load()
    } catch {
      /* ignore */
    }
    current = null
  }

  function detachUnlockHook() {
    if (!unlockHook) return
    window.removeEventListener('pointerdown', unlockHook, true)
    window.removeEventListener('wheel', unlockHook, { capture: true })
    unlockHook = null
  }

  function armUnlockHook() {
    if (unlockHook || gestureUnlocked) return
    unlockHook = () => {
      unlockChimes()
      detachUnlockHook()
      if (!stopped) schedule(120)
    }
    window.addEventListener('pointerdown', unlockHook, true)
    window.addEventListener('wheel', unlockHook, { capture: true, passive: true })
  }

  function pickIndex() {
    if (urls.length <= 1) return 0
    let i = Math.floor(Math.random() * urls.length)
    if (i === lastIndex) i = (i + 1) % urls.length
    return i
  }

  function gapMs() {
    return minGapMs + Math.random() * (maxGapMs - minGapMs)
  }

  /** @param {number} delay */
  function schedule(delay) {
    clearTimer()
    if (stopped) return
    timer = setTimeout(() => {
      timer = null
      playOne()
    }, delay)
  }

  function playOne() {
    if (stopped || urls.length === 0) return
    if (current && !current.paused) return

    const i = pickIndex()
    lastIndex = i
    const audio = new Audio(urls[i])
    audio.preload = 'auto'
    audio.volume = volume
    current = audio

    const onDone = () => {
      if (current === audio) current = null
      if (!stopped) schedule(gapMs())
    }

    audio.addEventListener('ended', onDone, { once: true })
    audio.addEventListener(
      'error',
      () => {
        console.warn('[chimes] load failed', urls[i])
        if (current === audio) current = null
        if (!stopped) schedule(minGapMs)
      },
      { once: true },
    )

    audio.play().then(() => {
      detachUnlockHook()
    }).catch(() => {
      // 仍被拦：等下一次点击/滚轮再试
      if (current === audio) current = null
      armUnlockHook()
    })
  }

  return {
    start() {
      if (!stopped) return
      stopped = false
      if (!gestureUnlocked) armUnlockHook()
      schedule(firstDelayMs + Math.random() * 400)
    },
    stop() {
      stopped = true
      clearTimer()
      detachUnlockHook()
      stopCurrent()
    },
  }
}
