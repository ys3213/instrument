import { unit, bounded, lookAhead, exponential, restoreGain } from './audio-safety.js'
import { springImpulse } from './resonance.js'
import { Context, OfflineContext, connect, Chorus, Tremolo, Distortion, EQ3,
  PingPongDelay, PitchShift, Compressor, Limiter } from 'tone'
import { roomImpulse, space } from './air.js'

export function fxTargets(style, motion, breath, near, heat, world) {
  motion = unit(motion)
  breath = unit(breath, .5)
  heat = unit(heat)
  const drift = world === 'bowed'
  const dark = style === 'nocturne'
  const { wet, close } = space(near)
  const distant = 1 - close
  const middle = 4 * close * distant
  return {
    filter: unit(.13 + .87*close + distant*(.24*breath + .11*motion + .05*heat + (dark ? .04 : 0))),
    close,
    drive: .025 + .185 * heat + (world === 'micro' ? .115 : 0),
    chorus: (drift ? .45 : .085) + motion * .19,
    tremolo: .05 + breath * (world === 'choir' ? .49 : .22),
    delay: (world === 'rhodes' || world === 'crystal' ? .26 : drift ? .21 : .075) + motion * .155,
    reverb: wet + middle*((drift ? .04 : 0) + .08*(breath-.5)),
    shimmer: distant ** 1.6 * (drift ? .65 : .39),
  }
}

export function createRack(ctx, output, volume) {
  const context = ctx instanceof OfflineAudioContext ? new OfflineContext(ctx) :
    new Context({ context: ctx, lookAhead, clockSource: 'timeout' })
  const gain = value => {
    const g = ctx.createGain()
    g.gain.value = value
    return g
  }
  const music = gain(1), bass = gain(1), drums = gain(1)
  // 動作聲部共用滾降，再進入與主題相同的延遲、殘響和側鏈。
  const accent = ctx.createBiquadFilter()
  accent.frequency.value = 7100
  accent.Q.value = -3
  accent.connect(music)
  const spring = gain(1), tank = ctx.createConvolver(), springReturn = gain(.29)
  tank.buffer = springImpulse(ctx)
  spring.connect(tank).connect(springReturn).connect(accent)
  spring.connect(accent)
  const dry = gain(.84), wet = gain(.36), shine = gain(.04), pump = gain(1)
  const filter = ctx.createBiquadFilter()
  const drive = new Distortion({ context, distortion: .13, wet: .04, oversample: '2x' })
  const chorus = new Chorus({ context, frequency: .37, delayTime: 5, depth: .5, wet: .12 }).start(0)
  const tremolo = new Tremolo({ context, frequency: 2, depth: .62, wet: .1 }).start(0)
  const delay = new PingPongDelay({ context, delayTime: .375, feedback: .27, wet: .12 })
  const octave = new PitchShift({ context, pitch: 12, windowSize: .12, feedback: 0, wet: 1 })
  const room = ctx.createConvolver()
  room.buffer = roomImpulse(ctx,1.25,2.6)
  const hall = ctx.createConvolver()
  hall.buffer = roomImpulse(ctx,3.3,2.3)
  const small = gain(.5), large = gain(.5)
  // 固定兩組脈衝響應交叉淡化，改變距離時不重建卷積。
  const warmth = ctx.createBiquadFilter()
  warmth.type = 'peaking'
  warmth.frequency.value = 285
  warmth.Q.value = .77
  const mono = gain(0), wide = gain(1)
  mono.channelCount = 1
  mono.channelCountMode = 'explicit'
  const highpass = ctx.createBiquadFilter()
  highpass.type = 'highpass'
  highpass.frequency.value = 280
  const preDelay = ctx.createDelay(.1)
  preDelay.delayTime.value = .045
  // 八度移調只送進殘響。低音與鼓保留清楚的起音。
  music.connect(filter)
  connect(filter, drive)
  drive.chain(chorus, tremolo, delay)
  delay.connect(dry)
  delay.connect(highpass)
  highpass.connect(preDelay)
  connect(preDelay, octave)
  octave.connect(shine)
  preDelay.connect(room)
  shine.connect(room)
  preDelay.connect(hall)
  shine.connect(hall)
  room.connect(small).connect(wet)
  hall.connect(large).connect(wet)
  dry.connect(pump)
  wet.connect(pump)

  // 保留鼓與低音，把和聲的高頻上掃送進另一條左右延遲。
  const mix = gain(1), send = gain(0)
  const sweep = ctx.createBiquadFilter()
  sweep.type = 'highpass'
  sweep.frequency.value = 280
  const tail = new PingPongDelay({ context, delayTime: .375, feedback: .34, wet: 1 })
  pump.connect(warmth)
  warmth.connect(mono).connect(mix)
  warmth.connect(wide).connect(mix)
  drums.connect(mix)
  bass.connect(mix)
  music.connect(sweep).connect(send)
  connect(send, tail)
  tail.connect(pump)
  const eq = new EQ3({ context, low: .6, mid: -.8, high: -.6, lowFrequency: 190, highFrequency: 3900 })
  const compressor = new Compressor({ context, threshold: -16, ratio: 2.5, attack: .018, release: .19, knee: 12 })
  const limiter = new Limiter({ context, threshold: -3 })
  let requestedVolume = unit(volume,.6)
  let fading = false
  const level = gain(requestedVolume), fade = gain(0)
  const ceiling = ctx.createWaveShaper()
  ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => .92 * Math.tanh((i - 1024) / 910))
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 1024
  analyser.smoothingTimeConstant = .48
  connect(mix, eq)
  eq.chain(compressor, limiter, ceiling)
  ceiling.connect(level).connect(fade).connect(analyser).connect(output)
  const started = ctx.currentTime
  fade.gain.setValueAtTime(0, started)
  fade.gain.linearRampToValueAtTime(1, started + .28)

  let lastBpm = 0
  let fillStart = -1, fillEnd = -1
  let targets = {}

  function adjust(input, bpm) {
    bpm = bounded(bpm,72,136,lastBpm || 100)
    const fx = {}
    for (const key of ['filter','drive','chorus','tremolo','delay','reverb','shimmer','close']) {
      fx[key] = unit(input[key], targets[key] ?? .25)
    }
    fx.reverb = bounded(fx.reverb,.05,.48,.25)
    // 固定的感測值不必每 50 ms 疊一整批相同的自動化事件。
    const changed = Object.keys(fx).some(key => Math.abs(fx[key]-(targets[key] ?? -1))>.0005)
    if (!changed && Math.abs(bpm-lastBpm)<=.35) return
    const t = ctx.currentTime
    targets = fx
    filter.frequency.setTargetAtTime(Math.min(ctx.sampleRate*.48, 900 + 19100 * fx.filter ** 1.8), t, .07)
    const norm = Math.hypot(1-fx.reverb,fx.reverb)
    dry.gain.setTargetAtTime((1-fx.reverb)/norm, t, .07)
    wet.gain.setTargetAtTime(fx.reverb/norm, t, .08)
    small.gain.setTargetAtTime(Math.sin(fx.close*Math.PI/2),t,.12)
    large.gain.setTargetAtTime(Math.cos(fx.close*Math.PI/2),t,.12)
    mono.gain.setTargetAtTime(.58*fx.close,t,.085)
    wide.gain.setTargetAtTime(1-.58*fx.close,t,.085)
    warmth.gain.setTargetAtTime(1.8*fx.close,t,.1)
    shine.gain.setTargetAtTime(fx.shimmer, t, .11)
    for (const [unit, value] of [[drive, fx.drive], [chorus, fx.chorus], [tremolo, fx.tremolo], [delay, fx.delay]]) {
      unit.wet.setTargetAtTime(value, t, .09)
    }
    if (Math.abs(bpm - lastBpm) > .35) {
      delay.delayTime.setTargetAtTime(45 / bpm, t, .18)
      tail.delayTime.setTargetAtTime(45 / bpm, t, .18)
      tremolo.frequency.setTargetAtTime(bpm / 60, t, .1)
      lastBpm = bpm
    }
  }

  function duck(t, beat, style) {
    if (!Number.isFinite(t) || t<0) return
    beat = bounded(beat,.4,1,.6)
    const depth = { euphoria: .36, voltage: .31, kinetic: .23, drift: .14, nocturne: .16, deep: .26 }[style] ?? .22
    pump.gain.setValueAtTime(1, t)
    pump.gain.linearRampToValueAtTime(1 - depth, t + .011)
    exponential(pump.gain, 1, t + beat * .68)
  }

  function fill(t, slice) {
    if (!Number.isFinite(t) || t<0 || t < fillEnd) return false
    slice = bounded(slice,.1,.22,.15)
    fillStart = t
    fillEnd = t + 6 * slice
    send.gain.setValueAtTime(0, t)
    send.gain.linearRampToValueAtTime(.54, t + 2.6 * slice)
    send.gain.linearRampToValueAtTime(0, fillEnd)
    sweep.frequency.setValueAtTime(210, t)
    exponential(sweep.frequency, 3400, fillEnd)
    filter.detune.setValueAtTime(0, t)
    const cutoff = 900 + 19100 * (targets.filter ?? .5) ** 1.8
    const sweepCents = bounded(1200*Math.log2(ctx.sampleRate*.48/cutoff),0,1050,0)
    filter.detune.linearRampToValueAtTime(sweepCents, t + 3.2 * slice)
    filter.detune.linearRampToValueAtTime(0, fillEnd)
    return true
  }

  return {
    music, bass, drums, accent, spring, analyser, adjust, duck, fill,
    state: () => ({ ...targets, riser: ctx.currentTime >= fillStart && ctx.currentTime < fillEnd ? 1 - (ctx.currentTime - fillStart) / (fillEnd - fillStart) : 0 }),
    volume(value) {
      requestedVolume = unit(value,requestedVolume)
      level.gain.setTargetAtTime(requestedVolume, ctx.currentTime, .015)
    },
    watch() {
      const now = ctx.currentTime
      if (fading || now < started+.30) return
      for (const bus of [music,bass,drums,pump,mix,spring,fade]) restoreGain(bus,1,now)
      restoreGain(level,requestedVolume,now)
      restoreGain(springReturn,.29,now)
      const {close=.5,reverb=.25,shimmer=0} = targets
      const norm = Math.hypot(1-reverb,reverb)
      restoreGain(dry,(1-reverb)/norm,now)
      restoreGain(wet,reverb/norm,now)
      restoreGain(wide,1-.58*close,now)
      restoreGain(mono,.58*close,now)
      restoreGain(small,Math.sin(close*Math.PI/2),now)
      restoreGain(large,close===1 ? 0 : Math.cos(close*Math.PI/2),now)
      restoreGain(shine,shimmer,now)
    },
    fadeOut() {
      fading = true
      fade.gain.cancelAndHoldAtTime(ctx.currentTime)
      fade.gain.linearRampToValueAtTime(0, ctx.currentTime + 4)
    },
    dispose() {
      for (const unit of [chorus, tremolo, delay, tail, octave, drive, eq, compressor, limiter]) unit.dispose()
      context.dispose()
    },
  }
}
