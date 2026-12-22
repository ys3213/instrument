const clamp = x => Math.max(0, Math.min(1, x))
const scale = (x, low, high) => clamp((x - low) / (high - low))
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const visible = p => p && (p.visibility ?? 1) > .55 &&
  p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1

// dt 與 tau 都是秒。依實際影格間距平滑，各台電腦的反應時間才接近。
function ema(last, value, dt, tau, dead = .006) {
  if (last == null) return value
  if (Math.abs(last - value) < dead) return last
  return last + (value - last) * (1 - Math.exp(-dt / tau))
}

// 雙眼張開 → 同時閉合 → 睜開。只在重新睜開時送一次事件。
export class BlinkDetector {
  armed = false
  closedAt = null
  lastBlink = -Infinity
  lastSeen = -Infinity

  update(face, time) {
    if (!Number.isFinite(face?.left) || !Number.isFinite(face?.right)) {
      this.armed = false
      this.closedAt = null
      return false
    }
    if (time - this.lastSeen > 200) {
      this.closedAt = null
      this.armed = false
    }
    this.lastSeen = time
    if (Math.max(face.left, face.right) < .28) {
      const duration = this.closedAt == null ? 0 : time - this.closedAt
      this.closedAt = null
      this.armed = true
      if (duration >= 20 && duration <= 450 && time - this.lastBlink >= 1800) {
        this.lastBlink = time
        return true
      }
    } else if (this.armed && Math.min(face.left, face.right) > .46) {
      this.armed = false
      this.closedAt = time
    }
    return false
  }
}

// 以畫面高度作為共同單位，避免寬螢幕把水平動作壓小。
function point(p, aspect) {
  return visible(p) ? { x: p.x * aspect, y: p.y } : null
}

function speed(points, previous, dt) {
  if (!previous || dt <= 0 || dt > .25) return 0
  let fastest = 0
  for (const [i, p] of points.entries()) {
    if (p && previous[i]) fastest = Math.max(fastest, distance(p, previous[i]) / dt)
  }
  return fastest
}

export class BodyMetrics {
  blink = new BlinkDetector()
  poseTime = -Infinity
  handTime = -Infinity
  lastSwing = -Infinity
  lastBlink = -Infinity
  settleUntil = -Infinity
  handSpeed = 0
  armSpeed = 0
  bodySpeed = 0
  motionEnergy = 0
  proximity = null
  postureSpread = null
  breathPhase = null

  setBlink(enabled) {
    this.blink = enabled ? new BlinkDetector() : null
    this.lastBlink = -Infinity
  }

  updatePose(pose, aspect, time) {
    const dt = (time - this.poseTime) / 1000
    this.poseTime = time
    const [l, r, le, re, lw, rw] = [11, 12, 13, 14, 15, 16].map(i => point(pose[i], aspect))
    this.bodySpeed = speed([l, r], this.shoulders, dt)
    this.armSpeed = speed([le, re, lw, rw], this.arms, dt)
    this.shoulders = [l, r]
    this.arms = [le, re, lw, rw]
    const previousWidth = this.width
    this.width = l && r ? distance(l, r) : 0
    if (this.width < .10 || dt > .35) {
      this.slowY = this.fastY = this.breathPhase = this.postureSpread = null
      if (this.width < .10) return
    }

    const y = (l.y + r.y) / 2
    if (lw && rw) {
      const width = scale(Math.abs(lw.x - rw.x) / this.width, .5, 3.5)
      const height = scale((y - (lw.y + rw.y) / 2) / this.width, -1, .8)
      this.postureSpread = ema(this.postureSpread, .7 * width + .3 * height, dt, .18)
    } else {
      this.postureSpread = null
    }

    // 肩部平均高度的快慢兩條 EMA 相減，去掉站位漂移與逐幀抖動。
    // 大動作或走近鏡頭時暫停估計，重新取中心，避免把移位當作深呼吸。
    const resized = previousWidth && Math.abs(this.width / previousWidth - 1) > .07
    if (resized || this.bodySpeed > .28 || this.armSpeed > .85) {
      this.settleUntil = time + 450
    }
    if (time < this.settleUntil) {
      this.fastY = this.slowY = y
      this.breathPhase = null
      return
    }
    this.fastY = ema(this.fastY, y, dt, .24, .0003)
    this.slowY = ema(this.slowY, y, dt, 1.8, .0003)
    const lift = (this.slowY - this.fastY) / this.width
    const target = .5 + Math.sign(lift) * .5 * scale(Math.abs(lift), .003, .035)
    this.breathPhase = ema(this.breathPhase, target, dt, .16)
  }

  updateHands(hands, aspect, time) {
    const points = hands.map(p => point(p, aspect)).filter(Boolean)
    const dt = (time - this.handTime) / 1000
    this.handTime = time
    // 模型可能交換左右手的排列順序，故配對最近的上一幀手腕。
    this.handSpeed = 0
    if (this.wrists?.length === points.length && dt > 0 && dt <= .25) {
      for (const p of points) {
        const step = Math.min(...this.wrists.map(q => distance(p, q)))
        if (step < .4) this.handSpeed = Math.max(this.handSpeed, step / dt)
      }
    }
    this.wrists = points
  }

  update({ time, aspect, face, pose, hands, movementConfirmed = true }) {
    const dt = (time - (this.time ?? time)) / 1000
    this.time = time
    if (pose) this.updatePose(pose, aspect, time)
    if (hands) this.updateHands(hands, aspect, time)
    const body = time - this.poseTime < 300 && this.width >= .1
    const hand = time - this.handTime < 300 && this.wrists?.length > 0
    const arm = Math.max(body ? this.armSpeed : 0, hand ? this.handSpeed : 0)
    const energy = movementConfirmed ? Math.max(scale(arm, .06, 1.55), body ? scale(this.bodySpeed, .03, .65) : 0) : 0
    this.motionEnergy = ema(this.motionEnergy, energy, dt, .14)
    const swing = movementConfirmed && arm > 1.18 && arm - (this.previousSpeed ?? 0) > .35 &&
      time - this.lastSwing > 420 && dt <= .25
    this.previousSpeed = arm
    if (swing) this.lastSwing = time

    // 估算畫面佔比，無法換算成公尺。靠近時即使肩膀出框仍可用臉寬。
    const cheeks = face?.cheeks?.map(p => point(p, aspect))
    const faceSize = cheeks?.every(Boolean) ? distance(...cheeks) : null
    const faceNear = faceSize == null ? null : scale(faceSize, .085, .42)
    const bodyNear = body ? scale(this.width, .21, 1.04) : null
    const near = faceNear != null && bodyNear != null ? .7 * faceNear + .3 * bodyNear : faceNear ?? bodyNear
    this.proximity = near == null ? null : ema(this.proximity, near, dt, .32)

    const blink = this.blink?.update(face, time) ?? false
    if (blink) this.lastBlink = time
    return {
      body, hand, face: !!face, swing, blink, movementConfirmed,
      motionEnergy: body || hand ? this.motionEnergy : null,
      postureSpread: body ? this.postureSpread : null,
      breathPhase: body ? this.breathPhase : null,
      proximity: this.proximity,
      swingImpulse: Math.exp(-(time - this.lastSwing) / 260),
      blinkPulse: Math.exp(-(time - this.lastBlink) / 150),
    }
  }
}
