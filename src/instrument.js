import { HeartbeatClock } from './heartbeat.js'
import { createVoices, strings } from './voices.js'
import { glassNote, roomImpulse, space } from './glass.js'

const clamp = value => Math.max(0, Math.min(1, value))
const major = [62, 66, 69, 73, 76, 81]
const minor = [62, 65, 69, 72, 76, 81]

// 所有旋律都有動作門檻，只有低音脈動可在無動作時持續。
// 一個數字代表 1/8 拍。2× 加入第二個較輕的低音，主心跳不變。
export function score(tick, energy, double) {
  const unit = double ? 4 : 8
  const step = tick * (double ? 2 : 1) % 32
  const pulse = tick % 8 === 0 ? 1 : tick % unit === 0 ? .52 : 0
  if (energy < .12) return { pulse }
  return {
    pulse,
    key: [0, 12, 22].includes(step),
    click: energy > .24 && [0, 6, 10, 14, 18, 24, 26, 30].includes(step),
    grain: energy > .38 && [4, 10, 16, 22, 28, 30].includes(step),
  }
}

function master(ctx, destination) {
  const sum = ctx.createGain()
  const glue = ctx.createDynamicsCompressor()
  glue.threshold.value = -16
  glue.knee.value = 12
  glue.ratio.value = 2.4
  glue.attack.value = .012
  glue.release.value = .22
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -4
  limiter.knee.value = 1
  limiter.ratio.value = 20
  limiter.attack.value = .001
  limiter.release.value = .085
  // 最後一道軟限幅。即使快速連續揮手，數位輸出也有餘裕。
  const ceiling = ctx.createWaveShaper()
  ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => .89 * Math.tanh((i - 1024) / 890))
  const level = ctx.createGain()
  const fade = ctx.createGain()
  fade.gain.setValueAtTime(0, ctx.currentTime)
  fade.gain.linearRampToValueAtTime(1, ctx.currentTime + .45)
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 1024
  analyser.smoothingTimeConstant = .48
  sum.connect(glue).connect(limiter).connect(ceiling).connect(level).connect(fade).connect(analyser).connect(destination)
  return { sum, analyser, level, fade }
}

export function createInstrument(ctx, onBeat, volume = .6, destination = ctx.destination) {
  const bus = master(ctx, destination)
  bus.level.gain.value = clamp(volume)
  const music = ctx.createGain()
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = -.5
  const dry = ctx.createGain()
  const wet = ctx.createGain()
  const room = ctx.createConvolver()
  room.buffer = roomImpulse(ctx)
  music.connect(filter).connect(dry).connect(bus.sum)
  filter.connect(room).connect(wet).connect(bus.sum)
  // 次低音走獨立乾聲，避免長殘響蓋住快心跳。
  const voices = createVoices(ctx, music, bus.sum)
  const pad = strings(ctx, music, voices.noise)
  const clock = new HeartbeatClock()
  let body = {}
  let tension = 0
  let lastAttack = -Infinity
  let lastSwing = -Infinity
  let moving = false
  let ending = false
  let lastFrame = -Infinity

  function note(index) {
    const scale = tension > .5 ? minor : major
    return scale[index % scale.length] + (body.postureSpread > .72 ? 12 : 0)
  }

  function articulation(strength, swing) {
    const t = ctx.currentTime + .003
    const width = .28 + .65 * (body.postureSpread ?? .25)
    if (swing && t - lastSwing > .37) {
      voices.swing(t, note(2), width)
      lastSwing = lastAttack = t
    } else if (!swing && t - lastAttack > .16) {
      voices.key(t, note(Math.round(4 * (body.postureSpread ?? .25))), .48 + .4 * strength, width * .5)
      voices.grain(t, note(0), -width, 2, strength)
      lastAttack = t
    }
  }

  // 直接回應輸入，不經過節拍排程。只有開頭的觸鍵設短暫防連發。
  function gesture(input) {
    if (ending) return
    const prev = body
    body = input
    lastFrame = ctx.currentTime
    const { motionEnergy: energy = 0, breathPhase, postureSpread, proximity } = body
    const spread = postureSpread ?? .25
    const near = proximity ?? .5
    const breath = breathPhase ?? .5
    const mix = clamp(space(near).wet + .12 * (breath - .5))
    dry.gain.setTargetAtTime(1 - mix, ctx.currentTime, .009)
    wet.gain.setTargetAtTime(mix, ctx.currentTime, .012)
    filter.frequency.setTargetAtTime(1400 + 4000 * breath + 1700 * near + 7200 * energy, ctx.currentTime, .008)
    pad.color(energy, breath, spread, near)
    const opens = body.movementConfirmed !== false && postureSpread != null && prev.postureSpread != null &&
      Math.abs(spread - prev.postureSpread) > .065
    if (body.swing) articulation(1, true)
    else if ((!moving && energy > .16) || opens) articulation(energy, false)
    if (energy > .16) moving = true
    if (energy < .08) moving = false
    if (body.blink) glassNote(ctx, music)
  }

  // 影格快速路徑。MediaPipe 確認同一個動作時共用防連發時間。
  function attack(strength) {
    if (!ending) articulation(strength, strength > .8)
  }

  function schedule(heart, double = false) {
    const now = ctx.currentTime
    if (now - lastFrame > .38 && Object.keys(body).length) gesture({})
    const target = clamp((heart.hrOffset ?? 0) / 32 + (heart.hrDelta ?? 0) * .55 +
      (heart.hrVolatility ?? 0) * .018)
    if (target !== tension) {
      tension = target
      pad.harmony(tension)
    }
    clock.advance(now, heart.hr, (t, tick) => {
      const energy = body.motionEnergy ?? 0
      const part = score(tick, energy, double)
      if (part.pulse) {
        voices.pulse(t, part.pulse)
        onBeat(t, tick % 8 === 0)
      }
      const width = .18 + .75 * (body.postureSpread ?? .25)
      const pos = (tick % 4 === 0 ? -1 : 1) * width
      const degree = [0, 2, 1, 4, 2, 3, 5, 1][Math.floor(tick / 2) % 8]
      if (part.key) voices.key(t, note(degree) - 12, .37 + energy * .32, pos * .7)
      if (part.click) voices.click(t, pos, energy)
      if (part.grain) voices.grain(t, note(degree), -pos, tick, energy)
    })
  }

  function fadeOut() {
    if (ending) return
    ending = true
    body = {}
    const t = ctx.currentTime
    bus.fade.gain.cancelAndHoldAtTime(t)
    bus.fade.gain.linearRampToValueAtTime(0, t + 4)
  }

  gesture({})
  return {
    gesture, attack, schedule, fadeOut, clock,
    analyser: bus.analyser,
    audition: () => glassNote(ctx, music),
    volume: value => bus.level.gain.setTargetAtTime(clamp(value), ctx.currentTime, .015),
  }
}
