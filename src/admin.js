import { startCamera } from './camera.js'
import { BodyMetrics } from './body-metrics.js'
import { createGlass, space } from './glass.js'

const el = id => document.getElementById(id)
const video = document.querySelector('video')
const hint = el('hint').textContent
const names = {
  motionEnergy: '動作能量', swingImpulse: '揮動瞬態',
  breathPhase: '呼吸起伏', postureSpread: '姿勢展開',
  proximity: '鏡頭遠近', blinkPulse: '眨眼脈衝',
}
for (const [key, name] of Object.entries(names)) {
  const row = document.createElement('div')
  row.innerHTML = `<label>${name} <small>${key}</small><output id="${key}">—</output></label>
    <div class="track"><i></i></div>`
  el('meters').append(row)
}

let metrics, stopCamera, audio, glass
let values = {}
let count = 0
let frames = 0
let fpsTime = 0

function meter(id, value) {
  const out = el(id)
  out.textContent = value == null ? '—' : value.toFixed(2)
  out.closest('div').querySelector('i').style.transform = 'scaleX(' + (value ?? 0) + ')'
}

function render() {
  for (const key of Object.keys(names)) meter(key, values[key])
  for (const key of ['body', 'face', 'hand']) el(key).toggleAttribute('data-live', !!values[key])
  const { wet, zoom } = space(values.proximity)
  el('wet').textContent = values.proximity == null ? '—' : Math.round(wet * 100) + ' %'
  el('zoom').textContent = values.proximity == null ? '—' : zoom.toFixed(2) + ' ×'
  el('blinks').textContent = count
  glass?.setDistance(values.proximity)
  if (!previewing) drawField(zoom)
}

// 單色等高線僅供管理端預覽取景，沒有輸入時保持靜止。
function drawField(zoom) {
  const ctx = el('field').getContext('2d')
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, 1280, 800)
  ctx.translate(640, 400)
  ctx.scale(zoom, zoom)
  const breath = (values.breathPhase ?? .5) - .5
  const energy = values.motionEnergy ?? 0
  const { sin, cos, PI } = Math
  ctx.lineWidth = 1.1
  for (let i = 0; i < 126; i++) {
    const t = i / 125
    ctx.beginPath()
    ctx.strokeStyle = 'rgba(247,248,250,' + (.14 + .68 * sin(t * PI)) + ')'
    for (let j = 0; j <= 240; j++) {
      const theta = j * PI / 120
      const r = 135 + t * 174 + breath * 48 + (48 + 45 * energy) * sin(3 * theta - 5 * t)
               + 27 * cos(2 * theta + 7 * t) + 13 * sin(5 * theta + 4 * t)
      const x = r * cos(theta) * 1.26
      const y = r * sin(theta) * .78 + 48 * sin(2 * theta + 6 * t)
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
}

function spark() {
  el('spark').style.left = 30 + Math.random() * 40 + '%'
  el('spark').style.top = 25 + Math.random() * 50 + '%'
  el('spark').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 550, easing: 'ease-out' })
}

function receive(data) {
  values = metrics.update(data)
  if (!el('blink').checked) values.blinkPulse = null
  if (values.blink) {
    count++
    spark()
    if (el('sound').ariaPressed === 'true') glass?.trigger()
  }
  frames++
  if (data.time - fpsTime >= 1000) {
    el('fps').textContent = Math.round(frames * 1000 / (data.time - fpsTime)) + ' fps'
    frames = 0
    fpsTime = data.time
  }
  const tracked = values.body || values.hand || values.face
  status(tracked ? '追蹤中' : '尋找中', tracked)
  el('hint').textContent = !values.face ? '未找到臉部。請正面面向鏡頭，確認眼睛清楚可見。' :
    !values.body ? '請後退一些，讓雙肩入鏡以感測呼吸。' :
    !values.hand ? '請將雙手移入畫面，確認手腕與手掌清楚可見。' :
    '身體與臉部已入鏡。緩慢靠近可拉近取景並減少混響。'
  render()
}

let previewing = false
function preview(show) {
  previewing = show
  video.parentElement.classList.toggle('preview', show)
  el('fieldTab').ariaPressed = String(!show)
  el('videoTab').ariaPressed = String(show)
  if (!show) render()
}
el('fieldTab').onclick = () => preview(false)
el('videoTab').onclick = () => preview(true)

function status(message, live = false) {
  el('state').textContent = message
  el('state').toggleAttribute('data-live', live)
}

function stop(message = '') {
  stopCamera?.()
  stopCamera = null
  values = {}
  frames = count = 0
  el('notice').hidden = !message
  el('notice').textContent = message
  el('videoTab').disabled = true
  el('action').textContent = '啟動鏡頭'
  el('hint').textContent = hint
  el('fps').textContent = '— fps'
  status('未啟動')
  preview(false)
}

el('camera').onclick = () => {
  if (stopCamera) return stop()
  metrics = new BodyMetrics()
  metrics.setBlink(el('blink').checked)
  el('notice').hidden = true
  el('videoTab').disabled = false
  el('action').textContent = '停止鏡頭'
  fpsTime = performance.now()
  const cancel = startCamera(video, receive, status, stop)
  if (!el('videoTab').disabled) stopCamera = cancel
}

el('blink').onchange = () => {
  metrics?.setBlink(el('blink').checked)
  values.blinkPulse = null
  el('spark').getAnimations().forEach(a => a.cancel())
  render()
}

// 只有明確按下音訊按鈕才啟用 AudioContext。
async function prepareSound() {
  if (!audio) {
    audio = new AudioContext()
    glass = createGlass(audio, audio.destination)
  }
  glass.setDistance(values.proximity)
  await audio.resume()
}
el('sound').onclick = async () => {
  const enable = el('sound').ariaPressed !== 'true'
  if (enable) await prepareSound()
  el('sound').ariaPressed = String(enable)
  el('soundLabel').textContent = enable ? '關閉泛音' : '開啟泛音'
}
el('audition').onclick = async () => {
  await prepareSound()
  glass.trigger()
  el('audition').disabled = true
  setTimeout(() => { el('audition').disabled = false }, 400)
}
window.addEventListener('pagehide', () => {
  stop()
  audio?.close()
  audio = glass = null
  el('sound').ariaPressed = 'false'
  el('soundLabel').textContent = '開啟泛音'
})
render()
