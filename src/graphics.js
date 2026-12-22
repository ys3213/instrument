import { bpmAt, STALE_MS } from './heart-metrics.js'

// 不同深度的心形等高線。沒有訊號時圖形靜止，不預演假心跳。
export function drawHeart(canvas) {
  const ctx = canvas.getContext('2d')
  ctx.translate(600, 335)
  ctx.scale(2, 2)
  ctx.lineWidth = 0.85
  ctx.strokeStyle = '#afb2b3'
  for (const x of [-265, 265]) {
    for (const y of [-124, 142]) {
      ctx.beginPath()
      ctx.moveTo(x - 4, y)
      ctx.lineTo(x + 4, y)
      ctx.moveTo(x, y - 4)
      ctx.lineTo(x, y + 4)
      ctx.stroke()
    }
  }
  const { PI, sin, cos } = Math
  for (let i = 0; i <= 108; i++) {
    const depth = i / 54 - 1
    const scale = Math.sqrt(1 - depth ** 2)
    ctx.beginPath()
    for (let j = 0; j <= 400; j++) {
      const t = j / 400 * 2 * PI
      const x = 16 * sin(t) ** 3
      const y = -(13 * cos(t) - 5 * cos(2*t) - 2 * cos(3*t) - cos(4*t))
      const twist = depth * 0.48 + y * 0.012
      const u = x * scale * cos(twist) + depth * 6 + scale * 1.25 * sin(y * 0.24 + depth * 4)
      const v = y * scale + depth * 2 + scale * 1.2 * sin(x * 0.26 + depth * 3)
      ctx.lineTo(u * 10.6, v * 9.1)
    }
    ctx.closePath()
    ctx.strokeStyle = i < 54 ? 'rgba(10,12,13,.29)' : 'rgba(10,12,13,.81)'
    ctx.stroke()
  }
}

export function drawTrace(canvas, history, now) {
  const ctx = canvas.getContext('2d')
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  const ratio = window.devicePixelRatio
  canvas.width = Math.round(w * ratio)
  canvas.height = Math.round(h * ratio)
  ctx.scale(ratio, ratio)
  const points = history.filter(p => now - p.time <= 30000)
  const left = points.length ? 36 : 0
  document.querySelector(".axis").style.paddingLeft = left + "px"
  ctx.strokeStyle = '#e0e2e3'
  ctx.setLineDash([3, 4])
  ctx.beginPath()
  for (let i = 0; i <= 4; i++) {
    const y = .5 + i * (h - 1) / 4
    ctx.moveTo(left, y)
    ctx.lineTo(w, y)
  }
  ctx.stroke()
  if (!points.length) return
  const values = points.flatMap(p => [p.raw, p.hr])
  const low = Math.min(...values)
  const high = Math.max(...values)
  const mid = Math.round((low + high) / 2)
  const span = Math.max(12, Math.ceil((high - low + 4) / 4) * 4)
  ctx.font = '12px -apple-system, sans-serif'
  ctx.fillStyle = '#66696b'
  ctx.textBaseline = 'middle'
  ctx.fillText(mid + span / 2, 0, 7)
  ctx.fillText(mid, 0, h / 2)
  ctx.fillText(mid - span / 2, 0, h - 7)
  ctx.setLineDash([])
  for (const key of ['raw', 'hr']) {
    ctx.strokeStyle = ctx.fillStyle = key === 'raw' ? '#b8babb' : '#171818'
    ctx.lineWidth = key === 'raw' ? 1.5 : 2
    ctx.beginPath()
    let x, y
    const curve = key === 'raw' ? points : points.flatMap((p, i) => {
      const end = Math.min(points[i + 1]?.time ?? now, p.time + STALE_MS)
      const steps = Math.ceil((end - p.time) / 150)
      return Array.from({ length: steps + 1 }, (_, n) => {
        const time = Math.min(end, p.time + n * 150)
        return { time, hr: bpmAt(p, time) }
      })
    })
    for (const p of curve) {
      x = left + (1 - (now - p.time) / 30000) * (w - left - 4)
      y = h * (.5 - (p[key] - mid) / span)
      ctx.lineTo(x, y)
    }
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(x, y, 3, 0, 2 * Math.PI)
    ctx.fill()
  }
}
