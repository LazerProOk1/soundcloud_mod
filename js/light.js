// The room behind the page: a cover that is a lamp, the wall behind it and the polished floor it stands on.
// It can stand turned, grow into the window of the app, or fall apart into ten columns of light.
const VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const FS = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform vec4 uPanel;          // middle x, foot y, width, height, in heights of the screen
uniform float uYaw, uSplit, uPower, uRoom, uFace, uFlood, uTime, uBeat, uCorner;
uniform vec3 uPaint;          // the colour of the last section, which the lamp pours out
uniform float uBand[10], uTall[10];
uniform sampler2D uOld, uNew;
out vec4 o;
const float F = 1.9, SIZE = 768.;
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }

vec3 one(sampler2D t, vec2 uv, float lod){ vec3 c = textureLod(t, uv, lod).rgb; return c*c; }
vec3 soft(sampler2D t, vec2 uv, float lod){
  if (lod < 1.5) return one(t, uv, lod);
  float s = exp2(lod)/SIZE*.55;
  return (one(t,uv,lod)*2.+one(t,uv+vec2(s,s*.6),lod)+one(t,uv+vec2(-s*.6,s),lod)+one(t,uv+vec2(-s,-s*.6),lod)+one(t,uv+vec2(s*.6,-s),lod))/6.;
}
/** The picture of the lamp in linear light. A new one spreads from the middle. */
vec3 cover(vec2 uv, float lod){
  vec3 c = soft(uOld, uv, lod);
  if (uFace <= 0.) return c;
  float m = smoothstep(0., .22+lod*.05, uFace*(1.05+lod*.05)-length(uv-.5)*1.15);
  return mix(c, soft(uNew, uv, lod), m);
}
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float half_(int i){ return .05*(1.-.40*smoothstep(0.,.35,uSplit)); }
float tall(int i){ return mix(1., uTall[i], uSplit); }
float level(int i){ return mix(1.+uBeat*.16, .45+1.1*uBand[i], uSplit); }

/** Light of the lamp on a point of the room: ten strips, each with the colour of its part of the picture. */
vec3 shine(vec3 P, vec3 n, vec3 C, vec3 U, float bias){
  vec3 e = vec3(0.);
  vec2 at = vec2(dot(P-C,U)/uPanel.z+.5, (P.y-uPanel.y)/uPanel.w);
  for (int i = 0; i < 10; i++) {
    float mid = (float(i)+.5)*.1, wide = half_(i), high = tall(i);
    vec2 q = vec2(clamp(at.x, mid-wide, mid+wide), clamp(at.y, 0., high));
    vec3 L = C+U*(q.x-.5)*uPanel.z+vec3(0.,q.y*uPanel.w,0.)-P;
    float d = dot(L, L);
    vec3 c = textureLod(uOld, vec2(mid, q.y), 6.).rgb; c *= c;
    if (uFace > 0.) { vec3 b = textureLod(uNew, vec2(mid, q.y), 6.).rgb; c = mix(c, b*b, smoothstep(.1,.9,uFace)); }
    float facing = .35+.65*max(dot(n, L)/sqrt(d+1e-5), 0.);
    e += c*level(i)*wide*2.*uPanel.z*min(high*uPanel.w, .9)*facing/(d*1.7+bias);
  }
  return e;
}
/** How much of the lamp is at a place of its plane, 0..1, with an edge as soft as the blur. */
vec3 strips(vec2 at, float blur, float lod){
  vec2 p = vec2((at.x-.5)*uPanel.z, at.y*uPanel.w);
  vec2 uv = clamp(at, 0., 1.);
  if (uSplit < .002) {
    float d = box(p-vec2(0.,uPanel.w*.5), vec2(uPanel.z,uPanel.w)*.5, uCorner);
    return cover(uv, lod)*level(0)*smoothstep(blur, -blur, d);
  }
  vec3 sum = vec3(0.);
  for (int i = 0; i < 10; i++) {
    vec2 b = vec2(half_(i)*uPanel.z, tall(i)*uPanel.w*.5);
    float d = box(p-vec2((float(i)-4.5)*.1*uPanel.z, b.y), b, min(uCorner, b.x*.5));
    if (d > blur) continue;
    sum += cover(uv, lod)*level(i)*smoothstep(blur, -blur, d);
  }
  return sum;
}

void main(){
  vec2 at = (gl_FragCoord.xy-.5*uSize)/uSize.y;
  float px = 1./uSize.y, c = cos(uYaw), s = sin(uYaw);
  vec3 ray = normalize(vec3(at, -F));
  vec3 U = vec3(c, 0., s), N = vec3(-s, 0., c), C = vec3(uPanel.x, uPanel.y, -F);
  float wall = F+.10+abs(s)*uPanel.z*.5, ground = uPanel.y-.004;

  float tw = -wall/ray.z, tf = ray.y < 0. ? ground/ray.y : 1e5;
  bool floor_ = tf < tw && ground < 0.;
  vec3 P = ray*(floor_ ? tf : tw), col;
  if (floor_) {
    float grain = noise(P.xz*vec2(210., 26.)), wide = noise(P.xz*vec2(7., 5.));
    col = shine(P, vec3(0.,1.,0.), C, U, .030)*.050*(.75+.35*wide+.15*grain);
    // The mirror of the lamp: the further from its foot, the softer.
    vec3 ro = vec3(0., 2.*ground, 0.), rd = vec3(ray.x, -ray.y, ray.z);
    float t = dot(C-ro, N)/dot(rd, N);
    vec3 Q = ro+rd*t;
    float far = max(t-tf, 0.);
    if (t > 0.) {
      vec2 m = vec2(dot(Q-C, U)/uPanel.z+.5, (Q.y-uPanel.y)/uPanel.w);
      m.x += (grain-.5)*.05*far+(wide-.5)*.05*far;
      float blur = .004+far*.17;
      vec3 mirror = strips(m, blur, clamp(log2(blur*SIZE/max(uPanel.w,.05))-.5, 0., 6.5));
      col += mirror*(.50*exp(-far*2.6)+.05)*(.82+.25*wide);
    }
  } else {
    col = shine(P, vec3(0.,0.,1.), C, U, .050)*.092*(.88+.2*noise(P.xy*9.));
    // The line where the wall meets the floor lies in the dark.
    col *= mix(1., .55, smoothstep(.10, 0., P.y-ground)*step(ground, 0.));
  }
  col *= uPower*uRoom;
  col = 1.-exp(-col*2.4);
  col = sqrt(col);

  // The lamp itself, in the colours of the picture.
  float t = dot(C, N)/dot(ray, N);
  if (t > 0.) {
    vec3 Q = ray*t;
    vec2 m = vec2(dot(Q-C, U)/uPanel.z+.5, (Q.y-uPanel.y)/uPanel.w);
    vec2 p = vec2((m.x-.5)*uPanel.z, (m.y-.5)*uPanel.w);
    float line = px*1.2/max(c, .2);
    float in_ = 0., edge = 0., lit = 1.;
    if (uSplit < .002) {
      float d = box(p, vec2(uPanel.z,uPanel.w)*.5, uCorner);
      in_ = smoothstep(line, -line, d); edge = smoothstep(px*3., 0., abs(d+px*1.5)); lit = 1.+uBeat*.10;
    } else {
      int i = int(clamp(floor(m.x*10.), 0., 9.));
      vec2 b = vec2(half_(i)*uPanel.z, tall(i)*uPanel.w*.5);
      float d = box(p-vec2((float(i)-4.5)*.1*uPanel.z, b.y-uPanel.w*.5), b, min(uCorner, b.x*.5));
      in_ = smoothstep(line, -line, d); edge = smoothstep(px*3., 0., abs(d+px*1.5)); lit = mix(1., .62+.62*uBand[i], uSplit);
    }
    if (in_ > 0.) {
      vec2 flow = vec2(sin(m.y*6.+uTime*.55), cos(m.x*5.-uTime*.45))*.007*(1.+uBeat*2.5)*smoothstep(0.,.12,min(min(m.x,1.-m.x),min(m.y,1.-m.y)));
      vec3 face = sqrt(cover(clamp(m+flow, 0., 1.), 0.));
      face = face*lit*uPower+edge*.05*uPower;
      face = mix(face, uPaint, uFlood);
      col = mix(col, face, in_);
    }
  }
  col += (hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.012*(1.-uFlood);
  o = vec4(col, 1.);
}`;

const NUMBERS = { yaw: 'uYaw', split: 'uSplit', power: 'uPower', room: 'uRoom', face: 'uFace', flood: 'uFlood', time: 'uTime', beat: 'uBeat', corner: 'uCorner' };

/** Null when the browser has no WebGL 2. */
export function createLight(canvas, paint) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(shader)); return null; }
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const place = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(place); gl.vertexAttribPointer(place, 2, gl.FLOAT, false, 0, 0);
  const at = {}, u = (name) => (at[name] ??= gl.getUniformLocation(program, name));
  gl.uniform1i(u('uOld'), 0); gl.uniform1i(u('uNew'), 1); gl.uniform3fv(u('uPaint'), paint);

  const pictures = new Map(), sheet = document.createElement('canvas');
  sheet.width = sheet.height = 768;
  const ink = sheet.getContext('2d');
  const keep = (id, draw) => {
    ink.fillStyle = '#000'; ink.fillRect(0, 0, 768, 768); draw(ink);
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    pictures.set(id, texture);
  };
  let scale = Math.min(1.5, devicePixelRatio || 1), size = [1, 1];
  const fit = () => {
    canvas.width = Math.round(size[0] * scale); canvas.height = Math.round(size[1] * scale);
    gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(u('uSize'), canvas.width, canvas.height);
  };
  return {
    keep,
    has: (id) => pictures.has(id),
    async load(id, url) { const i = new Image(); i.src = url; await i.decode(); keep(id, (g) => g.drawImage(i, 0, 0, 768, 768)); },
    resize(w, h) { if (w === size[0] && h === size[1]) return; size = [w, h]; fit(); },
    /** A slow graphics card draws fewer dots. */
    lighter() { if (scale <= 0.6) return; scale *= 0.75; fit(); },
    draw(l) {
      for (const [k, name] of Object.entries(NUMBERS)) gl.uniform1f(u(name), l[k]);
      gl.uniform4f(u('uPanel'), l.x, l.foot, l.w, l.h);
      gl.uniform1fv(u('uBand'), l.bands); gl.uniform1fv(u('uTall'), l.tall);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pictures.get(l.old));
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, pictures.get(l.new));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
