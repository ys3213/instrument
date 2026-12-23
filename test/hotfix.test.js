import test from 'node:test'
import assert from 'node:assert/strict'
import { PerformanceClock } from '../src/heartbeat.js'
import { lookAhead, restoreGain } from '../src/audio-safety.js'
import { createVoices } from '../src/voices.js'

test('invalid, stale or far-future deadlines rejoin at +40ms without an event storm',()=>{
  const clock=new PerformanceClock()
  let index=0
  for (const deadline of [NaN,Infinity,-Infinity,7.849,10.001]) {
    clock.nextGrid=deadline
    const notes=[]
    clock.advance(8,136,(...args)=>notes.push(args),lookAhead)
    assert.equal(notes[0][0],8.04)
    assert.equal(notes[0][2],true)
    assert.ok(notes.length<=2)
    for(const [,step] of notes) assert.equal(step,index++)
  }
  const backlog=[]
  clock.advance(500,132,t=>backlog.push(t),10)
  assert.equal(backlog.length,2)
  assert.equal(backlog[0],500.04)
})

test('audio clock covers a 140ms stall, never schedules more than two steps or retries a failed step',()=>{
  const clock=new PerformanceClock()
  let expected=0
  for(const now of [0,.018,.036,.176,.194,.212,.23,.248,.266,.284,.302]){
    let count=0
    clock.advance(now,136,(t,i)=>{
      count++
      assert.equal(i,expected++)
      assert.ok(Math.abs(t-(.04+i*15/136))<1e-6)
    },lookAhead)
    assert.ok(count<=2)
  }
  assert.equal(expected,5)
  const before=clock.nextGrid
  assert.throws(()=>clock.advance(before-.05,136,()=>{throw Error('voice')},lookAhead))
  assert.ok(clock.nextGrid>before)
})

test('watchdog repairs stuck active buses without unmuting intentional zero sends or volume',()=>{
  const calls=[]
  const gain={value:0,cancelScheduledValues:t=>calls.push(t),setValueAtTime:v=>calls.push(v),
    linearRampToValueAtTime:(v,t)=>calls.push([v,t])}
  restoreGain({gain},0,10)
  assert.equal(calls.length,0)
  restoreGain({gain},.6,10)
  assert.deepEqual(calls,[10,0,[.6,10.02]])
  gain.value=NaN
  restoreGain({gain},1,11)
  assert.deepEqual(calls.at(-1),[1,11.02])
  gain.value=.65
  restoreGain({gain},1,12)
  assert.equal(calls.length,6)
})

test('a failed sample does not prevent the next voice in the same chord',t=>{
  const warn=t.mock.method(console,'warn',()=>{})
  const stub={gain:{},connect(){return this},start(){}}
  const ctx={sampleRate:100,createBuffer:()=>({getChannelData:()=>new Float32Array(200)}),
    createBufferSource:()=>stub,createGain:()=>stub,createBiquadFilter:()=>stub}
  const played=[]
  const voices=createVoices(ctx,{music:stub},{play(bank,note){
    if(note===60) throw Error('test sample failure')
    played.push(note)
    return true
  }})
  for(const note of [60,64,67]) voices.play({voice:'grand',note,gain:.2,length:2},1,.14,'euphoria',.4)
  assert.equal(warn.mock.callCount(),1)
  assert.deepEqual(played,[64,67])
})
