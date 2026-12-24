/** @param {unknown} value */
export function parseHex(value) {
  if (typeof value !== 'string') return null
  const digits=value.trim().replace(/^#/,'').toUpperCase()
  if (/^[A-F0-9]{6}$/.test(digits)) return '#'+digits
  if (/^[A-F0-9]{3}$/.test(digits)) return '#'+digits.replace(/./g,c=>c+c)
  return null
}

const channels = hex => [1,3,5].map(start=>parseInt(hex.slice(start,start+2),16))
function mix(from,to,amount) {
  const end=channels(to)
  return '#'+channels(from).map((v,i)=>Math.round(v+(end[i]-v)*amount).toString(16).padStart(2,'0')).join('').toUpperCase()
}

function luminance(hex) {
  const [r,g,b]=channels(hex).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
  return .2126*r+.7152*g+.0722*b
}
export function contrast(a,b) {
  const la=luminance(a), lb=luminance(b)
  return (Math.max(la,lb)+.05)/(Math.min(la,lb)+.05)
}

const readable = bg => luminance(bg)>.179?'#000000':'#FFFFFF'
function ensureContrast(color,bg,ratio) {
  if (contrast(color,bg)>=ratio) return color
  const target=readable(bg)
  let low=0,high=1
  for(let step=0;step<9;step++){
    const mid=(low+high)/2
    if(contrast(mix(color,target,mid),bg)<ratio) low=mid
    else high=mid
  }
  return mix(color,target,high)
}

/** sRGB and OKLCH: lightness that looks even, and a hue that stays itself when it gets darker. */
const linear=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4
const gamma=v=>v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055
/** @param {string} hex @returns {[number,number,number]} */
function toLch(hex) {
  const [r,g,b]=channels(hex).map(v=>linear(v/255))
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b), m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b), s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b)
  const a=1.9779984951*l-2.428592205*m+.4505937099*s, c=.0259040371*l+.7827717662*m-.808675766*s
  return [.2104542553*l+.793617785*m-.0040720468*s,Math.hypot(a,c),Math.atan2(c,a)]
}
/** The nearest colour a screen can show: chroma gives way, lightness and hue stay. */
function fromLch(L,C,H) {
  for(;;C*=.96){
    const a=C*Math.cos(H),b=C*Math.sin(H)
    const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.291485548*b)**3
    const rgb=[4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s]
    if(C<.002||rgb.every(v=>v>=-.0005&&v<=1.0005)) return '#'+rgb.map(v=>Math.round(gamma(Math.min(1,Math.max(0,v)))*255).toString(16).padStart(2,'0')).join('').toUpperCase()
  }
}
/** The same hue, moved in lightness until it reads on a background; pure steps to black or white only when that is not enough. */
function tuned(color,bg,ratio) {
  if(contrast(color,bg)>=ratio) return color
  const [L,C,H]=toLch(color),lighter=readable(bg)==='#FFFFFF'
  if(C<.03) return ensureContrast(color,bg,ratio)
  for(let l=L;l>.1&&l<.97;l+=lighter?.01:-.01){
    const next=fromLch(l,lighter?C:Math.min(.19,C*1.35),H)
    if(contrast(next,bg)>=ratio) return next
  }
  return ensureContrast(color,bg,ratio)
}
/** The fill of an action and the text on it. A colour that carries white text stays exact, so does a neutral one. A pale one gets the depth
 *  of its own hue; yellow and lime have none, they turn olive, and keep dark text instead. */
function action(accent) {
  const [L,C,H]=toLch(accent),angle=(H*180/Math.PI+360)%360
  if(contrast('#FFFFFF',accent)>=4.5) return {solid:accent,on:'#FFFFFF'}
  if(C>=.03&&!(angle>68&&angle<132)) for(let l=Math.min(L,.72);l>.2;l-=.005){
    const solid=fromLch(l,Math.min(.19,C*1.9),H)
    if(contrast('#FFFFFF',solid)>=4.6) return {solid,on:'#FFFFFF'}
  }
  return {solid:accent,on:ensureContrast('#19191E',accent,4.6)}
}

/** The page of the dark theme: almost black, with a breath of the accent, so that two apps do not look like one. The layers over it are mixed
 *  from it and keep the hue. Warm hues turn brown in the dark and get less; a gray accent, or 'ink', gives a plain gray.
 *  @param {string} accent */
export function darkPage(accent) {
  const [,C,H]=toLch(parseHex(accent) ?? '#F5F5F7'),angle=(H*180/Math.PI+360)%360
  return fromLch(.155,C*(angle>20&&angle<115?.045:.07),H)
}

/** @typedef {'soft'|'strict'} Style */
/** @type {Style[]} */
export const styles=['soft','strict']

/** The page and the accent stay exact. What is made of the accent, the fill of actions, small marks and labels, gets its own contrast.
 * @param {string} panel @param {string} accent @param {Style} [style] */
export function themeTokens(panel,accent,style='soft') {
  const end=readable(panel)
  const dark=end==='#FFFFFF'
  const ink=ensureContrast(dark?'#F5F5F7':'#19191E',panel,7)
  const {solid,on}=action(accent)
  const idle=mix(panel,end,dark ? .27 : .16)
  // Mid-tone backgrounds have very little room for a raised surface.
  const layer=amount=>{
    const color=mix(panel,end,amount)
    if(contrast(ink,color)>=4.6) return color
    return mix(panel,dark?'#000000':'#FFFFFF',amount)
  }
  const wash=layer(dark ? .1 : .06)
  const surface=dark?layer(.21):'#FFFFFF'
  const mark=tuned(accent,panel,3.55)
  const label=tuned(accent,panel,5.1)
  const mutedBase=contrast(ink,wash)<contrast(ink,panel)?wash:panel
  const faint=ensureContrast(mix(panel,end,.62),mutedBase,4.6)
  const neutral=ensureContrast(idle,panel,3.8)
  const active=contrast(panel,accent)<1.55?mark:accent
  // Popovers sit one step above the page. AMOLED keeps them close to black.
  const pop=dark?layer(.11):'#FFFFFF'
  // The Dock is a quiet, slightly translucent rail in the host's own tone.
  // The accent appears only as a soft tint behind the current item.
  const dockPanel=dark?layer(.08):mix(panel,end,.025)
  const dockEdge=mix(panel,end,dark ? .16 : .1)
  const dockInk=ensureContrast(mix(panel,end,dark ? .7 : .62),dockPanel,4.6)
  const dockHover=mix(dockPanel,end,dark ? .09 : .06)
  const dockActive=mix(dockPanel,accent,dark ? .26 : .32)
  // The peak of Magic Card is a 14% tint. Lower its opacity on tight palettes.
  let glow=.8
  while (glow>0) {
    const lit=mix(panel,active,.14*glow)
    if ([ink,label,faint].every(c=>contrast(c,lit)>=4.55) &&
        [neutral,mark].every(c=>contrast(c,lit)>=3.05)) break
    glow=Math.max(0,Number((glow-.1).toFixed(1)))
  }
  const tokens={
    panel,ink,accent,solid,on,mark,label,idle,wash,surface,faint,neutral,active,
    pop,
    'dock-panel':dockPanel, 'dock-edge':dockEdge, 'dock-ink':dockInk,
    'dock-hover':dockHover, 'dock-active':dockActive,
    'ice-glow-opacity':String(glow),
    focus:mark,
    edge:mix(panel,end,dark ? .4 : .27),
    line:mix(panel,end,dark ? .18 : .12),
    'knob-ink':'#FFFFFF',
    // Materials (surface.css): the lit rim of glass and the shade under it.
    rim:dark?'#FFFFFF29':'#FFFFFFE6',
    hair:dark?'#FFFFFF17':'#0000000F',
    shade:dark?'#000000A6':'#0000002E',
    tone:dark?'dark':'light'
  }
  const all={...tokens,...style==='strict'?strictTokens(tokens,dark):{},...sheetTokens(tokens,dark)}
  // A menu in the dark is lighter than the page, and the accent is a text there too.
  all.label=tuned(all.label,all.pop,4.55)
  return all
}

/** States and the two layers of an app. On a page the stylesheet makes them (button.css, data.css, parts.css), so that a page can set its own;
 *  here they are for whoever takes the colors without the stylesheet. tests/ice-more.html compares the two. */
function sheetTokens({panel,ink},dark) {
  return {
    'ice-ok':dark?'#5BD08D':'#1C8148',
    'ice-warn':dark?'#F0B44C':'#9A6200',
    'ice-danger-ink':dark?'#FF8B8D':'#C62A2F',
    'ice-pane-bg':dark?mix(panel,ink,.055):panel,
    'ice-side-bg':dark?panel:mix(panel,ink,.035)
  }
}
const written=new Set(Object.keys(sheetTokens({panel:'#FFFFFF',ink:'#000000'},false)))

/** Strict: depth comes from many close steps of one cool neutral, never from the accent or a heavy shadow. */
function strictTokens({panel,ink,accent},dark) {
  const tint=dark?'#E9EBF5':'#12131A'
  const step=amount=>{
    const color=mix(panel,tint,amount)
    return contrast(ink,color)>=4.6?color:mix(panel,dark?'#000000':'#FFFFFF',amount)
  }
  const wash=step(dark ? .065 : .045)
  const pop=dark?step(.12):step(0)
  const tightest=[panel,wash,pop].reduce((a,b)=>contrast(ink,a)<contrast(ink,b)?a:b)
  return {
    wash,pop,
    raise:dark?step(.1):step(0),
    surface:dark?step(.16):'#FFFFFF',
    faint:ensureContrast(mix(panel,tint,dark ? .54 : .56),tightest,4.6),
    neutral:ensureContrast(mix(panel,tint,dark ? .36 : .34),panel,3.05),
    idle:mix(panel,tint,dark ? .24 : .2),
    line:mix(panel,tint,dark ? .145 : .1),
    edge:mix(panel,tint,dark ? .21 : .18),
    'dock-panel':pop,'dock-edge':mix(panel,tint,dark ? .15 : .1),
    'dock-ink':ensureContrast(mix(panel,tint,.6),pop,4.6),
    'dock-hover':step(dark ? .16 : .06),'dock-active':step(dark ? .2 : .08),
    'ice-glow-opacity':'0',
    focus:tuned(accent,panel,3.55),
    rim:dark?'#FFFFFF14':'#FFFFFFE6',
    hair:dark?'#FFFFFF1A':'#00000014',
    shade:dark?'#000000B3':'#00000026'
  }
}

/** @param {HTMLElement} node @param {ReturnType<typeof themeTokens>} tokens */
export function applyTokens(node,tokens) {
  for (const [key,value] of Object.entries(tokens)) if(!written.has(key)) node.style.setProperty('--'+key,value)
  node.style.colorScheme=tokens.tone
  node.dataset.tone=tokens.tone
}
