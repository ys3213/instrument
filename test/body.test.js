import test from 'node:test'
import assert from 'node:assert/strict'
import { BlinkDetector, BodyMetrics } from '../src/body-metrics.js'
import { space } from '../src/air.js'

const point = (x, y) => ({ x, y })
function face(width, left = .07, right = left) {
  return { cheeks: [point(.5 - width / 2, .3), point(.5 + width / 2, .3)], left, right }
}
function pose(width = .35, y = .45, reach = .17, wristY = .73) {
  const p = []
  p[11] = point(.5 - width / 2, y)
  p[12] = point(.5 + width / 2, y)
  p[15] = point(.5 - reach, wristY)
  p[16] = point(.5 + reach, wristY)
  return p
}

test('one short bilateral closure produces exactly one blink on reopening', () => {
  const b = new BlinkDetector()
  const events = [.06, .58, .9, .33, .12, .04, .09, .71, .15]
    .map((v, i) => b.update(face(.2, v), i * 60))
  assert.deepEqual(events, [false, false, false, false, true, false, false, false, false])
})

test('reject winks, starting closed, long closure, missing frames and chatter', () => {
  const b = new BlinkDetector()
  const open = face(.2)
  const shut = face(.2, .8)
  const frames = [shut, open, face(.2, .9, .1), open, shut, null, open,
    shut, shut, shut, shut, shut, shut, open, shut]
  frames.forEach((sample, i) => assert.equal(b.update(sample, i * 90), false))
  assert.equal(b.update(open, 1700), false)
  assert.equal(b.update(shut, 1750), false)
  assert.equal(b.update(open, 1800), true)
  assert.equal(b.update(shut, 1850), false)
  assert.equal(b.update(open, 1900), false)
  for (let t = 2000; t < 3500; t += 100) b.update(open, t)
  b.update(shut, 3500)
  assert.equal(b.update(open, 3600), true)
})

test('blink switch clears the envelope and never replays a pending blink', () => {
  const m = new BodyMetrics()
  const frame = (time, score) => m.update({ time, aspect: 1, face: face(.2, score) })
  frame(0, .1)
  frame(70, .9)
  assert.equal(frame(140, .1).blinkPulse, 1)
  assert.ok(Math.abs(frame(290, .1).blinkPulse - Math.exp(-1)) < .001)
  m.setBlink(false)
  assert.equal(frame(350, .9).blinkPulse, 0)
  assert.equal(frame(420, .1).blink, false)
  m.setBlink(true)
  frame(480, .8)
  assert.equal(frame(530, .1).blink, false)
})

test('approach smoothly narrows reverb and enlarges the view', () => {
  const m = new BodyMetrics()
  const far = m.update({ time: 0, aspect: 1, face: face(.08), pose: pose(.18) }).proximity
  const nearFrame = time => m.update({ time, aspect: 1, face: face(.5), pose: [] }).proximity
  const halfway = nearFrame(100)
  const near = nearFrame(1700)
  assert.equal(far, 0)
  assert.ok(halfway > 0 && halfway < near && near <= 1)
  assert.ok(space(far).wet > space(near).wet)
  assert.ok(space(far).zoom < space(near).zoom)
  assert.equal(m.update({ time: 1800, aspect: 1, face: null, pose: [] }).proximity, null)
})

test('shoulders alone give relative distance, normalized for aspect ratio', () => {
  const a = new BodyMetrics().update({ time: 0, aspect: 1, pose: pose(.6) })
  const b = new BodyMetrics().update({ time: 0, aspect: 2, pose: pose(.3) })
  assert.ok(a.proximity > 0 && a.proximity < 1)
  assert.ok(Math.abs(a.proximity - b.proximity) < .00001)
})

test('shoulder lift and release move breath around neutral, rapid movement suspends it', () => {
  const m = new BodyMetrics()
  const sample = (i, y) => m.update({ time: 100 * i, aspect: 1, pose: pose(.35, y) })
  assert.equal(sample(0, .45).breathPhase, .5)
  let s
  for (let i = 1; i <= 15; i++) s = sample(i, .45 - .001 * i)
  assert.ok(s.breathPhase > .65)
  for (let i = 16; i <= 45; i++) s = sample(i, .435 + .001 * (i - 15))
  assert.ok(s.breathPhase < .35)
  assert.equal(sample(46, .73).breathPhase, null)
})

test('fast extension triggers one swing, expands posture, then decays', () => {
  const m = new BodyMetrics()
  const frame = (time, p) => m.update({ time, aspect: 1, pose: p })
  const start = frame(0, pose())
  const swing = frame(100, pose(.35, .45, .43, .2))
  assert.equal(swing.swingImpulse, 1)
  assert.ok(swing.motionEnergy > start.motionEnergy)
  assert.ok(swing.postureSpread > start.postureSpread)
  assert.equal(frame(200, pose()).swing, false)
  const lost = frame(800, [])
  assert.ok(lost.swingImpulse < .1)
  assert.equal(lost.motionEnergy, null)
  assert.equal(frame(900, pose()).swing, false)
})

test('hand result reordering does not create a swing, actual acceleration does', () => {
  const m = new BodyMetrics()
  const hand = (time, ...xs) => m.update({ time, aspect: 1, hands: xs.map(x => point(x, .5)) })
  hand(0, .1, .9)
  assert.equal(hand(60, .9, .1).swing, false)
  assert.equal(hand(120, .75, .1).swing, true)
})

test('changing distance quickly resets the shoulder reference before estimating breath', () => {
  const m = new BodyMetrics()
  const read = (time, width) => m.update({ time, aspect: 1, pose: pose(width) })
  read(0, .3)
  assert.equal(read(100, .34).breathPhase, null)
  assert.equal(read(300, .34).breathPhase, null)
  assert.equal(read(600, .34).breathPhase, .5)
})

test('stationary video silences tracker drift, preserving face and pose measurements', () => {
  const m = new BodyMetrics()
  const read = (time, reach) => m.update({ time, aspect: 1, pose: pose(.35,.45,reach), movementConfirmed: false })
  read(0, .2)
  const values = read(100, .4)
  assert.equal(values.motionEnergy, 0)
  assert.equal(values.swing, false)
  assert.ok(values.postureSpread > 0)
  assert.ok(values.proximity > 0)
})
