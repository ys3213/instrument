// 線性淡出可以到零。指數斜坡只能使用正值，兩種包絡分開處理。
export const lookAhead = .18
export function bounded(n, min, max, fallback) {
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback
}
export const unit = (n, fallback = 0) => bounded(n, 0, 1, fallback)
export function exponential(param, value, end) {
  if (!Number.isFinite(end) || end < 0) return
  param.exponentialRampToValueAtTime(bounded(value, .00001, 20000, .00001), end)
}

// 每個聲部分開保護，同一種錯誤只記錄第一次，避免大量 console 輸出拖慢排程。
export function isolateAudio() {
  const reported = new Set()
  return (name, action) => {
    try {
      return action()
    } catch (error) {
      if (!reported.has(name)) {
        reported.add(name)
        console.warn('音訊事件略過', name, error)
      }
    }
  }
}

// 只恢復本應持續有聲的路徑。保留演奏者靜音、效果器的零送出和結尾淡出。
export function restoreGain(node, target, now) {
  const param = node.gain
  if (!Number.isFinite(target) || target<0 || !Number.isFinite(now)) return
  if (Number.isFinite(param.value) && (param.value>0 || target===0)) return
  param.cancelScheduledValues(now)
  param.setValueAtTime(0, now)
  param.linearRampToValueAtTime(target, now+.02)
}
