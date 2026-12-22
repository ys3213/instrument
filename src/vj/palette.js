// 以珍珠銀、苔綠、烏金、氧化銅和赭紅為色域，將衣著色相映射至相近材質。
const materials=[[.82,.20,.115],[1,.62,.27],[.87,.83,.54],[.38,.68,.43],[.27,.66,.60],[.43,.66,.78],[.64,.67,.75],[.73,.45,.37]]
const mood={Lydian:.16,Major:.32,Dorian:-.18,Minor:-.33,Mixolydian:.08}
const lighting={crystal:5,analog:1,choir:3,rhodes:4,micro:0,bowed:2}
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)
export function palette(data) {
  const hue=(data.wardrobeHue??30)/45
  const cloth=mix(materials[Math.floor(hue)%8],materials[Math.ceil(hue)%8],hue%1)
  const tint=mix(materials[lighting[data.world]??5],cloth,(data.wardrobeSaturation??0)*.72)
  const heat=Math.tanh((data.hrDelta??0)*1.7+(data.warmth??0)*.7+(mood[data.mode]??0))
  const white=mix([.58,.72,.82],[1,.93,.79],.5+.45*heat)
  return [mix(white,[1,1,1],.13+.4*(data.ambientLight??.45)),mix(tint,heat>0?materials[0]:materials[5],.46*Math.abs(heat))]
}
