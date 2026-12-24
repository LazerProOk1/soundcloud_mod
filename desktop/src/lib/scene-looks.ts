/**
 * The living backgrounds. Each is a function that says how bright a point of the window is, painted in
 * the colours of the cover: `deep`, `light` and `side`. `p` counts in window heights from the upper left
 * corner, `far` is the lower right one. They move slowly while music plays and rest with it.
 */
export type SceneLook =
  | 'aurora'
  | 'silk'
  | 'glass'
  | 'smoke'
  | 'dunes'
  | 'eclipse'
  | 'mesh'
  | 'vinyl';

/** Noise that several of them share. */
export const LOOK_TOOLS = `
float cell(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float mist(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(cell(i),cell(i+vec2(1.,0.)),f.x), mix(cell(i+vec2(0.,1.)),cell(i+vec2(1.,1.)),f.x), f.y); }
float fog(vec2 p){ float s = 0., a = .5; for(int i=0;i<4;i++){ s += a*mist(p); p = mat2(1.6,1.2,-1.2,1.6)*p; a *= .5; } return s; }
float blob(vec2 p, vec2 at, float tight){ vec2 d = p-at; return exp(-dot(d,d)*tight); }
`;

export const LOOKS: Record<SceneLook, string> = {
  aurora: `
vec3 look(vec2 p, vec2 far, vec3 deep, vec3 light, vec3 side){
  vec3 c = deep*(.34-.22*p.y);
  for(int i=0;i<3;i++){
    float k = float(i);
    float hem = .36+.15*k+.12*sin(p.x*(1.2+.45*k)+uTime*(.09+.02*k)+k*2.1)+.045*sin(p.x*3.9-uTime*.12+k*1.7);
    float ray = .45+.55*mist(vec2(p.x*(10.+5.*k)+1.4*sin(p.y*1.6+uTime*.11+k), uTime*.17+k*9.));
    float up = hem-p.y;
    float veil = smoothstep(-.015,.05,up)*exp(-max(up,0.)*(2.9+.7*k))*ray;
    c += mix(light,side,k*.5)*veil*(.78-.16*k)*(1.+.25*uKick);
  }
  return c;
}`,
  silk: `
vec3 look(vec2 p, vec2 far, vec3 deep, vec3 light, vec3 side){
  float t = uTime*.055;
  vec2 q = p*.95;
  q += .34*vec2(sin(q.y*2.2+t*2.),cos(q.x*1.6-t*1.5));
  q += .15*vec2(sin(q.y*4.4-t*2.3+1.),cos(q.x*3.7+t*1.9));
  float fold = (q.x*.95+q.y*1.75)*3.3+t*2.;
  float body = .5+.5*sin(fold), sheen = pow(.5+.5*sin(fold+1.25),9.), hem = pow(.5+.5*sin(fold*2.+.7),14.);
  vec3 c = mix(deep*.16, mix(deep,light,.55)*.62, body*body);
  c += light*sheen*(.42+.12*uKick)+side*hem*.10*body;
  return c*(1.05-.28*p.y);
}`,
  glass: `
vec3 behind(vec2 p, vec2 far, vec3 deep, vec3 light, vec3 side){
  float t = uTime*.12;
  vec3 c = deep*.16;
  c += light*.66*blob(p, vec2(far.x*(.30+.12*sin(t)), .26+.12*cos(t*.8)), 6.5);
  c += side*.56*blob(p, vec2(far.x*(.74+.10*cos(t*.7)), .34+.18*sin(t*.9)), 5.0);
  c += deep*.85*blob(p, vec2(far.x*(.54+.2*sin(t*.5+2.)), .72), 3.4);
  return c;
}
vec3 look(vec2 p, vec2 far, vec3 deep, vec3 light, vec3 side){
  const float WIDE = .058;
  float r = fract(p.x/WIDE)-.5;
  // Every rib is a lens: it shows a wide piece of what lies behind it, turned over.
  vec3 c = behind(vec2(p.x-r*.46, p.y+.03*r), far, deep, light, side);
  float edge = smoothstep(.36,.5,abs(r));
  return c*(1.-.5*edge)*(1.+.22*r)+light*.05*smoothstep(.46,.5,r);
}`,
  smoke: `
vec3 look(vec2 p, vec2 far, vec3 deep, vec3 light, vec3 side){
  float t = uTime*.035;
  vec2 a = vec2(fog(p*1.5+vec2(t,-t*1.7)), fog(p*1.5+vec2(5.2-t,1.3)));
  float s = fog(p*1.35+a*2.1+vec2(-t*.7,t*1.9));
  vec3 c = mix(deep*.10, deep*.85, smoothstep(.22,.62,s));
  c = mix(c, light*.92, smoothstep(.46,.84,s)*(.8+.2*uKick));
  return c+side*.42*pow(a.x,3.);
}`,
  dunes: `
vec3 look(vec2 p, vec2 far, vec3 deep, vec3 light, vec3 side){
  vec2 sun = vec2(far.x*.66,.25+.012*sin(uTime*.1));
  float d = length(p-sun);
  vec3 c = mix(deep*.62, deep*.24, p.y)+light*(.55*exp(-d*d*9.)+.24*exp(-d*2.6))+light*.55*smoothstep(.105,.098,d);
  for(int i=0;i<5;i++){
    float k = float(i), wide = 1.1+.28*k;
    float ridge = .40+.125*k+(.075-.006*k)*sin(p.x*wide*1.7+k*2.4+uTime*.018*(k+1.))+.022*sin(p.x*wide*4.3-k*1.1);
    float down = p.y-ridge;
    // The crest covers a part of its pixel: cut off sharply, it would stand in steps.
    float over = smoothstep(-.75,.75,down/fwidth(down));
    if(over > 0.){
      down = max(down,0.);
      float lit = exp(-down*(15.-1.4*k))*exp(-pow((p.x-sun.x)/far.x,2.)*2.2);
      vec3 sand = mix(mix(side,deep,.35+.13*k)*.46, deep*.10, k/5.)*(1.-.5*smoothstep(0.,.4,down))+light*lit*(.52-.07*k);
      c = mix(c, sand, over);
    }
  }
  return c;
}`,
  eclipse: `
vec3 look(vec2 p, vec2 far, vec3 deep, vec3 light, vec3 side){
  // In the corner: a black disc behind words would cut them in two.
  vec2 d = p-vec2(far.x*.80,.13);
  float l = length(d), a = atan(d.y,d.x), r = .27;
  float out_ = max(l-r,0.);
  float flare = .55+.45*mist(vec2(a*2.6+uTime*.05,l*2.4-uTime*.09))+.25*sin(a*2.+uTime*.07);
  float facing = .5+.5*cos(a-2.4);
  vec3 c = deep*(.12+.50*exp(-l*l*.9));
  c += light*exp(-out_*5.5)*step(r,l)*flare*(.25+.9*facing)*(1.+.2*uKick);
  c += side*exp(-out_*1.9)*step(r,l)*.34*(1.-.6*facing);
  c += (light*.55+vec3(.35))*exp(-abs(l-r)*170.)*(.12+.88*facing*facing);
  return mix(c, deep*.045, smoothstep(r,r-.006,l));
}`,
  mesh: `
vec3 look(vec2 p, vec2 far, vec3 deep, vec3 light, vec3 side){
  float t = uTime*.09;
  p += .10*vec2(sin(p.y*3.+t*1.7),cos(p.x*2.6-t*1.3));
  vec3 sum = vec3(0.); float all = 0.;
  vec4 at[5];
  at[0] = vec4(far.x*(.16+.10*sin(t)),.14+.12*cos(t*1.2),1.,1.);
  at[1] = vec4(far.x*(.86+.08*cos(t*.8)),.22+.14*sin(t),1.,2.);
  at[2] = vec4(far.x*(.52+.16*sin(t*.7+1.)),.52+.10*cos(t),.95,0.);
  at[3] = vec4(far.x*(.12+.08*cos(t*.9)),.92,.8,3.);
  at[4] = vec4(far.x*(.80+.10*sin(t*1.1+2.)),.88,.9,4.);
  for(int i=0;i<5;i++){
    vec2 d = p-at[i].xy; float w = at[i].z/(.03+pow(dot(d,d),1.5));
    vec3 tone = i==0 ? light*.92 : i==1 ? side*.86 : i==2 ? deep*.55 : i==3 ? side*.42 : mix(light,deep,.6)*.62;
    sum += tone*w; all += w;
  }
  return sum/all*.86;
}`,
  vinyl: `
vec3 look(vec2 p, vec2 far, vec3 deep, vec3 light, vec3 side){
  vec2 d = p-vec2(far.x*.90,.30);
  float l = length(d), a = atan(d.y,d.x);
  float groove = .5+.5*sin(l*190.), track = mist(vec2(l*46.,3.));
  float gap = smoothstep(.012,.0,abs(fract(l*5.2)-.5)*.2);
  // Light on grooves always stands as beams through the middle; the dust on them turns.
  float beam = pow(abs(cos(a-2.75)),16.)+.7*pow(abs(cos(a-2.05)),30.);
  float dust = .82+.18*mist(vec2(cos(a+uTime*.5),sin(a+uTime*.5))*l*26.);
  vec3 c = deep*(.10+.10*track)+light*(.03*groove);
  c += mix(light,side,smoothstep(.2,.9,l))*beam*(.36+.24*groove*track)*dust*(1.+.2*uKick)*exp(-l*.42);
  c *= 1.-.55*gap;
  vec3 label = mix(light,side,.5+.5*sin(a*1.+uTime*.5))*.62+deep*.1;
  c = mix(c, label, smoothstep(.190,.186,l));
  c = mix(c, deep*.06, smoothstep(.022,.018,l));
  return c;
}`,
};
