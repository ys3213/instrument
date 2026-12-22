import { HeartbeatClock } from './heartbeat.js'
import { compose, evolve, riseNotes, score, tempoFor, tensionFor } from './arrangements.js'
import { createVoices } from './voices.js'
import { loadSamples } from './samples.js'
import { createRack, fxTargets } from './rack.js'

export async function createInstrument(ctx, onBeat, volume = .6, first = compose(), output = ctx.destination) {
  const keys = ctx.createGain(), drums = ctx.createGain()
  const samples = await loadSamples(ctx, keys, drums)
  const rack = createRack(ctx, output, volume)
  keys.connect(rack.music)
  drums.connect(rack.drums)
  const voices = createVoices(ctx, rack, samples)
  const clock = new HeartbeatClock()
  let song = first, pending = null, state = {}
  let body = {}
  let barStart = 0
  let heat = 0, motion = 0
  let lastHeart = null
  let lastFrame = -Infinity, lastFX = -Infinity
  let lastSwing = -Infinity, queuedFill = false
  let nextGrid = -Infinity
  let ending = false
  let position = 0, barNumber = 0

  function rise(t, slice) {
    if (!rack.fill(t, slice)) return
    riseNotes(song.chords[position]).forEach((note, i) => {
      const event = { voice: 'harp', accent: true, note, gain: .15 + .022 * i, length: 2.2 }
      voices.play(event, t + slice * i * .52, slice, song.id, .95)
    })
  }

  function requestFill() {
    if (ending || ctx.currentTime - lastSwing < .48) return
    // 即使排程器已提前送出下一格的音符，過門仍可趕上同一個拍點。
    if (nextGrid > ctx.currentTime + .004) rise(nextGrid, 15 / clock.bpm)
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
    barNumber = bar
    if (step === 0 && pending) {
      song = pending
      pending = null
      barStart = bar
      lastFX = -Infinity
    }
    const phraseBar = (bar - barStart) % 8
    if (step === 0 && phraseBar === 0 && bar > barStart) song = evolve(song, state)
    const { id } = song
    const slice = 15 / clock.bpm
    nextGrid = t
    position = (bar - barStart) % 4
    if (step % 4 === 0) {
      rack.duck(t, 4 * slice, id)
      onBeat(t, true)
    }
    if (queuedFill && !ending) {
      rise(t, slice)
      queuedFill = false
    }
    const variation = 2 * Math.random() - 1
    const notes = score(song, phraseBar, step, motion, heat, variation)
    let finger = 0
    for (const event of notes) {
      // 鼓與低音維持共同拍點，鍵盤微幅錯開，保留手指觸鍵次序。
      const keys = ['grand','ep','harp'].includes(event.voice)
      const swing = step % 2 ? song.swing * slice : 0
      const offset = keys ? finger++ * .008 : 0
      event.gain *= 1 + variation * .055
      voices.play(event, t + swing + offset, slice, id, body.postureSpread ?? .42, song.world)
    }
  }

  function schedule(heart, ratio = 1, audition = false) {
    const now = ctx.currentTime
    if (now - lastFrame > .45) body = {}
    // 退出覆寫後僅沿用真實讀數，沒有手錶時恢復律動的試奏速度。
    if (heart.hr != null && !heart.simulated) lastHeart = heart.hr
    const target = tempoFor(heart.hr ?? lastHeart, ratio, song.bpm)
    const bpm = clock.bpm == null ? target : clock.bpm + .065 * (target - clock.bpm)
    if (now - lastFX >= .042) {
      lastFX = now
      heat += .1 * (tensionFor(heart) - heat)
      const activity = audition ? .64 : body.motionEnergy ?? 0
      motion += (activity > motion ? .46 : .095) * (activity - motion)
      const breath = body.breathPhase ?? .5
      voices.breathe(breath)
      rack.adjust(fxTargets(song.id, motion, breath, body.proximity ?? .5, heat, song.world), bpm)
    }
    clock.advance(now, bpm, playStep, .055)
  }

  return {
    gesture, schedule, clock, requestFill,
    analyser: rack.analyser, volume: rack.volume, audition: voices.blink,
    get bar() { return barNumber },
    get song() { return song },
    updateState(input) { state = input },
    get pending() { return pending },
    get chordIndex() { return position },
    get fx() { return rack.state() },
    get hasHeart() { return lastHeart != null },
    missing: samples.missing,
    select(next) { if (!ending) pending = next },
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
