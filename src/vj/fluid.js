// 速度以每秒移動的網格數表示。Jacobi 投影前後都維持相同單位。
export const fluid = {
  force: `
    vec2 v = tex(V,uv).xy;
    vec2 p = (uv-.5)*vec2(aspect,1.);
    float r = length(p);
    float a = atan(p.y,p.x);
    float petals = sin(a*3.+time*.85+r*18.)+.42*sin(5.*a-time);
    float jet = exp(-r*r*105.)*(1.+4.5*beat+sound.x*1.8);
    vec2 dir = p/max(r,.001);
    vec2 acc = dir*jet*(24.+14.*petals) + vec2(-dir.y,dir.x)*
      (15.+petals*17.+23.*sound.y+motion*28.)*exp(-r*r*8.);
    acc += vec2(sin(18.*p.y+time),cos(15.*p.x-time*.42))*6.;
    acc += dir*exp(-r*r*6.)*(breath-.5)*27.;
    v = tex(V,uv-v*dt*cell).xy*exp(-dt*.94) + acc*dt;
    frag = vec4(clamp(v,vec2(-85),vec2(85)),0,1);`,
  curl: `
    vec2 l=tex(V,uv-dx).xy, r=tex(V,uv+dx).xy, b=tex(V,uv-dy).xy, t=tex(V,uv+dy).xy;
    frag=vec4(.5*(r.y-l.y-t.x+b.x),0,0,1);`,
  spin: `
    vec2 n=vec2(abs(tex(C,uv+dy).x)-abs(tex(C,uv-dy).x),
                abs(tex(C,uv-dx).x)-abs(tex(C,uv+dx).x));
    vec2 v=tex(V,uv).xy + n/(length(n)+.001)*tex(C,uv).x*dt*(5.+sound.y*5.);
    frag=vec4(v,0,1);`,
  divergence: `
    vec2 l=tex(V,uv-dx).xy, r=tex(V,uv+dx).xy, b=tex(V,uv-dy).xy, t=tex(V,uv+dy).xy;
    frag=vec4(.5*(r.x-l.x+t.y-b.y),0,0,1);`,
  pressure: `
    float p=tex(P,uv+dx).x+tex(P,uv-dx).x+tex(P,uv+dy).x+tex(P,uv-dy).x;
    frag=vec4((p*.997-tex(C,uv).x)*.25,0,0,1);`,
  project: `
    vec2 grad=vec2(tex(P,uv+dx).x-tex(P,uv-dx).x,tex(P,uv+dy).x-tex(P,uv-dy).x);
    frag=vec4(tex(V,uv).xy-.5*grad,0,1);`,
  ink: `
    vec2 v=tex(V,uv).xy;
    vec2 p=(uv-.5)*vec2(aspect,1.);
    float a=atan(p.y,p.x), r=length(p);
    float stream = sin(a*3.+time*.85+r*18.)+.42*sin(5.*a-time);
    float edge = abs(r-.176-.043*stream-.016*sin(time*1.3-a*2.));
    vec2 old=tex(D,uv-v*cell*dt*(1.+motion*.64)).rg*exp(-dt*.68);
    float injection=exp(-edge*230.)*(1.55+sound.y*3.) + exp(-r*r*690.)*(.72+beat*9.);
    vec2 pigment=vec2(.55+.44*sin(a*2.+time*.48),.55-.44*sin(a*2.+time*.48));
    frag=vec4(min(vec2(1.7),old+pigment*dt*injection),0,1);`,
  // 每個 texel 存一顆粒子的座標、深度與壽命。
  move: `
    vec4 pt=tex(Q,uv);
    float z=pt.z;
    vec2 p=pt.xy;
    float life=pt.w-dt*(.09+z*.18);
    if(life<=0. || any(greaterThan(abs(p),vec2(.92,.59)))){
      z=hash(uv+fract(time));
      float angle=6.283*hash(uv.yx+.83+floor(time));
      float rad=.03+.44*pow(hash(uv+.11),.67);
      p=vec2(cos(angle),sin(angle))*rad*vec2(1.44,.91);
      life=.12+hash(uv-.57);
    }
    vec2 v=tex(V,.5+p/vec2(aspect,1.)).xy*cell.y;
    p += dt*(v*(.35+z+.7*motion)+p*rise*(.8+z*1.45)+.022*vec2(-p.y,p.x));
    frag=vec4(p,z,life);`,
}
