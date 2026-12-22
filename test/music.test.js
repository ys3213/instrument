import test from 'node:test'
import assert from 'node:assert/strict'
import { HeartbeatClock } from '../src/heartbeat.js'
import { score, styles, tempoFor, tensionFor } from '../src/arrangements.js'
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

test('each score has four bars, silent hooks at rest and a distinct moving arrangement', () => {
  assert.equal(Object.keys(styles).length, 5)
  const patterns = new Set()
  for (const [id, style] of Object.entries(styles)) {
    const pattern = []
    for (let bar = 0; bar < 4; bar++) {
      const sequence = motion => Array.from({ length: 16 }, (_, step) =>
        score(id, bar, step, motion, .28)).flat()
      const still = sequence(0)
      const playing = sequence(.85)
      for (const part of ['pad', 'bass', 'drum', style.keys]) {
        assert.ok(still.some(event => event.voice === part), id + ' ' + part)
      }
      assert.ok(!still.some(event => event.voice === 'arp'))
      assert.ok(playing.some(event => event.voice === 'arp'))
      for (const [step, note] of style.hook[bar]) {
        const match = event => event.voice === style.lead && event.note === note
        assert.ok(score(id, bar, step, .85, .28).some(match))
        assert.ok(!score(id, bar, step, 0, .28).some(match))
      }
      assert.ok(playing.every(event => event.gain > 0 && event.length > 0))
      pattern.push(playing)
    }
    patterns.add(JSON.stringify(pattern))
    assert.notDeepEqual(score(id, 3, 15, .9, .8, 1), score(id, 3, 15, .9, .8, -1))
  }
  assert.equal(patterns.size, 5)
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

test('sensing uses available inputs and re-sensing avoids the current style', () => {
  assert.equal(sense({}, {}).name, 'nocturne')
  assert.equal(sense({}, {}, { wardrobeHue: 213, wardrobeSaturation: .32 }).name, 'drift')
  assert.equal(sense({}, {}, { ambientLight: .83, warmth: .4 }).name, 'euphoria')
  assert.equal(sense({}, { motionEnergy: .73 }).name, 'kinetic')
  const heart = { hr: 120, hrDelta: .6 }
  assert.equal(sense(heart, {}).name, 'voltage')
  assert.notEqual(sense(heart, {}, {}, 'voltage', () => 0).name, 'voltage')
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
