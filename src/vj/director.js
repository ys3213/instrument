import { sectionDue } from '../sections.js'
// 固定鏡頭優先。自動模式每輪走遍六幕，由音訊小節而非畫面更新次數決定切點。
const openings = { analog:2, crystal:4, choir:1, rhodes:3, micro:6, bowed:5 }

export function createDirector(){
  let shot=1, previous=1, start=-10, duration=1, lastBar=0, next=8
  let lastCut, automatic=false
  let bag=[], seed, demo, manual=0, lastAction=-10, rising=false, heated=false
  function cut(to,t,bar,seconds){
    if (shot!==to) {
      previous=shot
      shot=to
      start=t
      duration=seconds
    }
    next=bar+(to===5 || to===1 ? 12 : 8)
  }
  function pick(data){
    if(!bag.length) {
      const offset=(data.seed ?? 0)%5
      bag=[1,3,5,2,4,6].filter(n=>n!==shot)
      bag=bag.slice(offset).concat(bag.slice(0,offset))
    }
    if (data.motionEnergy>.72 && bag.includes(2)) return bag.splice(bag.indexOf(2),1)[0]
    return bag.shift()
  }
  return (t,data)=>{
    const bar=data.bar ?? Math.floor(t/2.4)
    const lock=data.shot ?? 0
    const auto=!!data.liveAuto && !lock && Number.isFinite(data.barTime)
    if (auto && !automatic) lastCut=data.barTime
    automatic=auto
    const due=auto ? bar!==lastBar && sectionDue(data.barTime-lastCut,data.bpm,true) : bar>=next
    const hit=(data.riser ?? 0)>.36
    const hot=(data.hrDelta ?? 0)>.55
    const action=(hit&&!rising || hot&&!heated) && t-lastAction>2.1
    rising=hit
    heated=hot
    if (action) lastAction=t
    if(lock){
      if(lock!==manual) cut(lock,t,bar,.85)
    } else if(manual || data.seed!==seed || data.demo!==demo || bar<lastBar){
      bag=[]
      lastCut=data.barTime
      cut(openings[data.world] ?? pick(data),t,bar,1.65)
    } else if (action || due) {
      lastCut=data.barTime
      cut(pick(data),t,bar,action ? .64 : 2.5)
    }
    manual=lock
    seed=data.seed
    demo=data.demo
    lastBar=bar
    const x=Math.min(1,Math.max(0,(t-start)/duration))
    return {shot, previous, mix:x*x*(3-2*x), shift:Math.max(Math.sin(Math.PI*x)*.84, data.riser??0, Math.max(0,1-(t-lastAction)/.95)) }
  }
}
