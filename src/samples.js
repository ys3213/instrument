import { unit, bounded, exponential } from './audio-safety.js'
import { Sampler } from 'smplr'

const banks = {
  bow: [60,64,68,72,76,78],
  grand: [48,52,56,60,64,68,72,76,80,84],
  ep: [36,40,44,48,52,56,60,64,68,72,76,80],
  harp: [52,55,59,62,65,69,72,76,79,83,86],
  drum: ['kick','heavy','clap','snare','rim','hat','open','skin','metal','shaker','palm'],
}

// 物件鍵會轉成字串。smplr 將 "60" 當作鼓組別名，需使用 "C4" 才會自動移調。
export function sampleKey(note) {
  if (typeof note === 'string') return note
  const pitch = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][note % 12]
  return pitch + (Math.floor(note / 12) - 1)
}

// 直接由同一個網站載入。每個失敗的聲部獨立替補，仍可繼續演奏。
export async function loadSamples(ctx, music, drums) {
  const parts = {}
  const reversed = new Map()
  const missing = []
  const signal = AbortSignal.timeout(6000)
  await Promise.all(Object.entries(banks).map(async ([bank, notes]) => {
    const buffers = {}
    await Promise.all(notes.map(async note => {
      const name = bank === 'drum' ? note : bank + note
      try {
        const response = await fetch(new URL('./audio/' + name + '.mp3', document.baseURI), { signal })
        if (!response.ok) throw Error(response.status)
        buffers[note] = await ctx.decodeAudioData(await response.arrayBuffer())
      } catch {
        missing.push(name)
      }
    }))
    if (!Object.keys(buffers).length) return
    const mapped = {}
    for (const note of notes) if (buffers[note]) mapped[sampleKey(note)] = buffers[note]
    const sampler = Sampler(ctx, {
      buffers: mapped, destination: bank === 'drum' ? drums : music,
      volume: 127, decayTime: .23, maxVoices: 32,
    })
    try {
      await sampler.ready
      // 反轉顆粒只有電鋼琴使用。開聲前完成，切換配器時只讀記憶體。
      if (bank === 'ep') {
        for (const buffer of Object.values(buffers)) {
          const copy=ctx.createBuffer(buffer.numberOfChannels,buffer.length,buffer.sampleRate)
          for (let ch=0;ch<buffer.numberOfChannels;ch++) {
            buffer.copyFromChannel(copy.getChannelData(ch),ch)
            copy.getChannelData(ch).reverse()
          }
          reversed.set(buffer,copy)
        }
      }
      parts[bank] = { sampler, buffers }
    } catch {
      missing.push(bank)
      sampler.dispose()
    }
  }))
  return {
    missing,
    // 取豎琴延音的一小段，避開撥弦起音。相鄰顆粒以淡入淡出疊合。
    grain(pitch, t, duration, gain, width, bank='harp', reverse=false) {
      if (!Number.isFinite(t) || t<0 || !Number.isFinite(pitch)) return false
      duration = bounded(duration,.035,6,.15)
      gain = unit(gain)
      width = unit(width)
      const harp = parts[bank]
      if (!harp) return false
      const closest = Object.keys(harp.buffers).map(Number)
        .sort((a, b) => Math.abs(a - pitch) - Math.abs(b - pitch))[0]
      if (Math.abs(closest - pitch) > 5) return false
      const source = ctx.createBufferSource()
      const buffer = harp.buffers[closest]
      source.buffer = reverse ? reversed.get(buffer) : buffer
      if (!source.buffer) return false
      source.playbackRate.value = 2 ** ((pitch - closest) / 12)
      const level = ctx.createGain()
      const pan = ctx.createStereoPanner()
      pan.pan.value = (Math.random() * 2 - 1) * width
      level.gain.setValueAtTime(0, t)
      level.gain.linearRampToValueAtTime(gain, t + duration * .4)
      level.gain.linearRampToValueAtTime(0, t + duration)
      source.connect(level).connect(pan).connect(music)
      const offset = reverse ? Math.max(0,buffer.duration-duration*source.playbackRate.value-.025) :
        bank==='bow' ? .07+Math.random()*1.1 : .09+Math.random()*.23
      source.start(t, offset)
      source.stop(t + duration)
      return true
    },
    play(bank, pitch, time, duration, gain, cutoff, destination) {
      if (!Number.isFinite(time) || time<0 || !Number.isFinite(gain) || gain<=0) return false
      if (bank !== 'drum' && !Number.isFinite(pitch)) return false
      duration = bounded(duration,.035,6,.15)
      gain = bounded(gain,.0001,1,.1)
      cutoff = bounded(cutoff,80,16000,6500)
      const part = parts[bank]
      if (!part) return false
      if (bank === 'drum' && !part.buffers[pitch]) return false
      if (bank !== 'drum' && !Object.keys(part.buffers).some(n => Math.abs(n - pitch) <= 5)) return false
      // smplr 的單次 start 沒有獨立 attack 覆寫。加花與低音疊層使用同批解碼後的取樣，
      // 每個音各自淡入，避免一個新事件切掉前一音的殘響。
      if (destination) {
        const key = bank === 'drum' ? pitch : Object.keys(part.buffers)
          .sort((a,b)=>Math.abs(a-pitch)-Math.abs(b-pitch))[0]
        const src=ctx.createBufferSource(), level=ctx.createGain()
        src.buffer=part.buffers[key]
        if (bank !== 'drum') src.playbackRate.value=2**((pitch-key)/12)
        const end=time+duration+(bank==='drum' ? .04 : .28)
        level.gain.setValueAtTime(0,time)
        level.gain.linearRampToValueAtTime(gain,time+.020)
        level.gain.setValueAtTime(gain,time+duration)
        exponential(level.gain, .00001,end)
        const tone=ctx.createBiquadFilter()
        tone.frequency.value=bounded(cutoff,80,16000,6500)
        src.connect(tone).connect(level).connect(destination)
        src.start(time)
        src.stop(end)
        return true
      }
      part.sampler.start({
        note: pitch, time, duration, velocity: Math.round(127 * Math.sqrt(Math.min(1, gain))),
        ampRelease: bank === 'drum' ? .025 : Math.min(.32, duration * .5), lpfCutoffHz: cutoff,
      })
      return true
    },
    dispose() { for (const part of Object.values(parts)) part.sampler.dispose() },
  }
}
