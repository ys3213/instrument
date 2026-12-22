// 影像只取低解析度 RGB 平均值。冷暖為相對色偏，不代表色溫計讀數。
const clamp = n => Math.max(0, Math.min(1, n))

export function sceneColors(pixels, w, h, pose, previous) {
  const l = pose[11], r = pose[12]
  let chest
  if (l && r && l.visibility > .55 && r.visibility > .55) {
    const span = Math.abs(l.x - r.x) * w
    const x = (l.x + r.x) / 2 * w
    const y = (l.y + r.y) / 2 * h + span * .32
    if (span > 5 && y < h && y > 0) chest = { x, y, span }
  }
  const room = [0, 0, 0], shirt = [0, 0, 0]
  let count = 0
  for (let i = 0; i < w * h; i++) {
    const inside = chest && Math.abs(i % w - chest.x) < chest.span * .24 &&
      Math.abs(Math.floor(i / w) - chest.y) < chest.span * .14
    if (inside) count++
    for (let k = 0; k < 3; k++) {
      room[k] += pixels[i * 4 + k]
      if (inside) shirt[k] += pixels[i * 4 + k]
    }
  }
  const average = (total, n, prev) => total.map((v, k) => {
    const value = v / n
    return prev ? .76 * prev[k] + .24 * value : value
  })
  const ambient = average(room, w * h, previous?.ambient)
  const color = count >= 6 ? average(shirt, count, previous?.color) : null
  const [a, b, c] = ambient
  const ambientLight = (.2126 * a + .7152 * b + .0722 * c) / 255
  const warmth = Math.max(-1, Math.min(1, (a - c) / (a + c + 32) * 3))
  const [red, green, blue] = color ?? [0, 0, 0]
  const max = Math.max(red, green, blue)
  const range = max - Math.min(red, green, blue)
  const wardrobeSaturation = color ? range / Math.max(1, max) : null
  let wardrobeHue = null
  // 低飽和衣服在閾值附近會反覆跳色，進入與離開彩色狀態使用不同門檻。
  if (wardrobeSaturation > (previous?.wardrobeHue == null ? .14 : .09) && max > 24) {
    const sector = max === red ? (green - blue) / range :
      max === green ? 2 + (blue - red) / range : 4 + (red - green) / range
    wardrobeHue = (360 + sector * 60) % 360
  }
  return { color, ambient, wardrobeHue, wardrobeSaturation, ambientLight, warmth }
}

export function sense(heart, body, scene = {}) {
  const finite = n => Number.isFinite(n) ? n : null
  const stress = !Number.isFinite(heart.hr) ? null : clamp((heart.hr - 58) / 78 +
    .22 * (finite(heart.hrDelta) ?? 0) + (finite(heart.hrOffset) ?? 0) / 100)
  const motion = finite(body.motionEnergy)
  const hue=finite(scene.wardrobeHue), sat=finite(scene.wardrobeSaturation)
  const light=finite(scene.ambientLight), warmth=finite(scene.warmth)
  const shade = light == null ? '' : warmth > .15 ? '暖光' : warmth < -.15 ? '冷光' : light < .35 ? '暗場' : '柔光'
  const mood = stress > .72 ? '高張力' : motion > .5 ? '律動' : motion > .19 ? '流動' :
    stress == null && motion == null ? '自由試奏' : '沉靜'
  return { volatility:finite(heart.hrVolatility) ?? 0, stress, motion, light, warmth, hue, sat, label: shade + mood }
}
