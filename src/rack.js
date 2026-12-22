import { Context, OfflineContext, connect, Chorus, Tremolo, Distortion, EQ3,
  PingPongDelay, PitchShift, Compressor, Limiter } from 'tone'
import { roomImpulse, space } from './air.js'

const clamp = v => Math.min(1, Math.max(0, v))

export function fxTargets(style, motion, breath, near, heat) {
  const drift = style === 'drift'
  const dark = style === 'nocturne'
  const distant = 1 - near
  return {
    filter: clamp(.13 + .41 * breath + .27 * motion + .12 * near + .07 * heat - (dark ? .1 : 0)),
    drive: .025 + .185 * heat + (style === 'voltage' ? .115 : 0),
    chorus: (drift ? .45 : .085) + motion * .19,
    tremolo: .05 + breath * .22,
    delay: (style === 'kinetic' ? .23 : drift ? .21 : .075) + motion * .155,
    reverb: clamp(space(near).wet + (drift ? .12 : 0) + .12 * (breath - .5)),
    shimmer: .008 + distant ** 2 * (drift ? .51 : .21),
  }
}

export function createRack(ctx, output, volume) {
  const context = ctx instanceof OfflineAudioContext ? new OfflineContext(ctx) :
    new Context({ context: ctx, lookAhead: 0, clockSource: 'timeout' })
  const gain = value => {
    const g = ctx.createGain()
    g.gain.value = value
    return g
  }
  const music = gain(1), bass = gain(1), drums = gain(1)
  const dry = gain(.84), wet = gain(.36), shine = gain(.04), pump = gain(1)
  const filter = ctx.createBiquadFilter()
  const drive = new Distortion({ context, distortion: .13, wet: .04, oversample: '2x' })
  const chorus = new Chorus({ context, frequency: .37, delayTime: 5, depth: .5, wet: .12 }).start(0)
  const tremolo = new Tremolo({ context, frequency: 2, depth: .62, wet: .1 }).start(0)
  const delay = new PingPongDelay({ context, delayTime: .375, feedback: .27, wet: .12 })
  const octave = new PitchShift({ context, pitch: 12, windowSize: .12, feedback: 0, wet: 1 })
  const room = ctx.createConvolver()
  room.buffer = roomImpulse(ctx)
  const highpass = ctx.createBiquadFilter()
  highpass.type = 'highpass'
  highpass.frequency.value = 210
  // 八度移調只送進殘響。低音與鼓保留清楚的起音。
  music.connect(filter)
  connect(filter, drive)
  drive.chain(chorus, tremolo, delay)
  delay.connect(dry)
  delay.connect(highpass)
  connect(highpass, octave)
  octave.connect(shine)
  highpass.connect(room)
  shine.connect(room)
  room.connect(wet)
  dry.connect(pump)
  wet.connect(pump)

  // 緩衝區平常持續錄下混音。過門時凍結前一格，再循環三次。
  const mix = gain(1), direct = gain(1), record = gain(1)
  const loop = ctx.createDelay(1)
  const feedback = gain(0), repeat = gain(0)
  const sweep = ctx.createBiquadFilter()
  sweep.frequency.value = 18500
  sweep.Q.value = 1.5
  pump.connect(mix)
  drums.connect(mix)
  bass.connect(mix)
  mix.connect(direct).connect(sweep)
  mix.connect(record).connect(loop)
  loop.connect(feedback).connect(loop)
  loop.connect(repeat).connect(sweep)
  const eq = new EQ3({ context, low: .6, mid: -.8, high: -.6, lowFrequency: 190, highFrequency: 3900 })
  const compressor = new Compressor({ context, threshold: -16, ratio: 2.5, attack: .018, release: .19, knee: 12 })
  const limiter = new Limiter({ context, threshold: -3 })
  const level = gain(volume), fade = gain(0)
  const ceiling = ctx.createWaveShaper()
  ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => .92 * Math.tanh((i - 1024) / 910))
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 1024
  analyser.smoothingTimeConstant = .48
  connect(sweep, eq)
  eq.chain(compressor, limiter, ceiling)
  ceiling.connect(level).connect(fade).connect(analyser).connect(output)
  const started = ctx.currentTime
  fade.gain.setValueAtTime(0, started)
  fade.gain.linearRampToValueAtTime(1, started + .28)

  let lastBpm = 0
  let fillStart = -1, fillEnd = -1
  let targets = {}

  function adjust(fx, bpm) {
    const t = ctx.currentTime
    targets = fx
    filter.frequency.setTargetAtTime(730 + 13300 * fx.filter ** 1.6, t, .07)
    dry.gain.setTargetAtTime(1 - .64 * fx.reverb, t, .07)
    wet.gain.setTargetAtTime(.95 * fx.reverb, t, .08)
    shine.gain.setTargetAtTime(fx.shimmer, t, .11)
    for (const [unit, value] of [[drive, fx.drive], [chorus, fx.chorus], [tremolo, fx.tremolo], [delay, fx.delay]]) {
      unit.wet.setTargetAtTime(value, t, .09)
    }
    if (Math.abs(bpm - lastBpm) > .35) {
      delay.delayTime.setTargetAtTime(45 / bpm, t, .18)
      tremolo.frequency.setTargetAtTime(bpm / 60, t, .1)
      lastBpm = bpm
    }
  }

  function duck(t, beat, style) {
    const depth = { euphoria: .68, voltage: .54, kinetic: .38, drift: .24, nocturne: .16 }[style]
    pump.gain.setValueAtTime(1, t)
    pump.gain.linearRampToValueAtTime(1 - depth, t + .011)
    pump.gain.exponentialRampToValueAtTime(1, t + beat * .68)
  }

  function fill(t, slice) {
    if (t < fillEnd) return
    fillStart = t
    fillEnd = t + 3 * slice
    loop.delayTime.setValueAtTime(slice, t)
    for (const [node, normal, value] of [[direct,1,.28],[record,1,0],[feedback,0,.91],[repeat,0,.92]]) {
      node.gain.setValueAtTime(normal, t)
      node.gain.linearRampToValueAtTime(value, t + .006)
      node.gain.setValueAtTime(value, fillEnd - .018)
      node.gain.linearRampToValueAtTime(normal, fillEnd)
    }
    sweep.frequency.setValueAtTime(18500, t)
    sweep.frequency.exponentialRampToValueAtTime(780, t + slice * 1.6)
    sweep.frequency.exponentialRampToValueAtTime(18500, fillEnd)
  }

  return {
    music, bass, drums, analyser, adjust, duck, fill,
    state: () => ({ ...targets, stutter: ctx.currentTime >= fillStart && ctx.currentTime < fillEnd ? 1 : 0 }),
    volume: value => level.gain.setTargetAtTime(clamp(value), ctx.currentTime, .015),
    fadeOut() {
      fade.gain.cancelAndHoldAtTime(ctx.currentTime)
      fade.gain.linearRampToValueAtTime(0, ctx.currentTime + 4)
    },
    dispose() {
      for (const unit of [chorus, tremolo, delay, octave, drive, eq, compressor, limiter]) unit.dispose()
      context.dispose()
    },
  }
}
