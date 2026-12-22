// 每個世界有偏好的律動，但仍可在台上分別指定音色與律動。
export const worlds = {
  crystal: { name:'晶體共鳴', groove:'nocturne', bed:'sustain', keys:'harp', lead:'mallet' },
  analog:  { name:'暖類比推進', groove:'euphoria', bed:'strings', keys:'brass', lead:'grand' },
  choir:   { name:'人聲氣流', groove:'deep', bed:'vowel', keys:'breathKeys', lead:'cantus' },
  rhodes:  { name:'電鋼琴碎拍', groove:'kinetic', bed:'halo', keys:'ep', lead:'tine' },
  micro:   { name:'微聲電子', groove:'voltage', bed:'subtle', keys:'pluck', lead:'reply' },
  bowed:   { name:'夢幻弓弦', groove:'drift', bed:'bow', keys:'cloud', lead:'harp' },
}

export function randomStream(seed) {
  let value=seed>>>0
  return ()=>{
    value=(Math.imul(value,1664525)+1013904223)>>>0
    return value/4294967296
  }
}

export function worldFor(state, groove, random, exclude) {
  const {stress, motion, hue, light, volatility=0, sat, warmth} = state
  const signature = Math.cos((hue ?? 50)*Math.PI/180)*(sat ?? 0)
  const tension=(stress ?? .44)+Math.min(.28,volatility*.027)
  const flow=motion ?? .45
  const brightness=(light ?? .6)+.15*(warmth ?? 0)
  const weights = {
    crystal: .14+brightness*(1-flow)*.88,
    analog: .48+flow*.28+signature*.16,
    choir: .13+(1-flow)*(1-brightness)+.16*signature,
    rhodes: .18+flow*.6+Math.min(.4,volatility*.045),
    micro: .09+tension*flow+(1-brightness)*.16,
    bowed: .16+(1-tension)*.52-signature*.18,
  }
  let best=-Infinity, result
  for(const [id,world] of Object.entries(worlds)){
    if (id === exclude) continue
    const affinity=world.groove===groove ? .56 : 0
    const value=weights[id]+affinity+random()*.94
    if(value>best){best=value;result=id}
  }
  return result
}

export function orchestration(world) {
  const {bed, keys, lead} = worlds[world]
  return {world, bed, keys, lead}
}

// 一小節內的招牌聲部。動作讓織體變密，靜止仍保有旋律與回應。
export function ornaments(song, chord, bar, step, motion, add) {
  const n = chord[(bar+Math.floor(step/3))%4]
  switch(song.world) {
    case 'crystal':
      if([3,9,14].includes(step)) add('water',n+12,3,.046+.026*motion)
      break
    case 'analog':
      if(step%4===2) add('ep',chord[(step>>2)%4],2.6,.15)
      if(step===7 || step===15) add('lift',n+12,1.2,.065)
      break
    case 'choir':
      if(step===4 || step===10) add('airChord',n,6,.086)
      break
    case 'rhodes':
      if(step===5 || step===12) add('reverse',n+12,4,.19)
      break
    case 'micro':
      if([1,3,6,9,11,14].includes(step)) add('tick',n+12,.9,.068+motion*.041)
      if(step===7 || step===15) add('reply',n,1.2,.10)
      break
    case 'bowed':
      if(step%2===0) add('bow',n+12,5,.18)
      if(step%2===1) add('cloud',n+12,3.5,.13)
      break
  }
}
