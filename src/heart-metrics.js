// 使用通知的實際到達時間（毫秒），不假定手錶每秒都送一筆。
export const STALE_MS = 12000

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function smooth(previous, value, seconds, tau, deadband) {
  if (previous == null) return value
  if (Math.abs(previous - value) < deadband) return previous
  return previous + (value - previous) * (1 - Math.exp(-seconds / tau))
}

// 從封包到達時的速度逐漸靠近新 BPM。讀取頻率不會改變插值結果。
export function bpmAt(sample, time) {
  const gap = sample.raw - sample.hr
  if (Math.abs(gap) < .15) return sample.hr
  return sample.raw - gap * Math.exp(-Math.max(0, time - sample.time) / 1050)
}

// 最小平方法，單位是 BPM / 秒。
function slope(points) {
  const center = mean(points.map(p => p.time))
  const average = mean(points.map(p => p.raw))
  let xy = 0
  let xx = 0
  for (const p of points) {
    const x = (p.time - center) / 1000
    xy += x * (p.raw - average)
    xx += x * x
  }
  return xx ? xy / xx : 0
}

export class HeartMetrics {
  hrBaseline = null
  history = []
  hrDelta = null
  hrVolatility = null

  calibrate(now) {
    const last = this.history.at(-1)
    if (!last || now - last.time >= STALE_MS) return false
    this.hrBaseline = bpmAt(last, now)
    return true
  }

  add(raw, time) {
    const last = this.history.at(-1)
    if (last && time < last.time) return
    // 斷訊前後不連線、不跨空白推算斜率。同一場連線保留校準值。
    if (last && time - last.time >= STALE_MS) {
      this.history = []
      this.hrDelta = this.hrVolatility = null
    }
    const previous = this.history.at(-1)
    const dt = previous ? (time - previous.time) / 1000 : 0
    const hr = previous ? bpmAt(previous, time) : raw
    this.history.push({ time, raw, hr })
    this.history = this.history.filter(p => time - p.time <= 30000)

    const trend = this.history.filter(p => time - p.time <= 20000)
    const recent = trend.filter(p => time - p.time <= 15000)
    if (this.hrBaseline == null) {
      // 從最新三筆往前找第一段連續穩定的原始讀數。
      for (let n = 3; n <= recent.length; n++) {
        const samples = recent.slice(-n)
        if (time - samples[0].time < 4000) continue
        const values = samples.map(p => p.raw)
        if (Math.max(...values) - Math.min(...values) <= 3) {
          this.hrBaseline = mean(values)
        }
        break
      }
    }

    if (trend.length >= 2 && time > trend[0].time) {
      const rate = slope(trend)
      this.hrDelta = smooth(this.hrDelta, Math.abs(rate) < 0.025 ? 0 : rate, dt, 2.5, 0.005)
    } else {
      this.hrDelta = null
    }

    // 心率讀數的母體標準差，沒有用 R-R 間期，也不代表 HRV。
    if (recent.length >= 3 && time - recent[0].time >= 2000) {
      const average = mean(recent.map(p => p.raw))
      const sd = Math.sqrt(mean(recent.map(p => (p.raw - average) ** 2)))
      this.hrVolatility = smooth(this.hrVolatility, sd, dt, 1, 0.02)
    } else {
      this.hrVolatility = null
    }
  }

  read(now) {
    const last = this.history.at(-1)
    const age = last ? now - last.time : null
    const fresh = last && age < STALE_MS
    const hr = fresh ? bpmAt(last, now) : null
    return {
      age,
      raw: fresh ? last.raw : null,
      hr,
      hrBaseline: this.hrBaseline,
      hrOffset: fresh && this.hrBaseline != null ? hr - this.hrBaseline : null,
      hrDelta: fresh ? this.hrDelta : null,
      hrVolatility: fresh ? this.hrVolatility : null,
    }
  }
}
