import test from 'node:test'
import assert from 'node:assert/strict'
import { spectrumReader } from '../src/vj/analysis.js'
import { palette, forms } from '../src/vj/palette.js'
import { styles } from '../src/arrangements.js'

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

test('every groove maps to a form and wardrobe, light, trend and mode change the palette', () => {
  for (const name in styles) assert.ok([0,1,2,3].includes(forms[name]))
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
