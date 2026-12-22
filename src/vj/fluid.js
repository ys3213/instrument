// 速度以每秒移動的網格數表示。Jacobi 投影前後都維持相同單位。
export const fluid = {
  force: `
    vec2 v = tex(V,uv).xy;
    vec2 p = (uv-.5)*vec2(aspect,1.);
    // 沿整個畫幅分散施力，渦流中心跟隨時間橫移。
    vec2 acc=vec2(12.+8.*sin(time+p.y*9.),5.*cos(time*.8+p.x*6.));
    for(int i=0;i<6;i++){
      float f=float(i);
      vec2 offset=p-vec2(.82*sin(f*3.76+time*.24),.42*cos(f*2.1+time*.41));
      float curl=mod(f,2.)*2.-1.;
      acc+=(vec2(-offset.y,offset.x)*curl*(1.+sound.y)+offset*.39*beat)
        *exp(-dot(offset,offset)*13.)*(155.+motion*185.);
    }
    acc+=vec2(8.*sin(p.y*26.+time),14.*cos(p.x*17.-time))*(.6+motion+rise);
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
    vec2 old=tex(D,uv-v*cell*dt*(1.+motion*.64)).rg*exp(-dt*.62);
    float stripe=p.y+.25*sin(p.x*5.+time*.38)+.08*sin(17.*p.x+time*.83);
    vec2 jets=exp(-abs(vec2(stripe-.095,stripe+.11))*78.);
    jets+=exp(-abs(vec2(p.x+.7,p.x-.79)+.13*sin(p.y*8.+time))*65.);
    frag=vec4(min(vec2(2.),old+dt*jets*(2.4+sound.y*3.+beat)),0,1);`,
  // 每個 texel 存一顆粒子的座標、深度與壽命。
  move: `
    vec4 pt=tex(Q,uv);
    float z=pt.z;
    vec2 p=pt.xy;
    float life=pt.w-dt*(.09+z*.18);
    if(life<=0.){
      z=hash(uv+fract(time));
      p=vec2(hash(uv.yx+.83+floor(time)),hash(uv+.11));
      life=.12+hash(uv-.57);
    }
    vec2 v=tex(V,p).xy*cell;
    p=fract(p+dt*v*(.58+z+motion+rise*1.9));
    frag=vec4(p,z,life);`,
}
