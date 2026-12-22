// 所有時間以 AudioContext 秒表示。每個短音都有明確的停止時間。
export const hz = note => 440 * 2 ** ((note - 69) / 12)

function envelope(ctx, out, t, peak, attack, length) {
  const node = ctx.createGain()
  node.gain.setValueAtTime(0, t)
  node.gain.linearRampToValueAtTime(peak, t + attack)
  node.gain.exponentialRampToValueAtTime(.00001, t + length)
  node.gain.linearRampToValueAtTime(0, t + length + .006)
  node.connect(out)
  return node
}

function partial(ctx, out, t, freq, volume, attack, length, end = freq) {
  const tone = ctx.createOscillator()
  tone.frequency.setValueAtTime(freq, t)
  if (end !== freq) tone.frequency.exponentialRampToValueAtTime(end, t + .058)
  tone.connect(envelope(ctx, out, t, volume, attack, length))
  tone.start(t)
  tone.stop(t + length + .007)
}

function pan(ctx, output, position) {
  const node = ctx.createStereoPanner()
  node.pan.value = position
  node.connect(output)
  return node
}

// 合成一段持續的弦鳴，電子層從中切出不同起點、速度和長度的片段。
function makeTextures(ctx) {
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const string = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const n = noise.getChannelData(0)
  const s = string.getChannelData(0)
  for (let i = 0; i < n.length; i++) {
    const t = i / ctx.sampleRate
    const phase = t * Math.PI * 2 * hz(62)
    n[i] = Math.random() * 2 - 1
    s[i] = .48 * Math.sin(phase + 1.4 * Math.sin(phase * 2.005 + t * 4)) +
      .29 * Math.sin(3 * phase + t * 8) + .15 * Math.sin(5.012 * phase)
  }
  return { noise, string }
}

export function createVoices(ctx, music, bass) {
  const { noise, string } = makeTextures(ctx)

  function air(out, t, freq, level, length, sweep = freq) {
    const hiss = ctx.createBufferSource()
    hiss.buffer = noise
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.Q.value = 2.2
    band.frequency.setValueAtTime(freq, t)
    band.frequency.exponentialRampToValueAtTime(sweep, t + length * .7)
    hiss.connect(band).connect(envelope(ctx, out, t, level, .002, length))
    hiss.start(t, .3)
    hiss.stop(t + length + .008)
  }

  function pulse(t, level = 1) {
    // 短促的下滑與八度共鳴，讓小喇叭也聽得到低頻的輪廓。
    partial(ctx, bass, t, 96, .32 * level, .008, .57, 55)
    partial(ctx, bass, t, 158, .115 * level, .005, .32, 110)
    partial(ctx, bass, t + .108, 117, .081 * level, .01, .31, 73.42)
  }

  function key(t, note, level, position) {
    const out = pan(ctx, music, position)
    const f = hz(note)
    // 毛氈敲擊和微小非整數泛音。高頻比基音先消退。
    air(out, t, 940, .043 * level, .095)
    for (const [ratio, volume, life] of [[1,.16,3.7], [1.0017,.065,3.1],
      [2.003,.068,1.8], [3.008,.033,1.15], [4.016,.014,.54]]) {
      partial(ctx, out, t, f * ratio, volume * level, .007, life)
    }
  }

  function grain(t, note, pos, seed, level = 1) {
    const grain = ctx.createBufferSource()
    grain.buffer = string
    grain.playbackRate.value = hz(note) / hz(62)
    const life = .065 + (seed % 4) * .021
    grain.connect(envelope(ctx, pan(ctx, music, pos), t, .115 * level, .009, life))
    grain.start(t, .07 + (seed * .173) % 1.1)
    grain.stop(t + life + .007)
  }

  function click(t, pos, level) {
    const out = pan(ctx, music, pos)
    air(out, t, 6400, .22 * level, .055)
    partial(ctx, out, t, 1780, .044 * level, .001, .049, 1030)
  }

  function swing(t, note, width) {
    const f = hz(note)
    // 同樣的揮手固定得到同一組音程與切分，第一個音不等拍點。
    key(t, note - 12, .88, -.22)
    partial(ctx, music, t, f * 2.01, .072, .003, .78)
    partial(ctx, music, t, f * 3.03, .038, .003, .58)
    air(music, t, 6100, .32, .65, 330)
    for (const [i, delay] of [0,.052,.091,.171,.259].entries()) {
      const side = (i % 2 ? -1 : 1) * width
      grain(t + delay, note + [0,7,12,7,0][i], side, i, 1.1 - .12 * i)
      click(t + delay, -side, .85 - .11 * i)
    }
  }
  return { noise, pulse, key, click, grain, swing }
}

// 大提琴式持續音。共同根音與五度不動，另外兩組弦在大七和小九間交疊。
export function strings(ctx, out, noise) {
  const open = ctx.createGain()
  const tense = ctx.createGain()
  const bow = ctx.createBiquadFilter()
  bow.frequency.value = 750
  open.connect(bow)
  tense.connect(bow)
  bow.connect(out)
  const sides = []
  function voice(note, amplitude, bus, side) {
    const stereo = pan(ctx, bus, side * .32)
    sides.push({ stereo, side })
    const gain = ctx.createGain()
    gain.gain.value = amplitude
    gain.connect(stereo)
    for (const detune of [-3.1, 3.1]) {
      const tone = ctx.createOscillator()
      tone.type = detune > 0 ? 'sawtooth' : 'triangle'
      tone.frequency.value = hz(note)
      tone.detune.value = detune
      tone.connect(gain)
      tone.start()
    }
  }
  voice(38, .075, bow, -.24)
  voice(45, .049, bow, .48)
  voice(54, .037, open, -.8)
  voice(61, .023, open, .95)
  voice(53, .041, tense, -.8)
  voice(60, .036, tense, .95)
  voice(64, .018, tense, .2)
  open.gain.value = 1
  tense.gain.value = 0
  const wind = ctx.createBufferSource()
  wind.buffer = noise
  wind.loop = true
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 2600
  const level = ctx.createGain()
  level.gain.value = 0
  wind.connect(band).connect(level).connect(out)
  wind.start()

  return {
    harmony(tension) {
      open.gain.setTargetAtTime(1 - tension, ctx.currentTime, 1.1)
      tense.gain.setTargetAtTime(tension, ctx.currentTime, 1.1)
    },
    color(energy, breath, spread, near) {
      const t = ctx.currentTime
      bow.frequency.setTargetAtTime(360 + 850 * spread + 900 * near + 1550 * energy, t, .009)
      for (const { stereo, side } of sides) {
        stereo.pan.setTargetAtTime(side * (.12 + .85 * spread), t, .009)
      }
      level.gain.setTargetAtTime(.019 * breath ** 2, t, .08)
      band.frequency.setTargetAtTime(1200 + 3200 * breath, t, .08)
    },
  }
}
