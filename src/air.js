import { unit, exponential } from './audio-safety.js'
// 0 對應遠景，1 對應近景。兩個輸出與控制台共用同一個映射。
export function space(proximity) {
  const near = unit(proximity, .5)
  // S 曲線放大中距離的改變，避免必須貼住鏡頭才能聽見乾聲。
  const close = near * near * (3 - 2 * near)
  return { wet: .05 + .43 * (1 - close), close, zoom: .72 + .72 * near }
}

// 獨立試聽也走同一個無音高氣刷聲。
export function createBrush(ctx, destination) {
  const source = ctx.createGain()
  const dry = ctx.createGain()
  const wet = ctx.createGain()
  const reverb = ctx.createConvolver()
  reverb.buffer = roomImpulse(ctx)
  source.connect(dry).connect(destination)
  const highpass=ctx.createBiquadFilter(), preDelay=ctx.createDelay(.1)
  highpass.type='highpass'
  highpass.frequency.value=280
  preDelay.delayTime.value=.045
  source.connect(highpass).connect(preDelay).connect(reverb).connect(wet).connect(destination)
  function setDistance(proximity) {
    const mix = space(proximity).wet
    dry.gain.setTargetAtTime(1 - mix, ctx.currentTime, .08)
    wet.gain.setTargetAtTime(mix, ctx.currentTime, .08)
  }
  dry.gain.value = wet.gain.value = .5
  return { setDistance, trigger: brushedAir(ctx, source) }
}

export function noiseBuffer(ctx) {
  const buffer = ctx.createBuffer(1, 2 * ctx.sampleRate, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buffer
}

// 無固定音高，兩端淡入淡出，與呼吸共用同一段空氣質地。
export function brushedAir(ctx, out, noise = noiseBuffer(ctx)) {
  let last = -Infinity
  return function trigger() {
    const t = ctx.currentTime + .004
    if (t - last < 1.8) return
    last = t
    const source = ctx.createBufferSource()
    source.buffer = noise
    const brush = ctx.createBiquadFilter()
    brush.type = 'bandpass'
    brush.Q.value = .85
    brush.frequency.setValueAtTime(2650, t)
    exponential(brush.frequency, 1150, t + .23)
    const level = ctx.createGain()
    level.gain.setValueAtTime(0, t)
    level.gain.linearRampToValueAtTime(.0445, t + .034)
    exponential(level.gain, .00001, t + .32)
    source.connect(brush).connect(level).connect(out)
    source.start(t, .28, .33)
  }
}

export function roomImpulse(ctx, seconds = 3.2, decay = 3.2) {
  const impulse = ctx.createBuffer(2, Math.round(ctx.sampleRate * seconds), ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const samples = impulse.getChannelData(ch)
    for (let i = 0; i < samples.length; i++) {
      samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** decay
    }
  }
  return impulse
}
