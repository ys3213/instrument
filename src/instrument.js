import { HeartbeatClock } from './heartbeat.js'
import { score, styles, tempoFor, tensionFor } from './arrangements.js'
import { createVoices } from './voices.js'
import { loadSamples } from './samples.js'
import { createRack, fxTargets } from './rack.js'

export async function createInstrument(ctx, onBeat, volume = .6, first = 'nocturne', output = ctx.destination) {
  const keys = ctx.createGain(), drums = ctx.createGain()
  const samples = await loadSamples(ctx, keys, drums)
  const rack = createRack(ctx, output, volume)
  keys.connect(rack.music)
  drums.connect(rack.drums)
  const voices = createVoices(ctx, rack, samples)
  const clock = new HeartbeatClock()
  let id = first, pending = null
  let body = {}
  let barStart = 0
  let heat = 0, motion = 0
  let lastHeart = null
  let lastFrame = -Infinity, lastFX = -Infinity
  let lastSwing = -Infinity, queuedFill = false
  let nextGrid = -Infinity
  let ending = false
  let position = 0

  // 動作只改變接下來的編曲與混音，沒有獨立音高的手勢音效。
  function requestFill() {
    if (ending || ctx.currentTime - lastSwing < .48) return
    // 即使排程器已提前送出下一格的音符，過門仍可趕上同一個拍點。
    if (nextGrid > ctx.currentTime + .004) rack.fill(nextGrid, 15 / clock.bpm)
    else queuedFill = true
    lastSwing = ctx.currentTime
  }

  function gesture(input) {
    if (ending) return
    body = input
    lastFrame = ctx.currentTime
    if (input.swing) requestFill()
    if (input.blink) voices.blink()
  }

  function playStep(t, tick) {
    if (tick % 2) return
    const step = tick / 2 % 16
    const bar = Math.floor(tick / 32)
    if (step === 0 && pending) {
      id = pending
      pending = null
      barStart = bar
      lastFX = -Infinity
    }
    const style = styles[id]
    const slice = 15 / clock.bpm
    nextGrid = t
    position = (bar - barStart) % 4
    if (step % 4 === 0) {
      rack.duck(t, 4 * slice, id)
      onBeat(t, true)
    }
    if (queuedFill && !ending) {
      rack.fill(t, slice)
      queuedFill = false
    }
    const variation = 2 * Math.random() - 1
    const notes = score(id, position, step, motion, heat, variation)
    let finger = 0
    for (const event of notes) {
      // 鼓與低音維持共同拍點，鍵盤微幅錯開，保留手指觸鍵次序。
      const keys = ['grand','ep','harp'].includes(event.voice)
      const swing = step % 2 ? style.swing * slice : 0
      const offset = keys ? finger++ * .008 : 0
      event.gain *= 1 + variation * .055
      voices.play(event, t + swing + offset, slice, id, body.postureSpread ?? .42)
    }
  }

  function schedule(heart, ratio = 1, audition = false) {
    const now = ctx.currentTime
    if (now - lastFrame > .45) body = {}
    if (heart.hr != null) lastHeart = heart.hr
    const target = tempoFor(lastHeart, ratio, styles[id].bpm)
    const bpm = clock.bpm == null ? target : clock.bpm + .065 * (target - clock.bpm)
    if (now - lastFX >= .042) {
      lastFX = now
      heat += .1 * (tensionFor(heart) - heat)
      const activity = audition ? .64 : body.motionEnergy ?? 0
      motion += (activity > motion ? .46 : .095) * (activity - motion)
      const breath = body.breathPhase ?? .5
      voices.breathe(breath)
      rack.adjust(fxTargets(id, motion, breath, body.proximity ?? .5, heat), bpm)
    }
    clock.advance(now, bpm, playStep, .055)
  }

  return {
    gesture, schedule, clock, requestFill,
    analyser: rack.analyser, volume: rack.volume, audition: voices.blink,
    get style() { return id },
    get pending() { return pending },
    get chordIndex() { return position },
    get fx() { return rack.state() },
    get hasHeart() { return lastHeart != null },
    missing: samples.missing,
    select(name) { if (styles[name] && !ending) pending = name === id ? null : name },
    fadeOut() {
      ending = true
      queuedFill = false
      pending = null
      rack.fadeOut()
    },
    dispose() {
      samples.dispose()
      rack.dispose()
    },
  }
}
