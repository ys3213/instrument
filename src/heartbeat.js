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
