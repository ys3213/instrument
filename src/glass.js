// 0 對應遠景，1 對應近景。兩個輸出與控制台共用同一個映射。
export function space(proximity) {
  const near = proximity ?? .5
  return { wet: .08 + .80 * (1 - near), zoom: .72 + .72 * near }
}

// 獨立試聽聲部，之後也能接到演出的主輸出。
export function createGlass(ctx, destination) {
  const source = ctx.createGain()
  const dry = ctx.createGain()
  const wet = ctx.createGain()
  const reverb = ctx.createConvolver()
  reverb.buffer = roomImpulse(ctx)
  source.connect(dry).connect(destination)
  source.connect(reverb).connect(wet).connect(destination)
  function setDistance(proximity) {
    const mix = space(proximity).wet
    dry.gain.setTargetAtTime(1 - mix, ctx.currentTime, .08)
    wet.gain.setTargetAtTime(mix, ctx.currentTime, .08)
  }
  dry.gain.value = wet.gain.value = .5
  return { setDistance, trigger: () => glassNote(ctx, source) }
}

export function glassNote(ctx, source) {
  const t = ctx.currentTime + .008
  // 微微偏離整數倍頻，讓尾音帶玻璃質感。每次只敲一顆。
  for (const [hz, amplitude, decay] of [[1568, .034, .87], [3161, .012, .5], [4952, .005, .28]]) {
    const tone = ctx.createOscillator()
    const env = ctx.createGain()
    tone.frequency.value = hz
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(amplitude, t + .007)
    env.gain.exponentialRampToValueAtTime(.00001, t + decay)
    tone.connect(env).connect(source)
    tone.start(t)
    tone.stop(t + decay)
  }
}

export function roomImpulse(ctx) {
  const impulse = ctx.createBuffer(2, Math.round(ctx.sampleRate * 3.2), ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const samples = impulse.getChannelData(ch)
    for (let i = 0; i < samples.length; i++) {
      samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 3.2
    }
  }
  return impulse
}
