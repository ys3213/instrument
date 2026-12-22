import test from 'node:test'
import assert from 'node:assert/strict'
import { approach, presets } from '../src/backup.js'
import { fxTargets } from '../src/rack.js'
import { worlds } from '../src/worlds.js'
import { createDirector } from '../src/vj/director.js'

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


test('near and far endpoints remain distinct across timbres and breathing', () => {
  for (const [world, {groove}] of Object.entries(worlds)) {
    for (const breath of [0,1]) {
      let last = 1
      for (let i=0;i<=100;i++) {
        const fx=fxTargets(groove,1,breath,i/100,1,world)
        assert.ok(fx.reverb <= last)
        last=fx.reverb
        if(i===0) {
          assert.ok(Math.abs(fx.reverb-.82)<1e-6 && fx.shimmer>=.39)
          assert.ok(fx.filter<.6)
        }
        if(i===100) {
          assert.equal(fx.reverb,.05)
          assert.equal(fx.shimmer,0)
          assert.equal(fx.filter,1)
        }
      }
    }
  }
})

test('demo preset changes cue their own shots on the same score, manual lock wins', () => {
  const director=createDirector()
  const shots=[]
  for (const [i,{world,values}] of Object.values(presets).entries()) {
    const data={world,seed:42,demo:world,bar:2*i}
    assert.ok(worlds[world] && values[0]>=72 && values[0]<=136)
    assert.ok(values.slice(1).every(n=>n>=0 && n<=1))
    shots.push(director(i*4,data).shot)
  }
  assert.deepEqual(shots,[4,3,2,5])
  assert.equal(director(16,{seed:42,shot:6,demo:'analog',world:'analog'}).shot,6)
})
