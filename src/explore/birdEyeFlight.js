/**
 * 方案二：横飞撞女孩 → 鸟群边散边聚成更大风筝 → 同画布融进万花筒
 */

import {
  generateFlightPathToTarget,
  runOpeningKitePathFlight,
} from './pathFlight.js'
import { sampleKiteFormation } from './formationShapes.js'
import { createKaleidoscope } from './kaleidoscope.js'
import { scrollPaletteBlueWhite } from './palettes.js'

/** 融进万花筒即用新蓝白色板（不再用开场 mood 旧色） */
const OPENING_KALEIDO_COLORS = scrollPaletteBlueWhite

/**
 * @param {import('pixi.js').Application} app
 * @param {ReturnType<import('../kite.js').createKite>} kite
 * @param {{
 *   root: { alpha: number },
 *   startChoreography: (opts?: object) => void,
 *   ensureCount: (n: number, opts?: object) => void,
 *   setFormation: (pts: { x: number, y: number }[], opts?: object) => void,
 *   snapFormation?: () => void,
 * }} birds
 * @param {{
 *   getHitPoint: () => { x: number, y: number },
 *   setFollowEnabled?: (on: boolean) => void,
 *   setFollowBoost?: (mul: number) => void,
 *   setFollowTarget?: (x: number | null) => void,
 *   root?: { alpha: number },
 * }} [girl]
 * @param {{
 *   onMeltProgress?: (t: number) => void,
 * }} [hooks]
 * @returns {Promise<{
 *   x: number,
 *   y: number,
 *   scale: number,
 *   kaleido: ReturnType<typeof createKaleidoscope> | null,
 * }>}
 */
export async function playBirdEyeFlight(app, kite, birds, girl, hooks = {}) {
  const center = {
    x: app.screen.width * 0.5,
    y: app.screen.height * 0.46,
  }

  // 女孩全程不停：路上追风筝，出画后相向冲撞
  let impactHit =
    girl?.getHitPoint?.() ??
    ({
      x: app.screen.width * 0.5,
      y: app.screen.height * 0.72,
    })

  kite.setPointer(kite.bodyState.x, kite.bodyState.y)
  kite.setPointerInputEnabled(false)
  girl?.setFollowEnabled?.(true)
  girl?.setFollowBoost?.(1)

  // 先藏鸟：前一小段只有风筝
  birds.root.alpha = 0
  const countStart = 36
  const countEnd = 175
  /** 0～soloEnd：纯风筝；soloEnd～morphEnd：渐渐变成鸟群 */
  const soloEnd = 0.16
  const morphEnd = 0.36

  const kiteStartAlpha = kite.root.alpha > 0.05 ? kite.root.alpha : 1
  kite.root.alpha = kiteStartAlpha

  let prevRot = kite.bodyState.rotation
  let turnEnergy = 0
  let choreoStarted = false
  let rushSnapped = false

  const flightEnd = await runOpeningKitePathFlight(app, kite, {
    screen: { width: app.screen.width, height: app.screen.height },
    end: impactHit,
    finishMode: 'direct',
    scaleStyle: 'grow',
    scalePeak: 1.45,
    pathFactory: (start, screen, tip) =>
      generateFlightPathToTarget(start, screen, tip, impactHit),
    getEnd: () => girl?.getHitPoint?.() ?? impactHit,
    onProgress({ phase, overall, edgeX }) {
      // 出画后：女孩先追到出画侧远边；入画后恢复跟风筝，速度不突变
      if (phase === 'edgeChase') {
        if (edgeX != null) girl?.setFollowTarget?.(edgeX)
        girl?.setFollowBoost?.(1.15)
        rushSnapped = false
      } else if (phase === 'rush') {
        girl?.setFollowTarget?.(null)
        // 正常追风筝方向，不要突然加速
        girl?.setFollowBoost?.(1)
      } else {
        girl?.setFollowTarget?.(null)
        girl?.setFollowBoost?.(1)
      }

      const rot = kite.bodyState.rotation
      let dRot = rot - prevRot
      while (dRot > Math.PI) dRot -= Math.PI * 2
      while (dRot < -Math.PI) dRot += Math.PI * 2
      prevRot = rot
      turnEnergy = turnEnergy * 0.91 + Math.min(0.18, Math.abs(dRot) * 9)
      // 冲刺段收紧队形
      const impactT = Math.max(0, Math.min(1, (overall - 0.75) / 0.25))
      const stabilize = impactT * impactT
      const turnScatter =
        Math.min(0.35, turnEnergy * 0.9) * (1 - stabilize * 0.92)

      // —— 阶段：纯风筝 → 渐变鸟群 → 整群保持风筝形 ——
      if (overall < soloEnd) {
        kite.root.alpha = kiteStartAlpha
        birds.root.alpha = 0
        return
      }

      if (!choreoStarted) {
        choreoStarted = true
        birds.startChoreography({
          count: countStart,
          breath: 3.5,
          follow: 5.2,
          sizeMul: 1.4,
        })
      }

      const morphT = Math.min(1, (overall - soloEnd) / (morphEnd - soloEnd))
      // 风筝渐隐、鸟群渐显（重叠一小段）
      kite.root.alpha = kiteStartAlpha * (1 - morphT * morphT)
      birds.root.alpha = Math.min(1, morphT * 1.15)

      const count = Math.round(
        countStart +
          (countEnd - countStart) *
            Math.min(1, morphT * 0.55 + (overall - soloEnd) * 0.7),
      )
      birds.ensureCount(count, { sizeMul: 1.4 })

      // 整群贴菱形；撞击段更稳、角更尖
      const formScale = kite.root.scale.x || 1
      const justRush = phase === 'rush' && !rushSnapped
      if (justRush) rushSnapped = true
      birds.setFormation(
        sampleKiteFormation(kite.bodyState, formScale, count, {
          loose: (0.16 + turnScatter * 0.08) * (1 - stabilize * 0.75),
          spill: turnScatter * 0.1 * (1 - stabilize),
          sharp: 0.4 + stabilize * 0.55,
        }),
        {
          breath: (2.4 + turnScatter * 1.6) * (1 - stabilize * 0.6),
          follow: (phase === 'path' ? 5.8 : 4.2) + stabilize * 3.2,
          scatter: turnScatter * 0.42 * (1 - stabilize),
          // 对侧入画首帧：鸟群跟风筝一起瞬移，别从同侧滑回来
          snap: justRush || phase === 'edgeChase',
        },
      )
    },
  })

  // 撞上后才停住并淡出
  impactHit = girl?.getHitPoint?.() ?? impactHit
  girl?.setFollowTarget?.(null)
  girl?.setFollowBoost?.(1)
  girl?.setFollowEnabled?.(false)

  kite.root.alpha = 0
  if (girl?.root) fadePixi(app, girl.root, 0.7)
  const kaleido = await scatterToBigKite(
    app,
    birds,
    impactHit,
    center,
    countEnd,
    hooks,
  )

  return {
    x: center.x,
    y: center.y,
    scale: flightEnd.scale,
    kaleido,
  }
}

/**
 * 边散边聚成更大风筝 → 稍停 → 变色并同画布融进万花筒
 * @param {import('pixi.js').Application} app
 * @param {{ setFormation: Function, ensureCount?: Function, setSwapBlend?: Function, root: { alpha: number } }} birds
 * @param {{ x: number, y: number }} origin
 * @param {{ x: number, y: number }} center
 * @param {number} count
 * @param {{ onMeltProgress?: (t: number) => void }} [hooks]
 * @returns {Promise<ReturnType<typeof createKaleidoscope> | null>}
 */
function scatterToBigKite(app, birds, origin, center, count, hooks = {}) {
  const gatherDur = 2.1
  const holdDur = 0.55
  const meltDur = 1.05
  let t = 0
  let phaseT = 0
  /** @type {'gather' | 'hold' | 'toKaleido'} */
  let phase = 'gather'
  birds.ensureCount?.(count, { sizeMul: 1.45 })

  // 比撞击时明显更大的菱形风筝（约占短边 ~0.55）
  const formScale = Math.max(
    2.8,
    Math.min(4.6, (Math.min(app.screen.width, app.screen.height) * 0.55) / 150),
  )

  /** @type {{
   *   x: number, y: number, rotation: number,
   *   halfW: number, topH: number, bottomH: number,
   * }} */
  const bigBody = {
    x: center.x,
    y: center.y,
    rotation: -0.12,
    halfW: 34,
    topH: 56,
    bottomH: 108,
  }

  /** @type {{ ang: number, dist: number }[]} */
  const seeds = []
  for (let i = 0; i < count; i++) {
    seeds.push({
      ang: (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45,
      dist: 90 + Math.random() * 150 + (i % 5) * 14,
    })
  }

  /** @type {{ ang: number, dist: number }[]} */
  const meltSeeds = []
  for (let i = 0; i < count; i++) {
    meltSeeds.push({
      ang: (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4,
      dist:
        Math.min(app.screen.width, app.screen.height) *
        (0.2 + Math.random() * 0.45),
    })
  }

  let idleT = 0
  let flashed = false
  /** @type {ReturnType<typeof createKaleidoscope> | null} */
  let kaleido = null

  /**
   * @param {number} time
   * @param {number} [scaleMul=1]
   */
  function kitePts(time, scaleMul = 1) {
    const sway = Math.sin(time * 1.4) * 0.035
    bigBody.rotation = -0.12 + sway
    bigBody.x = center.x + Math.sin(time * 0.9) * 6
    bigBody.y = center.y + Math.cos(time * 0.7) * 4
    return sampleKiteFormation(bigBody, formScale * scaleMul, count, {
      loose: 0.1,
      spill: 0,
      sharp: 0.85,
    })
  }

  return new Promise((resolve) => {
    const onTick = () => {
      const dt = Math.min(app.ticker.deltaMS / 1000, 0.05)

      if (phase === 'gather') {
        t = Math.min(1, t + dt / gatherDur)
        const burst = Math.min(1, t / 0.26)
        const burstE = 1 - Math.pow(1 - burst, 1.8)
        const pull = t * t * (3 - 2 * t)
        // 聚拢过程中风筝逐渐变大
        const grow = 0.55 + pull * 0.45
        const kite = kitePts(t * 2.2, grow)
        const pts = seeds.map((s, i) => {
          const kx = kite[i] ?? kite[kite.length - 1]
          const sx =
            origin.x +
            Math.cos(s.ang) * s.dist * burstE +
            (center.x - origin.x) * pull * 0.12
          const sy =
            origin.y +
            Math.sin(s.ang) * s.dist * burstE * 0.88 +
            (center.y - origin.y) * pull * 0.12
          return {
            x: sx + (kx.x - sx) * pull,
            y: sy + (kx.y - sy) * pull,
          }
        })
        birds.setFormation(pts, {
          breath: 9 * (1 - pull) + 1.8 * pull,
          follow: 3.8 + pull * 2.2,
          scatter: Math.max(0, 0.8 * (1 - pull)),
        })
        if (t >= 1) {
          phase = 'hold'
          phaseT = 0
        }
        return
      }

      idleT += dt
      phaseT += dt

      if (phase === 'hold') {
        birds.setFormation(kitePts(idleT, 1), {
          breath: 1.1,
          follow: 7.2,
          scatter: 0,
        })
        if (phaseT >= holdDur) {
          phase = 'toKaleido'
          phaseT = 0
        }
      } else if (phase === 'toKaleido') {
        const e = Math.min(1, phaseT / meltDur)
        const ease = 1 - Math.pow(1 - e, 2.2)

        if (!flashed) {
          flashed = true
          // 同画布拉起万花筒：中心与聚拢风筝一致（0.46），避免上下两个心
          kaleido = createKaleidoscope(app, { centerYRatio: 0.46 })
          kaleido.setColors(OPENING_KALEIDO_COLORS)
          kaleido.setProgress(0.1)
          kaleido.setAlphaCap(0)
          kaleido.root.visible = true
          app.renderer.background.color = OPENING_KALEIDO_COLORS.bg
          document.body.style.background = `#${OPENING_KALEIDO_COLORS.bg
            .toString(16)
            .padStart(6, '0')}`
        }

        const base = kitePts(idleT, 1 - ease * 0.15)
        const pts = meltSeeds.map((s, i) => {
          const b = base[i] ?? center
          return {
            x: b.x + Math.cos(s.ang) * s.dist * ease,
            y: b.y + Math.sin(s.ang) * s.dist * ease,
          }
        })
        birds.setFormation(pts, {
          breath: 2.2 + ease * 5,
          follow: 5.5,
          scatter: 0.12 + ease * 0.55,
        })
        birds.root.alpha = Math.max(0, 1 - ease * 1.05)

        if (kaleido) {
          kaleido.setProgress(0.1 + ease * 0.35)
          kaleido.setAlphaCap(Math.min(1, ease * 1.2))
          kaleido.tick(dt)
        }
        hooks.onMeltProgress?.(ease)

        if (e >= 1) {
          if (kaleido) kaleido.setAlphaCap(1)
          hooks.onMeltProgress?.(1)
          app.ticker.remove(onTick)
          resolve(kaleido)
        }
      }
    }
    app.ticker.add(onTick)
  })
}

/**
 * @param {import('pixi.js').Application} pixi
 * @param {{ alpha: number }} node
 * @param {number} dur
 */
function fadePixi(pixi, node, dur) {
  let t = 0
  const a0 = node.alpha
  return new Promise((resolve) => {
    const tick = () => {
      const dt = Math.min(pixi.ticker.deltaMS / 1000, 0.05)
      t = Math.min(1, t + dt / dur)
      node.alpha = a0 * (1 - t)
      if (t >= 1) {
        pixi.ticker.remove(tick)
        resolve()
      }
    }
    pixi.ticker.add(tick)
  })
}
