import test from 'node:test'
import assert from 'node:assert/strict'
import { compose, evolve, score, tempoFor, tensionFor, changeWorld, riseNotes } from '../src/arrangements.js'
import { fxTargets } from '../src/rack.js'
import { lookAhead, exponential } from '../src/audio-safety.js'
import { HeartbeatClock } from '../src/heartbeat.js'
import { createDirector } from '../src/vj/director.js'
import { sectionDue } from '../src/sections.js'
import { sense } from '../src/scene.js'
import { worlds } from '../src/worlds.js'

test('bad sensor frames do not poison tempo, FX or exponential targets',()=>{
  for (const bad of [Infinity,-Infinity,NaN,null,undefined]) {
    const heart={hr:bad, hrOffset:bad,hrDelta:bad,hrVolatility:bad}
    const state=sense(heart,{motionEnergy:bad},{wardrobeHue:bad,ambientLight:bad,warmth:bad})
    const song=compose(state)
    assert.ok(worlds[song.world])
    assert.ok(Number.isFinite(tempoFor(bad,bad,bad)))
    const fx=fxTargets(song.id,bad,bad,bad,tensionFor(heart),song.world)
    assert.ok(Object.values(fx).every(x=>Number.isFinite(x) && x>=0 && x<=1))
  }
  const targets=[]
  const param={exponentialRampToValueAtTime:v=>targets.push(v)}
  for(const n of [NaN,Infinity,0,-1,.012]) exponential(param,n,1)
  exponential(param,1,NaN)
  assert.equal(targets.length,5)
  assert.ok(targets.every(v=>v>0 && Number.isFinite(v)))
})

test('180 ms buffer covers a 140 ms main-thread stall without losing a sixteenth',()=>{
  const clock=new HeartbeatClock(), events=[]
  for (const now of [0,.018,.036,.176,.194,.212,.23,.248,.266,.284,.302]) {
    clock.advance(now,136,(t,tick)=>events.push([t,tick]),lookAhead)
  }
  assert.equal(events.length,9)
  for (const [i,[t,tick]] of events.entries()) {
    assert.equal(tick,i)
    assert.ok(Math.abs(t-.012-i*60/136/8)<1e-7)
  }
})

test('automatic cuts and new orchestration stay in time at every supported whole BPM',()=>{
  for (let bpm=72;bpm<=136;bpm++) {
    const direct=createDirector()
    let shot, last=0, change=0, cuts=0, transitions=0
    let song=compose({},undefined,undefined,undefined,56)
    for(let bar=0;bar<90;bar++) {
      const t=bar*240/bpm
      const frame=direct(t,{bar,bpm,barTime:t,liveAuto:true,world:song.world,seed:56})
      if (bar && frame.shot!==shot) {
        assert.ok(t-last>=15.999 && t-last<=20.001)
        last=t
        cuts++
      }
      shot=frame.shot
      if (bar%2===0 && sectionDue(t-change,bpm,false)) {
        assert.ok(t-change>=23.999 && t-change<=32.001)
        const next=changeWorld(song,{},bar)
        assert.notEqual(next.world,song.world)
        assert.equal(next.key,song.key)
        assert.equal(next.chords,song.chords)
        assert.equal(next.hook,song.hook)
        song=next
        change=t
        transitions++
      }
    }
    assert.ok(cuts>=7 && transitions>=4)
  }
})

test('all pitched events are chord tones or non-clashing pentatonic/ninth passing notes',()=>{
  const modes=new Set(), colors=new Set()
  for(let seed=0;seed<180;seed++) {
    const state={motion:(seed%5)/4,stress:(seed%7)/6,light:seed%2,hue:seed*23%360}
    const initial=compose(state,undefined,undefined,undefined,seed)
    for (const song of [initial,evolve(initial,state)]) {
      modes.add(song.mode)
      colors.add(song.world)
      const pent=['Dorian','Minor'].includes(song.mode) ? [0,3,5,7,10] : [0,2,4,7,9]
      for(let bar=0;bar<8;bar++){
        const chord=song.chords[bar%4]
        const pcs=chord.map(n=>n%12)
        for(let step=0;step<16;step++) {
          for(const e of score(song,bar,step,.95,.9,.7)) {
            if (e.voice==='drum') continue
            assert.ok(Number.isInteger(e.note))
            if (pcs.includes(e.note%12)) continue
            assert.ok(e.voice===song.lead && step%4!==0)
            assert.ok(pent.includes((e.note-song.key)%12) || (e.note-chord[0])%12===2)
            assert.ok(pcs.every(pc=>![1,11].includes((e.note-pc)%12)))
          }
        }
        const start=riseNotes(chord).slice(0,2)
        const next=song.chords[(bar+1)%4]
        const tail=riseNotes(next,start[1]).slice(0,4)
        assert.ok(tail[0]>start[1] && tail.every(n=>next.some(p=>(n-p)%12===0)))
      }
    }
  }
  assert.equal(modes.size,5)
  assert.equal(colors.size,6)
})
