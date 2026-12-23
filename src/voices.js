import { unit, bounded, exponential, isolateAudio } from './audio-safety.js'
import { modal, vowel } from './resonance.js'
import { noiseBuffer, brushedAir } from './air.js'

const hz = note => 440 * 2 ** ((note - 69) / 12)

// 每個音疊三個稍微錯開的波形，包絡先打開濾波再收回。
// 低音集中在中央，和聲左右展開，失去取樣的聲部也有完整起音、延音和尾音。
function analog(ctx, out, kind, pitch, time, life, gain, width, acid = false, soft = false) {
  const bass = kind === 'bass'
  const pad = kind === 'pad'
  const pluck = kind === 'arp' || kind === 'harp'
  const attack = Math.min(life * .3, pad ? .38 : .008) + (soft ? .020 : 0)
  const release = pad ? 1.28 : bass ? .075 : .36
  const stop = time + life + release
  const level = ctx.createGain()
  level.gain.setValueAtTime(0, time)
  level.gain.linearRampToValueAtTime(gain, time + attack)
  exponential(level.gain, gain * (pad ? .82 : bass ? .56 : .13), time + life)
  exponential(level.gain, .00001, stop)
  const filter = ctx.createBiquadFilter()
  filter.Q.value = acid ? 9 : pluck ? 3 : -.5
  const f = hz(pitch)
  const top = acid ? f * 19 : bass ? f * 5 : pad ? 1400 : f * 6
  filter.frequency.setValueAtTime(Math.min(top, 9600), time)
  exponential(filter.frequency, bass ? f * 1.9 : pad ? 760 : f * 1.6, time + Math.min(life, acid ? .135 : .61))
  filter.connect(level).connect(out)
  const detune = bass ? 2 : pad ? 9 : 5
  for (const [i, amount] of [-1,0,1].entries()) {
    const osc = ctx.createOscillator()
    osc.type = i === 1 || (bass && i === 0) ? 'triangle' : 'sawtooth'
    osc.frequency.value = f * (i === 2 && !pad ? 2 : 1)
    osc.detune.value = amount * detune
    const pan = ctx.createStereoPanner()
    pan.pan.value = bass ? 0 : amount * width
    const mix = ctx.createGain()
    mix.gain.value = [.32, .62, .23][i]
    osc.connect(mix).connect(pan).connect(filter)
    osc.start(time)
    osc.stop(stop + .01)
  }
}

function fallbackDrum(ctx, out, noise, name, t, gain, soft = false) {
  const kick = name === 'kick' || name === 'heavy'
  const snare = ['snare','skin','rim','clap','palm'].includes(name)
  const envelope = ctx.createGain()
  const stop = t + (kick ? .46 : snare ? .26 : .14)
  envelope.gain.setValueAtTime(0, t)
  envelope.gain.linearRampToValueAtTime(gain * .82, t + (soft ? .024 : .004))
  exponential(envelope.gain, .00001, stop)
  envelope.connect(out)
  const src = ctx.createBufferSource()
  src.buffer = noise
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = kick ? 750 : snare ? 2300 : 6800
  const hiss = ctx.createGain()
  hiss.gain.value = kick ? .17 : 1
  src.connect(bp).connect(hiss).connect(envelope)
  src.start(t, 0, stop - t)
  if (kick || snare) {
    const drum = ctx.createOscillator()
    drum.type = 'triangle'
    drum.frequency.setValueAtTime(kick ? 142 : 290, t)
    exponential(drum.frequency, kick ? 51 : 158, t + .057)
    drum.connect(envelope)
    drum.start(t)
    drum.stop(stop)
  }
}

export function createVoices(ctx, rack, samples) {
  const noise = noiseBuffer(ctx)
  const wind = ctx.createBufferSource()
  wind.buffer = noise
  wind.loop = true
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  const level = ctx.createGain()
  level.gain.value = 0
  wind.connect(band).connect(level).connect(rack.music)
  wind.start()
  const blink = brushedAir(ctx, rack.music, noise)

  let breath=.5
  function play({ voice, note, gain, length, accent }, t, sixteenth, style, spread, world) {
    if (!Number.isFinite(t) || t<0 || !Number.isFinite(gain) || gain<=0) return
    if (voice !== 'drum' && (!Number.isInteger(note) || note<12 || note>108)) return
    gain = bounded(gain,.0001,1,.1)
    spread = unit(spread,.42)
    const duration = bounded(length * sixteenth,.035,6,.15)
    const width = .26 + spread * .69
    const soft=accent || ['arp','water','mallet','lift','reply','pluck','tine','tick'].includes(voice)
    const out=soft ? rack.accent : rack.music
    const synth=(kind,amount,pitch=note)=>analog(ctx,out,kind,pitch,t,duration,gain*amount,width,false,soft)
    if (voice==='mallet' || voice==='water') {
      modal(ctx,rack.accent,note,t,duration,gain,width,voice==='water')
      if(voice==='mallet') samples.play('harp',note,t,.09,.075,2900,rack.accent)
    } else if (voice==='vowel' || voice==='airChord' || voice==='cantus') {
      vowel(ctx,rack.music,note,t,duration,gain*(voice==='cantus' ? .59 : 1),width,breath)
    } else if (voice==='brass' || voice==='lift') {
      synth('brass',.75)
      samples.play('ep',note,t,duration,gain*.56,5100,soft ? out : null)
    } else if (voice==='breathKeys') {
      samples.play('harp',note,t,duration,gain*.65,2500) || synth('harp',.38)
    } else if (voice==='tick') {
      fallbackDrum(ctx,rack.spring,noise,'hat',t,gain*1.45,true)
      modal(ctx,rack.spring,note,t,.043,gain*.71,width)
    } else if (voice==='reply' || voice==='pluck') {
      synth('arp',voice==='reply' ? .52 : .39)
      modal(ctx,rack.spring,note,t,.11,gain*.24,width)
    } else if (voice==='tine') {
      samples.play('ep',note,t,duration,gain*1.22,6500,rack.accent) || synth('arp',.8)
      modal(ctx,rack.accent,note,t,.18,gain*.25,width)
    } else if (voice==='bow' || voice==='reverse' || voice==='halo') {
      const bank=voice==='bow' ? 'bow' : 'ep'
      const success=samples.grain(note,t,Math.min(duration,1.5),gain,width,bank,voice!=='bow')
      if(!success) synth('pad',.38)
    } else if (['strings','sustain','subtle'].includes(voice)) {
      synth('pad',voice==='strings'?1.14:.72)
    } else if (voice === 'drum') {
      const cutoff = style === 'nocturne' || style === 'drift' ? 4100 : 11800
      const high=['hat','open','metal','shaker'].includes(note)
      if (!samples.play('drum', note, t, duration, gain, cutoff, high ? rack.accent : null)) {
        fallbackDrum(ctx, high ? rack.accent : rack.drums, noise, note, t, gain, high)
      }
    } else if (voice === 'cloud') {
      if (!samples.grain(note, t, duration, gain, width)) {
        analog(ctx, rack.music, 'pad', note, t, duration, .016, width)
      }
    } else if (voice === 'bass') {
      analog(ctx, rack.bass, voice, note, t, duration, gain, 0, world === 'micro')
      if (world === 'rhodes') samples.play('ep', note, t, duration, .12, 1750, rack.bass)
    } else if (voice === 'pad' || voice === 'arp') {
      const octave = voice === 'arp' && spread < .32 ? -12 : 0
      const layered = voice === 'arp' && samples.play('harp', note + octave, t, duration, gain * .92, 4600, rack.accent)
      analog(ctx, out, voice, note + octave, t, duration, layered ? gain * .56 : gain, width, false, soft)
    } else {
      const tone = style === 'nocturne' ? 5800 : style === 'voltage' ? 2100 : 6300
      if (!samples.play(voice, note, t, duration, gain, tone, soft ? out : null)) {
        analog(ctx, out, voice, note, t, duration, gain * .83, width, false, soft)
      }
    }
  }
  function breathe(phase) {
    phase = unit(phase,.5)
    breath=phase
    level.gain.setTargetAtTime(.019 * phase ** 2, ctx.currentTime, .08)
    band.frequency.setTargetAtTime(1200 + 3200 * phase, ctx.currentTime, .08)
  }
  const protect = isolateAudio()
  return {
    play: (event, ...args) => protect(event.voice, () => play(event, ...args)),
    breathe: phase => protect('breath', () => breathe(phase)),
    blink: () => protect('blink', blink),
  }
}
