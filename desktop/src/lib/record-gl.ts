/**
 * A record in the dark, drawn like a photograph of one: lamps over a tilted disc, whose grooves turn
 * every lamp into two fans of light. The fans stand still while the record turns under them.
 */

const VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const FS = `#version 300 es
precision highp float;
uniform vec2 uSize; uniform vec3 uPlace; uniform vec2 uTilt; uniform vec2 uLamp;
uniform float uTurn, uPower, uTime; uniform sampler2D uLabel;
out vec4 o;
const float LABEL = .338, WAX = .43, EDGE = .972;
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
/** A ring pattern that melts into its mean where one ring is smaller than a pixel. */
float rings(float r, float n, float px){ return mix(.5, .5+.5*sin(r*n*6.2832), smoothstep(1., .25, px*n)); }

void main(){
  vec2 at = (gl_FragCoord.xy-.5*uSize)/uSize.y;
  vec3 ray = normalize(vec3(at, -1.9));
  // The disc: its middle, its two axes and the way it looks.
  float ca = cos(uTilt.x), sa = sin(uTilt.x), cb = cos(uTilt.y), sb = sin(uTilt.y);
  vec3 U = vec3(cb, sb, 0.), V = vec3(-sb*ca, cb*ca, -sa), N = vec3(-sb*sa, cb*sa, ca);
  vec3 C = vec3(uPlace.xy, -1.9);
  float R = uPlace.z;
  float hit = dot(C, N)/dot(ray, N);
  vec3 P = ray*hit;
  vec2 q = vec2(dot(P-C, U), dot(P-C, V))/R;
  float r = length(q), px = fwidth(r);

  // The dark behind: a warm glow where the lamp is.
  float glow = exp(-3.6*length((at-vec2(uLamp.x*.3+uPlace.x*.8, uLamp.y*.2+.62))*vec2(.8,1.)));
  vec3 col = vec3(.0014,.0012,.0017)+vec3(.27,.050,.008)*glow*uPower;
  col += vec3(.050,.004,.020)*exp(-3.6*length(at-vec2(uPlace.x+.62,-.60)))*uPower;

  float inside = smoothstep(px, -px, r-1.);
  if (inside > 0. && hit > 0.) {
    vec3 Vw = -ray, T = normalize(-q.y*U+q.x*V), O = normalize(q.x*U+q.y*V);
    float angle = atan(q.y, q.x)-uTurn;
    float grooved = smoothstep(WAX-.004, WAX, r)*smoothstep(EDGE, EDGE-.004, r);
    // Five songs on a side: a smooth band parts them.
    float song = (r-WAX)/(EDGE-WAX)*5.; song += .16*sin(song*2.3);
    float gap = smoothstep(.022, .010, abs(fract(song+.5)-.5))*step(.3, song)*step(song, 4.7);
    grooved *= 1.-gap;
    // Loud places have wider grooves: the shimmer that turns with the record.
    float loud = noise(vec2(r*46., 3.))*.6+noise(vec2(r*150., 9.))*.4;
    float turn = noise(vec2(angle*3.+r*20., r*70.))*.5+noise(vec2(angle*11., r*210.))*.5;
    float fine = rings(r, 96., px)*.55+rings(r, 41., px)*.45;
    float cut = mix(1., .42+.55*fine+.5*(loud-.5)+.35*(turn-.5), grooved);

    vec3 lit = vec3(0.);
    vec3 lamps[3]; vec3 tones[3];
    lamps[0] = vec3(uLamp.x*1.5+.5, 1.75+uLamp.y*.8, .25);  tones[0] = vec3(1.,.82,.66)*3.4;
    lamps[1] = vec3(-2.3+uLamp.x*.6, .5, -.4);              tones[1] = vec3(1.,.17,.025)*2.3;
    lamps[2] = vec3(1.9, -1.5, .1);                         tones[2] = vec3(.80,.045,.18)*.50;
    float sharp = mix(1400., 300., grooved);
    for (int i = 0; i < 3; i++) {
      vec3 L = normalize(lamps[i]-P), H = normalize(L+Vw);
      float along = dot(T, H), up = max(dot(N, H), 0.);
      // Grooves throw light across themselves: two fans. A smooth band is a plain mirror.
      float fan = exp(-along*along*sharp*.5)*mix(pow(up, 60.), .22+.78*pow(up, 3.), grooved);
      float wide = exp(-along*along*24.)*.085*pow(up, 2.);
      lit += tones[i]*(fan*.72+wide)*cut*max(dot(N, L), .1);
    }
    // The room in the black lacquer.
    vec3 M = reflect(ray, N);
    float strip = smoothstep(.30,.0,abs(M.y-.62-.05*uLamp.y))*smoothstep(-.9,.5,M.x);
    vec3 disc = vec3(.0014,.0012,.0017)+vec3(.034,.012,.007)*strip*(1.-.7*grooved);
    disc += lit*uPower;

    // The edge is a rounded lip.
    float lip = smoothstep(EDGE, .985, r);
    vec3 LN = normalize(N+O*(r-.985)*46.*lip);
    vec3 K = normalize(normalize(lamps[0]-P)+Vw);
    disc = mix(disc, vec3(.002)+(tones[0]*pow(max(dot(LN,K),0.),26.)*.85+tones[1]*pow(max(dot(LN,normalize(normalize(lamps[1]-P)+Vw)),0.),18.)*.8)*uPower, lip);

    // The label: paper, pressed a little into the wax.
    float paper = smoothstep(px, -px, r-LABEL);
    if (paper > 0.) {
      float c = cos(uTurn), s = sin(uTurn);
      vec2 l = mat2(c,-s,s,c)*q/LABEL*.5+.5;
      vec3 ink = texture(uLabel, vec2(l.x, 1.-l.y)).rgb; ink *= ink;
      vec3 L = normalize(lamps[0]-P);
      float day = .16+.95*pow(max(dot(N,L),0.), .8);
      float sheen = pow(max(dot(N,normalize(L+Vw)),0.), 14.)*.10;
      vec3 page = ink*(day*1.7*mix(vec3(1.), vec3(1.,.86,.74), .6))*mix(.25,1.,uPower)+tones[0]*sheen*uPower;
      page *= 1.-.45*smoothstep(LABEL-.012, LABEL, r);
      disc = mix(disc, page, paper);
    }
    float hole = smoothstep(px, -px, r-.0245);
    disc = mix(disc, vec3(.004), hole);
    disc += tones[0]*.2*uPower*smoothstep(px*1.5, 0., abs(r-.0255))*max(dot(O, normalize(vec3(.3,-1.,.2))), 0.);
    col = mix(col, disc, inside);
  }
  // Film: light that is too strong rolls off, and a grain keeps the dark from falling into steps.
  col = col*(1.+col*.18)/(1.+col*.72);
  col = pow(max(col, 0.), vec3(1./2.2));
  col += (hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.014;
  o = vec4(col, 1.);
}`;

export interface RecordLook {
  /** Middle and radius of the disc, in heights of the picture from its middle. */
  place: [number, number, number];
  /** How far it leans back and to the side, in radians. */
  tilt: [number, number];
  /** Where the lamp stands, -1 to 1. */
  lamp: [number, number];
  /** Turned so far, in radians. */
  turn: number;
  /** The lamps: 0 is off. */
  power: number;
  time: number;
}

/** Paints records on a canvas; null without WebGL. */
export function createRecordPainter(canvas: HTMLCanvasElement, label: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: false, powerPreference: 'low-power' });
  const program = gl?.createProgram();
  if (!gl || !program) return null;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VS],
    [gl.FRAGMENT_SHADER, FS],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn('[Record] shader:', gl.getShaderInfoLog(shader));
      return null;
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  // biome-ignore lint/correctness/useHookAtTopLevel: a call of WebGL, not a React hook
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const place = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(place);
  gl.vertexAttribPointer(place, 2, gl.FLOAT, false, 0, 0);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, label);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  // The label lies at an angle: without this the far half of its words is a smear.
  const slant = gl.getExtension('EXT_texture_filter_anisotropic');
  if (slant) gl.texParameterf(gl.TEXTURE_2D, slant.TEXTURE_MAX_ANISOTROPY_EXT, 8);

  const at = (name: string) => gl.getUniformLocation(program, name);
  const [size, spot, tilt, lamp, turn, power, time] = [
    'uSize',
    'uPlace',
    'uTilt',
    'uLamp',
    'uTurn',
    'uPower',
    'uTime',
  ].map(at);
  return {
    draw(look: RecordLook) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(size, canvas.width, canvas.height);
      gl.uniform3f(spot, ...look.place);
      gl.uniform2f(tilt, ...look.tilt);
      gl.uniform2f(lamp, ...look.lamp);
      gl.uniform1f(turn, look.turn);
      gl.uniform1f(power, look.power);
      gl.uniform1f(time, look.time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /** A page may hold only a few of these contexts. */
    free: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}
