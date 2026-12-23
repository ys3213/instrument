import { unit, lookAhead, isolateAudio, restoreGain } from './audio-safety.js'
import { sectionDue } from './sections.js'
import { PerformanceClock } from './heartbeat.js'
import { compose, evolve, changeWorld, riseNotes, score, tempoFor, tensionFor } from './arrangements.js'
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
  const clock = new PerformanceClock()
  const protect = isolateAudio()
  let song = first, pending = null, state = {}
  let body = {}
  let barStart = 0
  let heat = 0, motion = 0
  let lastHeart = null
  let lastFrame = -Infinity, lastFX = -Infinity
  let lastSwing = -Infinity, queuedFill = false
  const grids = []
  let run, liveAuto=false, lastChange, previousWorld
  let heard={ song, bar:0, position:0 }, upcoming
  function playing() {
    if (upcoming && ctx.currentTime >= upcoming.at) {
      heard=upcoming
      upcoming=null
    }
    return heard
  }
  let ending = false
  let position = 0

  // 每格只排兩音。跨過小節線後以新和弦繼續向上，不沿用前一小節的音高。
  function rise(grid) {
    const { t, slice, chord, step } = grid
    if (queuedFill) {
      queuedFill=false
      if (protect("fill", () => rack.fill(t,slice))) run={ count:0, last:59 }
    }
    if (!run) return
    const pair=riseNotes(chord,run.last).slice(0,2)
    for (const [i,note] of pair.entries()) {
      const length=Math.min(2.2, 16-step-i*.52-.09)
      const event={ voice:'harp', accent:true, note, gain:.15+.022*run.count, length }
      voices.play(event,t+slice*i*.52,slice,grid.style,.95)
      run.last=note
      run.count++
    }
    if (run.count===6) run=null
  }

  function requestFill() {
    const now=ctx.currentTime
    if (ending || now - lastSwing < .48 || run) return
    lastSwing=now
    queuedFill=true
    // 180 ms 的預排窗可能已經包含兩格，從最近仍趕得上的一格開始。
    for (const grid of grids) if (grid.t > now+.004) rise(grid)
  }

  function gesture(input) {
    if (ending) return
    body = input
    lastFrame = ctx.currentTime
    if (input.swing) requestFill()
    if (input.blink) voices.blink()
  }

  function playStep(t, index, reset) {
    if (reset) {
      grids.length = 0
      run = null
      upcoming = null
    }
    const step = index % 16
    const bar = Math.floor(index / 16)
    playing()
    if (step === 0 && pending) {
      song = pending
      pending = null
      barStart = bar
      lastChange = t
    }
    const phraseBar = (bar - barStart) % 8
    if (step === 0) {
      previousWorld = null
      if (phraseBar === 0 && bar > barStart) song = evolve(song, state, !liveAuto)
      if (!liveAuto || lastChange == null) lastChange=t
      if (liveAuto && !ending && phraseBar%2===0 && sectionDue(t-lastChange,clock.bpm,false)) {
        previousWorld=song
        song=changeWorld(song,state,bar)
        lastChange=t
      }
      // 舞台與控制台只在實際發聲時換和弦／小節，不能提前一個預排窗。
      upcoming={at:t,song,bar,position:phraseBar%4,liveAuto}
    }
    const { id } = song
    const slice = 15 / clock.bpm
    position = (bar - barStart) % 4
    if (step % 4 === 0) {
      protect('duck', () => rack.duck(t, 4 * slice, id))
      protect('beat', () => onBeat(t, true))
    }
    const grid={ t,slice,chord:song.chords[position],step,style:id }
    while (grids.length && grids[0].t <= ctx.currentTime) grids.shift()
    grids.push(grid)
    if (!ending) rise(grid)
    const variation = 2 * Math.random() - 1
    const notes = score(song, phraseBar, step, motion, heat, variation)
    // 第一小節交叉配器。兩邊都用本小節和聲，低音與鼓只排一次。
    if (previousWorld && previousWorld.world !== song.world) {
      const blend=(step+2)/18
      const old=score(previousWorld,phraseBar,step,motion,heat,variation)
      const pitched=n=>!['bass','drum','arp'].includes(n.voice)
      for (const event of notes) if (pitched(event)) event.gain*=blend
      for (const event of old) if (pitched(event)) notes.push({...event,gain:event.gain*(1-blend)})
    }
    let finger = 0
    for (const event of notes) {
      // 鼓與低音維持共同拍點，鍵盤微幅錯開，保留手指觸鍵次序。
      const keys = ['grand','ep','harp'].includes(event.voice)
      const swing = step % 2 ? song.swing * slice : 0
      const offset = keys ? (finger++ % 4) * .008 : 0
      event.gain *= 1 + variation * .055
      voices.play(event, t + swing + offset, slice, id, body.postureSpread ?? .42, song.world)
    }
  }

  function schedule(heart, ratio = 1, audition = false, automatic = false) {
    liveAuto = automatic && !song.lockedWorld
    const now = ctx.currentTime
    if (now - lastFrame > .45) body = {}
    // 退出覆寫後僅沿用真實讀數，沒有手錶時恢復律動的試奏速度。
    if (Number.isFinite(heart.hr) && heart.hr>0 && !heart.simulated) lastHeart = heart.hr
    const target = tempoFor(heart.hr ?? lastHeart, ratio, song.bpm)
    const bpm = clock.bpm == null ? target : clock.bpm + .065 * (target - clock.bpm)
    clock.advance(now, bpm, (time,index,reset) => {
      protect('step', () => playStep(time,index,reset))
    }, lookAhead)
    if (now - lastFX >= .042) {
      lastFX = now
      heat += .1 * (tensionFor(heart) - heat)
      const activity = audition ? .64 : unit(body.motionEnergy)
      motion += (activity > motion ? .46 : .095) * (activity - motion)
      const breath = unit(body.breathPhase,.5)
      voices.breathe(breath)
      protect('fx', () => rack.adjust(fxTargets(song.id, motion, breath, body.proximity ?? .5, heat, song.world), bpm))
    }
  }

  return {
    gesture, schedule, clock, requestFill,
    analyser: rack.analyser, volume: rack.volume, audition: voices.blink,
    get bar() { return playing().bar },
    get barTime() { return playing().at },
    get liveAuto() { return playing().liveAuto },
    get song() { return playing().song },
    updateState(input) { state = input },
    get pending() { return pending },
    get chordIndex() { return playing().position },
    get fx() { return rack.state() },
    get hasHeart() { return lastHeart != null },
    missing: samples.missing,
    // 切換只更新單一待播快照。連續選擇以最後一次為準，下一小節套用。
    select(next) { if (!ending) pending = next },
    watch() {
      if (ending || ctx.state !== 'running') return
      restoreGain(keys,1,ctx.currentTime)
      restoreGain(drums,1,ctx.currentTime)
      rack.watch()
    },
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
