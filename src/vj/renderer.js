import { fluid } from './fluid.js'
import { common, composite, grade, points, spark } from './optics.js'
import { scenes } from './scenes.js'
import { createDirector } from './director.js'
import { palette } from './palette.js'

const triangle = `#version 300 es
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { alpha:false, antialias:false, depth:false })
  if (!gl?.getExtension('EXT_color_buffer_float')) throw Error('WebGL 2 / float buffer unavailable')
  const programs = {}
  function compile(type, code) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, code)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    return shader
  }
  function link(name, vert, frag) {
    const program = gl.createProgram()
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vert))
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, frag))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    const uniforms = {}
    for (let i=0; i<gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const key = gl.getActiveUniform(program, i).name
      uniforms[key] = gl.getUniformLocation(program, key)
    }
    programs[name] = { program, uniforms }
  }
  for (const [name,code] of Object.entries({ ...fluid, composite, grade })) {
    link(name, triangle, '#version 300 es\n' + common + '\nin vec2 uv; out vec4 frag; void main(){' + code + '}')
  }
  scenes.forEach((code,i)=>link('scene'+(i+1),triangle,
    '#version 300 es\n'+common+'\nin vec2 uv;out vec4 frag;\n'+code+'\nvoid main(){frag=vec4(scene(uv),1.);}'))
  link('particles', points, spark)
  const direct=createDirector()

  function buffer(w,h,half=true) {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texStorage2D(gl.TEXTURE_2D,1,half ? gl.RGBA16F : gl.RGBA8,w,h)
    for (const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR)
    for (const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE)
    const fb = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('Framebuffer incomplete')
    return { texture, fb, w, h }
  }
  const pair = (...args) => [buffer(...args),buffer(...args)]
  const V=pair(256,144), P=pair(256,144), C=[buffer(256,144)]
  const D=pair(896,504), Q=pair(256,256)
  let F=[], A=[], B=[], pixels=2073600, check=0, frames=0
  const u={ time:0, travel:0, dt:1/60, cell:[1/256,1/144], harmony:[220,277,330,415], cold:[.45,.78,.8], warm:[1,.52,.26] }
  // 每一個 pass 只讀上一張紋理，寫完才交換前後緩衝。
  function draw(name,out,inputs) {
    const {program,uniforms}=programs[name]
    const target=out?.at(-1)
    gl.bindFramebuffer(gl.FRAMEBUFFER,target?.fb ?? null)
    gl.viewport(0,0,target?.w ?? canvas.width,target?.h ?? canvas.height)
    gl.useProgram(program)
    let slot=0
    for (const key in uniforms) {
      const loc=uniforms[key]
      if (key==='bands[0]') {
        gl.uniform1fv(loc,u.spectrum)
      } else if (inputs[key]) {
        gl.activeTexture(gl.TEXTURE0+slot)
        gl.bindTexture(gl.TEXTURE_2D,inputs[key][0].texture)
        gl.uniform1i(loc,slot++)
      } else {
        const v=u[key]
        if (Array.isArray(v)) gl['uniform'+v.length+'fv'](loc,v)
        else gl.uniform1f(loc,v)
      }
    }
    if (name==='particles') {
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE)
      gl.drawArrays(gl.POINTS,0,u.focus ? 288*224 : 256*256)
      gl.disable(gl.BLEND)
    } else gl.drawArrays(gl.TRIANGLES,0,3)
    out?.reverse()
  }
  function resize() {
    const scale=Math.min(1.5, devicePixelRatio,Math.sqrt(pixels/(innerHeight*innerWidth)))
    const w=Math.max(1,Math.round(innerWidth*scale)), h=Math.max(1,Math.round(innerHeight*scale))
    if (F.length && canvas.width===w && canvas.height===h) return
    canvas.width=w
    canvas.height=h
    u.aspect=w/h
    for(const f of [...F,...A,...B]) {
      gl.deleteTexture(f.texture)
      gl.deleteFramebuffer(f.fb)
    }
    F=pair(w,h,false)
    A=[buffer(w,h,false)]
    B=[buffer(w,h,false)]
  }
  const silence=new Float32Array(16)
  function scene(n,out) {
    draw('scene'+n,out,{V,D})
    if(n===3 || n===5){
      u.focus=n===5?1:0
      draw('particles',out,{Q,D})
    }
  }
  let last=0
  return function render(now,data) {
    if (now-last<14 && last) return
    const dt=Math.min(.05,(now-last)/1000)
    last=now
    // 投影解析度太高時降低內部像素量，維持模擬及輸入更新。
    if (!check) check=now
    if (++frames===120) {
      if (now-check>2750 && pixels>600000) pixels*=.70
      check=now
      frames=0
    }
    resize()
    const {low=0,mid=0,high=0,rms=0,breathPhase=.5,motionEnergy=0,proximity=.5}=data
    u.time+=dt*(.72+.84*rms+.4*motionEnergy+(data.hr ?? 85)/350)*(.81+.38*breathPhase)
    u.spread=data.postureSpread ?? .42
    u.dt=dt
    u.sound=[low,mid,high,rms]
    u.spectrum=data.spectrum ?? silence
    u.breath=breathPhase
    u.motion=motionEnergy
    u.beat=Math.max(data.pulse ?? 0,low*.65)
    u.blink=data.blinkPulse ?? 0
    u.rise=data.riser ?? 0
    u.level=data.level ?? 1
    u.nearby=proximity
    u.travel+=dt*(data.bpm ?? 108)/60
    const action=direct(now/1000,data)
    u.blend=action.mix
    u.shift=action.shift
    const [cold,warm]=palette(data)
    for(let i=0;i<4;i++) {
      const note=data.chord?.[i+1] ?? [57,61,64,68][i]
      u.harmony[i]+=(440*2**((note-69)/12)-u.harmony[i])*dt*3
    }
    for(let i=0;i<3;i++) {
      u.cold[i]+=(cold[i]-u.cold[i])*dt*1.6
      u.warm[i]+=(warm[i]-u.warm[i])*dt*1.6
    }
    if(action.shot===3 || (action.mix<1 && action.previous===3)) {
      draw('force',V,{V})
      draw('curl',C,{V})
      draw('spin',V,{V,C})
      draw('divergence',C,{V})
      for(let i=0;i<10;i++) draw('pressure',P,{P,C})
      draw('project',V,{V,P})
      draw('ink',D,{V,D})
      draw('move',Q,{V,Q})
    }
    scene(action.shot,A)
    if(action.mix<1) scene(action.previous,B)
    draw('composite',F,{A,B,F})
    draw('grade',null,{F})
  }
}
