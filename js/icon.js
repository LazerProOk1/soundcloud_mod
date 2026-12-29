// The icon of the app as a real thing: an orange tile, five bars and a cloud, drawn with WebGL 2.
// Every part can leave the tile, so the page can build a window, lines of text or an equalizer out of them.
// Lengths are in heights of the screen; the middle of the screen is 0, 0, 0 and the eye looks along −z.
export const EYE = 2.5;

const COMMON = `#version 300 es
precision highp float; precision highp int;
uniform int uKind;            // 0 tile, 1 bar, 2 cloud
uniform vec3 uHalf;           // half of the size
uniform vec3 uT; uniform mat3 uR;
uniform float uEye;`;

const VS = `${COMMON}
layout(location=0) in vec4 a; layout(location=1) in vec4 b;
uniform float uRound, uBevel, uCap, uAspect, uMirror, uGround;
centroid out vec3 vP, vN, vL; // centroid: no sparks along the edges
void main(){
  vec3 p, n;
  if (uKind == 0) { // a.xy: the corner, a.zw: the way out of it, b: the slope of the edge
    float r = max(uRound, uBevel);
    p = vec3(a.xy*(uHalf.xy-r)+a.zw*(r-uBevel*(1.-b.x)), b.z*(uHalf.z-uBevel)+uBevel*b.y); n = vec3(a.zw*b.x, b.y);
    if (b.w > .5) { p = vec3(0., 0., b.z*uHalf.z); n = vec3(0., 0., b.z); }
  } else if (uKind == 1) { // a ball that stretches to a drop or to a round stick
    vec3 e = a.xyz*uHalf, c = a.xyz*uHalf.x+vec3(0., (a.y < 0. ? -1. : 1.)*max(uHalf.y-uHalf.x, 0.), 0.);
    p = mix(e, c, uCap); n = normalize(mix(normalize(a.xyz/uHalf), a.xyz, uCap));
  } else { p = a.xyz*uHalf; n = normalize(b.xyz/uHalf); }
  vL = p; vP = uR*p+uT; vN = uR*n;
  float w = uEye-vP.z, y = uMirror > .5 ? 2.*uGround-vP.y : vP.y;
  gl_Position = vec4(vP.x*uEye*2./uAspect, y*uEye*2., (w*1.02-.5), w);
}`;

const FS = `${COMMON}
centroid in vec3 vP, vN, vL; out vec4 o;
uniform float uRound, uPillow, uOpen, uFace, uTime, uMirror, uGround, uFit, uDim, uPlaneOn, uInk;
uniform vec4 uSlots; uniform vec2 uSlot; // the slots of the equalizer: first middle, step, floor, height; half width, how deep
uniform vec2 uHeart;          // where the cover sits in the picture of the window
uniform vec3 uRoom, uTint; uniform vec4 uPlane;
uniform sampler2D uOld, uNew, uShape;
uniform int uMarks; uniform vec4 uMark[11], uMarkB[11]; uniform float uMarkCap[11]; uniform vec4 uCloud; uniform vec2 uCloudTurn;
const vec3 KEY = vec3(-.42, .62, .66);
float soft(vec3 d, vec3 n, vec3 u, vec2 s, float r){
  float c = dot(d, n); if (c <= 0.) return 0.;
  vec3 h = d/c-n, v = cross(n, u); vec2 q = abs(vec2(dot(h,u), dot(h,v)))/s;
  q *= q; q *= q; // a lamp with round corners: a sharp one leaves a tooth on the tile
  return smoothstep(1.+r*1.6, 1.-r*1.6, sqrt(sqrt(q.x+q.y)));
}
/** The studio around the icon: a big lamp above, two tall ones at the sides. */
vec3 studio(vec3 d, float r){
  vec3 c = mix(vec3(.02,.016,.022)+uRoom*.10, vec3(.17,.155,.17)+uRoom*.22, smoothstep(-.35, .95, d.y));
  c += vec3(1., .97, .93)*2.6*soft(d, normalize(vec3(-.30, 1., .62)), normalize(vec3(1., .30, 0.)), vec2(.58, .40), r);
  c += vec3(1., .86, .74)*1.5*soft(d, normalize(vec3(-1., .22, .86)), vec3(0., 1., 0.)-vec3(-1.,.22,.86)*.22/1.79, vec2(.72, .20), r);
  c += (vec3(1., .62, .72)*.9+uRoom*.9)*soft(d, normalize(vec3(1., .10, .55)), vec3(0., 1., 0.)-vec3(1.,.10,.55)*.10/1.31, vec2(.95, .26), r);
  return c;
}
float lit(vec3 n){ return .20+.13*(n.y+1.)+.98*max(dot(n, normalize(KEY))*.88+.12, 0.); }
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }

/** The shadow of the bars and of the cloud on the face of the tile: the higher they hang, the softer. */
float shade(vec2 p, vec3 L){
  float s = 1., day = smoothstep(.0, .3, L.z); vec2 way = -L.xy/max(L.z, .3);
  for (int i = 0; i < uMarks; i++) {
    float up = max(uMark[i].z, 0.); vec2 q = p-uMark[i].xy-way*up; q = vec2(dot(q, vec2(uMarkB[i].y, -uMarkB[i].x)), dot(q, uMarkB[i].xy));
    vec2 b = uMarkB[i].wz; float k = length(q/b), e = k*(k-1.)/max(length(q/(b*b)), 1e-4), c = length(vec2(q.x, q.y-clamp(q.y, -max(b.y-b.x,0.), max(b.y-b.x,0.))))-b.x;
    float d = mix(e, c, uMarkCap[i]), pen = b.x*.42+up*.62;
    float on = smoothstep(-.06, -.015, uMark[i].z); // what is behind the face throws nothing on it
    s *= 1.-on*day*(.74*smoothstep(pen, -pen*.8, d))/(1.+up*6.);
    s *= 1.-on*.34*exp(-max(d, 0.)/(b.x*.55+1e-4))*exp(-up/(b.x+1e-4));
  }
  if (uCloud.w > .001) {
    float up = max(uCloud.z, 0.); vec2 q = p-uCloud.xy-way*(up+.022*uCloud.w/.46); q = vec2(dot(q, uCloudTurn), dot(q, vec2(-uCloudTurn.y, uCloudTurn.x)))/uCloud.w;
    vec2 at = q/.8+.5; float d = (texture(uShape, clamp(at, 0., 1.)).r-.5)*.8+length(max(abs(q)-.4, 0.));
    d *= uCloud.w; float pen = .014*uCloud.w/.46+up*.62;
    float on = smoothstep(-.06, -.015, uCloud.z);
    s *= 1.-on*day*(.74*smoothstep(pen, -pen*.8, d))/(1.+up*4.);
    s *= 1.-on*.30*exp(-max(d, 0.)/.012)*exp(-up/.02);
  }
  return s;
}
void main(){
  if (uMirror > .5 && vP.y < uGround) discard; // what lies under the floor has no reflection
  vec3 V = normalize(vec3(0., uMirror > .5 ? 2.*uGround : 0., uEye)-vP), N = normalize(vN), col;
  if (uKind == 0) {
    vec3 nl = transpose(uR)*N; float front = smoothstep(.3, .9, nl.z); bool face = front > 0.; // the sides take no shadow
    vec2 at = vL.xy/uHalf.xy; nl = normalize(nl+vec3(at*uPillow, 0.)*max(nl.z, 0.)); 
    N = uR*nl;
    float NV = max(dot(N, V), 0.);
    vec2 uv = at*vec2(.5, -.5)+.5; float g = clamp(dot(uv, vec2(.6, 1.))/1.36, 0., 1.);
    vec3 base = lin(mix(vec3(1., .49, .02), vec3(1., .235, .0), g)); base += vec3(.10,.10,.03)*(1.-smoothstep(0., .7, length(uv-vec2(.3,.22))));
    base = mix(base, vec3(.02, .017, .02), uInk);
    float s = 1.; if (face && uPlaneOn > .5) s = mix(1., shade(vL.xy, normalize(transpose(uR)*KEY)), front);
    if (face && uSlot.y > .001) {
      float i = clamp(floor((vP.x-uSlots.x)/uSlots.y+.5), 0., 9.); vec2 q = vec2(vP.x-uSlots.x-i*uSlots.y, vP.y-uSlots.z-uSlot.x); q.y -= clamp(q.y, 0., uSlots.w-2.*uSlot.x);
      float d = length(q)-uSlot.x, in_ = smoothstep(.0016, -.0016, d), top = smoothstep(-.022, .0, d)*clamp(.5+.5*dot(normalize(q+1e-5), vec2(-.55, .83)), 0., 1.);
      s *= 1.-in_*uSlot.y*(.20+.42*top); base += vec3(.10,.05,.02)*uSlot.y*smoothstep(.004, .0, abs(d-.002))*clamp(dot(normalize(q+1e-5), vec2(.55,-.83)), 0., 1.);
    }
    col = base*lit(N)*mix(vec3(.62,.30,.34), vec3(1.), s);
    col += base*pow(1.-NV, 2.5)*.35;                                  // light that got inside comes out at the edges
    float fr = .021+.9*pow(1.-NV, 5.);
    vec3 shine = studio(reflect(-V, N), .022)*fr*mix(.45, 1., s);
    if (face && uOpen > 0.) { // the window of the app opens in the face
      vec2 w = vec2(uHalf.x/uHalf.y, 1.), f = uFit > w.x ? vec2(w.x/uFit, 1.) : vec2(1., uFit/w.x);
      vec2 q = clamp((uv-.5)*f+.5, 0., 1.), far = vec2(max(uFit, 1.), 1.);
      vec3 pic = texture(uOld, q, -.6).rgb;
      if (uFace > 0.) { float d = length((q-uHeart)*far), r = uFace*2.1; pic = mix(pic, texture(uNew, q, -.6).rgb, smoothstep(.10, 0., d-r+.10)); pic += pic*.7*exp(-pow((d-r)*9., 2.))*(1.-uFace); }
      float d = length((uv-.5)*w), r = uOpen*(length(w)*.5+.16), m = smoothstep(.05, 0., d-r+.05);
      float ring = exp(-pow((d-r)*14., 2.))*smoothstep(.12, .35, uOpen)*(1.-smoothstep(.8, 1., uOpen));
      col = mix(col, lin(pic)*mix(.75, 1., s)*mix(1., clamp(lit(N), 0., 1.1), .35), m*smoothstep(.55, .95, nl.z)); shine = mix(shine, shine*.55, m); col += vec3(1., .42, .12)*ring*.8;
    }
    col += shine;
  } else {
    float NV = max(dot(N, V), 0.);
    vec3 base = uTint; float s = 1.;
    col = base*lit(N)*(uKind == 2 ? 1.03 : 1.10);
    if (uPlaneOn > .01) { // the orange tile throws its light on what is near it
      float h = max(dot(uPlane.xyz, vP)-uPlane.w, 0.), down = .5-.5*dot(N, uPlane.xyz);
      float near = exp(-h*16.)*(.25+.75*down); col = mix(col, col*vec3(1., .40, .14)+vec3(.20,.035,0.)*near, clamp(near*1.25, 0., .9)*uPlaneOn);
    }
    col += uRoom*base*.22*max(.4-.6*N.y, 0.);
    col += studio(reflect(-V, N), .24)*(.045+.75*pow(1.-NV, 5.));
  }
  col = mix(col, col/(1.+max(col-.93, 0.)*.8), 1.)*uDim;
  float a = 1.; if (uMirror > .5) { float up = vP.y-uGround; a = exp(-up*5.)*mix(.3, 1., smoothstep(0., .022, up)); } // little light gets between the tile and the floor
  o = vec4(pow(max(col, 0.), vec3(1./2.2))+(hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.010, 1.)*a;
}`;

const BACK_VS = `#version 300 es
void main(){ gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }`;
const BACK_FS = `#version 300 es
precision highp float; out vec4 o;
uniform vec2 uSize; uniform vec4 uLamp; uniform vec3 uGlow; uniform float uPower, uGround, uFloor, uTime;
uniform sampler2D uSeen;
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
void main(){
  vec2 p = (gl_FragCoord.xy-.5*uSize)/uSize.y, uv = gl_FragCoord.xy/uSize;
  vec2 q = abs(p-uLamp.xy)-uLamp.zw+.05; float d = max(length(max(q, 0.))+min(max(q.x, q.y), 0.)-.05, 0.);
  float below = uGround-p.y, on = uFloor*smoothstep(0., .035, below);
  vec3 col = vec3(.0030, .0022, .0034);
  // The wall behind takes the light of the tile, the floor takes a pool of it.
  float wall = .085*exp(-d*9.)+.036*exp(-d*3.2)+.005*exp(-d*1.); col += uGlow*wall*uPower*(1.-on*.62);
  vec2 pool = vec2((p.x-uLamp.x)/(uLamp.z+.34), below/.24); col += uGlow*on*uPower*.05*exp(-dot(pool, pool)*1.3);
  if (uFloor > .001 && below > -.02) { // sharp where the tile stands, softer the further down
    float far = max(below, 0.), wide = min(.0007+.085*far+.42*far*far, .075), lod = max(log2(wide*float(textureSize(uSeen, 0).y)*.62), 0.);
    vec3 seen = vec3(0.); float all = 0.;
    for (int i = 0; i < 20; i++) { // a round brush: the points lie on a sunflower, so no direction shows
      float k = sqrt((float(i)+.5)/20.), t = float(i)*2.39996, g = exp(-2.*k*k); vec2 at = uv+vec2(cos(t), sin(t))*k*wide*vec2(uSize.y/uSize.x, 1.);
      seen += pow(textureLod(uSeen, at, lod).rgb, vec3(2.2))*g; all += g;
    }
    col += seen/all*.66*uFloor;
  }
  col = 1.-exp(-col*1.6);
  o = vec4(pow(col, vec3(1./2.2))+(hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.014, 1.);
}`;

/* ── shapes ── */
const tileMesh = () => {
  const C = 14, B = 8, ring = [], v = [], idx = [];
  for (let q = 0; q < 4; q++) for (let i = 0; i <= C; i++) { const t = (q + i / C) * Math.PI / 2, m = (q + 0.5) * Math.PI / 2; ring.push([Math.sign(Math.cos(m)), Math.sign(Math.sin(m)), Math.cos(t), Math.sin(t)]); }
  const rows = [[0, 1, 1, 1]];
  for (let i = 0; i <= B; i++) { const f = Math.PI / 2 * (1 - i / B); rows.push([Math.cos(f), Math.sin(f), 1, 0]); }
  for (let i = 0; i <= B; i++) { const f = -Math.PI / 2 * (i / B); rows.push([Math.cos(f), Math.sin(f), -1, 0]); }
  rows.push([0, -1, -1, 1]);
  for (const r of rows) for (const c of ring) v.push(...c, ...r);
  const n = ring.length;
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + (i + 1) % n; idx.push(a, b, a + n, b, b + n, a + n); }
  return { v, idx };
};
const ballMesh = () => {
  const W = 40, H = 32, v = [], idx = [];
  // Two rows at the middle: one belongs to the upper half, one to the lower, so that the ball can become a stick.
  const rows = []; for (let j = 0; j <= H; j++) { const t = Math.PI * j / H; if (j === H / 2) rows.push([1, 1e-4], [1, -1e-4]); else rows.push([Math.sin(t), Math.cos(t)]); }
  for (const [r, y] of rows) for (let i = 0; i <= W; i++) { const f = 2 * Math.PI * i / W; v.push(r * Math.cos(f), y, r * Math.sin(f), 0, 0, 0, 0, 0); }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < W; i++) { const a = j * (W + 1) + i, b = a + W + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  return { v, idx };
};
/** The cloud of the icon (see desktop/app-icon.svg in the program), blown up like a cushion. */
const cloudShape = () => {
  const curve = (p, n = 9) => { const out = []; for (let i = 0; i < n; i++) { const t = i / n, u = 1 - t; out.push([0, 1].map((k) => u * u * p[0][k] + 2 * u * t * p[1][k] + t * t * p[2][k])); } return out; };
  const line = (a, b, n) => Array.from({ length: n }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
  let pts = [...line([380, 378], [380, 122], 16), ...curve([[380, 122], [383, 62], [429, 52]]), ...curve([[429, 52], [465, 44], [491, 72]]), ...curve([[491, 72], [507, 36], [547, 28]]), ...curve([[547, 28], [611, 16], [651, 62]], 12),
    ...curve([[651, 62], [691, 96], [683, 152]]), ...curve([[683, 152], [721, 160], [735, 196]]), ...curve([[735, 196], [755, 248], [725, 296]]), ...curve([[725, 296], [695, 344], [643, 352]]), ...line([643, 352], [394, 388], 16), ...curve([[394, 388], [380, 390], [380, 378]], 5)];
  const mid = [560, 212]; pts = pts.map(([x, y]) => [(x - mid[0]) / 1024, (mid[1] - y) / 1024]);
  const near = (x, y) => { // a distance to the edge without creases: every piece of the edge pushes a little
    let sum = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, px = x - a[0], py = y - a[1];
      const s = px * ux + py * uy, h = Math.max(Math.abs(px * uy - py * ux), 1e-5), f = (t) => t / (h * h * Math.hypot(t, h)); sum += f(len - s) + f(s); }
    return Math.SQRT2 / Math.sqrt(sum);
  };
  return { pts, near, mid };
};
const cloudMesh = ({ pts, near }) => {
  const R = 24, TALL = 0.092, SOFT = 0.078, v = [], idx = [], n = pts.length, c = [0.0, 0.0];
  const put = (sign) => { for (let j = 0; j <= R; j++) { const s = Math.sin(Math.PI / 2 * j / R); for (let i = 0; i < n; i++) {
    const x = c[0] + (pts[i][0] - c[0]) * s, y = c[1] + (pts[i][1] - c[1]) * s; let z = 0, nx, ny, nz = 0;
    if (j === R) { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); nx = -(b[1] - a[1]) / l; ny = (b[0] - a[0]) / l; if (nx * (pts[i][0] - c[0]) + ny * (pts[i][1] - c[1]) < 0) { nx = -nx; ny = -ny; } }
    else { const q = near(x, y), e = 4e-4, k = Math.exp(-q / SOFT); z = TALL * Math.sqrt(1 - k); const gx = (near(x + e, y) - near(x - e, y)) / (2 * e), gy = (near(x, y + e) - near(x, y - e)) / (2 * e); nx = -TALL * TALL * k / SOFT * gx; ny = -TALL * TALL * k / SOFT * gy; nz = 2 * z; }
    v.push(x, y, z * sign, 0, nx, ny, nz * sign, 0); } } };
  put(1); put(-1);
  for (const o of [0, (R + 1) * n]) for (let j = 0; j < R; j++) for (let i = 0; i < n; i++) { const a = o + j * n + i, b = o + j * n + (i + 1) % n; idx.push(a, b, a + n, b, b + n, a + n); }
  return { v, idx };
};
/** How far each point is from the edge of the cloud, for its shadow. */
const cloudMap = ({ pts }) => {
  const N = 96, out = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = ((i + 0.5) / N - 0.5) * 0.8, y = ((j + 0.5) / N - 0.5) * 0.8; let d = 9, inside = false;
    for (let k = 0, m = pts.length - 1; k < pts.length; m = k++) { const a = pts[m], b = pts[k], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
      d = Math.min(d, Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t)); if (b[1] > y !== a[1] > y && x < ((a[0] - b[0]) * (y - b[1])) / (a[1] - b[1]) + b[0]) inside = !inside; }
    out[j * N + i] = Math.round(255 * Math.min(1, Math.max(0, (inside ? -d : d) / 0.8 + 0.5)));
  }
  return { N, out };
};

/* ── small algebra ── */
export const turn = (yaw, pitch = 0, roll = 0) => { // first roll, then pitch, then yaw
  const [a, b, c] = [yaw / 2, pitch / 2, roll / 2], [sy, cy, sp, cp, sr, cr] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)];
  return [cy * sp * cr + sy * cp * sr, sy * cp * cr - cy * sp * sr, cy * cp * sr - sy * sp * cr, cy * cp * cr + sy * sp * sr];
};
export const matrix = ([x, y, z, w]) => [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
export const times = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const between = (a, b, t) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = a.map((v, i) => v * (1 - t) + b[i] * s * t), l = Math.hypot(...q); return q.map((v) => v / l); };
export const move = (m, [x, y, z]) => [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];
const back = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];

/** Null when the browser has no WebGL 2. */
export function createIcon(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  const build = (vs, fs) => {
    const p = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(kind); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(p)); return null; }
    const at = {}; return { p, u: (n) => (at[n] ??= gl.getUniformLocation(p, n)) };
  };
  const things = build(VS, FS), room = build(BACK_VS, BACK_FS);
  if (!things || !room) return null;
  const { u } = things, r = room.u;

  const shape = cloudShape();
  const [tile, ball, cloud] = [tileMesh(), ballMesh(), cloudMesh(shape)].map(({ v, idx }) => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); }
    return { vao, n: idx.length };
  });
  const none = gl.createVertexArray();
  const setup = (min) => { for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };
  const map = cloudMap(shape), shadow = gl.createTexture();
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, shadow); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, map.N, map.N, 0, gl.RED, gl.UNSIGNED_BYTE, map.out); setup(gl.LINEAR);

  // What the polished floor sees: the same things upside down, small and blurred.
  const seen = gl.createTexture(), below = gl.createFramebuffer(), flat = gl.createFramebuffer(), paint = gl.createRenderbuffer(), depth = gl.createRenderbuffer(), smooth = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
  let sw = 1, sh = 1, scale = Math.min(2, devicePixelRatio || 1), size = [1, 1];
  const fit = () => {
    canvas.width = Math.round(size[0] * scale); canvas.height = Math.round(size[1] * scale);
    sw = Math.max(2, Math.round(canvas.width / 2)); sh = Math.max(2, Math.round(canvas.height / 2));
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, seen); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); setup(gl.LINEAR_MIPMAP_LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, flat); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, seen, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, below); // drawn with smooth edges, then copied to the texture
    for (const [b, format, to] of [[paint, gl.RGBA8, gl.COLOR_ATTACHMENT0], [depth, gl.DEPTH_COMPONENT16, gl.DEPTH_ATTACHMENT]]) { gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, smooth, format, sw, sh); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, to, gl.RENDERBUFFER, b); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };
  const pictures = new Map(), sharp = gl.getExtension('EXT_texture_filter_anisotropic');
  const keep = (id, source) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, source); gl.generateMipmap(gl.TEXTURE_2D); setup(gl.LINEAR_MIPMAP_LINEAR);
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    pictures.set(id, { t, fit: (source.width || 1) / (source.height || 1) });
  };
  keep('dark', new ImageData(new Uint8ClampedArray([8, 6, 10, 255]), 1, 1));
  gl.useProgram(things.p); gl.uniform1i(u('uOld'), 0); gl.uniform1i(u('uNew'), 1); gl.uniform1i(u('uShape'), 2); gl.uniform1f(u('uEye'), EYE);
  gl.useProgram(room.p); gl.uniform1i(r('uSeen'), 3);
  gl.enable(gl.DEPTH_TEST);

  const place = (kind, half, m, p) => { gl.uniform1i(u('uKind'), kind); gl.uniform3fv(u('uHalf'), half); gl.uniformMatrix3fv(u('uR'), false, m); gl.uniform3fv(u('uT'), p); };
  const mesh = ({ vao, n }) => { gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, 0); };
  const WHITE = [0.93, 0.925, 0.92];
  const things_ = (s, mirror) => {
    const t = s.tile, m = matrix(t.q);
    gl.uniform1f(u('uMirror'), mirror ? 1 : 0); gl.uniform1f(u('uGround'), s.ground); gl.uniform1f(u('uAspect'), size[0] / size[1]); gl.uniform1f(u('uTime'), s.time); gl.uniform3fv(u('uRoom'), s.room);
    // Where the bars and the cloud are, seen from the tile.
    const M = [], B = [], C = [], on = s.marks.filter((k) => k.half[1] > 1e-4);
    for (const k of on) { const mm = matrix(k.q), p = back(m, k.p.map((v, i) => v - t.p[i])), ax = back(m, move(mm, [0, 1, 0])), l = Math.hypot(ax[0], ax[1]) || 1; M.push(p[0], p[1], p[2] - t.half[2], 0); B.push(ax[0] / l, ax[1] / l, Math.max(k.half[1] * l, k.half[0]), k.half[0]); C.push(k.cap); }
    gl.uniform1i(u('uMarks'), on.length); if (on.length) { gl.uniform4fv(u('uMark'), M); gl.uniform4fv(u('uMarkB'), B); gl.uniform1fv(u('uMarkCap'), C); }
    const c = s.cloud, cm = matrix(c.q), cp = back(m, c.p.map((v, i) => v - t.p[i])), cx = back(m, move(cm, [1, 0, 0])), cl = Math.hypot(cx[0], cx[1]) || 1;
    gl.uniform4f(u('uCloud'), cp[0], cp[1], cp[2] - t.half[2], c.s[0]); gl.uniform2f(u('uCloudTurn'), cx[0] / cl, cx[1] / cl);
    const n = move(m, [0, 0, 1]); gl.uniform4f(u('uPlane'), ...n, n[0] * t.p[0] + n[1] * t.p[1] + n[2] * t.p[2] + t.half[2]); gl.uniform1f(u('uPlaneOn'), 1);
    gl.uniform1f(u('uDim'), s.dim ?? 1); gl.uniform4fv(u('uSlots'), s.slots); gl.uniform2fv(u('uSlot'), s.slot);

    if (t.half[0] > 1e-3) {
      const a = pictures.get(t.old) ?? pictures.get('dark'), b = pictures.get(t.new) ?? a;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b.t);
      place(0, t.half, m, t.p); for (const [k, v] of [['uRound', t.round], ['uBevel', t.bevel], ['uPillow', t.pillow], ['uOpen', t.open], ['uFace', t.face], ['uFit', a.fit], ['uInk', t.ink ?? 0]]) gl.uniform1f(u(k), v);
      gl.uniform2fv(u('uHeart'), t.heart); mesh(tile);
    }
    for (const k of on) { place(1, k.half, matrix(k.q), k.p); gl.uniform1f(u('uPlaneOn'), k.near ?? 1); gl.uniform1f(u('uCap'), k.cap); gl.uniform3fv(u('uTint'), k.tint ?? WHITE); mesh(ball); }
    if (c.s[0] > 1e-3) { place(2, c.s, cm, c.p); gl.uniform1f(u('uPlaneOn'), c.near ?? 1); gl.uniform3fv(u('uTint'), c.tint ?? WHITE); mesh(cloud); }
  };
  return {
    has: (id) => pictures.has(id),
    async load(id, url) { const i = new Image(); i.src = url; await i.decode(); keep(id, await createImageBitmap(i)); },
    resize(w, h) { if (w === size[0] && h === size[1]) return; size = [w, h]; fit(); },
    /** A slow graphics card draws fewer dots. */
    lighter() { if (scale <= 0.7) return; scale *= 0.8; fit(); },
    draw(s) {
      if (s.floor > 0.001) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, below); gl.viewport(0, 0, sw, sh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(things.p); things_(s, true);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, below); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, flat); gl.blitFramebuffer(0, 0, sw, sh, 0, 0, sw, sh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, seen); gl.generateMipmap(gl.TEXTURE_2D);
      }
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(room.p); gl.depthMask(false); gl.disable(gl.DEPTH_TEST);
      gl.uniform2f(r('uSize'), canvas.width, canvas.height); gl.uniform4f(r('uLamp'), ...s.lamp); gl.uniform3fv(r('uGlow'), s.glow);
      for (const [k, v] of [['uPower', s.power], ['uGround', s.ground], ['uFloor', s.floor], ['uTime', s.time]]) gl.uniform1f(r(k), v);
      gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
      gl.useProgram(things.p); things_(s, false);
    },
  };
}

/** Where the parts sit on the icon, for a tile with a side of 1. */
export const BARS = [[21, 80], [95, 120], [169, 155], [243, 185], [317, 200]].map(([x, tall]) => ({ x: (140 + x) / 1024 - 0.5, y: 0.5 - 500 / 1024, half: tall / 1024 }));
export const BAR_WIDE = 22 / 1024;
export const CLOUD = { x: (140 + 560) / 1024 - 0.5, y: 0.5 - (300 + 212) / 1024 };
