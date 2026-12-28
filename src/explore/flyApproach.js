import gsap from 'gsap'

/**
 * 把弧形靠近动画接到已有时间轴上（避免嵌套 paused 子轴播不出来）
 *
 * 远景轻浮 → 注意到观众 → 弧线靠近 → 侧面掠过（透视压窄）
 * → 转回正面 → 中央悬停轻摆
 *
 * @param {gsap.core.Timeline} tl
 * @param {number} at 开始时间
 * @param {ReturnType<import('./frontKite.js').createFrontKite>} kite
 * @param {{
 *   getCenter: () => ({ x: number, y: number }),
 *   screen: { width: number, height: number },
 *   endScale?: number,
 *   onUpdate?: () => void,
 * }} opts
 * @returns {number} 动画结束时间（绝对）
 */
export function appendKiteApproach(tl, at, kite, opts) {
  const endScale = opts.endScale ?? 2.4
  const w = opts.screen.width
  const h = opts.screen.height
  const center = () => opts.getCenter()

  const start = { x: w * 0.72, y: h * 0.22 }
  const arcA = { x: w * 0.88, y: h * 0.38 }
  const arcB = { x: w * 0.42, y: h * 0.52 }
  const pass = { x: w * 0.28, y: h * 0.44 }

  const pose = {
    u: 0,
    scale: 0.32,
    rot: -0.08,
    alpha: 0,
    floatY: 0,
  }

  kite.root.position.set(start.x, start.y)
  kite.root.scale.set(pose.scale)
  kite.root.rotation = pose.rot
  kite.root.alpha = 0
  kite.setViewPose({ yaw: 0.08, bank: 0.12 })

  kite.setString?.(false)

  function yawAt(u) {
    if (u < 0.12) return 0.06 + u * 0.4
    if (u < 0.55) {
      const t = (u - 0.12) / 0.43
      return 0.12 + easeInOut(t) * 0.82
    }
    if (u < 0.82) {
      const t = (u - 0.55) / 0.27
      return 0.94 - easeInOut(t) * 0.86
    }
    return Math.max(0, 0.08 * (1 - (u - 0.82) / 0.18))
  }

  function bankAt(u) {
    if (u < 0.2) return 0.1 + u * 0.5
    if (u < 0.55) return 0.2 + easeInOut((u - 0.2) / 0.35) * 0.55
    if (u < 0.85) return 0.75 - easeInOut((u - 0.55) / 0.3) * 0.7
    return Math.max(0, 0.05 * (1 - (u - 0.85) / 0.15))
  }

  function posAt(u) {
    const c = center()
    if (u <= 0.62) {
      return cubic(start, arcA, arcB, pass, u / 0.62)
    }
    const t = easeOutCubic((u - 0.62) / 0.38)
    return {
      x: pass.x + (c.x - pass.x) * t,
      y: pass.y + (c.y - pass.y) * t,
    }
  }

  function rotAt(u) {
    if (u < 0.55) return -0.16 + u * 0.05
    if (u < 0.78) return -0.12 + ((u - 0.55) / 0.23) * 0.22
    return 0.1 * (1 - (u - 0.78) / 0.22)
  }

  function applyPose() {
    const u = pose.u
    const p = posAt(u)
    kite.root.x = p.x
    kite.root.y = p.y + pose.floatY
    kite.root.scale.set(pose.scale)
    kite.root.rotation = pose.rot
    kite.root.alpha = pose.alpha
    kite.setViewPose({ yaw: yawAt(u), bank: bankAt(u) })
    kite.refreshString?.()
    opts.onUpdate?.()
  }

  // —— 0. 淡入 + 远处轻浮 ——
  tl.set(pose, { u: 0, scale: 0.32, rot: -0.08, alpha: 0, floatY: 0 }, at)
  tl.to(pose, { alpha: 1, duration: 0.55, ease: 'power1.out', onUpdate: applyPose }, at)
  tl.to(
    pose,
    {
      floatY: -7,
      duration: 0.7,
      ease: 'sine.inOut',
      yoyo: true,
      repeat: 1,
      onUpdate: applyPose,
    },
    at + 0.15,
  )

  // —— 1. 「注意到观众」——
  tl.to(
    pose,
    { rot: -0.16, duration: 0.45, ease: 'power2.out', onUpdate: applyPose },
    at + 1.35,
  )

  // —— 2. 弧线靠近（主段）——
  const flightAt = at + 1.85
  const flightDur = 4.2
  tl.to(
    pose,
    {
      u: 1,
      scale: endScale,
      duration: flightDur,
      ease: 'power2.inOut',
      onUpdate: () => {
        pose.rot = rotAt(pose.u)
        applyPose()
      },
    },
    flightAt,
  )

  // —— 3. 收回正面 + 轻悬停 ——
  const settleAt = flightAt + flightDur
  tl.to(
    pose,
    {
      rot: 0,
      floatY: 0,
      duration: 0.65,
      ease: 'power3.out',
      onUpdate: () => {
        kite.setViewPose({ yaw: 0, bank: 0.04 * (1 - pose.u) })
        applyPose()
      },
    },
    settleAt,
  )
  tl.to(
    pose,
    {
      floatY: -4,
      duration: 0.85,
      ease: 'sine.inOut',
      yoyo: true,
      repeat: 1,
      onUpdate: applyPose,
    },
    settleAt + 0.2,
  )
  tl.call(
    () => {
      const c = center()
      kite.root.position.set(c.x, c.y)
      kite.root.scale.set(endScale)
      kite.root.rotation = 0
      kite.root.alpha = 1
      kite.setViewPose({ yaw: 0, bank: 0 })
      kite.setString?.(false)
    },
    null,
    settleAt + 1.9,
  )

  return settleAt + 2.0
}

/**
 * 独立时间轴版本（给 director 用）；不再 paused，交给父轴控制
 * @param {ReturnType<import('./frontKite.js').createFrontKite>} kite
 * @param {Parameters<typeof appendKiteApproach>[3]} opts
 */
export function buildKiteApproachTimeline(kite, opts) {
  const tl = gsap.timeline()
  appendKiteApproach(tl, 0, kite, opts)
  return tl
}

/**
 * 旧版飞入（直线+简单旋转）— 保留可切换
 * @param {gsap.core.Timeline} tl
 * @param {import('pixi.js').Container} kiteRoot
 * @param {() => ({ x: number, y: number })} getCenter
 */
export function addLegacyFlyInTweens(tl, kiteRoot, getCenter) {
  tl.to(kiteRoot, { alpha: 1, duration: 0.45, ease: 'power1.out' }, 0)
  tl.to(
    kiteRoot,
    {
      x: () => getCenter().x,
      y: () => getCenter().y,
      duration: 2.6,
      ease: 'power3.inOut',
    },
    0,
  )
  tl.to(
    kiteRoot.scale,
    {
      x: 2.45,
      y: 2.45,
      duration: 2.6,
      ease: 'power2.inOut',
    },
    0,
  )
  tl.to(kiteRoot, { rotation: 0.18, duration: 1.1, ease: 'sine.out' }, 0.05)
  tl.to(kiteRoot, { rotation: 0, duration: 1.35, ease: 'power3.inOut' }, 1.15)
  tl.to(kiteRoot.scale, { x: 2.52, y: 2.52, duration: 0.35, ease: 'power1.out' })
  tl.to(kiteRoot.scale, { x: 2.4, y: 2.4, duration: 0.4, ease: 'power2.inOut' })
}

/**
 * @param {{ x: number, y: number }} p0
 * @param {{ x: number, y: number }} p1
 * @param {{ x: number, y: number }} p2
 * @param {{ x: number, y: number }} p3
 * @param {number} t
 */
function cubic(p0, p1, p2, p3, t) {
  const u = 1 - t
  const tt = t * t
  const uu = u * u
  const uuu = uu * u
  const ttt = tt * t
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  }
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3)
}
