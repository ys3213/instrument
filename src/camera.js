import { fastMotion } from './fast-motion.js'

// 推論尚未完成時跳過新影格，不排隊，避免演出越久延遲越長。
export function startCamera(video, onData, onStatus, onError, onAttack) {
  const motion = onAttack ? fastMotion(onAttack) : null
  let worker, stream, frameId, timeout
  let busy = false
  let latest = null
  let stopped = false

  function stop() {
    if (stopped) return
    stopped = true
    clearTimeout(timeout)
    if (frameId != null) video.cancelVideoFrameCallback(frameId)
    worker?.terminate()
    stream?.getTracks().forEach(track => track.stop())
    video.srcObject = null
  }

  function fail(message, error) {
    if (stopped) return
    stop()
    if (error) console.error(error)
    onError(message)
  }

  function capture(time) {
    if (stopped) return
    frameId = video.requestVideoFrameCallback(capture)
    motion?.check(video, time)
    // 推論期間若有更新的畫面，只保留最後的時間戳，空下來就立即取像。
    latest = time
    if (!busy) sendFrame()
  }

  async function sendFrame() {
    const time = latest
    latest = null
    busy = true
    try {
      const frame = await createImageBitmap(video)
      if (stopped) return frame.close()
      worker.postMessage({ frame, time }, [frame])
    } catch (error) {
      fail('讀取影像失敗，請重新啟動鏡頭。', error)
    }
  }

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || !video.requestVideoFrameCallback) {
      return fail('請使用新版 Chrome，透過 localhost 或 HTTPS 開啟。')
    }
    onStatus('等待授權')
    const input = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 30 } },
      audio: false,
    })
    if (stopped) return input.getTracks().forEach(track => track.stop())
    stream = input
    stream.getVideoTracks()[0].onended = () => fail('鏡頭已中斷，請檢查權限後重啟。')
    video.srcObject = stream
    await video.play()
    if (stopped) return
    onStatus('載入模型')
    worker = new Worker(new URL('./vision.worker.js', import.meta.url), { type: 'module' })
    worker.onerror = event => fail('無法啟動影像辨識，請重新載入頁面。', event.message)
    worker.onmessage = ({ data }) => {
      if (data.error) return fail('影像辨識失敗，請確認模型已完整載入。', data.error)
      clearTimeout(timeout)
      if (data.ready) {
        frameId = video.requestVideoFrameCallback(capture)
      } else {
        busy = false
        if (latest != null) sendFrame()
        data.movementConfirmed = motion?.locate(data)
        onData(data)
      }
      timeout = setTimeout(() => fail('未收到新影格，請重新啟動鏡頭。'), 4000)
    }
    timeout = setTimeout(() => fail('模型載入逾時，請檢查模型檔案。'), 30000)
    worker.postMessage({ base: new URL('./models/', document.baseURI).href })
  }

  start().catch(error => {
    if (error.name === 'NotAllowedError') fail('請在 Chrome 和 macOS 的隱私權設定允許相機。')
    else fail('找不到可用的鏡頭，請檢查裝置是否被其他程式佔用。', error)
  })
  return stop
}
