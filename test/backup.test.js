import test from 'node:test'
import assert from 'node:assert/strict'
import { approach } from '../src/backup.js'

test('override follows its target smoothly regardless of camera frame rate', () => {
  function transition(fps) {
    let value=72
    for (let i=0;i<fps*2;i++) value=approach(value,132,1/fps,1.45)
    return value
  }
  const bpm=transition(30)
  assert.ok(bpm>72 && bpm<132)
  assert.ok(Math.abs(transition(15)-transition(60))<.00001)
  assert.ok(approach(bpm,72,.033,1.45)<bpm)
  assert.equal(approach(null,72,0,1.45),72)
})
