import { bounded, unit } from './audio-safety.js'
import { worlds, worldFor, randomStream, orchestration, ornaments } from './worlds.js'

// 鼓、低音與和弦的落點以十六分音符為單位。低音每筆為落點、半音偏移、時長。
export const styles = {
  nocturne: {
    name: 'Downtempo Groove', bpm: 88, swing: .15,
    comp: [[0,5],[6,2.4],[10,3],[14,1.6]], bass: [[0,0,9],[10,12,2],[14,7,1.7]],
    kick: [0,6,10], back: [4,12], hat: [2,6,9,14], snare: 'rim',
  },
  euphoria: {
    name: 'Melodic House', bpm: 122, swing: .025,
    comp: [[2,2],[6,1.5],[10,2],[14,1.5]], bass: [[2,0,2],[6,0,2],[10,0,1.8],[13,7,1],[14,12,1.7]],
    kick: [0,4,8,12], back: [4,12], hat: [2,6,10,14], snare: 'clap',
  },
  kinetic: {
    name: 'Liquid Breakbeat', bpm: 104, swing: .18,
    comp: [[0,1.4],[3,1.2],[7,2.5],[12,1],[14,1]], bass: [[0,0,2],[3,12,1],[5,7,1.7],[8,0,2],[11,12,1],[14,7,1]],
    kick: [0,3,7,10,14], back: [4,12], hat: [0,2,5,6,8,10,13,15], snare: 'skin',
  },
  voltage: {
    name: 'Driving Electro', bpm: 130, swing: .04,
    comp: [[0,3],[10,1.4]], bass: [[0,0,2],[3,12,1],[6,7,1.5],[8,0,2],[10,12,1],[13,0,1],[15,7,1]],
    kick: [0,4,8,12], back: [4,12], hat: [2,5,6,10,13,14], snare: 'snare',
  },
  deep: {
    name: 'Deep Pulse', bpm: 112, swing: .09,
    comp: [[0,4],[5,1.5],[10,3],[15,1]], bass: [[0,0,3],[6,7,2],[9,0,2],[12,12,2]],
    kick: [0,4,8,12], back: [4,12], hat: [2,6,9,10,14], snare: 'rim',
  },
  drift: {
    name: 'Dream Pop', bpm: 84, swing: .055,
    comp: [[0,13],[14,1.6]], bass: [[0,0,12],[13,12,2]],
    kick: [0,11], back: [8], hat: [3,7,14], snare: 'palm',
  },
}

export function tempoFor(hr, ratio, fallback) {
  const source = Number.isFinite(hr) && hr>0 ? hr : bounded(fallback, 55, 165, 100)
  return bounded(source * bounded(ratio,.5,2,1), 72, 136, 100)
}

export function tensionFor(heart) {
  return unit(.18 + bounded(heart.hrOffset,-200,200,0)/40 +
    bounded(heart.hrDelta,-10,10,0)*.44 + bounded(heart.hrVolatility,0,100,0)*.012)
}

// 旋律、低音和鼓在靜止時仍完整演奏，動作打開加花與高音層。
// 未接任何鏡頭可用試聽模式，清楚區分編曲示範與感測讀數。
export function score(style, bar, step, motion, tension, variation = 0) {
  const { id } = style
  const i = bar % style.chords.length
  const [root, ...chord] = style.chords[i]
  motion = unit(motion)
  tension = unit(tension)
  const busy = .24 + motion * .75 + tension * .25
  const notes = []
  const add = (voice, note, length, gain) => {
    // 換和弦前先收回跨線加花，保留短釋音和空間尾韻。
    if (voice !== 'drum') length = Math.min(length, 16 - step - .18)
    notes.push({ voice, note, length, gain })
  }
  const quiet = id === 'drift' || id === 'nocturne'
  if (step === 0) {
    chord.forEach(n => add(style.bed, n, 15, style.world === 'choir' ? .105 : .045))
  }
  for (const [at, length] of style.comp) {
    if (step !== at) continue
    chord.slice(0, tension > .4 || step === 0 ? 4 : 3).forEach(n =>
      add(style.keys, n, length, (id === 'voltage' ? .064 : .137) * (step === 0 ? 1 : .79)))
  }
  for (const [at, semis, length] of style.bass) {
    if (step === at) {
      add('bass', root + semis, length, (semis ? .14 : .215) * (quiet ? .76 : 1))
    }
  }
  if (style.kick.includes(step)) {
    // 長尾 808 只留給疏落的鼓點。密集切分用短尾，讓出貝斯的位置。
    add('drum', quiet ? 'kick' : 'heavy', quiet ? 1.65 : 1.45,
      quiet ? .16 : id === 'kinetic' ? .42 : .49)
  } else if (step % 4 === 0 && !notes.some(n => n.voice === 'bass')) {
    add('bass', root, 1.25, .053)
  }
  ornaments(style, chord, bar, step, motion, add)
  if (style.back.includes(step)) {
    add('drum', style.snare, 2.2, quiet ? .074 : .26)
    if (id === 'kinetic' || id === 'euphoria') add('drum', 'palm', 1.8, .13)
  }
  if (style.hat.includes(step)) {
    const cymbal = quiet ? 'shaker' : id === 'kinetic' ? 'metal' : busy > .75 && step === 14 ? 'open' : 'hat'
    add('drum', cymbal, 1.8, (.046 + busy * .055) * (step % 2 === 0 ? 1 : .58))
  }
  if (busy > .63 && step % 2 && variation > -.48) add('drum', 'shaker', 1, .054)
  for (const [at, pitch, length] of style.hook[bar % 8]) {
    if (step === at) add(style.lead, pitch, length, .235 + .083 * motion)
  }
  if (motion > .42 && step % 2 === 0 && (!quiet || step % 4 === 2)) {
    const degree = [0,2,1,3,2,1,3,1][step / 2]
    add('arp', chord[degree] + 12, 1.4, .04 + motion * .04)
  }
  if (i === 3 && step === 15 && variation > .25) add(style.lead, chord[1] + 12, .85, .097)
  return notes
}

// 每個數字代表調式中的級數，避開減三和弦。每四小節一組。
export const modes = {
  Major:      [[0,2,4,5,7,9,11], ['4516','6415','1564','2516','1645']],
  Lydian:     [[0,2,4,6,7,9,11], ['1215','1265','6125','1523']],
  Dorian:     [[0,2,3,5,7,9,10], ['1471','1347','1724','4173']],
  Minor:      [[0,2,3,5,7,8,10], ['1637','6715','1467','1763']],
  Mixolydian: [[0,2,4,5,7,9,10], ['1741','4176','1474','6174']],
}
const names = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B']
const rhythms = [[0,3,6,10,12],[2,5,8,11,14],[0,4,7,10,14],[1,4,6,9,13]]
const contours = [[4,2,1,2,0],[2,4,5,4,2],[0,2,4,3,2],[4,5,7,5,4],[2,1,0,2,4]]
const choose = list => list[Math.floor(Math.random() * list.length)]
const wrap = (n, size) => (n % size + size) % size

function harmony(scale, key, progression, bright) {
  const chords = [], changes = []
  const note = i => key + scale[i % 7] + Math.floor(i / 7) * 12
  for (const degree of progression) {
    const i = Number(degree) - 1
    const root = note(i)
    const minor = note(i + 2) - root === 3
    const ninth = bright && note(i + 8) - root === 14
    const suffix = ninth ? (minor ? 'madd9' : 'add9') : minor ? 'm7' : note(i + 6) - root === 11 ? 'maj7' : '7'
    changes.push(names[root % 12] + suffix)
    // 轉位壓在相鄰的音域，低音獨立保持根音。
    const keys = [0,2,4,ninth ? 8 : 6].map(j => 52 + wrap(note(i + j) - 52, 12)).sort((a,b) => a-b)
    if (keys[1] - keys[0] <= 2) keys.push(keys.shift() + 12)
    chords.push([32 + wrap(root - 32, 12), ...keys])
  }
  return { chords, changes }
}

export function riseNotes(chord, after = 59) {
  const pcs = chord.slice(1).map(n => n % 12)
  return Array.from({ length: 24 }, (_, i) => after + 1 + i).filter(n => pcs.includes(n % 12)).slice(0, 6)
}

// 由穩定的音階輪廓生成八小節問答。強拍和句尾落回目前和弦。
function melody(scale, key, chords, shape, timing, lift) {
  const pool = Array.from({ length: 19 }, (_, i) => 60 + key + scale[i % 7] + 12 * Math.floor(i / 7) - 12)
  // 五聲經過音仍須在調式內，且不能緊貼當前和弦半音。
  const pentatonic = scale[2]===3 ? [0,3,5,7,10] : [0,2,4,7,9]
  const center = pool.findIndex(n => n >= 67)
  return Array.from({ length: 8 }, (_, bar) => {
    const [root,...voicing] = chords[bar % 4]
    const tones = voicing.map(n => n % 12)
    const safe = n => {
      const passing = pentatonic.includes(wrap(n-key,12)) || wrap(n-root,12)===2
      return passing && tones.every(pc => ![1,11].includes(wrap(n-pc,12)))
    }
    const answer = bar % 2 === 1
    const grid = answer ? [0, 5, 8, 12] : timing
    return grid.map((step, i) => {
      const end = i === grid.length - 1
      const contour = answer ? shape[shape.length - i - 1] - 1 : shape[i]
      const degree = center + contour + (bar >= 4 && i > 1 ? lift : 0)
      const target = pool[Math.max(0, Math.min(pool.length - 1, degree))]
      const stable = i === 0 || end || step % 4 === 0
      const options = pool.filter(n => n >= 64 && n <= 82 && (tones.includes(n % 12) || (!stable && safe(n))))
      const pitch = options.reduce((a,b) => Math.abs(a-target) < Math.abs(b-target) ? a : b)
      return [step, pitch, ((grid[i+1] ?? 16) - step) * (end ? .97 : .79)]
    })
  })
}

export function compose(state = {}, forced, previous, lockedWorld, seed = Math.floor(Math.random()*4294967296)) {
  const random=randomStream(seed)
  const choose=list=>list[Math.floor(random()*list.length)]
  const { stress = null, motion, hue, sat, light, warmth } = state
  const energy = motion ?? .46
  const bright = (light ?? .65) + .22 * (warmth ?? 0) + .26 * (sat ?? .35)
  const drive = (stress ?? .45) * .56 + energy * .44
  const groove = forced ?? (drive > .79 ? 'voltage' : energy > .63 ? 'kinetic' :
    drive < .23 ? (bright > .62 ? 'drift' : 'nocturne') : drive < .39 ? 'deep' : 'euphoria')
  const matched = Object.keys(worlds).find(k => worlds[k].groove === groove)
  const world = lockedWorld ?? (forced || state.stress == null && state.motion == null ? matched : worldFor(state,groove,random))
  const id = forced ?? (lockedWorld ? worlds[world].groove : groove)
  const mode = drive > .78 ? choose(['Dorian','Minor','Mixolydian']) :
    bright > .69 ? choose(['Major','Lydian','Major','Mixolydian']) : choose(['Minor','Dorian','Major'])
  const key = wrap(Math.floor((hue ?? random() * 360) / 30) * 7 + choose([0,5,7]), 12)
  const [scale, library] = modes[mode]
  const progression = choose(library.filter(p => p !== previous?.progression))
  const shape = [...choose(contours)]
  shape[3] += choose([-1,0,1])
  const timing = rhythms[wrap(Math.floor(energy * 4) + choose([0,1]), 4)]
  const chords = harmony(scale, key, progression, bright > .62)
  const hook = melody(scale, key, chords.chords, shape, timing, choose([-1,1,2]))
  return { ...styles[id], id, seed, lockedWorld:lockedWorld ?? (forced ? world : null), ...orchestration(world), key, mode, progression, ...chords, shape, timing, hook, cycle: 1 }
}

// 保留調性、鼓組和主題開頭，替換一個和弦、動機轉折與後半段節奏。
export function evolve(song, state, autoWorld = true) {
  const [scale, library] = modes[song.mode]
  const cycle = song.cycle + 1
  const position = 1 + cycle % 3
  const degrees = [...song.progression]
  const candidates = library.map(p => p[position]).filter(n => n !== degrees[position])
  if (candidates.length) degrees[position] = choose(candidates)
  const progression = degrees.join('')
  const light = (state.light ?? .5) + (state.sat ?? 0) * .35
  const chords = harmony(scale, song.key, progression, light > .52)
  const moving = (state.motion ?? .5) > .37
  const shape = [...song.shape]
  const i = 2 + cycle % 3
  shape[i] = wrap(shape[i] + (moving ? 1 : -1), 7)
  const timing = choose(rhythms.filter(t => t !== song.timing))
  const hook = melody(scale, song.key, chords.chords, shape, timing, state.stress > .5 ? 2 : -1)
  const world = song.lockedWorld ?? (autoWorld && cycle % 2 === 1 ?
    worldFor(state, song.id, randomStream(song.seed + cycle)) : song.world)
  return { ...song, ...chords, progression, shape, timing, hook, cycle, ...orchestration(world) }
}

// 自動段落保持相同的調、和弦、拍型與主題，只換配器，排除上一個音色。
export function changeWorld(song, state, bar) {
  if (song.lockedWorld) return song
  const next = worldFor(state, song.id, randomStream(song.seed + bar), song.world)
  return { ...song, ...orchestration(next) }
}

export function fingerprint(song, bpm) {
  return names[song.key] + ' ' + song.mode + ' · ' + song.name + ' · ' + Math.round(bpm ?? song.bpm) + ' BPM'
}
