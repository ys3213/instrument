import test from 'node:test'
import assert from 'node:assert/strict'
import { HeartbeatClock } from '../src/heartbeat.js'
import { compose, evolve, modes, riseNotes, score, styles, tempoFor, tensionFor } from '../src/arrangements.js'
import { sceneColors, sense } from '../src/scene.js'
import { sampleKey } from '../src/samples.js'
import { changed, displacement } from '../src/fast-motion.js'

test('no imaginary tempo before a reading, then 75 BPM even with sparse updates', () => {
  const c = new HeartbeatClock()
  const beats = []
  const render = (t, tick) => { if (tick % 8 === 0) beats.push(t) }
  c.advance(0, null, render)
  assert.deepEqual(beats, [])
  for (let ms = 0; ms < 60000; ms += 20) {
    c.advance(ms / 1000, ms % 5000 === 0 ? 75 : null, render)
  }
  assert.equal(beats.filter(t => t < 60).length, 75)
  beats.forEach((t, i) => assert.ok(Math.abs(t - .012 - i * .8) < .000001))
})

test('tempo changes preserve partial beats and stalls do not cause catch-up bursts', () => {
  const c = new HeartbeatClock()
  const beats = []
  const render = (t, tick) => { if (tick % 8 === 0) beats.push(t) }
  c.advance(0, 60, render, .512)
  c.advance(.512, 120, render, .5)
  assert.ok(Math.abs(beats[1] - .762) < .000001)
  c.advance(80, null, render)
  assert.ok(beats.length <= 3)
  assert.ok(beats.slice(2).every(t => t >= 80))
})

test('tempo follows the selected heart ratio within the musical range', () => {
  assert.equal(tempoFor(null, 1, 122), 122)
  assert.equal(tempoFor(77, 1), 77)
  assert.equal(tempoFor(158, .5), 79)
  assert.equal(tempoFor(64, 2), 128)
  assert.equal(tempoFor(50, 1), 72)
  assert.equal(tempoFor(78, 2), 136)
  assert.ok(tensionFor({ hrDelta: .3, hrOffset: 8 }) > tensionFor({ hrDelta: -.2 }))
})

test('each generated score has an eight-bar hook, audible hooks at rest and a distinct moving arrangement', () => {
  assert.equal(Object.keys(styles).length, 6)
  const patterns = new Set()
  for (const id of Object.keys(styles)) {
    const style = compose({}, id)
    const pattern = []
    for (let bar = 0; bar < 8; bar++) {
      const sequence = motion => Array.from({ length: 16 }, (_, step) =>
        score(style, bar, step, motion, .28)).flat()
      const still = sequence(0)
      const playing = sequence(.85)
      for (const part of [style.bed, 'bass', 'drum', style.keys]) {
        assert.ok(still.some(event => event.voice === part), id + ' ' + part)
      }
      assert.ok(!still.some(event => event.voice === 'arp'))
      assert.ok(playing.some(event => event.voice === 'arp'))
      for (const [step, note] of style.hook[bar]) {
        const match = event => event.voice === style.lead && event.note === note
        assert.ok(score(style, bar, step, .85, .28).some(match))
        assert.ok(score(style, bar, step, 0, .28).some(match))
      }
      assert.ok(playing.every(event => event.gain > 0 && event.length > 0))
      pattern.push(playing)
    }
    patterns.add(JSON.stringify(pattern))
    assert.notDeepEqual(score(style, 3, 15, .9, .8, 1), score(style, 3, 15, .9, .8, -1))
  }
  assert.equal(patterns.size, 6)
})

test('smplr uses playable note names for melodies and aliases for percussion', () => {
  assert.deepEqual([36, 56, 60, 69, 83, 'clap'].map(sampleKey), ['C2','G#3','C4','A4','B5','clap'])
})

test('shirt patch is distinct from the room and suppressed when shoulders disappear', () => {
  const pixels = new Uint8Array(40 * 24 * 4)
  const pose = []
  pose[11] = { x: .25, y: .25, visibility: .9 }
  pose[12] = { x: .75, y: .25, visibility: .9 }
  for (let y = 0; y < 24; y++) for (let x = 0; x < 40; x++) {
    const shirt = x > 14 && x < 26 && y > 8 && y < 16
    pixels.set(shirt ? [240, 0, 0] : [40, 80, 180], 4 * (40 * y + x))
  }
  const scene = sceneColors(pixels, 40, 24, pose)
  assert.equal(scene.wardrobeHue, 0)
  assert.equal(scene.wardrobeSaturation, 1)
  assert.ok(scene.warmth < 0 && scene.ambientLight > 0)
  pixels.fill(110)
  assert.equal(sceneColors(pixels, 40, 24, pose).wardrobeHue, null)
  assert.equal(sceneColors(pixels, 40, 24, [], scene).color, null)
})

test('21 progressions avoid diminished triads and fit all five modes', () => {
  let count = 0
  for (const [scale, progressions] of Object.values(modes)) {
    for (const path of progressions) {
      count++
      for (const n of path) assert.equal((scale[(+n+3)%7] - scale[n-1] + 12)%12, 7)
    }
  }
  assert.equal(count, 21)
})

test('state shapes the groove, variations keep the key and fills ascend by chord tones', () => {
  assert.equal(compose(sense({hr:138}, {motionEnergy:.9})).id, 'voltage')
  assert.equal(compose(sense({hr:61}, {motionEnergy:0}, {ambientLight:.95})).id, 'drift')
  let song = compose()
  for (let i=0; i<80; i++) {
    const next = evolve(song, { light: i%2, motion: i%2 })
    assert.equal(next.key, song.key)
    assert.equal(next.mode, song.mode)
    assert.notDeepEqual(next.hook, song.hook)
    for (const chord of next.chords) {
      const run = riseNotes(chord)
      assert.equal(run.length, 6)
      assert.ok(run.every((n,j) => (!j || n>run[j-1]) && chord.some(p => (p-n)%12===0)))
    }
    song = next
  }
})

test('local wrist movement is detected without reacting to an empty or uniformly lit frame', () => {
  const a = new Uint8Array(128 * 72 * 4)
  const b = new Uint8Array(a.length)
  assert.equal(displacement(a, b, .5, .5), 0)
  b.fill(190)
  assert.equal(displacement(a, b, .5, .5), 0)
  b.fill(0)
  for (let y = 34; y < 38; y++) for (let x = 62; x < 66; x++) {
    a[(y * 128 + x) * 4 + 1] = 150
    b[(y * 128 + x + 3) * 4 + 1] = 150
  }
  assert.equal(displacement(a, b, .5, .5), 3)
})

test('the image gate rejects global brightness changes but sees a local edge', () => {
  const prev = new Uint8Array(128 * 72 * 4)
  const next = new Uint8Array(prev.length).fill(22)
  assert.equal(changed(prev, next, .5, .5), false)
  for (let row = 32; row < 40; row++) next[(row * 128 + 64) * 4 + 1] = 160
  assert.equal(changed(prev, next, .5, .5), true)
})

test('six timbres remain distinct on one groove and a fixed seed repeats the score',()=>{
  const voices=new Set()
  for (const world of ['analog','micro','crystal','rhodes','choir','bowed']) {
    const phrase=compose({},'euphoria',null,world,42)
    assert.deepEqual(phrase,compose({},'euphoria',null,world,42))
    assert.equal(evolve(phrase,{}).world,world)
    const notes=Array.from({length:16},(_,step)=>score(phrase,0,step,0,0)).flat()
    assert.ok(notes.some(n=>n.voice===phrase.lead))
    assert.ok(notes.some(n=>n.voice===phrase.keys))
    voices.add([...new Set(notes.map(n=>n.voice))].sort().join())
  }
  assert.equal(voices.size,6)
})
