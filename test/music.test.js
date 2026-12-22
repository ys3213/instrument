import test from 'node:test'
import assert from 'node:assert/strict'
import { HeartbeatClock } from '../src/heartbeat.js'
import { score } from '../src/instrument.js'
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

test('stillness is pulse only, 2x adds exactly one softer subdivision', () => {
  for (const double of [false, true]) {
    const still = Array.from({ length: 64 }, (_, i) => score(i, .06, double))
    assert.ok(still.every(step => Object.keys(step).length === 1))
    assert.equal(still.filter(step => step.pulse === 1).length, 8)
    assert.equal(still.filter(step => step.pulse > 0).length, double ? 16 : 8)
    const moving = Array.from({ length: 64 }, (_, i) => score(i, .85, double))
    for (const part of ['key', 'grain', 'click']) assert.ok(moving.some(step => step[part]))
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
