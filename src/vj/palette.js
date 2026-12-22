// 主光在礦物青、象牙、琥珀與銅紅之間移動，補光保持冷暖分離。
const tones = [[.28,.72,.76],[.78,.89,.84],[1,.76,.41],[1,.38,.17],[.72,.154,.085]]
const mood = { Lydian: .25, Major: .45, Dorian: -.18, Minor: -.28, Mixolydian: .1 }
const blend = (a,b,t) => a.map((v,i) => v + (b[i]-v)*t)
function ramp(x) {
  const c = Math.min(3.999, Math.max(0, x))
  return blend(tones[Math.floor(c)], tones[Math.floor(c)+1], c%1)
}
export function palette(data) {
  const cloth = Math.cos(((data.wardrobeHue ?? 0)-28) * Math.PI / 180) * (data.wardrobeSaturation ?? 0)
  const heat = Math.tanh((data.hrDelta ?? 0) * 2)
  const bias = .88*cloth + .58*(data.warmth ?? 0) + (mood[data.mode] ?? 0)
  return [ramp(.48 + bias*.65 + heat*.55), ramp(2.96 + bias*.65 + heat)]
}
export const forms = { drift: 0, nocturne: 0, euphoria: 1, deep: 1, kinetic: 2, voltage: 3 }
