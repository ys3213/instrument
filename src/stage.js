import { createRenderer } from './vj/renderer.js'

const canvas = document.getElementById('stage')
const start = document.getElementById('start')
let frame
function begin() {
  const render = createRenderer(canvas)
  document.body.classList.add('live')
  function draw(now) {
    render(now, {})
    frame = requestAnimationFrame(draw)
  }
  frame = requestAnimationFrame(draw)
}
start.onclick = () => {
  start.blur()
  canvas.parentElement.requestFullscreen?.().catch(() => {})
  begin()
}
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault()
  cancelAnimationFrame(frame)
})
canvas.addEventListener('webglcontextrestored', begin)
