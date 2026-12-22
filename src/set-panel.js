import { worlds, orchestration } from './worlds.js'
import { compose, fingerprint, styles } from './arrangements.js'
import { sense } from './scene.js'

const el = id => document.getElementById(id)
const percent = n => Math.round(n * 100) + '%'
const colorNames = ['紅','橙','黃','黃綠','綠','青綠','青','天藍','藍','紫','洋紅','桃紅']
const effects = ['filter','drive','delay','reverb','shimmer','riser']

export function setPanel(getInstrument) {
  let chosen, current, state, beforeDemo
  const meters = {}
  const choice = el('styles')
  const timbre = el('world')
  for (const [id, world] of Object.entries(worlds)) timbre.add(new Option(world.name,id))
  timbre.onchange=()=>generate(choice.value || undefined)
  for (const [id, style] of Object.entries(styles)) {
    choice.add(new Option(style.name, id))
  }
  function generate(forced) {
    beforeDemo=undefined
    const engine = getInstrument()
    chosen = compose(state, forced, engine?.song ?? chosen, timbre.value || undefined)
    engine?.select(chosen)
    show()
  }
  choice.onchange = () => generate(choice.value || undefined)

  for (const fx of effects) {
    const row = document.createElement('div')
    row.innerHTML = `<label>${fx[0].toUpperCase() + fx.slice(1)} <output>—</output></label>
      <div class="track"><i></i></div>`
    el('rack').append(row)
    meters[fx] = { bar: row.querySelector('i'), text: row.querySelector('output') }
  }

  function show() {
    const engine = getInstrument()
    const song = engine?.song ?? chosen
    if (current !== song) {
      current = song
      el('chords').replaceChildren(...(song?.changes ?? []).map(chord => {
        const label = document.createElement('span')
        label.textContent = chord
        return label
      }))
    }
    el('styleName').textContent = song ? fingerprint(song, engine?.clock.bpm) : '等待感應'
    el('mode').textContent = song ? '第 ' + song.cycle + ' 輪' : ''
    Array.from(el('chords').children).forEach((label, i) => label.toggleAttribute('data-on', i === engine?.chordIndex))
    el('match').textContent = engine?.pending ? '下小節 → ' + engine.pending.name :
      song ? worlds[song.world].name + '  ·  ' + song.progression : '自動作曲'
  }

  function update(heart, body, image) {
    const scene = image
    state = sense(heart, body, scene)
    getInstrument()?.updateState(state)
    el('mood').textContent = state.label
    const trend = heart.hrDelta == null ? '' : heart.hrDelta > .08 ? ' ↑' : heart.hrDelta < -.08 ? ' ↓' : ' →'
    el('heartSense').textContent = heart.hr ? Math.round(heart.hr) + ' BPM' + trend : '心率待測'
    const hue = scene.wardrobeHue
    const color = hue == null ? '無彩色' : colorNames[Math.round(hue / 30) % 12]
    el('swatch').style.background = scene.color ? 'rgb(' + scene.color.map(Math.round).join(',') + ')' : 'transparent'
    el('clothes').textContent = scene.color ? '穿著 ' + color + ' · 飽和 ' + percent(scene.wardrobeSaturation) : '穿著待測'
    const warmth = scene.warmth > .15 ? '暖' : scene.warmth < -.15 ? '冷' : '中性'
    el('light').textContent = scene.ambientLight == null ? '光線待測' : warmth + '光 ' + percent(scene.ambientLight)
    el('move').textContent = body.motionEnergy == null ? '動作待測' : '動作 ' + percent(body.motionEnergy)
    const engine = getInstrument()
    show()
    const fx = engine?.fx
    for (const key of effects) {
      const value = fx?.[key]
      meters[key].bar.style.transform = 'scaleX(' + (value ?? 0) + ')'
      meters[key].text.textContent = value == null ? '—' : percent(value)
    }
  }

  return {
    update,
    // 同調、同和弦、同旋律，在下一小節更換編制。手選音色或律動時保留演奏者的設定。
    preset(world) {
      if (choice.disabled || choice.value || timbre.value) return
      const engine=getInstrument()
      if (world) {
        beforeDemo ??= engine?.song ?? chosen ?? compose(state)
        const id=worlds[world].groove
        chosen={...beforeDemo,...styles[id],id,...orchestration(world),lockedWorld:world,demo:world}
      } else {
        if (!beforeDemo) return
        chosen=beforeDemo
        beforeDemo=undefined
      }
      engine?.select(chosen)
      show()
    },
    lock(value) { choice.disabled = timbre.disabled = value },
    begin(heart, body, image) {
      state = sense(heart, body, image)
      chosen ??= compose(state)
      return chosen
    },
    resense(heart, body, image) {
      state = sense(heart, body, image)
      choice.value = timbre.value = ''
      generate()
    },
    reset() {
      this.lock(false)
      choice.value = timbre.value = ''
      chosen = beforeDemo = undefined
    },
  }
}
