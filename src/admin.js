import { unit } from './audio-safety.js'
import { createBackup } from './backup.js'
import { createShow } from './show.js'
import { readHeart } from './monitor.js'
import { startCamera } from './camera.js'
import { BodyMetrics } from './body-metrics.js'
import { createBrush, space } from './air.js'
import { setPanel } from './set-panel.js'

const el = id => document.getElementById(id)
const video = document.querySelector('video')
const hint = el('cameraHint').textContent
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

let metrics, stopCamera, audio, brush, previewLevel, instrument
let timer, animation, endingTimer
let ratio = 1
let fullPreview = false
let scene = {}
const backup = createBackup(world => panel.preset(world))
const show = createShow()
let live = {}, input = {}, heart = {}, lastFrame = -Infinity
const panel = setPanel(() => instrument)
el('resense').onclick = () => panel.resense(heart, values, scene)
el('fill').onclick = () => instrument?.requestFill()
function updatePanel() { panel.update(heart, values, scene) }
setInterval(updatePanel, 120)
let fading = false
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
  el('wet').textContent = values.proximity == null ? '—' : Math.round((instrument?.fx.reverb ?? wet) * 100) + ' %'
  el('zoom').textContent = values.proximity == null ? '—' : zoom.toFixed(2) + ' ×'
  el('blinks').textContent = count
  brush?.setDistance(values.proximity)
  if (!previewing) drawField(zoom)
}

// 單色等高線僅供管理端預覽取景，沒有輸入時保持靜止。
function drawField(zoom) {
  const rect = el('field').getBoundingClientRect()
  if (!rect.width || rect.top > innerHeight || rect.bottom < 0) return
  const ctx = el('field').getContext('2d')
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, 1280, 800)
  ctx.translate(640, 400)
  ctx.scale(zoom, zoom)
  const breath = (values.breathPhase ?? .5) - .5
  const energy = values.motionEnergy ?? 0
  const { sin, cos, PI } = Math
  ctx.lineWidth = 1.1
  for (let i = 0; i < 88; i+=2) {
    const t = i / 87
    ctx.beginPath()
    ctx.strokeStyle = 'rgba(247,248,250,' + (.13 + .63 * sin(t * PI)) + ')'
    for (let j = 0; j <= 280; j+=2) {
      const x = (j - 140) * 7
      const u = x / 160 + t * 2.1
      const y = (t - .5) * 460 + (94 + energy * 64) * sin(u + breath) +
        65 * cos(u * 1.7 - t * 4) + 28 * sin(u * 2.8 + 3 * t) + breath * 120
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
  fullPreview = false
  const next = metrics.update(data)
  next.blink ||= live.blink
  next.swing ||= live.swing
  live = next
  lastFrame = performance.now()
  if (data.scene) scene = data.scene
  frames++
  if (data.time - fpsTime >= 1000) {
    el('fps').textContent = Math.round(frames * 1000 / (data.time - fpsTime)) + ' fps'
    frames = 0
    fpsTime = data.time
  }
  const tracked = live.body || live.hand || live.face
  status(tracked ? '追蹤中' : '尋找中', tracked)
  el('cameraHint').textContent = !live.face ? '未找到臉部。請正面面向鏡頭，確認眼睛清楚可見。' :
    !live.body ? '請後退一些，讓雙肩入鏡以感測呼吸。' :
    !live.hand ? '請將雙手移入畫面，確認手腕與手掌清楚可見。' :
    '身體與臉部已入鏡。緩慢靠近可拉近取景並減少混響。'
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
  el('cameraState').textContent = message
  el('cameraState').toggleAttribute('data-live', live)
}

function stop(message = '') {
  stopCamera?.()
  stopCamera = null
  live = {}
  scene = {}
  frames = count = 0
  el('cameraNotice').hidden = !message
  el('cameraNotice').textContent = message
  el('videoTab').disabled = true
  el('cameraAction').textContent = '啟動鏡頭'
  el('cameraHint').textContent = hint
  el('fps').textContent = '— fps'
  status('未啟動')
  preview(false)
}

el('camera').onclick = () => {
  if (stopCamera) return stop()
  metrics = new BodyMetrics()
  metrics.setBlink(el('blink').checked)
  el('cameraNotice').hidden = true
  el('videoTab').disabled = false
  el('cameraAction').textContent = '停止鏡頭'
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
  // 讓輸出端有約 64 ms 緩衝，避免切換音色時用最小硬體緩衝搶算音訊。
  if (!audio) audio = new AudioContext({ latencyHint: .064 })
  await audio.resume()
}

function soundEnabled(enable) {
  el('sound').ariaPressed = String(enable)
  el('soundLabel').textContent = enable ? '關閉氣刷' : '開啟氣刷'
}

async function previewBrush() {
  await prepareSound()
  if (instrument) return
  if (!brush) {
    previewLevel = audio.createGain()
    previewLevel.gain.value = el('volume').valueAsNumber / 100
    previewLevel.connect(audio.destination)
    brush = createBrush(audio, previewLevel)
  }
  brush.setDistance(values.proximity)
}
el('sound').onclick = async () => {
  const enable = el('sound').ariaPressed !== 'true'
  if (enable) await previewBrush()
  soundEnabled(enable)
}
el('audition').onclick = async () => {
  await previewBrush()
  if (instrument) instrument.audition()
  else brush.trigger()
  el('audition').disabled = true
  setTimeout(() => { if (!fading) el('audition').disabled = false }, 1800)
}

function subdivision(value) {
  ratio = value
  el('half').ariaPressed = String(value === .5)
  el('single').ariaPressed = String(value === 1)
  el('double').ariaPressed = String(value === 2)
}
el('half').onclick = () => subdivision(.5)
el('single').onclick = () => subdivision(1)
el('double').onclick = () => subdivision(2)
el('volume').oninput = event => {
  const value = unit(event.target.valueAsNumber/100,.6)*100
  el('percent').textContent = value + '%'
  instrument?.volume(value / 100)
  previewLevel?.gain.setTargetAtTime(value / 100, audio.currentTime, .015)
}

// 視覺跟著已排定的音訊時間，不跟著藍牙封包或 setInterval 閃動。
function beat(time, primary) {
  const stamp = audio.getOutputTimestamp()
  const delay = stamp.performanceTime > 0
    ? stamp.performanceTime + 1000 * (time + .012 - stamp.contextTime) - performance.now()
    : (time + .012 - audio.currentTime) * 1000
  show.beat(delay)
  const timing = { duration: primary ? 310 : 190, delay: Math.max(0, delay), easing: 'ease-out' }
  el('beat').animate([{ background: '#111', transform: 'scale(1.4)' },
    { background: '#d1d3d4', transform: 'scale(1)' }], timing)
  if (primary && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el('field').animate([{ transform: 'scale(1.045)' }, { transform: 'scale(1)' }], timing)
  }
}

const spectrum = el('spectrum').getContext('2d')
const bins = new Uint8Array(512)
function display() {
  spectrum.clearRect(0, 0, 360, 68)
  if (instrument) instrument.analyser.getByteFrequencyData(bins)
  for (let i = 0; i < 60; i++) {
    const bin = Math.round(2 ** (i / 7) - 1)
    const h = instrument ? Math.max(2, bins[bin] * .25) : 2
    spectrum.fillStyle = h > 2 ? '#171818' : '#c4c5c6'
    spectrum.fillRect(i * 6, (68 - h) / 2, 3, h)
  }
  if (instrument) animation = requestAnimationFrame(display)
}

let recovering = null
function alertAudio(message) {
  el('audioNotice').textContent = message
  el('audioNotice').hidden = false
}

// 系統睡眠或切換 HDMI 可能暫停音訊。不要在淡出、關閉或重建時喚醒舊節點。
async function watchAudio() {
  const ctx = audio
  if (!instrument || fading || !ctx || el('play').disabled) return
  if (ctx.state === 'closed') {
    alertAudio('音訊已關閉，請按「重置音訊」。')
    return
  }
  if (ctx.state === 'running') {
    instrument.watch()
    return
  }
  alertAudio('音訊暫停，正在恢復。若持續無聲，請按「重置音訊」。')
  if (recovering === ctx) return
  recovering = ctx
  try {
    await ctx.resume()
    if (audio === ctx && ctx.state === 'running' && instrument && !fading) {
      instrument.watch()
      el('audioNotice').hidden = true
    }
  } catch {
    if (audio === ctx) alertAudio('瀏覽器未允許自動恢復，請按「重置音訊」。')
  } finally {
    if (recovering === ctx) recovering = null
  }
}
setInterval(watchAudio, 500)

function schedule() {
  if (!instrument || audio.state !== 'running') return
  const preview = fullPreview && !input.demoBody
  const liveAuto = !input.demoHeart && !input.demoBody && !el('world').value &&
    !el('styles').value && el('shot').value === '0'
  instrument.schedule(heart, ratio, preview, liveAuto)
  const bpm = instrument.clock.bpm
  const status = (input.demoHeart ? '模擬 ' : heart.hr ? '' : instrument.hasHeart ? '沿用 ' : '試奏 ') + bpm.toFixed(1) + ' BPM'
  const samples = instrument.missing.length ? '合成補位 ' + instrument.missing.length : '本機取樣'
  const source = samples + (preview ? ' · 全聲部試聽' : input.demoBody ? ' · 動作模擬' : stopCamera ? ' · 動作編曲' : ' · 基礎律動')
  if (el('source').textContent !== source) el('source').textContent = source
  if (el('tempo').textContent !== status) el('tempo').textContent = status
}

function finish() {
  clearInterval(timer)
  clearTimeout(endingTimer)
  cancelAnimationFrame(animation)
  recovering = null
  el('resetAudio').disabled = true
  if (instrument) { show.stop(); instrument.dispose() }
  else audio?.close()
  panel.reset()
  el('fill').disabled = true
  el('source').textContent = '等待演奏'
  el('resense').disabled = false
  audio = brush = previewLevel = instrument = null
  fading = false
  el('tempo').textContent = '尚未播放'
  el('play').disabled = el('sound').disabled = el('audition').disabled = false
  el('play').querySelector('span').textContent = '開始演奏'
  el('play').querySelector('path').setAttribute('d', 'M6 4v16l14-8Z')
  soundEnabled(false)
  display()
}

// 手動救援會重建音訊圖，沿用目前曲子、音量、倍率、感測與投影視窗。
el('resetAudio').onclick = () => {
  if (!instrument || fading || el('play').disabled) return
  const song = instrument.pending ?? instrument.song
  const audible = el('sound').ariaPressed === 'true'
  clearInterval(timer)
  cancelAnimationFrame(animation)
  show.detachAudio()
  instrument.dispose()
  instrument = audio = recovering = null
  startAudio(song, audible)
}

el('play').onclick = () => {
  el('resetAudio').disabled = true
  panel.lock(true)
  if (instrument) {
    fading = true
    show.fade()
    instrument.fadeOut()
    clearInterval(timer)
    timer = setInterval(() => { if (audio.state === 'running') instrument.schedule(heart, ratio, fullPreview && !input.demoBody) }, 18)
    el('fill').disabled = el('resense').disabled = true
    el('tempo').textContent = '淡出中'
    el('play').disabled = el('sound').disabled = el('audition').disabled = true
    endingTimer = setTimeout(finish, 4050)
    return
  }
  startAudio()
}

async function startAudio(song, audible = true) {
  panel.lock(true)
  el('resetAudio').disabled = true
  el('play').disabled = el('fill').disabled = true
  el('audioNotice').hidden = true
  el('audition').disabled = el('sound').disabled = el('resense').disabled = true
  el('source').textContent = '載入音色中…'
  el('play').querySelector('span').textContent = '準備中'
  try {
    // 先關閉獨立試聽，再將氣刷接入總音量與限幅器。
    if (brush) {
      audio.close()
      brush = previewLevel = audio = null
    }
    await prepareSound()
    const { createInstrument } = await import('./instrument.js')
    const initial = song ?? panel.begin(heart, values, scene)
    instrument = await createInstrument(audio, beat, el('volume').valueAsNumber / 100, initial)
    // 演奏中鏡頭斷線時收回到基礎律動，不會突然開啟試聽的所有聲部。
    show.start(instrument)
    fullPreview = !stopCamera
    panel.lock(false)
    // 取樣載入期間仍可改預設，淡出後也沿用目前面板的選擇。
    if (backup.world !== initial.demo) panel.preset(backup.world)
    el('audition').disabled = el('sound').disabled = el('resense').disabled = el('fill').disabled = false
    instrument.volume(el('volume').valueAsNumber / 100)
    instrument.gesture({ ...values, blink: false, swing: false, motionEnergy: 0 })
    soundEnabled(audible)
    el('resetAudio').disabled = false
    el('play').querySelector('span').textContent = '4 秒淡出'
    el('play').querySelector('path').setAttribute('d', 'M5 5h14v14H5Z')
    el('play').disabled = false
    schedule()
    timer = setInterval(schedule, 18)
    display()
  } catch (error) {
    finish()
    console.error(error)
    el('audioNotice').textContent = '音訊無法啟動。請檢查 Chrome 音效權限與輸出裝置，再按開始演奏。'
    el('audioNotice').hidden = false
  }
}

// 攝影機、模擬輸入與投影共用一條連續訊號管線，瞬態只消費一次。
let paintTime = 0
function updateInputs() {
  const now = performance.now()
  input = backup.read(readHeart(), now-lastFrame < 450 ? live : {})
  heart = input.heart
  values = input.body
  live.swing = live.blink = false
  if (!el('blink').checked) {
    values.blinkPulse = null
    values.blink = false
  }
  const audible = el('sound').ariaPressed === 'true'
  instrument?.gesture({ ...values, blink: values.blink && audible })
  if (values.blink) {
    count++
    spark()
    if (audible && !instrument) brush?.trigger()
  }
  show.send(instrument,heart,values,scene,el('routing').textContent)
  if (now-paintTime > (stopCamera || input.demoBody ? 65 : 300) || values.blink) {
    paintTime=now
    render()
  }
}
setInterval(updateInputs, 32)
updateInputs()

window.addEventListener('pagehide', () => {
  stop()
  finish()
})
render()
updatePanel()
display()
