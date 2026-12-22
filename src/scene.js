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

// 對每個曲風指定四項偏好，依相似度選曲。缺少的輸入不參與評分。
// 依序為心率張力、動作能量、環境亮度、光線冷暖、衣著色相及飽和度。
const profiles = {
  nocturne: [.14, .09, .28, .22, 32, .14],
  euphoria: [.61, .59, .83, .4, 50, .65],
  kinetic: [.42, .73, .56, .1, 145, .5],
  voltage: [.94, .88, .26, -.25, 350, .72],
  drift: [.22, .14, .58, -.44, 213, .32],
}

export function sense(heart, body, scene = {}, exclude = null, random = Math.random) {
  const stress = heart.hr == null ? null : clamp((heart.hr - 58) / 78 +
    .22 * (heart.hrDelta ?? 0) + (heart.hrOffset ?? 0) / 100)
  const motion = body.motionEnergy
  const { wardrobeHue: hue, wardrobeSaturation: sat, ambientLight: light, warmth } = scene
  const ranking = Object.entries(profiles).map(([name, [s, m, l, w, h, a]]) => {
    const costs = [
      stress == null ? 0 : 1.25 * Math.abs(stress - s),
      motion == null ? 0 : 1.2 * Math.abs(motion - m),
      light == null ? 0 : .55 * Math.abs(light - l) + .24 * Math.abs(warmth - w),
      sat == null ? 0 : .34 * Math.abs(sat - a) +
        (hue == null ? 0 : .46 * sat * (1 - Math.cos((hue - h) * Math.PI / 180))),
    ]
    return { name, cost: costs.reduce((sum, x) => sum + x, 0) }
  }).filter(item => item.name !== exclude).sort((a,b) => a.cost - b.cost)
  // 重新感應避開目前曲風，相近的候選才加入少量隨機性。
  const pick = exclude && ranking[1].cost - ranking[0].cost < .22 && random() < .35 ? 1 : 0
  const shade = light == null ? '' : warmth > .15 ? '暖光' : warmth < -.15 ? '冷光' : light < .35 ? '暗場' : '柔光'
  const mood = stress > .72 ? '高張力' : motion > .5 ? '律動' : motion > .19 ? '流動' :
    stress == null && motion == null ? '自由試奏' : '沉靜'
  return { name: ranking[pick].name, label: shade + mood, ranking }
}
