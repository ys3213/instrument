// 4/4 的小節秒數會跟心率走。用音訊時鐘在小節邊界判斷，避免逐幀計數漂移。
export function sectionDue(elapsed, bpm, visual) {
  const bar = 240 / bpm
  const min = visual ? 16 : 24
  const max = visual ? 20 : 32
  const stride = visual ? bar : bar*2
  if (elapsed < min - .001) return false
  // 在秒數允許的速度優先保留 8 小節鏡頭與至少 12 小節的配器樂句。
  const target = visual ? (bar*8>=min && bar*8<=max ? bar*8 : 18) :
    (bar*12<=max ? Math.max(28,bar*12) : 28)
  return elapsed + stride > max + .001 || elapsed + stride/2 >= target
}
