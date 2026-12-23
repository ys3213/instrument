// AudioContext 秒為時間單位。每拍切成八格，方便 1× / 2× 共用同一個相位。
// 定時器只負責提前排程，實際發聲時間交給音訊執行緒。
export class HeartbeatClock {
  cursor = null
  phase = 0
  tick = 0
  bpm = null

  advance(now, bpm, emit, ahead = .085) {
    if (Number.isFinite(bpm) && bpm > 0) this.bpm = bpm
    if (!this.bpm) return
    if (this.cursor == null) this.cursor = now + .012
    const speed = this.bpm * 8 / 60
    // 瀏覽器休眠後跳過過期拍點，避免一次補播整串聲音。
    if (this.cursor < now) {
      this.phase += (now - this.cursor) * speed
      this.cursor = now
      this.tick = Math.ceil(this.phase)
    }
    const end = now + ahead
    const next = this.phase + (end - this.cursor) * speed
    while (this.tick < next) {
      const time = this.cursor + (this.tick - this.phase) / speed
      emit(time, this.tick++)
    }
    this.phase = next
    this.cursor = end
  }
}

// 演奏只需要十六分音符。獨立心率測試頁仍用上方細分時鐘。
export class PerformanceClock {
  nextGrid = NaN
  step = 0
  bpm = null

  advance(now, bpm, emit, ahead) {
    if (!Number.isFinite(now)) return
    if (Number.isFinite(bpm)) this.bpm = Math.max(72, Math.min(136, bpm))
    if (!this.bpm) this.bpm = 100
    const interval = 15 / this.bpm
    const reset = !Number.isFinite(this.nextGrid) ||
      this.nextGrid < now - .15 || this.nextGrid > now + 2
    if (reset) this.nextGrid = now + .04
    // 短暫落後只補最近的一格，不把舊音符堆在同一個時間。
    if (this.nextGrid < now) this.nextGrid = now + .005
    for (let count=0; count<2 && this.nextGrid < now+ahead; count++) {
      const time = this.nextGrid
      const step = this.step++
      // 先推進，再發聲。任何播放例外都不會讓同一格重播。
      this.nextGrid += interval
      emit(time, step, reset && count===0)
    }
  }
}
