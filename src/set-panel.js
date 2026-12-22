import { styles } from './arrangements.js'
import { sense } from './scene.js'

const el = id => document.getElementById(id)
const percent = n => Math.round(n * 100) + '%'
const colorNames = ['紅','橙','黃','黃綠','綠','青綠','青','天藍','藍','紫','洋紅','桃紅']
const effects = ['filter','drive','delay','reverb','shimmer','stutter']

export function setPanel(getInstrument) {
  let manual, scene, chosen, current
  let decision = '自動'
  let lastSuggestion, hasInput
  const buttons = {}
  const meters = {}
  for (const [id, style] of Object.entries(styles)) {
    const button = document.createElement('button')
    button.textContent = style.name
    button.onclick = () => {
      manual = id
      decision = '手選'
      getInstrument()?.select(id)
      show(id)
    }
    buttons[id] = button
    el('styles').append(button)
  }

  for (const fx of effects) {
    const row = document.createElement('div')
    row.innerHTML = `<label>${fx[0].toUpperCase() + fx.slice(1)} <output>—</output></label>
      <div class="track"><i></i></div>`
    el('rack').append(row)
    meters[fx] = { bar: row.querySelector('i'), text: row.querySelector('output') }
  }

  function show(name) {
    const engine = getInstrument()
    const id = engine?.style ?? name
    if (!id) return
    if (id !== current) {
      current = id
      const style = styles[id]
      el('styleName').textContent = style.name
      el('mode').textContent = style.mode
      el('chords').replaceChildren(...style.changes.map(chord => {
        const label = document.createElement('span')
        label.textContent = chord
        return label
      }))
    }
    for (const key in buttons) buttons[key].ariaPressed = String(key === id)
    Array.from(el('chords').children).forEach((label, i) => label.toggleAttribute('data-on', i === engine?.chordIndex))
    const suggestion = hasInput && lastSuggestion !== id ? '  ／  此刻推薦 ' + styles[lastSuggestion].name : ''
    el('match').textContent = engine?.pending ? '下小節 → ' + styles[engine.pending].name :
      decision + ' · ' + styles[id].name + suggestion
  }

  function update(heart, body, image) {
    scene = image
    const result = sense(heart, body, scene)
    hasInput = heart.hr != null || body.motionEnergy != null || scene.ambientLight != null
    lastSuggestion = result.name
    el('mood').textContent = result.label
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
    show(manual ?? chosen ?? result.name)
    const fx = engine?.fx
    for (const key of effects) {
      const value = fx?.[key]
      meters[key].bar.style.transform = 'scaleX(' + (value ?? 0) + ')'
      meters[key].text.textContent = value == null ? '—' : percent(value)
    }
  }

  return {
    update,
    lock(value) {
      for (const button of Object.values(buttons)) button.disabled = value
    },
    begin(heart, body, image) {
      chosen = manual ?? sense(heart, body, image).name
      return chosen
    },
    resense(heart, body, image) {
      const engine = getInstrument()
      chosen = sense(heart, body, image, engine?.style ?? manual ?? chosen ?? lastSuggestion).name
      manual = undefined
      decision = '重新感應'
      engine?.select(chosen)
      show(chosen)
    },
    reset() {
      this.lock(false)
      manual = chosen = undefined
      decision = '自動'
    },
  }
}
