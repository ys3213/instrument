const SERVICE = 0x180d
const MEASUREMENT = 0x2a37

export function parseHeartRate(view) {
  if (!view || view.byteLength < 2) return null
  const flags = view.getUint8(0)
  // 裝置有支援接觸偵測，且回報未貼合。
  if ((flags & 0x06) === 0x04) return null
  const wide = flags & 1
  if (wide && view.byteLength < 3) return null
  const bpm = wide ? view.getUint16(1, true) : view.getUint8(1)
  return bpm || null
}

export function bluetoothIssue() {
  if (!window.isSecureContext) return '請用 localhost 或 HTTPS 開啟。'
  if (!navigator.bluetooth?.requestDevice) return '此瀏覽器無法使用 Web Bluetooth，請改用 Mac 版 Chrome。'
  return ''
}

export function errorMessage(error) {
  switch (error.name) {
    case 'NotFoundError': return '未選取裝置或找不到心率服務。請確認 iPhone 正在廣播。'
    case 'NotAllowedError':
    case 'SecurityError': return '請在 macOS 和 Chrome 允許藍牙存取，再試一次。'
    case 'NetworkError': return '無法連線。請讓 iPhone 靠近 Mac，確認 HeartCast 在前景。'
    default: return '連線失敗，請重新啟動 HeartCast 後再試。'
  }
}

// 每次透過使用者點擊建立一個連線，離線時移除舊的事件監聽。
export async function connectHeartCast(onSample, onDrop) {
  const device = await navigator.bluetooth.requestDevice({
    filters: [{ services: [SERVICE] }, { namePrefix: 'HeartCast' }],
    optionalServices: [SERVICE],
  })
  let characteristic
  let closed = false

  function receive(event) {
    onSample(parseHeartRate(event.target.value))
  }

  function disconnect() {
    closed = true
    device.removeEventListener('gattserverdisconnected', dropped)
    characteristic?.removeEventListener('characteristicvaluechanged', receive)
    if (device.gatt.connected) device.gatt.disconnect()
  }

  function dropped() {
    disconnect()
    onDrop()
  }

  device.addEventListener('gattserverdisconnected', dropped)
  try {
    const server = await device.gatt.connect()
    const service = await server.getPrimaryService(SERVICE)
    characteristic = await service.getCharacteristic(MEASUREMENT)
    characteristic.addEventListener('characteristicvaluechanged', receive)
    await characteristic.startNotifications()
    if (closed) throw new DOMException('Disconnected', 'NetworkError')
    return { disconnect }
  } catch (error) {
    disconnect()
    throw error
  }
}
