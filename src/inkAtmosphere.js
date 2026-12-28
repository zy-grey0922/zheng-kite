import { Container, Filter, Graphics, Sprite, Texture, TilingSprite } from 'pixi.js'
import { createBrushedCrayonWash } from './paperTexture.js'

/**
 * 复刻 personal-website/openingAtmosphere：
 * GLSL domain-warp 流体晕染 + flow-field 颗粒
 * 额外：彩铅/蜡笔刷纹叠层；风筝扰动流动
 */
export const INK = {
  /** 整体形态变化更慢 */
  TIME_SCALE: 0.26,
  WARP: 0.68,
  SCALE: 1.85,
  /** 空隙更大 → 蓝白对比较强；gain 抬高 → 墨色更实 */
  WHITE_BIAS: 0.44,
  COLOR_GAIN: 0.72,
  GRAIN_COUNT: 96,
  GRAIN_SPEED: 16,
  FLOW_BLEND: 0.045,
  TRAIL_RATIO: 0.22,
  TRAIL_LEN: 6,
  MARGIN: 48,
  /** 风筝扰动：慢、软，墨色慢慢被拨开 */
  KITE_RADIUS_MUL: 1.85,
  KITE_PUSH: 0.26,
  KITE_SHADER_WARP: 0.1,
  /** 风筝 uniform 跟手滞后（越小越慢跟上） */
  KITE_LAG: 0.028,
  /** mood：白鸟配 — 近白颗粒；swap：蓝鸟配 — 天蓝颗粒 */
  GRAIN_COLORS_MOOD: [0xffffff, 0xffffff, 0xf8fbfe, 0xeef5fb, 0xd8e8f6],
  GRAIN_COLORS_SWAP: [0xc9e4fa, 0xaed6f4, 0x8ec8e8, 0x7eb6e8, 0x6aa8dc],
}

/** Pixi v8 default filter vertex (GLSL ES 3.0) */
const FILTER_VERT = `
in vec2 aPosition;
out vec2 vTextureCoord;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord(void) {
  return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void) {
  gl_Position = filterVertexPosition();
  vTextureCoord = filterTextureCoord();
}
`

const FLUID_FRAG = `
precision highp float;
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uTime;
uniform float uWarp;
uniform float uScale;
uniform float uWhiteBias;
uniform float uColorGain;
uniform float uAspect;
uniform float uSwap;
uniform vec3 uPaper;
uniform vec3 uInkMain;
uniform vec3 uInkMid;
uniform vec3 uInkDeep;
uniform vec2 uKiteUv;
uniform vec2 uKiteVel;
uniform float uKiteStr;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = vTextureCoord;
  vec2 p = (uv - 0.5) * vec2(uAspect, 1.0) * uScale;
  float t = uTime;

  // 风筝附近：慢、软的域扭曲（滞后强度由 JS 侧 uKiteStr 再压）
  vec2 kDelta = (uv - uKiteUv) * vec2(uAspect, 1.0);
  float kDist = length(kDelta);
  float kFall = smoothstep(0.36, 0.06, kDist) * uKiteStr;
  vec2 kPush = normalize(kDelta + 1e-4) * kFall * 0.07
    + uKiteVel * kFall * 0.05;

  vec2 t1 = vec2(t * 0.13, t * -0.08);
  vec2 t2 = vec2(t * -0.06, t * 0.11);
  vec2 t3 = vec2(t * 0.037, t * 0.053);

  vec2 q = vec2(
    fbm(p + t1 + kPush * 0.55),
    fbm(p + vec2(5.2, 1.3) + t2 + kPush.yx * 0.4)
  );
  vec2 r = vec2(
    fbm(p + uWarp * 4.2 * q + vec2(1.7, 9.2) + t3),
    fbm(p + uWarp * 4.2 * q + vec2(8.3, 2.8) - t1 * 0.55)
  );
  vec2 warped = p + uWarp * 3.8 * r + kPush * 0.65;

  float n1 = fbm(warped);
  float n2 = fbm(warped * 1.4 + vec2(2.1, -3.4) + t2 * 0.45);
  float n3 = fbm(warped * 0.65 - r * 0.55 + t3);

  // 过渡带宽收窄 → 流动边缘更清晰
  float field = n1 * 0.62 + n2 * 0.38;
  float cover = smoothstep(uWhiteBias, uWhiteBias + 0.20, field);
  cover *= smoothstep(0.22, 0.48, n3 + 0.12);

  float filament = smoothstep(0.46, 0.54, n2) * smoothstep(0.60, 0.50, n2);
  cover = clamp(cover + filament * 0.22 + kFall * 0.04, 0.0, 1.0);
  // 边缘再压一档，中间更实、外缘更快掉
  cover = pow(cover, 0.82);

  // mood(0)：用 uPaper / uInk*（默认同第 0 层天蓝）；swap(1)：白底 + 天蓝墨
  // 第 1 层眨眼换色时只改 uPaper / uInk*，保留水墨流动
  vec3 paperMood = uPaper;
  vec3 paperSwap = vec3(1.0, 1.0, 1.0);
  vec3 paper = mix(paperMood, paperSwap, uSwap);

  vec3 inkMainMood = uInkMain;
  vec3 inkMidMood = uInkMid;
  vec3 inkDeepMood = uInkDeep;
  vec3 inkCyanMood = mix(uInkMid, uInkDeep, 0.35);

  vec3 inkMainSwap = vec3(0.62, 0.80, 0.94);
  vec3 inkMidSwap = vec3(0.50, 0.70, 0.88);
  vec3 inkDeepSwap = vec3(0.32, 0.52, 0.74);
  vec3 inkCyanSwap = vec3(0.62, 0.84, 0.88);

  vec3 inkMain = mix(inkMainMood, inkMainSwap, uSwap);
  vec3 inkMid = mix(inkMidMood, inkMidSwap, uSwap);
  vec3 inkDeep = mix(inkDeepMood, inkDeepSwap, uSwap);
  vec3 inkCyan = mix(inkCyanMood, inkCyanSwap, uSwap);

  // 层次：蓝过渡 / 深蓝保留
  float midMask = smoothstep(0.55, 0.78, n2) * 0.28;
  float deepMask = smoothstep(0.72, 0.92, n1) * smoothstep(0.35, 0.7, n3) * 0.26;
  float cyanMask = smoothstep(0.90, 0.99, n3) * 0.04;
  vec3 tint = mix(inkMain, inkMid, midMask);
  tint = mix(tint, inkDeep, deepMask);
  tint = mix(tint, inkCyan, cyanMask);

  // 稀疏纯白晕染芯（与风筝帆面同色 #ffffff）
  // 低频岛状 + 窄阈值 → 零星几块，不吞蓝层次
  float isle = fbm(warped * 0.55 + vec2(3.1, -2.4) + t3 * 0.35);
  float isle2 = fbm(warped * 0.9 + vec2(-4.2, 5.7) - t1 * 0.2);
  float pureIsle = smoothstep(0.72, 0.86, isle) * smoothstep(0.55, 0.78, isle2);
  pureIsle *= smoothstep(0.28, 0.62, cover);
  // mood / swap 都点缀一点纯白（swap 上是白底里的高光絮）
  float pureAmt = mix(0.92, 0.55, uSwap) * pureIsle;
  vec3 kiteWhite = vec3(1.0, 1.0, 1.0);
  tint = mix(tint, kiteWhite, pureAmt);

  float alpha = clamp(cover * uColorGain, 0.0, 1.0);
  // 纯白芯处略抬覆盖，保证落地就是实白
  alpha = max(alpha, pureAmt * 0.95);
  vec3 rgb = mix(paper, tint, alpha);
  rgb = mix(rgb, kiteWhite, pureAmt * 0.9);
  finalColor = vec4(rgb, 1.0);
}
`

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}

function valueNoise2(x, y) {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2(x0, y0)
  const b = hash2(x0 + 1, y0)
  const c = hash2(x0, y0 + 1)
  const d = hash2(x0 + 1, y0 + 1)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

function flowAngle(x, y, time) {
  const s = 0.0026
  const n1 = valueNoise2(x * s + time * 0.31, y * s - time * 0.22)
  const n2 = valueNoise2(x * s * 1.8 - time * 0.17, y * s * 1.8 + time * 0.26)
  return (n1 * 1.35 + n2 * 0.85) * Math.PI * 2
}

function rand(a, b) {
  return a + Math.random() * (b - a)
}

/**
 * @param {import('pixi.js').Application} app
 * @param {import('pixi.js').Container} parent
 * @param {{
 *   washDark?: { r: number, g: number, b: number },
 *   washLight?: { r: number, g: number, b: number },
 * }} [opts]
 */
export function createInkAtmosphere(app, parent, opts = {}) {
  const root = new Container()
  root.label = 'ink-atmosphere'
  root.eventMode = 'none'
  parent.addChild(root)

  const plate = new Sprite(Texture.WHITE)
  plate.eventMode = 'none'
  root.addChild(plate)

  // 恢复参考图式彩铅刷痕：multiply + 可见斜向排线
  const crayonTex = createBrushedCrayonWash(
    opts.washDark ?? { r: 168, g: 196, b: 222 },
    opts.washLight ?? { r: 232, g: 240, b: 248 },
    256,
  )
  const crayon = new TilingSprite({
    texture: crayonTex,
    width: app.screen.width,
    height: app.screen.height,
  })
  crayon.eventMode = 'none'
  crayon.tileScale.set(1.05)
  crayon.blendMode = 'multiply'
  crayon.alpha = 0.5
  root.addChild(crayon)

  /** @type {Filter | null} */
  let fluidFilter = null
  try {
    fluidFilter = Filter.from({
      gl: {
        vertex: FILTER_VERT,
        fragment: FLUID_FRAG,
      },
      resources: {
        fluidUniforms: {
          uTime: { value: 0, type: 'f32' },
          uWarp: { value: INK.WARP, type: 'f32' },
          uScale: { value: INK.SCALE, type: 'f32' },
          uWhiteBias: { value: INK.WHITE_BIAS, type: 'f32' },
          uColorGain: { value: INK.COLOR_GAIN, type: 'f32' },
          uAspect: {
            value: app.screen.width / Math.max(1, app.screen.height),
            type: 'f32',
          },
          uSwap: { value: 0, type: 'f32' },
          uPaper: { value: [0.675, 0.835, 0.955], type: 'vec3<f32>' },
          uInkMain: { value: [1.0, 1.0, 1.0], type: 'vec3<f32>' },
          uInkMid: { value: [0.78, 0.88, 0.96], type: 'vec3<f32>' },
          uInkDeep: { value: [0.36, 0.56, 0.78], type: 'vec3<f32>' },
          uKiteUv: { value: [0.5, 0.5], type: 'vec2<f32>' },
          uKiteVel: { value: [0, 0], type: 'vec2<f32>' },
          uKiteStr: { value: 0, type: 'f32' },
        },
      },
    })
    plate.filters = [fluidFilter]
  } catch (err) {
    console.warn('[inkAtmosphere] fluid shader init failed', err)
    fluidFilter = null
  }

  const grainG = new Graphics()
  grainG.eventMode = 'none'
  root.addChild(grainG)

  /** @type {Grain[]} */
  const grains = []
  let viewW = app.screen.width
  let viewH = app.screen.height
  let t = 0
  let swapT = 0
  let active = true
  /** @type {{
   *   x: number, y: number, rotation: number,
   *   vx: number, vy: number,
   *   halfW: number, topH: number, bottomH: number,
   * } | null} */
  let kiteBody = null
  /** 合成命中量：给鸟群触发用（对齐烟雾粒子阈值量级） */
  let lastKiteHits = 0
  /** 风筝扰动平滑态（滞后跟手） */
  let kiteUvX = 0.5
  let kiteUvY = 0.5
  let kiteVelX = 0
  let kiteVelY = 0
  let kiteStr = 0

  function grainPalette() {
    return swapT >= 0.5 ? INK.GRAIN_COLORS_SWAP : INK.GRAIN_COLORS_MOOD
  }

  function ensureGrains() {
    while (grains.length < INK.GRAIN_COUNT) {
      grains.push({
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 1,
        rot: 0,
        alpha: 0.2,
        color: 0xffffff,
        kind: 0,
        trail: false,
        history: [],
        phase: 0,
      })
    }
  }

  function resetGrain(g) {
    const colors = grainPalette()
    g.x = rand(0, viewW)
    g.y = rand(0, viewH)
    g.vx = 0
    g.vy = 0
    g.size = rand(0.7, 3.2)
    g.rot = rand(0, Math.PI * 2)
    g.alpha = rand(0.1, 0.3)
    g.color = colors[(Math.random() * colors.length) | 0]
    g.kind = (Math.random() * 3) | 0
    g.trail = Math.random() < INK.TRAIL_RATIO
    g.history.length = 0
    g.phase = rand(0, Math.PI * 2)
  }

  function recolorGrains() {
    const colors = grainPalette()
    for (const g of grains) {
      g.color = colors[(Math.random() * colors.length) | 0]
    }
  }

  function layoutGrains() {
    ensureGrains()
    for (const g of grains) resetGrain(g)
  }

  function wrapGrain(g) {
    const m = INK.MARGIN
    if (g.x < -m) g.x = viewW + m
    else if (g.x > viewW + m) g.x = -m
    if (g.y < -m) g.y = viewH + m
    else if (g.y > viewH + m) g.y = -m
  }

  /**
   * 风筝椭圆局部推流
   * @param {number} x
   * @param {number} y
   */
  function kiteFlowAt(x, y) {
    if (!kiteBody) return { fx: 0, fy: 0, inside: false }
    const k = kiteBody
    const cos = Math.cos(k.rotation)
    const sin = Math.sin(k.rotation)
    const dx = x - k.x
    const dy = y - k.y
    const lx = dx * cos + dy * sin
    const ly = -dx * sin + dy * cos
    const hw = Math.max(8, k.halfW) * INK.KITE_RADIUS_MUL
    const hh =
      Math.max(8, (k.topH + k.bottomH) * 0.5) * INK.KITE_RADIUS_MUL
    const nx = lx / hw
    const ny = ly / hh
    const d2 = nx * nx + ny * ny
    if (d2 > 1.35) return { fx: 0, fy: 0, inside: false }
    const fall = Math.max(0, 1 - Math.sqrt(Math.min(1.35, d2)) / 1.35)
    const spd = Math.hypot(k.vx, k.vy)
    const push = (4 + spd * INK.KITE_PUSH) * fall
    // 沿速度轻推 + 径向轻拨（明显慢于旧版）
    const fx = k.vx * fall * INK.KITE_PUSH * 0.45 + nx * push * 0.18
    const fy = k.vy * fall * INK.KITE_PUSH * 0.45 + ny * push * 0.18
    return { fx, fy, inside: d2 <= 1 }
  }

  function paintGrains() {
    grainG.clear()
    for (const g of grains) {
      if (!g.trail || g.history.length < 2) continue
      for (let i = 1; i < g.history.length; i += 1) {
        const a = g.history[i - 1]
        const b = g.history[i]
        grainG.moveTo(a.x, a.y)
        grainG.lineTo(b.x, b.y)
        grainG.stroke({
          width: Math.max(0.45, g.size * 0.32),
          color: g.color,
          alpha: (i / g.history.length) * g.alpha * 0.5,
        })
      }
    }
    for (const g of grains) {
      const s = g.size
      const c = Math.cos(g.rot)
      const sn = Math.sin(g.rot)
      if (g.kind === 1) {
        const len = s * 3.0
        const thick = Math.max(0.4, s * 0.26)
        const dx = c * len
        const dy = sn * len
        const px = -sn * thick
        const py = c * thick
        grainG.moveTo(g.x - dx + px, g.y - dy + py)
        grainG.lineTo(g.x + dx + px, g.y + dy + py)
        grainG.lineTo(g.x + dx - px, g.y + dy - py)
        grainG.lineTo(g.x - dx - px, g.y - dy - py)
        grainG.closePath()
        grainG.fill({ color: g.color, alpha: g.alpha * 0.8 })
      } else if (g.kind === 2) {
        const r = s * 0.65
        grainG.moveTo(g.x + r * 0.8, g.y)
        grainG.lineTo(g.x + r * 0.15, g.y + r * 0.7)
        grainG.lineTo(g.x - r * 0.7, g.y + r * 0.1)
        grainG.lineTo(g.x - r * 0.2, g.y - r * 0.65)
        grainG.closePath()
        grainG.fill({ color: g.color, alpha: g.alpha })
      } else {
        grainG.moveTo(g.x + c * s, g.y + sn * s)
        grainG.lineTo(
          g.x - sn * s * 0.7 - c * s * 0.3,
          g.y + c * s * 0.7 - sn * s * 0.3,
        )
        grainG.lineTo(
          g.x + sn * s * 0.55 - c * s * 0.4,
          g.y - c * s * 0.55 - sn * s * 0.4,
        )
        grainG.closePath()
        grainG.fill({ color: g.color, alpha: g.alpha })
      }
    }
  }

  function syncUniforms() {
    const u = fluidFilter?.resources?.fluidUniforms?.uniforms
    if (!u) return
    u.uAspect = viewW / Math.max(1, viewH)
    u.uWarp = INK.WARP
    u.uScale = INK.SCALE
    u.uWhiteBias = INK.WHITE_BIAS
    u.uColorGain = INK.COLOR_GAIN
    u.uSwap = swapT
  }

  function resize(w = app.screen.width, h = app.screen.height) {
    viewW = w
    viewH = h
    plate.width = w
    plate.height = h
    crayon.width = w
    crayon.height = h
    syncUniforms()
    layoutGrains()
    paintGrains()
  }

  resize()

  function onTick() {
    if (!active) return
    const dt = Math.min(0.05, app.ticker.deltaMS / 1000)
    t += dt * INK.TIME_SCALE

    const u = fluidFilter?.resources?.fluidUniforms?.uniforms
    const lag = 1 - Math.pow(1 - INK.KITE_LAG, dt * 60)
    if (kiteBody) {
      const targetUvX = kiteBody.x / Math.max(1, viewW)
      const targetUvY = kiteBody.y / Math.max(1, viewH)
      const spd = Math.hypot(kiteBody.vx, kiteBody.vy)
      const inv = 1 / Math.max(80, Math.max(viewW, viewH) * 0.08)
      const targetVelX = kiteBody.vx * inv * INK.KITE_SHADER_WARP
      const targetVelY = kiteBody.vy * inv * INK.KITE_SHADER_WARP
      const targetStr = Math.min(0.85, 0.08 + spd / 160)
      kiteUvX += (targetUvX - kiteUvX) * lag
      kiteUvY += (targetUvY - kiteUvY) * lag
      kiteVelX += (targetVelX - kiteVelX) * lag
      kiteVelY += (targetVelY - kiteVelY) * lag
      kiteStr += (targetStr - kiteStr) * lag
      lastKiteHits = Math.round(spd * 11 + (spd > 20 ? 180 : 0))
    } else {
      kiteVelX += (0 - kiteVelX) * lag
      kiteVelY += (0 - kiteVelY) * lag
      kiteStr += (0 - kiteStr) * lag
      lastKiteHits = 0
    }
    if (u) {
      u.uTime = t
      u.uSwap = swapT
      u.uKiteUv[0] = kiteUvX
      u.uKiteUv[1] = kiteUvY
      u.uKiteVel[0] = kiteVelX
      u.uKiteVel[1] = kiteVelY
      u.uKiteStr = kiteStr
    }

    // 彩铅刷纹更慢漂移
    crayon.tilePosition.x += dt * 7
    crayon.tilePosition.y += dt * 4.5

    const blend = 1 - Math.pow(1 - INK.FLOW_BLEND, dt * 60)
    const speed = INK.GRAIN_SPEED
    const flowT = t * 0.85

    for (const g of grains) {
      const ang = flowAngle(g.x, g.y, flowT)
      const ang2 = flowAngle(g.x * 0.55, g.y * 0.55, flowT * 0.7 + 8)
      let fx = Math.cos(ang) * speed + Math.cos(ang2) * speed * 0.35
      let fy = Math.sin(ang) * speed + Math.sin(ang2) * speed * 0.35
      const push = kiteFlowAt(g.x, g.y)
      fx += push.fx
      fy += push.fy
      g.vx += (fx - g.vx) * blend
      g.vy += (fy - g.vy) * blend
      g.x += g.vx * dt
      g.y += g.vy * dt
      if (g.kind === 1) {
        g.rot += (Math.atan2(g.vy, g.vx) - g.rot) * blend * 0.85
      } else {
        g.rot += dt * 0.12 * Math.sin(g.phase + flowT)
      }
      g.phase += dt * 0.65
      if (g.trail) {
        g.history.push({ x: g.x, y: g.y })
        if (g.history.length > INK.TRAIL_LEN) g.history.shift()
      }
      wrapGrain(g)
      const spd = Math.hypot(g.vx, g.vy) || 1
      g.alpha = 0.1 + Math.min(1, spd / (speed * 1.2)) * 0.18
    }

    paintGrains()
  }

  app.renderer.on('resize', resize)
  app.ticker.add(onTick)

  return {
    root,
    resize,
    /**
     * @param {number} t01 0=mood … 1=swapped
     */
    setSwapBlend(t01) {
      const next = Math.max(0, Math.min(1, t01))
      const crossed = (swapT < 0.5) !== (next < 0.5)
      swapT = next
      const u = fluidFilter?.resources?.fluidUniforms?.uniforms
      if (u) u.uSwap = swapT
      crayon.alpha = 0.46 + swapT * 0.12
      if (crossed) recolorGrains()
    },
    /**
     * 改水墨纸色 / 墨色（眨眼换背景用；不影响流动结构）
     * @param {{
     *   paper: number,
     *   inkMain?: number,
     *   inkMid?: number,
     *   inkDeep?: number,
     * }} colors hex
     */
    setAtmosphereColors(colors) {
      const u = fluidFilter?.resources?.fluidUniforms?.uniforms
      if (!u) return
      const toRgb = (hex) => [
        ((hex >> 16) & 255) / 255,
        ((hex >> 8) & 255) / 255,
        (hex & 255) / 255,
      ]
      u.uPaper = toRgb(colors.paper)
      if (colors.inkMain != null) u.uInkMain = toRgb(colors.inkMain)
      if (colors.inkMid != null) u.uInkMid = toRgb(colors.inkMid)
      if (colors.inkDeep != null) u.uInkDeep = toRgb(colors.inkDeep)
    },
    /**
     * @param {{
     *   x: number, y: number, rotation: number,
     *   vx: number, vy: number,
     *   halfW: number, topH: number, bottomH: number,
     * } | null} body
     */
    setKiteBody(body) {
      kiteBody = body
    },
    getKiteHits() {
      return lastKiteHits
    },
    /** @param {boolean} on */
    setActive(on) {
      active = !!on
      root.visible = active
      if (!active) {
        lastKiteHits = 0
      }
    },
    destroy() {
      kiteBody = null
      app.ticker.remove(onTick)
      app.renderer.off('resize', resize)
      plate.filters = null
      fluidFilter?.destroy?.(true)
      crayonTex.destroy(true)
      grains.length = 0
      if (root.parent) root.parent.removeChild(root)
      root.destroy({ children: true })
    },
  }
}

/**
 * @typedef {{
 *   x: number, y: number, vx: number, vy: number,
 *   size: number, rot: number, alpha: number, color: number,
 *   kind: number, trail: boolean,
 *   history: Array<{x:number,y:number}>, phase: number
 * }} Grain
 */
