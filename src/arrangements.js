// 4/4，每小節 16 格。每個和弦的第一音是貝斯根音，最後一音是延伸音。
// bass、hook 每筆依序為落點、相對根音偏移（旋律為 MIDI 音高）、長度。
export const styles = {
  nocturne: {
    name: 'Nocturne', mode: 'D minor', bpm: 78, swing: .15, keys: 'grand', lead: 'harp',
    changes: ['Dm9','B♭maj9','Fmaj9/A','C6/9'],
    chords: [[38,53,57,60,64],[34,53,57,62,72],[33,53,57,64,67],[36,52,55,57,62]],
    comp: [[0,10],[11,4]], bass: [[0,0,9],[10,12,2],[14,7,1.7]],
    kick: [0,10], back: [4,12], hat: [2,6,9,14], snare: 'rim',
    hook: [
      [[2,69,3],[6,72,1.5],[8,76,5],[14,74,1.7]],
      [[0,69,5],[7,65,2],[10,62,4]],
      [[2,69,3],[6,72,1.5],[8,79,4],[13,76,2]],
      [[0,74,6],[9,67,2],[12,64,3]],
    ],
  },
  euphoria: {
    name: 'Euphoria', mode: 'F major', bpm: 122, swing: .025, keys: 'ep', lead: 'grand',
    changes: ['B♭maj7','Cadd9','Dm7','Fadd9/A'],
    chords: [[34,53,58,62,69],[36,55,60,64,74],[38,57,60,65,69],[33,53,60,65,67]],
    comp: [[2,2],[6,1.5],[10,2],[14,1.5]], bass: [[2,0,2],[6,0,2],[10,0,1.8],[13,7,1],[14,12,1.7]],
    kick: [0,4,8,12], back: [4,12], hat: [2,6,10,14], snare: 'clap',
    hook: [
      [[0,77,3],[3,74,2],[6,72,3],[10,74,2],[12,69,3]],
      [[0,76,3],[3,74,2],[6,72,4],[12,67,2],[14,69,2]],
      [[0,77,3],[3,74,2],[6,72,3],[10,74,2],[12,81,3]],
      [[0,79,6],[6,77,3],[10,72,5]],
    ],
  },
  kinetic: {
    name: 'Kinetic', mode: 'E Dorian', bpm: 104, swing: .18, keys: 'ep', lead: 'ep',
    changes: ['Em9','A13','Gmaj9','Bm7'],
    chords: [[40,55,59,62,66],[33,55,61,64,66],[31,54,59,62,69],[35,54,57,62,66]],
    comp: [[0,1.4],[3,1.2],[7,2.5],[12,1],[14,1]], bass: [[0,0,2],[3,12,1],[5,7,1.7],[8,0,2],[11,12,1],[14,7,1]],
    kick: [0,3,7,10,14], back: [4,12], hat: [0,2,5,6,8,10,13,15], snare: 'skin',
    hook: [
      [[1,71,2],[4,74,1],[6,76,2.5],[11,78,1],[13,76,1.5]],
      [[1,73,2],[4,71,1],[6,69,4],[14,66,1]],
      [[1,71,2],[4,74,1],[6,79,2.5],[10,78,2],[13,74,2]],
      [[0,69,3],[5,71,2],[9,66,2],[12,62,1],[14,64,2]],
    ],
  },
  voltage: {
    name: 'Voltage', mode: 'F♯ Phrygian', bpm: 130, swing: .04, keys: 'ep', lead: 'harp',
    changes: ['F♯m7','Gmaj7','Em9','F♯m7'],
    chords: [[30,54,57,61,64],[31,55,59,62,66],[40,55,59,62,66],[30,54,61,64,69]],
    comp: [[0,3],[10,1.4]], bass: [[0,0,2],[3,12,1],[6,7,1.5],[8,0,2],[10,12,1],[13,0,1],[15,7,1]],
    kick: [0,4,8,12], back: [4,12], hat: [2,5,6,10,13,14], snare: 'snare',
    hook: [
      [[2,66,1],[5,73,1],[7,66,1],[11,76,2],[14,73,1]],
      [[2,67,1],[5,74,1],[7,67,1],[11,78,2],[14,74,1]],
      [[2,64,1],[5,71,1],[7,64,1],[11,74,2],[14,71,1]],
      [[2,66,1],[5,73,1],[7,69,1],[10,66,2]],
    ],
  },
  drift: {
    name: 'Drift', mode: 'C Lydian', bpm: 84, swing: .055, keys: 'harp', lead: 'grand',
    changes: ['Cmaj9','D6','Em9','Gmaj7/B'],
    chords: [[36,52,59,62,67],[38,54,57,62,71],[40,55,59,62,66],[35,54,55,62,71]],
    comp: [[0,13],[14,1.6]], bass: [[0,0,12],[13,12,2]],
    kick: [0,11], back: [8], hat: [3,7,14], snare: 'palm',
    hook: [
      [[0,71,6],[7,74,6],[14,78,2]],
      [[0,81,8],[10,78,5]],
      [[0,76,6],[7,74,6],[14,71,2]],
      [[0,67,10],[12,66,3]],
    ],
  },
}

export function tempoFor(hr, ratio, fallback) {
  return Math.min(136, Math.max(72, (hr ?? fallback) * ratio))
}

export function tensionFor(heart) {
  return Math.min(1, Math.max(0, .18 + (heart.hrOffset ?? 0) / 40 +
    (heart.hrDelta ?? 0) * .44 + (heart.hrVolatility ?? 0) * .012))
}

// 只有動作開啟旋律、琶音、密集銅鈸；靜止時留下和聲與基礎律動。
// 未接任何鏡頭可用試聽模式，清楚區分編曲示範與感測讀數。
export function score(id, bar, step, motion, tension, variation = 0) {
  const style = styles[id]
  const i = bar % style.chords.length
  const [root, ...chord] = style.chords[i]
  const full = motion > .12
  const busy = motion + tension * .3
  const notes = []
  const add = (voice, note, length, gain) => notes.push({ voice, note, length, gain })
  const quiet = id === 'drift' || id === 'nocturne'
  if (step === 0) {
    const color = chord.slice(0, tension > .32 || quiet ? 4 : 3)
    color.forEach(n => add('pad', n, 15, id === 'drift' ? .064 : .032))
  }
  for (const [at, length] of style.comp) {
    if (step !== at || (!full && at !== 0 && ![2,10].includes(at))) continue
    chord.slice(0, tension > .4 || step === 0 ? 4 : 3).forEach(n =>
      add(style.keys, n, length, (id === 'voltage' ? .064 : .137) * (step === 0 ? 1 : .79)))
  }
  for (const [at, semis, length] of style.bass) {
    if (step === at && (full || at === 0 || at === 2 || at === 10)) {
      add('bass', root + semis, length, (semis ? .14 : .215) * (quiet ? .76 : 1))
    }
  }
  if (style.kick.includes(step) && (full || step % 4 === 0)) {
    // 長尾 808 只留給疏落的鼓點。密集切分用短尾，讓出貝斯的位置。
    add('drum', quiet ? 'kick' : 'heavy', quiet ? 1.65 : 1.45,
      quiet ? .16 : id === 'kinetic' ? .42 : .49)
  } else if (step % 4 === 0 && !notes.some(n => n.voice === 'bass')) {
    add('bass', root, 1.25, .053)
  }
  if (id === 'drift' && step % 2 === 0) add('cloud', chord[(step / 2 + i) % 4] + 12, 3.8, .102)
  if (style.back.includes(step)) {
    add('drum', style.snare, 2.2, quiet ? .074 : .26)
    if (id === 'kinetic' || id === 'euphoria') add('drum', 'palm', 1.8, .13)
  }
  if (style.hat.includes(step) && (busy > .2 || step === 6)) {
    const cymbal = quiet ? 'shaker' : id === 'kinetic' ? 'metal' : busy > .75 && step === 14 ? 'open' : 'hat'
    add('drum', cymbal, 1.8, (.046 + busy * .055) * (step % 2 === 0 ? 1 : .58))
  }
  if (busy > .63 && step % 2 && variation > -.48) add('drum', 'shaker', 1, .054)
  if (full) {
    for (const [at, pitch, length] of style.hook[i]) {
      if (step === at) add(style.lead, pitch, length, .197 + .12 * motion)
    }
    if (motion > .42 && step % 2 === 0 && (!quiet || step % 4 === 2)) {
      const degree = [0,2,1,3,2,1,3,1][step / 2]
      add('arp', chord[degree] + 12, 1.4, .04 + motion * .04)
    }
    if (i === 3 && step === 15 && variation > .25) add(style.lead, chord[1] + 12, .85, .097)
  }
  return notes
}
