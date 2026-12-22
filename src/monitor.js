import { HeartbeatClock } from './heartbeat.js'
import { HeartMetrics, STALE_MS } from './heart-metrics.js'
import { bluetoothIssue, connectHeartCast, errorMessage } from './heartcast.js'
import { drawHeart, drawTrace } from './graphics.js'

const el = id => document.getElementById(id)
const initialHint = el('hint').textContent
let metrics = new HeartMetrics()
let connection = null
let busy = false
let count = 0
let manual = false
let invalid = false
let started
let clock = new HeartbeatClock()

export function readHeart() {
  if (!connection || invalid) return {}
  return metrics.read(performance.now())
}

function notice(message) {
  el('notice').textContent = message
  el('notice').hidden = !message
}

function format(value, digits = 0, signed = false) {
  if (value == null) return '—'
  const rounded = Number(value.toFixed(digits))
  return (signed && rounded > 0 ? '+' : '') + rounded.toFixed(digits)
}

function render() {
  const now = performance.now()
  const data = metrics.read(now)
  const live = !!connection && data.hr != null && !invalid
  const stale = connection && (data.age ?? now - started) >= STALE_MS
  let state = busy ? '連線中' : '未連線'
  let hint = initialHint
  if (connection) {
    state = '等待讀數'
    hint = '已訂閱心率通知，請確認 iPhone 上已有 BPM。'
    if (stale || invalid) {
      state = invalid ? '讀數無效' : '訊號中斷'
      hint = '請確認手錶貼合、HeartCast 正在廣播。若未恢復，請中斷後重連。'
    } else if (live) {
      state = '接收中'
      hint = data.hrBaseline == null ? '等待穩定讀數，自動設定基準中。' :
        (manual ? '已手動設定基準。' : '已依穩定讀數設定基準。')
    }
  }
  el('state').textContent = state
  el('state').toggleAttribute('data-live', live)
  el('hint').textContent = hint
  el('action').textContent = connection ? '中斷連線' : '連接 HeartCast'
  el('calibrate').disabled = !live
  el('count').textContent = count
  el('age').textContent = data.age == null ? '—' : (data.age / 1000).toFixed(1) + ' s'
  el('hr').textContent = live ? format(data.hr, el('heart') ? 0 : 1) : '– –'
  el('raw').textContent = live ? data.raw : '—'
  el('hrBaseline').textContent = format(data.hrBaseline, 1)
  el('hrOffset').textContent = live ? format(data.hrOffset, 1, true) : '—'
  el('hrDelta').textContent = live ? format(data.hrDelta, 2, true) : '—'
  el('hrVolatility').textContent = live ? format(data.hrVolatility, 1) : '—'
  el('waiting').hidden = live
  el('waiting').textContent = stale || invalid ? state : '等待心率訊號'
  drawTrace(el('trace'), metrics.history, now)
}

function reset(message) {
  connection = null
  metrics = new HeartMetrics()
  clock = new HeartbeatClock()
  count = 0
  invalid = manual = false
  notice(message)
  render()
}

function receive(bpm) {
  invalid = bpm == null
  if (!invalid) {
    metrics.add(bpm, performance.now())
    count++
  }
  render()
}

el('connect').onclick = async () => {
  if (connection) {
    connection.disconnect()
    reset('')
    return
  }
  busy = true
  el('connect').disabled = true
  reset('')
  try {
    connection = await connectHeartCast(receive, () => reset('藍牙連線已中斷，請重新連接 HeartCast。'))
    started = performance.now()
  } catch (error) {
    reset(errorMessage(error))
  } finally {
    busy = false
    el('connect').disabled = false
    render()
  }
}

el('calibrate').onclick = () => {
  manual = metrics.calibrate(performance.now())
  render()
}
window.addEventListener('pagehide', () => {
  connection?.disconnect()
  reset('')
})
const issue = bluetoothIssue()
el('connect').disabled = !!issue
notice(issue)
if (el('heart')) {
  drawHeart(el('heart'))
  // 獨立測試頁也以推算的拍點顯示心跳，而非每五秒才動一次。
  setInterval(() => {
    const hr = readHeart().hr
    if (!hr || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const now = performance.now() / 1000
    clock.advance(now, hr, (t, i) => {
      if (i % 8 === 0) el('heart').animate(
        [{ transform: 'scale(1.033)' }, { transform: 'scale(1)' }],
        { duration: 380, delay: (t - now) * 1000 })
    })
  }, 30)
}
render()
window.addEventListener('resize', render)
setInterval(() => { if (connection) render() }, 250)
