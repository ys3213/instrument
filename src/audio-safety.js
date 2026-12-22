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
