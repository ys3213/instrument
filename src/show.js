import { spectrumReader } from './vj/analysis.js'
import { fingerprint } from './arrangements.js'

export const channelName='pulse-stage-v1'
export function listenForM(toggle) {
  window.addEventListener('keydown', event=>{
    if (event.repeat || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return
    if (event.key.toLowerCase()==='m') {
      event.preventDefault()
      toggle()
    }
  })
}

// 只傳音訊分析和表演參數。音訊圖、攝影機、藍牙留在控制台。
export function createShow() {
  const bus=new BroadcastChannel(channelName)
  const button=document.getElementById('mapping')
  const status=document.getElementById('screenState')
  let seen=-Infinity, visible=false, started=false, error=false
  let read, fadeAt=null, ended=false
  function mapping(value) {
    visible=value
    button.ariaPressed=String(value)
    bus.postMessage({ type:'mapping',visible })
  }
  button.onclick=()=>mapping(!visible)
  listenForM(button.onclick)
  document.getElementById('project').onclick=()=>{
    const child=window.open('./index.html','pulseStage','popup,width=1120,height=680')
    if (!child) status.textContent='請允許彈出式視窗'
    else child.focus()
  }
  bus.onmessage=({data})=>{
    if (data.type==='status') {
      seen=performance.now()
      started=data.started
      error=data.error
      mapping(visible)
    } else if (data.type==='toggle') mapping(data.visible)
  }
  setInterval(()=>{
    status.textContent=performance.now()-seen>2600?'投影未連線':error?'請檢查 WebGL 2':started?'投影同步中':'等待圓鈕啟動'
  },500)
  return {
    start(engine) {
      read=spectrumReader(engine.analyser)
      fadeAt=null
      ended=false
    },
    beat(delay) { bus.postMessage({type:'beat',at:Date.now()+Math.max(0,delay)}) },
    fade() { fadeAt=Date.now() },
    detachAudio() { read=null },
    stop() { ended=true; read=null },
    send(engine,heart,body,scene,route) {
      const song=engine?.song
      const level=ended ? 0 : fadeAt==null ? 1 : Math.max(0,1-(Date.now()-fadeAt)/4000)
      bus.postMessage({
        type:'frame', ...read?.(), level, route,
        hr:heart.hr, hrDelta:heart.hrDelta, motionEnergy:body.motionEnergy,
        postureSpread:body.postureSpread, breathPhase:body.breathPhase, proximity:body.proximity,
        swingImpulse:body.swingImpulse, blinkPulse:body.blinkPulse,
        wardrobeHue:scene.wardrobeHue, wardrobeSaturation:scene.wardrobeSaturation, warmth:scene.warmth,
        shot:Number(document.getElementById('shot').value), world:song?.world, demo:song?.demo, seed:song?.seed,
        bar:engine?.bar, barTime:engine?.barTime, liveAuto:engine?.liveAuto, bpm:engine?.clock.bpm, chord:song?.chords[engine.chordIndex],
        ambientLight:scene.ambientLight, hrVolatility:heart.hrVolatility,
        riser:engine?.fx.riser, id:song?.id, mode:song?.mode,
        fingerprint:song ? fingerprint(song,engine.clock.bpm) : '',
      })
    },
  }
}
