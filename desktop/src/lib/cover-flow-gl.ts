/** Paints a cover as slowly flowing colour, for the page of the lyrics. */

/** The cover is reduced to this many pixels a side: only its colours and their places are left. */
const SIDE = 48;

const VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }`;

const FS = `#version 300 es
precision highp float; out vec4 o;
uniform sampler2D uFrom, uTo; uniform vec2 uView; uniform vec3 uSide; uniform float uMix, uTime, uBeat;
vec2 turn(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c*p.x-s*p.y, s*p.x+c*p.y); }
vec3 cover(vec2 p){ return mix(texture(uFrom,p).rgb, texture(uTo,p).rgb, uMix); }
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  vec2 p = (gl_FragCoord.xy/uView-.5)*vec2(uView.x/uView.y,1.);
  // Currents of three sizes push the picture about, like ink in water.
  p += .23*vec2(sin(p.y*2.3+uTime*.21), cos(p.x*1.9-uTime*.17));
  p += .12*vec2(sin(p.y*4.7-uTime*.27+1.7), cos(p.x*4.1+uTime*.23));
  p += .05*vec2(sin(p.y*9.1+uTime*.38), cos(p.x*8.3-uTime*.33+.8));
  vec3 one = cover(turn(p, uTime*.055)*(.52-.03*uBeat)+.5);
  vec3 two = cover(turn(p*vec2(-1.,1.), 2.1-uTime*.04)*.36+vec2(.42,.56));
  vec3 c = mix(one, two, .32+.24*sin(p.x*1.7+p.y*1.3+uTime*.13));
  float l = dot(c, vec3(.2126,.7152,.0722));
  // Blurred colours go grey, and white text needs a dark page: more colour, less light.
  c = max(vec3(0.), mix(vec3(l), c, 1.55));
  c *= (.62+.10*uBeat)/(.55+l);
  c *= .66;
  // Yellow in the dark is mud: it leans to red. Then a second hue, so that no cover is one flat tone.
  float warm = smoothstep(.15,.6, (min(c.r,c.g)-c.b)/max(max(c.r,c.g),.001));
  c.g *= 1.-.42*warm;
  c *= .86+.34*sin(p.x*1.5-p.y*1.9+uTime*.11);
  float far = length(p-vec2(.62*cos(uTime*.06+.5), .34*sin(uTime*.08)-.1));
  c += uSide*.30*exp(-far*far*3.4);
  c += (hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.006;
  o = vec4(c,1.);
}`;

/** The cover, small and blurred: three passes of averaging neighbours are close to a Gaussian. */
function blurred(cover: CanvasImageSource): ImageData | null {
  const canvas = document.createElement('canvas');
  canvas.width = SIDE;
  canvas.height = SIDE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cover, 0, 0, SIDE, SIDE);
  const image = ctx.getImageData(0, 0, SIDE, SIDE);
  const reach = 3;
  let from = new Float32Array(image.data);
  const edge = (n: number) => Math.min(SIDE - 1, Math.max(0, n));
  for (let pass = 0; pass < 6; pass++) {
    const to = new Float32Array(from.length);
    const across = pass % 2 === 0;
    for (let y = 0; y < SIDE; y++)
      for (let x = 0; x < SIDE; x++)
        for (let k = -reach; k <= reach; k++) {
          const at = across ? y * SIDE + edge(x + k) : edge(y + k) * SIDE + x;
          for (let c = 0; c < 4; c++)
            to[(y * SIDE + x) * 4 + c] += from[at * 4 + c] / (reach * 2 + 1);
        }
    from = to;
  }
  image.data.set(from);
  return image;
}

export interface FlowPainter {
  resize(width: number, height: number): void;
  /** Takes the next cover; `mix` in `draw` then runs from the old one to it. */
  setCover(cover: CanvasImageSource): boolean;
  /** `side`: the second hue, red, green and blue from 0 to 1. */
  draw(time: number, mix: number, beat: number, side: number[]): void;
  free(): void;
}

export function createFlowPainter(canvas: HTMLCanvasElement): FlowPainter | null {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    powerPreference: 'low-power',
  });
  if (!gl) return null;
  // Under another name: the linter takes `useProgram` for a React hook.
  const activate = gl.useProgram.bind(gl);
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VS],
    [gl.FRAGMENT_SHADER, FS],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'a');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('[CoverFlow] shader:', gl.getProgramInfoLog(program));
    return null;
  }
  activate(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const places = {
    view: at('uView'),
    mix: at('uMix'),
    time: at('uTime'),
    beat: at('uBeat'),
    side: at('uSide'),
  };
  gl.uniform1i(at('uFrom'), 0);
  gl.uniform1i(at('uTo'), 1);
  let old: WebGLTexture | null = null;
  let now: WebGLTexture | null = null;

  return {
    resize(width, height) {
      canvas.width = Math.max(1, Math.round(width));
      canvas.height = Math.max(1, Math.round(height));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(places.view, canvas.width, canvas.height);
    },
    setCover(cover) {
      const image = blurred(cover);
      if (!image) return false;
      gl.deleteTexture(old);
      old = now;
      now = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, now);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      for (const [name, value] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT],
        [gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT],
      ])
        gl.texParameteri(gl.TEXTURE_2D, name, value);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, old ?? now);
      return true;
    },
    draw(time, mix, beat, side) {
      if (!now || gl.isContextLost()) return;
      gl.uniform1f(places.time, time);
      gl.uniform1f(places.mix, mix);
      gl.uniform1f(places.beat, beat);
      gl.uniform3fv(places.side, side);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    free() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
