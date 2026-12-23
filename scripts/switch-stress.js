// Playwright CLI run-code。先開建置版 admin.html，使用獨立測試瀏覽器。
// 將最後的 analyser 接到靜音輸出，在靜音前用 AudioWorklet 逐個音訊區塊量測。
async page => {
  const errors=[]
  let samples=0
  page.on("pageerror",e=>errors.push(e.message))
  page.on("console",m=>{if(m.type()==="error" || m.text().includes("音訊事件略過")) errors.push(m.text())})
  page.on("request",r=>{if(r.url().endsWith(".mp3")) samples++})
  await page.reload()
  await page.evaluate(()=>{
    const connect=AudioNode.prototype.connect
    window.outputs=0
    AudioNode.prototype.connect=function(dest,...args) {
      if (!(dest instanceof AudioDestinationNode)) return connect.call(this,dest,...args)
      const sink=this.context.createGain()
      sink.gain.value=0
      connect.call(sink,dest)
      connect.call(this,sink)
      // Tone 也會連接內部保活節點，只計算真正的終端分析器。
      if(this instanceof AnalyserNode) {
        window.outputs++
        window.master=this
      }
      return dest
    }
    window.bus=new BroadcastChannel("pulse-stage-v1")
    window.beats=0
    window.bus.onmessage=({data})=>{
      if(data.type==="frame") window.live=data
      if(data.type==="beat") window.beats++
    }
  })
  await page.locator("#double").click()
  await page.locator("#play").click()
  await page.waitForFunction(()=>window.master && window.live?.bar>=0)
  const metrics=await page.evaluate(async()=>{
    const ctx=window.master.context
    const source=`class Meter extends AudioWorkletProcessor {
      constructor() {
        super()
        this.min=Infinity
        this.blocks=0
        this.zeros=[]
      }
      process(inputs) {
        let power=0, count=0
        for(let ch=0;ch<inputs[0].length;ch++){
          const samples=inputs[0][ch]
          for(let i=0;i<samples.length;i++) power+=samples[i]*samples[i]
          count+=samples.length
        }
        // Chrome 可能讓同一批輸出共用 currentFrame，再一次補齊。
        // 以已處理樣本數對照累計時間，避免把時間戳重複算成漏音。
        if(this.first===undefined) this.first=currentFrame
        const gap=currentFrame-this.first-this.blocks*128
        if(!power) this.zeros.push(currentFrame/sampleRate)
        this.min=Math.min(this.min,Math.sqrt(power/count))
        if(++this.blocks%16===0) {
          this.port.postMessage([currentFrame,this.min,gap,this.zeros])
          this.min=Infinity
        }
        return true
      }
    }
    registerProcessor("meter",Meter)`
    const url=URL.createObjectURL(new Blob([source],{type:"text/javascript"}))
    await Promise.race([ctx.audioWorklet.addModule(url),new Promise((_,reject)=>
      setTimeout(()=>reject(Error("AudioWorklet setup timeout")),8000))])
    URL.revokeObjectURL(url)
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
    const el=id=>document.getElementById(id)
    const choices=id=>Array.from(el(id).options).map(o=>o.value).slice(1).concat("")
    const styles=choices("styles"), worlds=choices("world")
    const presets=Array.from(el("presets").children)
    if(styles.length!==7 || worlds.length!==7 || presets.length!==4) throw Error("missing controls")
    const select=(id,value)=>{el(id).value=value;el(id).dispatchEvent(new Event("change"))}
    await sleep(800)
    const meter=new AudioWorkletNode(ctx,"meter",{numberOfOutputs:0})
    let blocks=0, minRMS=Infinity, missing=0, lastFrame=0, zeros=[]
    meter.port.onmessage=({data:[frame,rms,gap,silent]})=>{
      zeros=silent
      // 遺失區塊會造成正向累計缺口，整批期間落後的時間戳不算缺口。
      missing=Math.max(missing,gap/128)
      lastFrame=frame
      blocks+=16
      minRMS=Math.min(minRMS,rms)
    }
    window.master.connect(meter)
    const changes=[]
    let maxHandlerMs=0
    function change(fn) {
      const t=performance.now()
      fn()
      maxHandlerMs=Math.max(maxHandlerMs,performance.now()-t)
      changes.push(ctx.currentTime)
    }
    const stats=ctx.playbackStats?.toJSON?.()
    const start=ctx.currentTime, firstBeat=window.beats
    const activated=[]
    for(let round=0;round<20;round++) {
      for(const s of styles) {change(()=>select("styles",s));await sleep(48)}
      for(const w of worlds) {change(()=>select("world",w));await sleep(48)}
      for(const p of presets) {change(()=>p.click());await sleep(48)}
      change(()=>el("goLive").click())
      await sleep(48)
      // 在每輪末保留一個選擇直到真的換小節，驗證快速指令合併後有落地。
      const i=round%18
      const initial=window.live.bar
      if(i<7) change(()=>select("styles",styles[i]))
      else if(i<14) change(()=>select("world",worlds[i-7]))
      else change(()=>presets[i-14].click())
      const deadline=performance.now()+4800
      while(true) {
        await sleep(30)
        const d=window.live
        const match=i<7 ? (!styles[i] || styles[i]===d.id) :
          i<14 ? (!worlds[i-7] || worlds[i-7]===d.world) :
          d.demo===["crystal","rhodes","analog","bowed"][i-14]
        if(d.bar>initial && match && !el("match").textContent.includes("下小節")) break
        if(performance.now()>deadline) throw Error("switch stalled at round "+round+" "+d.id+" "+d.world)
      }
      activated.push(window.live.bar)
    }
    await sleep(400)
    const elapsed=ctx.currentTime-start
    const underruns=stats ? ctx.playbackStats.toJSON().underrunEvents-stats.underrunEvents : null
    if(ctx.state!=="running" || window.outputs!==1 || missing || underruns || !(minRMS>0) ||
      !Number.isFinite(minRMS) || blocks<elapsed*ctx.sampleRate/128*.95 ||
      lastFrame/ctx.sampleRate<changes.at(-1) || window.beats-firstBeat<75 || maxHandlerMs>=100)
      throw Error(JSON.stringify({blocks,zeros:zeros.slice(0,10),missing,underruns,elapsed,beats:window.beats-firstBeat,minRMS,outputs:window.outputs,maxHandlerMs}))
    return {rounds:activated.length,changes:changes.length,blocks,minRMS,missing,underruns,maxHandlerMs,
      beats:window.beats-firstBeat,elapsed,outputs:window.outputs,baseLatency:ctx.baseLatency}
  })
  await page.locator("#play").click()
  if(samples!==50 || errors.length) throw Error(JSON.stringify({samples,errors}))
  return {...metrics,samples,errors}
}
