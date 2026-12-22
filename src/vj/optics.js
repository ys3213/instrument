export const common = `
precision highp float;
precision highp sampler2D;
uniform sampler2D V,C,P,D,Q,F;
uniform vec2 cell;
uniform float time,dt,aspect,beat,breath,rise,motion,zoom,blink,level;
uniform vec4 sound,form;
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
`

export const optics = `
  vec2 ratio=vec2(aspect,1.);
  vec2 p=(uv-.5)*ratio/zoom;
  float radius=length(p);
  float freq=abs(atan(p.y,p.x))*4.77;
  int bandIndex=min(14,int(freq));
  float amp=mix(bands[bandIndex],bands[bandIndex+1],smoothstep(0.,1.,fract(freq)));
  float ripple=rise*sin(radius*57.-(1.-rise)*23.+amp*2.)*(.018+.058*amp);
  p+=rise*amp*.015*vec2(sin(62.*p.y+time),cos(47.*p.x-time));
  p*=1.+ripple;
  vec2 coord=.5+p/ratio;
  vec2 v=tex(V,coord).xy;
  vec2 pigment=tex(D,coord).rg;
  float density=pigment.x+pigment.y;
  vec3 ink=cold*pigment.x+warm*pigment.y;
  vec2 e=vec2(.002,0.);
  vec2 normals=tex(D,coord+e).rg-tex(D,coord-e.yx).rg;
  float edge=length(normals);
  vec3 light=ink*(.49+edge*8.)+edge*vec3(1.3,1.15,1.);
  float t=time*.36;
  vec2 q=turn(t*.31+.24*sin(t))*(p+v*.0011);
  float a=atan(q.y,q.x);
  float r=length(q);
  // 多層偏心曲面。沿深度改變相位，將密集曲線折疊為帶有明暗面的光幕。
  float fold=sin(3.*a+t*1.6)+.55*cos(2.*a-t*2.1);
  float wave=sin(5.*a-t+2.*fold+4.*density);
  float arc=0., haze=0.;
  for(int i=0;i<10;i++){
    float z=float(i)*.11111;
    float d=r-(.274+.072*fold+.045*wave+(.10+.085*sin(a*3.+t))*z);
    float lace=sin(7.*a+t+z*5.+v.y*.06);
    d+=.017*lace+.018*sin(2.*a-z*3.+t);
    float h=abs(d);
    arc+=.12/(1.+h*h*180000.)+.034*exp(-h*38.);
    haze+=.095*exp(-h*19.);
  }
  vec3 satin=mix(cold,warm,.5+.5*sin(a*2.-t+fold*1.1));
  float fringe=.5+.5*sin(r*650.-54.*fold+12.*wave+v.x);
  light+=satin*(arc*(.72+.28*wave)+haze*(.18+.32*fringe))*(form.x+form.z*.45);
  // 透視光環沿著偏移的消失點向外推進。
  if(form.y>.001){
    vec2 tunnel=turn(t*.73)*p;
    float focus=0.;
    for(int i=0;i<12;i++){
      float z=fract(float(i)/12.+time*.047);
      vec2 off=vec2(cos(4.*z-t),sin(5.*z+t))*(1.-z)*.104;
      vec2 x=turn(z*2.6+t*.6)*(tunnel+off);
      float ang=atan(x.y,x.x);
      float ray=length(x*vec2(.87,1.11))+.009*sin(ang*7.+z*3.+t);
      float d=abs(ray-(.055+z*z*.68));
      float attenuation=sin(z*3.14159)*(.53+.47*cos(ang*3.-t+z*7.));
      float beam=.67/(1.+d*d*420000.)+.13*exp(-d*59.);
      focus+=beam*attenuation;
    }
    light+=form.y*(mix(cold,warm,.5+.5*cos(a*2.-t))*focus*1.9+satin*arc*.34);
  }
  // 透視剖面與細密的垂直光柵。
  if(form.w>.001){
    vec2 x=turn(.24*sin(t*.58))*p;
    float z=.09+abs(x.y+.047*sin(x.x*7.+t));
    vec2 grid=vec2(x.x/z,1./z+time*.68);
    vec2 f=abs(fract(grid*vec2(1.6,.85))-.5);
    float slat=exp(-f.x*27.)*(.5+.5*cos(grid.y*5.+v.x*.12));
    float frame=exp(-f.y*48.)*(.35+.65*sound.z);
    light+=form.w*(cold*slat+warm*frame)*smoothstep(.08,.29,z)*1.3;
    light+=form.w*satin*arc*.47;
  }
  float dust=pow(hash(floor(uv*vec2(1440,900))),14.);
  light+=form.z*(satin*dust*(.14+2.*haze+.38*density)+cold*haze*.24);
  float band=exp(-abs(radius-.85*(1.-rise))*37.)*rise;
  float scan=pow(.5+.5*cos(gl_FragCoord.y*2.1),6.);
  light+=(band*2.+sound.z*edge*3.)*(.25+scan)*vec3(1.,.92,.77);
  light*=1.-smoothstep(.27,.87,radius);
  light*=.93+sound.y*.46+beat*.24;
  vec3 prev=tex(F,uv-v*cell*dt*.46-(uv-.5)*.003*rise).rgb;
  vec3 target=1.-exp(-light*1.52);
  frag=vec4(max(target,prev*pow(.94,dt*60.)),1.);
`
export const points = `#version 300 es
${common}
out vec4 tint;
void main(){
  int id=gl_VertexID;
  vec4 pt=texelFetch(Q,ivec2(id%128,id/128),0);
  float z=pt.z;
  vec2 p=pt.xy;
  // 星雲依深度旋轉，矩陣形態吸附至透視格點。
  p=turn(form.z*(z-.5)*time*.08)*p;
  p=mix(p,floor(p*48.)/48.,form.w*.78);
  p*=zoom/(1.26-z*.51);
  float b=hash(vec2(float(id),.13));
  float twinkle=.6+.4*sin(time*(1.+z*3.)+float(id));
  float k=(.09+.45*pow(b,4.)+sound.z*.37+rise*.36+blink*.46)*twinkle;
  tint=vec4(mix(cold,vec3(1.,.95,.85),z),k*smoothstep(0.,.18,pt.w)*(1.-smoothstep(.35,.8,length(p))));
  gl_Position=vec4(p*2./vec2(aspect,1.),0,1);
  gl_PointSize=1.+z*(1.1+form.z)+pow(b,28.)*(2.+3.*rise+3.*blink);
}`
export const spark = `#version 300 es
precision highp float;
in vec4 tint;
out vec4 frag;
void main(){
  float d=length(gl_PointCoord-.5);
  frag=vec4(tint.rgb,tint.a*(1.-smoothstep(.03,.5,d)));
}`
export const grade = `
  vec3 rgb=tex(F,uv).rgb;
  float grain=(hash(gl_FragCoord.xy+fract(time))-.5)*.023;
  frag=vec4((smoothstep(vec3(.012),vec3(1.),rgb)*.67+rgb*.33+grain)*level,1.);
`
