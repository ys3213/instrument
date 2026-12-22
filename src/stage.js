import { createRenderer } from './vj/renderer.js'
import { createTelemetry } from './telemetry.js'
import { channelName, listenForM } from './show.js'

const canvas = document.getElementById('stage')
const start = document.getElementById('start')
const bus = new BroadcastChannel(channelName)
const overlay = createTelemetry()
let frame, started=false, error=false, visible=false
let lastBeat=-Infinity, pendingBeat=-Infinity, lastMessage=-Infinity
let data={}
function status() {
  bus.postMessage({type:'status',started,error})
}
status()
setInterval(status,900)
listenForM(()=>{
  visible=!visible
  bus.postMessage({type:'toggle',visible})
})
bus.onmessage=event=>{
  const msg=event.data
  if (msg.type==='mapping') visible=msg.visible
  if (msg.type==='beat') pendingBeat=msg.at
  if (msg.type==='frame') {
    data=msg
    lastMessage=performance.now()
  }
}
setInterval(()=>overlay(data,visible && data.level!==0),65)

function begin() {
  let render
  try {
    render = createRenderer(canvas)
  } catch (reason) {
    console.error(reason)
    error=true
    status()
    return
  }
  started=true
  error=false
  status()
  document.body.classList.add('live')
  function draw(now) {
    if (pendingBeat<=Date.now()) lastBeat=pendingBeat
    if (now-lastMessage>1800 && Number.isFinite(lastMessage)) {
      // 斷訊不保留過期讀數或凍結瞬態，讓場景繼續呼吸。
      data={ id:data.id, mode:data.mode, route:'Offline', level:data.level===0?0:1 }
      lastMessage=-Infinity
    }
    const pulse=Math.exp(-Math.max(0,Date.now()-lastBeat)/165)
    render(now,{ ...data, pulse, breathPhase:data.breathPhase??.5, proximity:data.proximity??.5 })
    document.getElementById('telemetry').style.visibility=data.level===0?'hidden':''
    frame=requestAnimationFrame(draw)
  }
  frame=requestAnimationFrame(draw)
}
start.onclick=()=>{
  start.blur()
  document.documentElement.requestFullscreen?.().catch(()=>{})
  begin()
}
canvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault()
  cancelAnimationFrame(frame)
  started=false
  error=true
  status()
})
canvas.addEventListener('webglcontextrestored',begin)
