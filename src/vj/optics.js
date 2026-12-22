export const common = `
precision highp float;
precision highp sampler2D;
uniform sampler2D V,C,P,D,Q,F,A,B;
uniform vec2 cell;
uniform float time,dt,aspect,beat,breath,rise,motion,nearby,blink,level;
uniform float travel,blend,shift,focus,spread;
uniform vec4 sound,harmony;
uniform float bands[16];
uniform vec3 cold,warm;
#define tex texture
#define dx vec2(cell.x,0.)
#define dy vec2(0.,cell.y)
float hash(vec2 p) {
  vec3 p3=fract(vec3(p.xyx)*.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
mat2 turn(float a){return mat2(cos(a),-sin(a),sin(a),cos(a));}
float fft(float f){
  float x=clamp(f,0.,.999)*15.;
  int i=int(x);
  return mix(bands[i],bands[i+1],smoothstep(0.,1.,fract(x)));
}
vec3 film(vec3 radiance){return 1.-exp(-max(vec3(0),radiance));}
mat3 camera(vec3 eye,vec3 target,float roll){
  vec3 f=normalize(target-eye);
  vec3 r=normalize(cross(vec3(sin(roll),cos(roll),0),f));
  return mat3(r,cross(f,r),f);
}
`

// 分離色頻、水平頻譜重排與殘像。轉場結束即回到原本的透視。
export const composite = `
  float k=fft(uv.y)*shift;
  vec2 st=.5+(uv-.5)/(1.+.28*nearby*nearby);
  float crease=abs(st.x-.5+.22*(st.y-.5));
  st.x+=rise*.28*(.36-crease)*sin(st.y*8.+time);
  st.y+=rise*.16*(abs(st.x*2.-1.)-.5);
  float fold=abs(fract(st.x+shift*.19)*2.-1.);
  st.x+=shift*.11*(fold-.5)+k*.084*sin(uv.y*15.+time*1.9);
  st.y+=k*.027*sin(uv.x*18.+time*3.);
  st=1.-abs(mod(st,2.)-1.);
  vec2 offset=vec2(.004*k+.0018*shift+.003*rise,0.);
  vec3 a=tex(A,st).rgb;
  if(shift>.001){
    a.r=tex(A,st+offset).r;
    a.b=tex(A,st-offset).b;
  }
  if(blend<1.) a=mix(tex(B,st-offset).rgb,a,blend);
  float sweep=exp(-abs(uv.x+.21*uv.y-1.3*(1.-rise))*14.);
  a+=rise*sweep*(.09+.21*pow(.5+.5*cos(gl_FragCoord.y*1.85),6.))*cold;
  vec3 prev=tex(F,uv-vec2(.002*k,.0003)).rgb;
  frag=vec4(mix(a,max(a,prev*.92),(.24+.47*shift)*exp(-dt*3.)),1.);
`

export const grade = `
  vec2 pixel=1./vec2(textureSize(F,0));
  vec3 rgb=tex(F,uv).rgb;
  vec3 bloom=vec3(0.);
  for(int i=1;i<=4;i++){
    vec2 e=pixel*vec2(1.7+spread,.82)*float(i*i)*(1.55-nearby*1.17);
    bloom+=tex(F,uv+e).rgb+tex(F,uv-e).rgb+tex(F,uv+vec2(e.x,-e.y)).rgb+tex(F,uv+vec2(-e.x,e.y)).rgb;
  }
  rgb=mix(rgb,bloom/16.,.085*(1.-nearby));
  rgb+=bloom*(.006+.012*(1.-nearby));
  rgb*=.91+.18*breath;
  float grain=(hash(gl_FragCoord.xy+fract(time))-.5)*.025;
  // 短暫斜向微光，沿亮面滑過；不使用整屏閃白。
  vec2 glint=turn(.13)*(uv-vec2(.63-.11*blink,.59+.07*sin(time)));
  float streak=exp(-abs(glint.x)*29.-abs(glint.y)*690.);
  rgb+=blink*(.66*streak+.24*pow(hash(floor(uv*680.)),390.))*cold;
  frag=vec4((rgb*.88+smoothstep(vec3(.03),vec3(.95),rgb)*.12+grain)*level,1.);
`

// 同一組 3D 投影用於點雲地形與流體中的懸浮粒子。不同焦距決定散景直徑。
export const points = `#version 300 es
${common}
out vec4 tint;
void main(){
  int id=gl_VertexID;
  vec2 key=vec2(float(id%288),float(id/288));
  float r=hash(key);
  float shine=hash(key.yx+.44);
  float amp=0.,size=1.;
  vec3 color;
  vec2 screen;
  if(focus<.5){
    vec4 pt=texelFetch(Q,ivec2(id%256,id/256),0);
    float z=pt.z;
    screen=(pt.xy-.5)*2.*(1.+z*.18);
    vec2 pigment=tex(D,pt.xy).rg;
    float density=pigment.r+pigment.g;
    size=1.+z*1.45+pow(shine,17.)*3.;
    amp=smoothstep(0.,.11,pt.w)*(.13+.65*density+rise*.42)*(.28+.72*r)*(1.+sound.z);
    color=mix(cold,vec3(1.),z);
  }else{
    vec2 seed=(key+vec2(r,shine)*.46)/vec2(288.,224.);
    float travelZ=travel*.32;
    vec2 ground=vec2((seed.x-.5)*27.,fract(seed.y-travelZ/18.)*18.);
    vec2 p=ground+vec2(0.,travelZ);
    float ridge=sin(p.x*.96+1.1*sin(p.y*.68)+time*.44);
    float wave=.7*ridge+.47*cos(p.y*1.62-p.x*.73+time*.42)+.14*sin(3.*p.x+p.y*2.3+time*.6);
    float y=wave*(.81+.38*sound.y+.22*beat)+.04*sin(p.x*13.+p.y);
    // 遠處飄起帶景深的懸浮塵，留出清楚的波峰輪廓。
    bool mist=shine>.88;
    if(mist) y+=.45+5.7*pow(r,1.6)+.36*sin(time+p.x*1.9);
    vec3 eye=vec3(2.2*sin(time*.18),1.4+breath*.7-nearby*.92,-3.2+nearby*2.65);
    vec3 look=vec3(eye.x+2.*sin(time*.13),-.34,5.);
    vec3 cam=transpose(camera(eye,look,.155*sin(time*.23)+.09))* (vec3(ground.x,y,ground.y)-eye);
    float depth=max(cam.z,.2);
    screen=cam.xy/depth*vec2(1.89/aspect,1.89);
    float coc=clamp(abs(1./depth-1./(10.-8.2*nearby))*(8.+breath*7.),0.,8.);
    float star=pow(r,18.);
    size=clamp(10./depth,1.,5.)+coc*(1.+star*3.);
    float attenuation=smoothstep(.42,1.3,depth)*(1.-smoothstep(9.,18.,depth));
    float peak=pow(.5+.5*ridge,6.);
    amp=attenuation*(.19+peak*.71+.46*star+.14*sound.z)*(.55+.65*shine)/(1.+coc*.65);
    color=mix(warm,cold,smoothstep(-.9,1.,wave))*vec3(.78,1.,.96);
    if(mist) amp*=.24;
    if(cam.z<.2) amp=0.;
  }
  tint=vec4(color,amp);
  gl_Position=vec4(screen,0.,1.);
  gl_PointSize=size;
}`
export const spark = `#version 300 es
precision highp float;
in vec4 tint;
out vec4 frag;
void main(){
  float r=length(gl_PointCoord-.5);
  frag=vec4(tint.rgb,tint.a*(1.-smoothstep(.22,.5,r)));
}`
