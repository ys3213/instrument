// 以小圖比對 MediaPipe 最近定位的手腕、肩膀與臉頰。
// 只在局部有明顯位移時起音，避免全畫面曝光改變也彈出琴音。
const W = 128
const H = 72

// 只看定位點周圍的小區域。比較局部明暗對比，排除整體曝光變動。
export function changed(prev, next, x, y) {
  if (x < .06 || x > .94 || y < .1 || y > .9) return false
  const center = (Math.round(y * H) * W + Math.round(x * W)) * 4 + 1
  let count = 0
  for (let row = -5; row <= 5; row++) {
    for (let col = -5; col <= 5; col++) {
      const i = center + (row * W + col) * 4
      const drift = next[i] - prev[i]
      if (Math.abs(drift) > 9 && Math.abs(drift - (next[i + 8] - prev[i + 8])) > 9) count++
    }
  }
  return count >= 6
}

export function displacement(prev, next, x, y) {
  const center = (Math.round(y * H) * W + Math.round(x * W)) * 4 + 1
  if (x < .09 || x > .91 || y < .15 || y > .85) return 0
  function difference(offset) {
    let sum = 0
    for (let row = -4; row <= 4; row++) {
      for (let col = -4; col <= 4; col++) {
        const i = center + (row * W + col) * 4
        sum += Math.abs(prev[i] - next[i + offset])
      }
    }
    return sum
  }
  const still = difference(0)
  if (still < 81 * 11) return 0
  let best = still
  let travel = 0
  for (let dy = -5; dy <= 5; dy++) {
    for (let dx = -5; dx <= 5; dx++) {
      const score = difference((dy * W + dx) * 4)
      const distance = Math.hypot(dx, dy)
      if (score < best || (score === best && distance < travel)) {
        travel = distance
        best = score
      }
    }
  }
  return best < still * .64 ? travel : 0
}

export function fastMotion(onAttack) {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  let previous, lastTime, pose = [], hands = [], cheeks = []
  let active = false
  let strong = false
  let seen = -Infinity
  let moved = -Infinity
  return {
    locate(data) {
      if (data.pose) pose = [11, 12, 15, 16].map(i => data.pose[i])
      if (data.hands) hands = data.hands
      cheeks = data.face?.cheeks ?? []
      seen = data.time
      // 模型比影像晚回來，保留一小段剛確認的動作。
      return data.time - moved < 220
    },
    check(video, time) {
      if (time - seen > 300) return
      ctx.drawImage(video, 0, 0, W, H)
      const pixels = ctx.getImageData(0, 0, W, H).data
      const dt = (time - lastTime) / 1000
      if (previous && dt > .008 && dt < .1) {
        let speed = 0
        for (const p of [...pose, ...hands, ...cheeks]) {
          if (!p || p.visibility < .55 || !changed(previous, pixels, p.x, p.y)) continue
          moved = time
          if (!onAttack) continue
          const step = displacement(previous, pixels, p.x, p.y)
          if (step >= 2) speed = Math.max(speed, step / (dt * H))
        }
        if (speed > .5 && (!active || (!strong && speed > 1.25))) {
          onAttack(Math.min(1, speed / 1.56))
        }
        active = speed > .5
        strong = speed > 1.25
      }
      previous = pixels
      lastTime = time
    },
  }
}
