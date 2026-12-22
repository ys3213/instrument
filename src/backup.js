export const presets = {
  '靜息平靜': { values:[78,.06,.28,.72,.5], world:'crystal', speed:1.02 },
  '揮動切入': { values:[112,.68,.84,.56,.5], world:'rhodes', speed:1.46 },
  '高心率爆發': { values:[126,.91,.96,.95,.5], world:'analog', speed:1.84 },
  '深呼吸冷卻': { values:[76,.12,.43,.05,.5], world:'bowed', speed:.79 },
}
const controls = [
  ['hr','心率',55,165,112],
  ['motionEnergy','動作',0,100,48],
  ['postureSpread','展開',0,100,50],
  ['proximity','靠近程度',0,100,50],
  ['breathPhase','呼吸',0,100,50],
]
const el = id => document.getElementById(id)
export const approach = (a,b,dt,tau) => a == null ? b : a+(b-a)*(1-Math.exp(-dt/tau))

export function createBackup(onPreset) {
  const heartSwitch = el('demoHeart'), bodySwitch = el('demoBody')
  let autoBreath=false, autoMotion=false
  let selected, swingAt = -Infinity, blinkAt = -Infinity, phase = 0
  let previous = performance.now(), bpm, trend=0, base
  const sliders={}, smooth={}
  for (const [key,label,min,max,value] of controls) {
    const row=document.createElement('label')
    row.innerHTML=label+'<output></output><input type="range" min="'+min+'" max="'+max+'" value="'+value+'">'
    const slider = row.querySelector('input')
    sliders[key]=slider
    slider.id='sim-'+key
    slider.oninput=()=>{
      if (key==='hr') heartSwitch.checked=true
      else bodySwitch.checked=true
      if (key==='breathPhase') autoBreath=false
      if (key==='motionEnergy') autoMotion=false
      refresh()
    }
    el('faders').append(row)
  }
  function refresh() {
    const h=heartSwitch.checked, b=bodySwitch.checked
    el('routing').textContent=h && b ? '全模擬' : h ? '心率模擬' : b ? '動作模擬' : 'Live'
    el('goLive').ariaPressed=String(!h && !b)
    for (const button of el('presets').children) button.ariaPressed=String(button.textContent===selected)
    for (const key in sliders) {
      const slider=sliders[key]
      slider.parentElement.querySelector('output').textContent=slider.value+(key==='hr'?' BPM':'%')
    }
  }
  for (const [label,{values,world}] of Object.entries(presets)) {
    const button=document.createElement('button')
    button.textContent=label
    button.onclick=()=>{
      selected=label
      autoBreath=autoMotion=true
      onPreset(world)
      heartSwitch.checked=bodySwitch.checked=true
      controls.forEach(([key],i)=>{sliders[key].value=values[i]*(i===0?1:100)})
      swingAt=label==='揮動切入' ? performance.now()+450 : -Infinity
      refresh()
    }
    el('presets').append(button)
  }
  el('goLive').onclick=()=>{
    heartSwitch.checked=bodySwitch.checked=false
    selected=null
    onPreset(null)
    refresh()
  }
  heartSwitch.onchange=bodySwitch.onchange=()=>{selected=null;onPreset(null);refresh()}
  el('simBlink').onclick=()=>{
    if (el('blink').checked && performance.now()-blinkAt>=1800) blinkAt=performance.now()
  }
  refresh()
  let fired=-Infinity, lastBrush=-Infinity, active=false
  function read(heart,raw) {
    const now=performance.now()
    const dt=Math.min(.2,(now-previous)/1000)
    previous=now
    const demoHeart=heartSwitch.checked, demoBody=bodySwitch.checked
    const body={...raw}
    if (demoHeart) {
      if (!active) {
        base=heart.hrBaseline ?? heart.hr ?? 80
        bpm=heart.hr ?? bpm ?? sliders.hr.valueAsNumber
        trend=0
      }
      const next=approach(bpm,sliders.hr.valueAsNumber,dt,1.45)
      trend=approach(trend,Math.max(-1,Math.min(1,(next-bpm)/Math.max(.001,dt)/5)),dt,.8)
      bpm=next
      heart={hr:bpm,hrBaseline:base,hrOffset:bpm-base,hrDelta:trend,simulated:true}
    } else bpm=heart.hr
    active=demoHeart
    if (demoBody) {
      phase+=dt*(presets[selected]?.speed ?? 1.2)
      for (const [key] of controls.slice(1)) {
        let target=sliders[key].valueAsNumber/100
        if (key==='breathPhase' && selected && autoBreath) {
          target=.5+.48*Math.sin(phase)
          sliders[key].value=target*100
          sliders[key].parentElement.querySelector('output').textContent=sliders[key].value+'%'
        }
        if (key==='motionEnergy' && selected && autoMotion) target*=.92+.08*Math.sin(phase*2.3)
        smooth[key]=approach(smooth[key],target,dt,key==="breathPhase" ? .21 : .42)
        body[key]=smooth[key]
      }
      body.swing=swingAt<=now && swingAt>fired
      if (body.swing) fired=swingAt
      body.swingImpulse=Math.exp(-(now-fired)/260)
      body.blink=false
      body.blinkPulse=0
    } else {
      swingAt=-Infinity
      for (const [key] of controls.slice(1)) smooth[key]=body[key]
    }
    if (blinkAt>lastBrush) {
      lastBrush=blinkAt
      body.blink=true
    }
    if (now-blinkAt<900) body.blinkPulse=Math.max(body.blinkPulse??0,Math.exp(-(now-blinkAt)/150))
    return { heart, body, demoHeart, demoBody }
  }
  return {read, get world() { return presets[selected]?.world }}
}
