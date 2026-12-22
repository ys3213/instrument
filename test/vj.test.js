import test from 'node:test'
import assert from 'node:assert/strict'
import { spectrumReader } from '../src/vj/analysis.js'
import { palette } from '../src/vj/palette.js'
import { createDirector } from '../src/vj/director.js'

test('FFT bin boundaries and RMS at 44.1 and 48 kHz, with a gradual release', () => {
  for (const sampleRate of [44100,48000]) {
    for (const [key,hz] of Object.entries({low:80,mid:660,high:7000})) {
      let silent = false
      const read = spectrumReader({
        frequencyBinCount:512, fftSize:1024, context:{sampleRate},
        getFloatFrequencyData(bins) {
          bins.fill(-Infinity)
          if (!silent) bins[Math.round(hz*1024/sampleRate)] = -20
        },
        getFloatTimeDomainData(data) { data.fill(silent ? 0 : .1) },
      })
      const peak = {...read()}
      assert.ok(peak[key] > .6 && peak.rms > .6)
      assert.equal(peak.low+peak.mid+peak.high, peak[key])
      silent = true
      assert.ok(read()[key] < peak[key] && read()[key] > 0)
    }
  }
})

test('wardrobe, light, trend and mode change the palette', () => {
  for (const change of [{hrDelta:.4}, {wardrobeHue:30,wardrobeSaturation:.5}, {warmth:-.7}, {mode:'Minor'}]) {
    assert.notDeepEqual(palette(change),palette({}))
  }
})

test('ripple spectrum locates a narrow peak and retains sixteen bounded bands', () => {
  const read = spectrumReader({
    frequencyBinCount:512, fftSize:1024, context:{sampleRate:48000},
    getFloatFrequencyData(bins) { bins.fill(-Infinity); bins[32] = -23 },
    getFloatTimeDomainData(data) { data.fill(0) },
  })
  const {spectrum}=read()
  assert.equal(spectrum.length,16)
  assert.ok(spectrum.every(n=>n>=0 && n<=1))
  assert.ok(spectrum[9]>0)
  assert.equal(spectrum.filter(n=>n>0).length,1)
})

test('five minutes of music visits six shots, dissolving every 8 to 16 bars', () => {
  const director=createDirector()
  const seen=new Set()
  let previous, start
  for(let bar=0; bar<150; bar++){
    const data={world:'analog',bar,seed:127}
    const frame=director(bar*2,data)
    if(previous!==frame.shot) {
      if(previous) assert.ok(bar-start>=8 && bar-start<=16)
      assert.equal(frame.mix,0)
      assert.ok(director(bar*2+.3,data).mix>0)
      start=bar
      previous=frame.shot
    }
    seen.add(frame.shot)
  }
  assert.equal(seen.size,6)
})

test('sustained gesture cuts once, a locked shot still receives spectral movement',()=>{
  const director=createDirector()
  const data={bar:1,seed:18,world:'choir'}
  const a=director(0,data)
  const b=director(3,{...data,riser:1})
  assert.notEqual(a.shot,b.shot)
  assert.equal(director(6,{...data,riser:.9}).shot,b.shot)
  director(7,{...data,shot:5})
  const locked=director(10,{...data,shot:5,hrDelta:1})
  assert.equal(locked.shot,5)
  assert.ok(locked.shift>.9)
})
