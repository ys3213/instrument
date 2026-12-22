const rows = [
  ['hr','Heartbeat','Beat / Fluid pulse',48,152],
  ['hrDelta','ΔHR','Drive / Ink temperature',-1,1],
  ['breathPhase','Breath','Filter / Field expansion'],
  ['motionEnergy','Motion','Layers / Vortex'],
  ['swingImpulse','Swing','Filter sweep / Displace'],
  ['postureSpread','Spread','Stereo / Register'],
  ['proximity','Proximity','Shimmer / Camera'],
  ['blinkPulse','Blink','Air / Sparkle'],
]
export function createTelemetry() {
  const overlay=document.createElement('aside')
  overlay.id='telemetry'
  overlay.innerHTML='<header><span></span><small></small></header><section></section><section></section>'
  document.body.append(overlay)
  const title=overlay.querySelector('header span')
  const source=overlay.querySelector('header small')
  const columns=overlay.querySelectorAll('section')
  const charts=rows.map(([key,label,mapping,min=0,max=1],i)=>{
    const row=document.createElement('div')
    row.innerHTML='<b>'+label+' <output></output></b><canvas width="520" height="60"></canvas><small>→ '+mapping+'</small>'
    columns[Math.floor(i/4)].append(row)
    const out=row.querySelector('output')
    const ctx=row.querySelector('canvas').getContext('2d')
    const history=[]
    return data=>{
      const n=data[key]
      history.push(n)
      if (history.length>128) history.shift()
      out.textContent=n==null?'—':key==='hr'?n.toFixed(1)+' BPM':n.toFixed(2)+(key==='hrDelta'?' BPM/s':'')
      ctx.clearRect(0,0,520,60)
      ctx.strokeStyle='#ffffff45'
      ctx.lineWidth=1
      ctx.strokeRect(0,30,520,1)
      ctx.beginPath()
      let gap=true
      history.forEach((value,j)=>{
        if(value==null) {gap=true;return}
        const x=516-(history.length-1-j)*4
        const y=55-50*Math.min(1, Math.max(0,(value-min)/(max-min)))
        if(gap) ctx.moveTo(x,y)
        else ctx.lineTo(x,y)
        gap=false
      })
      ctx.lineWidth=2.5
      ctx.strokeStyle='#fff'
      ctx.stroke()
    }
  })
  return (data,visible)=>{
    overlay.classList.toggle('visible',visible)
    overlay.style.setProperty('--level',data.level ?? 1)
    title.textContent=data.fingerprint ?? ''
    source.textContent=data.route ?? ''
    for (const chart of charts) chart(data)
  }
}
