/** Paints the scene: the light of the cover over the whole window and the ribbon of hairlines in it. */
import { hexToRgbTriplet } from './color';
import type { CoverLight } from './cover-light';
import { BANDS } from './scene';
import { LOOK_TOOLS, LOOKS, type SceneLook } from './scene-looks';

const LINES = 88;
const STEPS = 240;

const RIBBON_VS = `#version 300 es
precision highp float;
in vec2 a;
uniform vec2 uView; uniform vec3 uPos; uniform float uPhase, uAmp, uKick, uOpen, uAlpha; uniform vec2 uClear;
uniform float uBands[${BANDS}]; uniform vec3 uMouse;
out float vLight; out float vGlow; out vec2 vAt;
float band(float t){ float at = clamp(t,0.,1.)*${BANDS - 1}.; int i = int(floor(at)); float f = at-float(i);
  f = f*f*(3.-2.*f); return mix(uBands[i], uBands[min(i+1,${BANDS - 1})], f); }
void main(){
  float u = a.x, k = a.y, s = uPos.z;
  // A sheet of silk: every line keeps its place across the sheet, the sheet itself turns.
  float turn = (1.15*sin(u*4.6+uPhase*.30)+.9*sin(u*2.1-uPhase*.19+1.))*1.45;
  float wide = s*(.27+.10*uAmp+.03*uKick)*(.5+.5*sin(u*3.14159))*uOpen;
  float x = (u-.5)*uView.x*1.3;
  float y = (sin(u*4.1+uPhase*.27+.6)*.15+sin(u*8.3-uPhase*.21)*.035)*s*uOpen;
  y += k*wide*cos(turn) + k*band(abs(u-.5)*2.)*s*.15*uAmp*uOpen;
  y += sin(u*11.+k*2.2+uPhase*.9)*s*.011*(1.+uAmp*2.)*uOpen;
  float z = k*wide*sin(turn)*1.15;
  float sheen = pow(abs(dot(vec2(-sin(turn),cos(turn)), normalize(vec2(.55,.83)))), 5.);
  float light = (.13+.5*pow(1.-abs(k),1.3))*(.35+1.15*sheen);
  light *= smoothstep(0.,.2,u)*smoothstep(1.,.8,u)*.86+.14;
  vec2 p = vec2(x+uPos.x, y+uPos.y);
  vec2 d = p-uMouse.xy; p.y -= d.y*exp(-dot(d,d)/46000.)*.3*uMouse.z;
  float near = 1200./(1200.-z);
  p = mix(uView*.5, p, near);
  gl_Position = vec4(p.x/uView.x*2.-1., 1.-p.y/uView.y*2., 0., 1.);
  vAt = p; vLight = light*uAlpha*clamp(near,.55,1.5)*smoothstep(uClear.y, uClear.y+150., p.y)*smoothstep(uClear.x-20., uClear.x+140., p.x); vGlow = clamp(sheen*.8+.2*(1.-abs(k)),0.,1.);
}`;

const RIBBON_FS = `#version 300 es
precision highp float; in float vLight; in float vGlow; in vec2 vAt; out vec4 o;
uniform vec3 uFrom[2], uTo[2], uWipe; uniform float uGain;
void main(){
  float w = smoothstep(uWipe.z+60., uWipe.z-160., distance(vAt,uWipe.xy));
  vec3 c = mix(mix(uFrom[0],uFrom[1],vGlow), mix(uTo[0],uTo[1],vGlow), w);
  o = vec4(c*vLight*uGain*(1.+5.*w*(1.-w)), 0.);
}`;

const LIGHT_VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }`;

/** The light as it stands by itself: a spot above the window that dies out into the dark. */
const SPOT = `
vec3 look(vec2 p, vec2 far, vec3 deep, vec3 light, vec3 side){
  // Distances bent a little: the light breathes instead of standing as circles.
  vec2 s = uSpot.xy/uView.y;
  p += .07*vec2(sin(p.y*2.7+uTime*.11), sin(p.x*2.1-uTime*.09));
  vec2 b = s+vec2(.42*cos(uTime*.05+.6), .20+.12*sin(uTime*.07));
  float d = length(p-s), e = length(p-b), g = length((p-vec2(far.x*.94,.06))*vec2(.8,1.));
  // A bright core that dies out fast. Spread evenly, a warm light would only be brown.
  vec3 c = deep*(.62*exp(-d*d*2.4)+.30*exp(-g*g*3.6));
  c += light*((.62+.10*uKick)*exp(-d*d*uSpot.w)+.13*exp(-d*d*2.2));
  return (c+side*(.34*exp(-e*e*6.0)+.19*exp(-g*g*4.2)))*uSpot.z;
}`;

const lightShader = (look: SceneLook | null) => `#version 300 es
precision highp float; out vec4 o;
uniform vec2 uView; uniform float uRatio, uTime, uKick, uSeed; uniform vec4 uSpot; uniform vec3 uFrom[3], uTo[3], uWipe;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
${look ? LOOK_TOOLS + LOOKS[look] : SPOT}
void main(){
  vec2 px = vec2(gl_FragCoord.x, uView.y*uRatio-gl_FragCoord.y)/uRatio;
  float w = smoothstep(uWipe.z+120., uWipe.z-320., distance(px,uWipe.xy)), ring = 4.*w*(1.-w);
  vec3 deep = mix(uFrom[0],uTo[0],w), light = mix(uFrom[1],uTo[1],w), side = mix(uFrom[2],uTo[2],w);
  // Distances in window heights.
  vec3 c = vec3(.021,.021,.026)+look(px/uView.y, vec2(uView.x/uView.y,1.), deep, light, side)+light*uSpot.z*.12*ring;
  c *= 1.-.42*smoothstep(.55,1.05,px.y/uView.y);
  c += (hash(gl_FragCoord.xy+uSeed*61.)-.5)*.014;
  o = vec4(c,1.);
}`;

const BLUR_FS = `#version 300 es
precision highp float; out vec4 o; uniform sampler2D uPicture; uniform vec2 uStep;
void main(){
  vec2 at = gl_FragCoord.xy/vec2(textureSize(uPicture,0));
  vec3 c = texture(uPicture,at).rgb; float all = 1.;
  for(int i=1;i<=8;i++){
    float k = exp(-float(i*i)/${(2 * 2.5 ** 2).toFixed(1)}); vec2 d = uStep*float(i);
    c += (texture(uPicture,at+d).rgb+texture(uPicture,at-d).rgb)*k; all += 2.*k;
  }
  o = vec4(c/all,1.);
}`;

/** Stretches the small blurred picture over the window: a smooth curve through its points, and grain. */
const STRETCH_FS = `#version 300 es
precision highp float; out vec4 o; uniform sampler2D uPicture; uniform vec2 uFull; uniform float uSeed;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  vec2 size = vec2(textureSize(uPicture,0)), at = gl_FragCoord.xy/uFull*size-.5, f = fract(at); at -= f;
  vec2 f2 = f*f, f3 = f2*f, w0 = (1.-f)*(1.-f)*(1.-f)/6., w1 = (4.-6.*f2+3.*f3)/6., w3 = f3/6., w2 = 1.-w0-w1-w3;
  vec2 g0 = w0+w1, g1 = w2+w3, h0 = (at-.5+w1/g0)/size, h1 = (at+1.5+w3/g1)/size;
  vec3 c = (texture(uPicture,h0).rgb*g0.x+texture(uPicture,vec2(h1.x,h0.y)).rgb*g1.x)*g0.y
    +(texture(uPicture,vec2(h0.x,h1.y)).rgb*g0.x+texture(uPicture,h1).rgb*g1.x)*g1.y;
  o = vec4(c+(hash(gl_FragCoord.xy+uSeed*61.)-.5)*.014,1.);
}`;

type Vec3 = [number, number, number];
const rgb = (hex: string): Vec3 => {
  const [r, g, b] = hexToRgbTriplet(hex) ?? [0, 0, 0];
  return [r / 255, g / 255, b / 255];
};

export interface Frame {
  from: CoverLight;
  to: CoverLight;
  /** The new light spreads from here: x, y, radius. */
  wipe: Vec3;
  /** Where the light falls: x, y, strength, tightness. */
  spot: [number, number, number, number];
  /** False over a wallpaper: only the ribbon is drawn then. */
  light: boolean;
  /** How far the light is blurred, in pixels of the page; the ribbon stays sharp. */
  blur: number;
  /** The ribbon: middle x, middle y, size. */
  at: Vec3;
  alpha: number;
  /** Nothing of the ribbon is drawn left of this point or above it. */
  clear: [number, number];
  open: number;
  phase: number;
  amp: number;
  kick: number;
  bands: number[];
  mouse: Vec3;
  time: number;
}

export interface ScenePainter {
  resize(width: number, height: number, ratio: number): void;
  draw(frame: Frame): void;
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const p = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn('[Scene] shader:', gl.getShaderInfoLog(shader));
      return null;
    }
    gl.attachShader(p, shader);
  }
  gl.bindAttribLocation(p, 0, 'a');
  gl.linkProgram(p);
  const places = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!places.has(name)) places.set(name, gl.getUniformLocation(p, name));
    return places.get(name) ?? null;
  };
  // Under another name: the linter takes `useProgram` for a React hook.
  return { at, activate: () => gl.useProgram(p) };
}

type LightFrame = Pick<Frame, 'from' | 'to' | 'wipe' | 'spot' | 'kick' | 'time'>;

/** The light over the whole canvas, as itself or as one of the living backgrounds. */
function lightLayer(gl: WebGL2RenderingContext, look: SceneLook | null) {
  const light = program(gl, LIGHT_VS, lightShader(look));
  if (!light) return null;
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  return (f: LightFrame, width: number, height: number, ratio: number) => {
    const { at, activate } = light;
    activate();
    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(at('uView'), width, height);
    gl.uniform1f(at('uRatio'), ratio);
    gl.uniform1f(at('uTime'), f.time);
    gl.uniform1f(at('uSeed'), f.time % 1);
    gl.uniform1f(at('uKick'), f.kick);
    gl.uniform4fv(at('uSpot'), f.spot);
    gl.uniform3fv(at('uWipe'), f.wipe);
    for (const [name, c] of [
      ['uFrom', f.from],
      ['uTo', f.to],
    ] as const)
      gl.uniform3fv(at(name), [...rgb(c.deep), ...rgb(c.light), ...rgb(c.side)]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

/**
 * Blurs what `paint` draws. The picture is painted small, so a strong blur costs less than none:
 * 2.5 of its points always make one step of the blur.
 */
function blurLayer(gl: WebGL2RenderingContext) {
  const blur = program(gl, LIGHT_VS, BLUR_FS);
  const stretch = program(gl, LIGHT_VS, STRETCH_FS);
  if (!blur || !stretch) return null;
  // Eight bits are too few for a dark gradient that is blurred: it would come out in steps.
  const fine = !!gl.getExtension('EXT_color_buffer_float');
  const sheets = [0, 1].map(() => ({ picture: gl.createTexture(), into: gl.createFramebuffer() }));
  let width = 0;
  let height = 0;
  const fit = (w: number, h: number) => {
    if (w === width && h === height) return;
    width = w;
    height = h;
    for (const { picture, into } of sheets) {
      gl.bindTexture(gl.TEXTURE_2D, picture);
      if (fine) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [name, value] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ])
        gl.texParameteri(gl.TEXTURE_2D, name, value);
      gl.bindFramebuffer(gl.FRAMEBUFFER, into);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0);
    }
  };
  return (
    radius: number,
    page: { width: number; height: number; ratio: number; seed: number },
    paint: (ratio: number) => void,
  ) => {
    const ratio = Math.min(page.ratio, 2.5 / radius);
    fit(Math.ceil(page.width * ratio), Math.ceil(page.height * ratio));
    const [first, second] = sheets;
    gl.viewport(0, 0, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, first.into);
    paint(ratio);
    // Weaker than one step of it: the points of the blur come closer together.
    const step = Math.min(1, (radius * ratio) / 2.5);
    blur.activate();
    for (const [from, into, x, y] of [
      [first.picture, second.into, step / width, 0],
      [second.picture, first.into, 0, step / height],
    ] as const) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, into);
      gl.bindTexture(gl.TEXTURE_2D, from);
      gl.uniform2f(blur.at('uStep'), x, y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.bindTexture(gl.TEXTURE_2D, first.picture);
    stretch.activate();
    gl.uniform2f(stretch.at('uFull'), gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(stretch.at('uSeed'), page.seed);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

const SMALL = { width: 640, height: 360, ratio: 0.5 };

/** Paints pictures of the living backgrounds, all with one hidden canvas of this size. */
export function createPreviewPainter(size = SMALL) {
  const canvas = document.createElement('canvas');
  canvas.width = size.width * size.ratio;
  canvas.height = size.height * size.ratio;
  const gl = canvas.getContext('webgl2', { alpha: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const layers = new Map<SceneLook | null, ReturnType<typeof lightLayer>>();
  return {
    draw(target: HTMLCanvasElement, look: SceneLook | null, light: CoverLight, time: number) {
      if (!layers.has(look)) layers.set(look, lightLayer(gl, look));
      gl.viewport(0, 0, canvas.width, canvas.height);
      layers.get(look)?.(
        {
          from: light,
          to: light,
          wipe: [0, 0, 0],
          spot: [size.width * 0.34, 0, 0.95, 5],
          kick: 0,
          time,
        },
        size.width,
        size.height,
        size.ratio,
      );
      if (target.width !== canvas.width) {
        target.width = canvas.width;
        target.height = canvas.height;
      }
      target.getContext('2d')?.drawImage(canvas, 0, 0);
    },
    /** A page may hold only a few of these contexts. */
    free: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}

export function createScenePainter(
  canvas: HTMLCanvasElement,
  look: SceneLook | null,
): ScenePainter | null {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  if (!gl) return null;

  let ribbon: ReturnType<typeof program> = null;
  let light: ReturnType<typeof lightLayer> = null;
  let soft: ReturnType<typeof blurLayer> | undefined;
  let points: WebGLBuffer | null = null;
  let order: WebGLBuffer | null = null;
  const count = LINES * (STEPS + 1);

  const setup = () => {
    ribbon = program(gl, RIBBON_VS, RIBBON_FS);
    light = lightLayer(gl, look);
    soft = undefined;
    if (!ribbon || !light) return false;
    const data = new Float32Array(LINES * STEPS * 2);
    const index = new Uint32Array(count);
    let v = 0;
    let n = 0;
    for (let line = 0; line < LINES; line++) {
      for (let step = 0; step < STEPS; step++) {
        data[v * 2] = step / (STEPS - 1);
        data[v * 2 + 1] = (line / (LINES - 1)) * 2 - 1;
        index[n++] = v++;
      }
      // Ends one line and starts the next.
      index[n++] = 0xffffffff;
    }
    points = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, points);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    order = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    return true;
  };
  if (!setup()) return null;

  let lost = false;
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = !setup();
  });

  let width = 1;
  let height = 1;
  let ratio = 1;

  return {
    resize(w, h, r) {
      width = w;
      height = h;
      ratio = r;
      canvas.width = Math.round(w * r);
      canvas.height = Math.round(h * r);
    },
    draw(f) {
      if (lost || !ribbon || !light) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (f.light) {
        const paint = light;
        if (f.blur >= 0.5 && soft === undefined) soft = blurLayer(gl);
        if (f.blur >= 0.5 && soft)
          soft(f.blur, { width, height, ratio, seed: f.time % 1 }, (small) =>
            paint(f, width, height, small),
          );
        else paint(f, width, height, ratio);
      }
      if (f.alpha < 0.004) return;
      const { at, activate } = ribbon;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      activate();
      gl.bindBuffer(gl.ARRAY_BUFFER, points);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
      gl.uniform2f(at('uView'), width, height);
      gl.uniform3fv(at('uPos'), f.at);
      gl.uniform1f(at('uPhase'), f.phase);
      gl.uniform1f(at('uAmp'), f.amp);
      gl.uniform1f(at('uKick'), f.kick);
      gl.uniform1f(at('uOpen'), f.open);
      gl.uniform1f(at('uAlpha'), f.alpha);
      gl.uniform2fv(at('uClear'), f.clear);
      gl.uniform1fv(at('uBands'), f.bands);
      gl.uniform3fv(at('uMouse'), f.mouse);
      gl.uniform3fv(at('uWipe'), f.wipe);
      gl.uniform3fv(at('uFrom'), [...rgb(f.from.light), ...rgb(f.from.glow)]);
      gl.uniform3fv(at('uTo'), [...rgb(f.to.light), ...rgb(f.to.glow)]);
      // A hairline is one device pixel: thinner on a dense screen, so it has to be brighter there.
      gl.uniform1f(at('uGain'), ratio > 1.3 ? 1.2 : 0.9);
      gl.drawElements(gl.LINE_STRIP, count, gl.UNSIGNED_INT, 0);
    },
  };
}
