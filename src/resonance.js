import { unit, exponential } from './audio-safety.js'
const hz = note => 440 * 2 ** ((note-69)/12)

// 敲擊激發的阻尼模態。長弓金屬使用非整數泛音與細小的彎音。
export function modal(ctx,out,note,t,life,amp,width,water=false) {
  const modes=water ? [[1,.32],[2.01,.31],[2.98,.17],[4.16,.04],[5.42,.025]] :
    [[1,.59],[1.999,.16],[3.98,.082],[6.32,.044],[9.2,.019]]
  modes.forEach(([ratio,weight],i)=>{
    const freq=hz(note)*ratio
    if(freq>9200) return
    const stop=t+(water?2.9:life+.95)/(1+i*.53)
    const src=ctx.createOscillator()
    const env=ctx.createGain()
    const pan=ctx.createStereoPanner()
    pan.pan.value=width*Math.sin(note+i*5)*.74
    src.frequency.value=freq
    src.detune.setValueAtTime(water ? -20+i*6 : 4,t)
    src.detune.linearRampToValueAtTime(0,t+(water ? .41 : .027))
    env.gain.setValueAtTime(0,t)
    env.gain.linearRampToValueAtTime(amp*weight,t+(water ? .16 : .023))
    exponential(env.gain, .00001,stop)
    src.connect(env).connect(pan).connect(out)
    src.start(t)
    src.stop(stop+.01)
  })
}

// 雙簧片激勵三個並聯共振峰，在 oo、ah、ee 之間過渡。
export function vowel(ctx,out,note,t,life,amp,width,breath) {
  breath=unit(breath,.5)
  const env=ctx.createGain()
  const end=t+life+.56
  env.gain.setValueAtTime(0,t)
  env.gain.linearRampToValueAtTime(amp,t+Math.min(life*.38,.31))
  env.gain.linearRampToValueAtTime(.78*amp,t+life)
  exponential(env.gain, .00001,end)
  for(const sign of [-1,1]) {
    const voice=ctx.createOscillator(), pan=ctx.createStereoPanner()
    voice.type='sawtooth'
    voice.frequency.value=hz(note)
    voice.detune.setValueAtTime(sign*11,t)
    voice.detune.linearRampToValueAtTime(sign*3,end)
    pan.pan.value=sign*width
    voice.connect(pan).connect(env)
    voice.start(t)
    voice.stop(end)
  }
  for(const [start,open,close,amount] of [[350,785,430,.79],[820,1200,2170,.53],[2590,2810,2980,.24]]) {
    const peak=ctx.createBiquadFilter(), mix=ctx.createGain()
    peak.type='bandpass'
    peak.Q.value=5
    peak.frequency.setValueAtTime(start,t)
    peak.frequency.linearRampToValueAtTime(open,t+life*.53)
    peak.frequency.linearRampToValueAtTime(open+(close-open)*breath,end)
    mix.gain.value=amount
    env.connect(peak).connect(mix).connect(out)
  }
}

// 彈簧的色散以一連串逐漸拉開的短啁啾模擬，保留乾聲起音。
export function springImpulse(ctx) {
  const buffer=ctx.createBuffer(2,Math.round(ctx.sampleRate*1.55),ctx.sampleRate)
  for(let ch=0;ch<2;ch++){
    const data=buffer.getChannelData(ch)
    for(let j=0;j<22;j++){
      const start=.012+j*.047+j*j*.00081+ch*.004
      for(let i=0;i<ctx.sampleRate*.15;i++){
        const t=i/ctx.sampleRate
        data[Math.floor(start*ctx.sampleRate)+i]+=Math.sin(12800*Math.log(1+7*t)*.31)*Math.exp(-30*t-4*start)
      }
    }
  }
  return buffer
}
