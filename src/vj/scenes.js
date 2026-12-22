// 金屬山脈。沿相機射線尋找高度場交點，取法線後反射長條光源。
const chrome = `
float surface(vec2 p){
  float t=time*.43;
  p+=.38*vec2(sin(p.y*1.38+t),cos(p.x*1.61-t));
  float crest=sin(1.75*p.x+.86*p.y+t)+.85*sin(2.32*p.y-t*.7);
  float veins=sin(p.x*4.17-p.y*3.4+1.3*crest+t);
  float spires=pow(max(0.,.5+.28*crest),5.);
  return .25*crest+(.42+.31*sound.x+.29*beat)*spires+.1*veins+.05*cos(9.*p.y+crest+veins+t);
}
vec3 studio(vec3 r){
  float a=r.x+.33*r.z;
  float y=r.y+.18*sin(4.*a+time*.23);
  vec3 l=cold*(.034+.34*smoothstep(.0,.95,y));
  l+=cold*(1.9*exp(-abs(y-.48)*23.)+.85*exp(-abs(y-.35)*95.));
  l+=warm*(2.5*exp(-abs(a+.52)*14.)+.55*exp(-abs(a-.68)*8.));
  l+=vec3(2.8)*smoothstep(.918,.996,cos(11.*a-2.4*r.y))*smoothstep(.38,.85,r.y);
  return l;
}
vec3 scene(vec2 uv){
  vec2 s=(uv-.5)*vec2(aspect,1.);
  float t=time*.17;
  vec3 target=vec3(1.4*sin(t*.79),.02,time*.19);
  vec3 eye=target+vec3(2.05*cos(t),2.26+.38*sin(t*1.37)+.33*breath,2.05*sin(t));
  vec3 ray=camera(eye,target,.24*sin(.87*t)+.17)*normalize(vec3(s,.97+nearby*.38));
  float d=.48, beforeD=d;
  for(int i=0;i<52;i++){
    vec3 pos=eye+ray*d;
    float gap=pos.y-surface(pos.xz);
    if(gap<.002 || d>15.) break;
    beforeD=d;
    d+=max(.001,gap*.395);
  }
  for(int i=0;i<5;i++){
    float mid=.5*(beforeD+d);
    vec3 q=eye+ray*mid;
    if(q.y<surface(q.xz)+.002) d=mid; else beforeD=mid;
  }
  vec3 pos=eye+ray*d;
  vec2 p=pos.xz;
  vec2 e=vec2(.0035,0.);
  vec3 n=normalize(vec3(surface(p-e)-surface(p+e),.007,surface(p-e.yx)-surface(p+e.yx)));
  float fresnel=pow(1.-max(0.,dot(-ray,n)),3.);
  vec3 reflection=studio(reflect(ray,n));
  vec3 inner=studio(refract(ray,n,.71));
  vec3 l=(reflection*(.63+fresnel)+.084*inner)*smoothstep(-.82,.18,pos.y);
  l+=warm*.22*fresnel;
  return film(l*exp(-.066*d)+cold*.04*smoothstep(4.,12.,d));
}`

// 光廊由相機射線和一連串實體切面相交。每拍前進固定距離，燈條可各自明滅。
const hall = `
vec3 scene(vec2 uv) {
  vec2 s=(uv-.5)*vec2(aspect,1.);
  float t=time*.26;
  vec3 eye=vec3(1.18*sin(t),.52*cos(1.39*t)-.12,travel*.94);
  vec3 aim=eye+vec3(1.86*cos(t*.81),.67*sin(t*.6),5.);
  vec3 ray=camera(eye,aim,.18*sin(t*.7)+.1)*normalize(vec3(s,.72+.32*nearby));
  vec3 col=vec3(.003);
  for(int i=0;i<26;i++){
    float z=(floor(eye.z/1.76)+float(i+1))*1.76;
    float d=(z-eye.z)/ray.z;
    vec2 p=turn(.24*sin(z*.19+t))*(eye+ray*d).xy;
    vec2 q=vec2(3.9,2.28)-abs(p);
    float wall=min(q.x,q.y);
    float fog=exp(-.079*d);
    float width=.013+.00096*d;
    float panel=exp(-abs(wall)/width);
    float line=exp(-abs(wall-.174)*32.);
    float slant=abs(p.y+p.x*.64*sin(z*1.47)-1.24*cos(z*.6));
    float beam=exp(-slant/(.006+.001*d))+.19*exp(-slant*9.);
    float gate=smoothstep(.28,.94,sin(z*1.36+travel*.28));
    vec3 lamp=mix(cold,warm,smoothstep(-.2,.96,cos(z*.67)));
    float spread=.24*exp(-abs(wall)*3.)+.09*exp(-abs(wall)*.85);
    col+=lamp*fog*((panel*3.4+line*.6+spread)*(.19+.95*gate)+beam*gate*(.22+sound.z*3.2));
    if(wall<-.02){
      float streak=exp(-abs(fract((q.x<q.y?p.y:p.x)*1.5)-.5)*22.);
      col+=lamp*streak*.31*fog;
      break;
    }
  }
  col+=cold*.024;
  return film(col);
}`

const pigment = `
vec3 scene(vec2 uv){
  vec2 p=(uv-.5)*vec2(aspect,1.);
  vec2 velocity=tex(V,uv).xy;
  vec2 pigment=tex(D,uv).xy;
  vec2 z=p*3.15+velocity*.012+pigment*.53;
  for(int i=1;i<=6;i++){
    float j=float(i);
    z+=.58/j*sin(z.yx*j+time*.24+vec2(j*1.3,j*2.2));
    z=turn(.56)*z;
  }
  float field=z.y+.26*sin(z.x*2.+time*.35)+pigment.y;
  float fold=sin(3.65*field);
  float thread=.5+.5*cos(87.*field+8.*z.x);
  float density=pigment.x+pigment.y;
  vec3 paint=mix(warm,cold,smoothstep(-.57,.57,sin(z.x+z.y*1.6)+pigment.x-pigment.y));
  float value=pow(.5+.5*fold,3.);
  float gloss=pow(max(0.,cos(8.*field+.8)),28.);
  vec3 l=paint*(.014+(.24+thread*.38)*value+density*(.62+value));
  l+=cold*(.17+value)*gloss*.72;
  return film(l);
}`

// 兩個正交振型的差，模態比值取自當下和弦中各聲部的真實頻率。
const cymatics = `
float plate(vec2 p,float m,float n) {
  return cos(m*p.x)*cos(n*p.y)-cos(n*p.x)*cos(m*p.y);
}
vec3 scene(vec2 uv){
  vec2 p=(uv-.5)*vec2(aspect,1.);
  float t=time*.24;
  vec3 eye=vec3(.75*cos(t),1.6+.23*breath,.7*sin(t));
  vec3 ray=camera(eye,vec3(0),.18*sin(t))*normalize(vec3(p,.79+.36*nearby));
  vec2 q=(eye-ray*eye.y/ray.y).xz+vec2(.2*sin(t),.37*cos(t*.77));
  float m=6.+harmony.y/62., n=3.+harmony.w/175.;
  float h=plate(q,m,n);
  float k=plate(turn(.045*sin(t)+.076)*q,m*1.06,n*.965);
  float phase=h*14.+k*5.+time*.6;
  float aa=max(.01,fwidth(phase));
  float lines=(1.-smoothstep(.08,aa+.16,abs(sin(phase))))*(1.-smoothstep(.86,2.2,aa));
  float shimmer=.5+.5*cos(h*15.-k*13.+time);
  float nodes=exp(-abs(h)*28.);
  float grains=hash(floor(uv*vec2(1750.,984.)));
  float l=.012+lines*(.18+.62*shimmer)+nodes*(.62+sound.y)+pow(grains,4.)*exp(-abs(h)*6.);
  return vec3(.97,.97,.94)*l;
}`

const landscape = `
vec3 scene(vec2 uv){
  float horizon=.63+.15*sin(uv.x*4.+time*.3)+.12*nearby;
  return (.007+.11*exp(-abs(uv.y-horizon)*6.))*mix(warm,cold,uv.y)*vec3(.56,.85,.93);
}`

const fold = `
vec3 scene(vec2 uv){
  vec2 p=turn(.43+.31*sin(time*.37))*((uv-.5)*vec2(aspect,1.));
  vec3 col=vec3(0);
  for(int i=0;i<18;i++){
    float z=fract(float(i)/18.+travel*.036);
    float x=p.x*(1.1+z)+time*.13;
    float f=fft(fract(x*.29+z*.25));
    float h=.92-z*2.02+.12*sin(x*2.8+time*.72+7.*z);
    h+=abs(fract(x*.82+z*.63)-.5)*(.34+f*.57)+f*.18;
    h+=.14*cos(x*3.+z*6.+time*.5);
    float gap=abs(p.y-h);
    float bars=step(.65,fract(x*96.));
    vec3 light=mix(cold,warm,smoothstep(.12,.88,fract(z+x*.42)));
    float amount=exp(-gap*255.)+(.15+.47*bars)*exp(-gap*28.);
    amount+=.12*exp(-gap*9.)*(.2+.8*smoothstep(-.7,.9,sin(12.*x+z*11.)));
    col+=light*amount*sin(3.14159*z)*(.35+f);
    col+=vec3(exp(-abs(p.y-h-.004)*230.),0.,exp(-abs(p.y-h+.004)*230.))*.32;
  }
  return film(col);
}`
export const scenes=[chrome,hall,pigment,cymatics,landscape,fold]
