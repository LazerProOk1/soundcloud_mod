/** @param {unknown} value */
export function parseHex(value) {
  if (typeof value !== 'string') return null
  const digits=value.trim().replace(/^#/,'').toUpperCase()
  if (/^[A-F0-9]{6}$/.test(digits)) return '#'+digits
  if (/^[A-F0-9]{3}$/.test(digits)) return '#'+digits.replace(/./g,c=>c+c)
  return null
}

/** One pixel that turns any color into bytes. @type {CanvasRenderingContext2D|null|undefined} */
let brush
/**
 * Any color CSS knows as '#AABBCC': rgb(), oklch(), green, var(--brand), color-mix(). The contrast is counted from bytes, so a color outside sRGB comes to its nearest,
 * and a half-transparent one counts as full. null when it is not a color. HEX needs no page and works in Node.
 * @param {unknown} value @param {HTMLElement} [el] Where the variables of the color are read.
 */
export function toHex(value,el) {
  const hex=parseHex(value)
  if(hex||typeof value!=='string'||!value.trim()||!el) return hex
  // The browser puts the values into var() by itself. Nothing is added to the page, so nobody who watches it wakes up.
  el.style.setProperty('--ice-read',value)
  const text=el.ownerDocument.defaultView.getComputedStyle(el).getPropertyValue('--ice-read').trim()
  el.style.removeProperty('--ice-read')
  // The canvas of a page that is gone, of a closed frame, understands no colors any more.
  if(brush===undefined||(brush&&brush.canvas.ownerDocument!==el.ownerDocument)) {
    const canvas=el.ownerDocument.createElement('canvas')
    canvas.width=canvas.height=1
    brush=canvas.getContext('2d',{willReadFrequently:true})
  }
  if(!brush||!text||/^(currentcolor|inherit|initial|unset|revert|transparent)$/i.test(text)) return null
  // A canvas keeps the last color when it does not understand the next one: two different ones before it tell that apart.
  const [first,second]=['#000','#fff'].map(before=>{ brush.fillStyle=before; brush.fillStyle=text; return brush.fillStyle })
  if(first!==second) return null
  brush.clearRect(0,0,1,1)
  brush.fillRect(0,0,1,1)
  const [r,g,b,a]=brush.getImageData(0,0,1,1).data
  return a?'#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase():null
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
 *  from it and keep the hue. Warm hues turn brown in the dark, most of all over a whole window, and get only a trace; a gray accent, or 'ink', gives a plain gray.
 *  @param {string} accent */
export function darkPage(accent) {
  const [,C,H]=toLch(parseHex(accent) ?? '#F5F5F7'),angle=(H*180/Math.PI+360)%360
  return fromLch(.155,C*(angle>20&&angle<115?.016:.07),H)
}

/** The colors of a picture, from its pixels as a canvas gives them. The hue is the one that covers the most of the picture in full color: a red coat weighs more than a wide
 *  grey street. The pages keep a lightness of their own, so white or black covers do not blind and text reads on all of them; a grey picture gives grey pages and the accent 'ink'.
 *  @param {ArrayLike<number>} pixels Red, green, blue and alpha of every pixel. */
export function pictureColors(pixels) {
  const hues=Array.from({length:24},()=>({weight:0,l:0,a:0,b:0}))
  let seen=0,vivid=0
  for(let i=0;i<pixels.length;i+=4){
    if(pixels[i+3]<128) continue
    seen++
    const [L,C,H]=toLch('#'+[pixels[i],pixels[i+1],pixels[i+2]].map(v=>v.toString(16).padStart(2,'0')).join(''))
    // Almost black and almost white have a hue on paper only.
    if(C<.03||L<.16||L>.97) continue
    const slot=hues[Math.floor(((H/(2*Math.PI)+1)%1)*24)%24]
    vivid++
    slot.weight+=C;slot.l+=L*C;slot.a+=C*C*Math.cos(H);slot.b+=C*C*Math.sin(H)
  }
  if(!seen||vivid/seen<.03) return {light:fromLch(.955,0,0),dark:fromLch(.235,0,0),accent:'ink'}
  // A hue may lie on the border of two slots, so each is counted with its neighbours.
  const around=i=>[hues[(i+23)%24],hues[i],hues[(i+1)%24]],weigh=i=>around(i).reduce((sum,slot)=>sum+slot.weight,0)
  const best=hues.reduce((top,_,i)=>weigh(i)>weigh(top)?i:top,0),weight=weigh(best),sum=key=>around(best).reduce((total,slot)=>total+slot[key],0)/weight
  const a=sum('a'),b=sum('b'),C=Math.hypot(a,b),H=Math.atan2(b,a)
  // The same strength looks louder in a pale red than in a pale blue, and a dark orange or yellow is brown: they get less. A dark red gets more, or it is brown too.
  const angle=(H*180/Math.PI+360)%360,red=angle<32||angle>345,warm=angle>=32&&angle<115
  return {light:fromLch(.95,Math.min(red?.018:.026,C*.22),H),dark:fromLch(.255,Math.min(warm?.034:red?.078:.055,C*.45),H),accent:fromLch(Math.min(.74,Math.max(.52,sum('l'))),Math.min(.18,Math.max(.08,C)),H)}
}

/** @typedef {'soft'|'strict'} Style */
/** @type {Style[]} */
export const styles=['soft','strict']

/** The page and the accent stay exact. What is made of the accent, the fill of actions, small marks and labels, gets its own contrast.
 *  `pane` is the color of cards, menus and windows when it is not made of the page. Lines and washes are mixed from it, for they lie on cards; texts read on both.
 * @param {string} panel @param {string} accent @param {Style} [style] @param {string} [pane] */
export function themeTokens(panel,accent,style='soft',pane) {
  const end=readable(panel)
  const dark=end==='#FFFFFF'
  if(pane&&readable(pane)!==end) throw new RangeError('A card needs a color of the same kind as the page: both light or both dark. For a dark card on a light page use data-ice-theme.')
  const ground=pane??panel
  /** The one that leaves less room for a text. */
  const tight=contrast(end,ground)<contrast(end,panel)?ground:panel
  const ink=ensureContrast(dark?'#F5F5F7':'#19191E',tight,7)
  const {solid,on}=action(accent)
  const idle=mix(ground,end,dark ? .27 : .16)
  // Mid-tone backgrounds have very little room for a raised surface.
  const layer=amount=>{
    const color=mix(ground,end,amount)
    if(contrast(ink,color)>=4.6) return color
    return mix(ground,dark?'#000000':'#FFFFFF',amount)
  }
  const wash=layer(dark ? .1 : .06)
  const surface=dark?layer(.21):'#FFFFFF'
  const mark=tuned(accent,tight,3.55)
  const label=tuned(accent,tight,5.1)
  const mutedBase=contrast(ink,wash)<contrast(ink,tight)?wash:tight
  const faint=ensureContrast(mix(ground,end,.62),mutedBase,4.6)
  const neutral=ensureContrast(idle,tight,3.8)
  const active=contrast(ground,accent)<1.55?mark:accent
  // Popovers sit one step above the page. AMOLED keeps them close to black.
  const pop=pane??(dark?layer(.11):'#FFFFFF')
  // The Dock is a quiet, slightly translucent rail in the host's own tone.
  // The accent appears only as a soft tint behind the current item.
  const dockPanel=dark?layer(.08):mix(ground,end,.025)
  const dockEdge=mix(ground,end,dark ? .16 : .1)
  const dockInk=ensureContrast(mix(ground,end,dark ? .7 : .62),dockPanel,4.6)
  const dockHover=mix(dockPanel,end,dark ? .09 : .06)
  const dockActive=mix(dockPanel,accent,dark ? .26 : .32)
  // The peak of Magic Card is a 14% tint. Lower its opacity on tight palettes.
  let glow=.8
  while (glow>0) {
    const lit=mix(tight,active,.14*glow)
    if ([ink,label,faint].every(c=>contrast(c,lit)>=4.55) &&
        [neutral,mark].every(c=>contrast(c,lit)>=3.05)) break
    glow=Math.max(0,Number((glow-.1).toFixed(1)))
  }
  const tokens={
    panel,ink,accent,solid,on,mark,label,idle,wash,surface,faint,neutral,active,
    pop,
    // What a plain button is mixed from: it lies on a card more often than on the page.
    raise:ground,
    'dock-panel':dockPanel, 'dock-edge':dockEdge, 'dock-ink':dockInk,
    'dock-hover':dockHover, 'dock-active':dockActive,
    'ice-glow-opacity':String(glow),
    focus:mark,
    edge:mix(ground,end,dark ? .4 : .27),
    line:mix(ground,end,dark ? .18 : .12),
    'knob-ink':'#FFFFFF',
    // Materials (surface.css): the lit rim of glass and the shade under it.
    rim:dark?'#FFFFFF29':'#FFFFFFE6',
    hair:dark?'#FFFFFF17':'#0000000F',
    shade:dark?'#000000A6':'#0000002E',
    tone:dark?'dark':'light'
  }
  const all={...tokens,...style==='strict'?strictTokens(tokens,dark,ground,tight,pane):{},...sheetTokens(tokens,dark,pane)}
  // A menu in the dark is lighter than the page, and the accent is a text there too.
  all.label=tuned(all.label,all.pop,4.55)
  return all
}

/** States and the two layers of an app. On a page the stylesheet makes them (button.css, data.css, parts.css), so that a page can set its own;
 *  here they are for whoever takes the colors without the stylesheet. tests/ice-more.html compares the two. */
function sheetTokens({panel,ink},dark,pane) {
  return {
    'ice-ok':dark?'#5BD08D':'#1C8148',
    'ice-warn':dark?'#F0B44C':'#9A6200',
    'ice-danger-ink':dark?'#FF8B8D':'#C62A2F',
    'ice-pane-bg':pane??(dark?mix(panel,ink,.055):panel),
    'ice-side-bg':dark||pane?panel:mix(panel,ink,.035)
  }
}
const written=new Set(Object.keys(sheetTokens({panel:'#FFFFFF',ink:'#000000'},false)))

/** Strict: depth comes from many close steps of one cool neutral, never from the accent or a heavy shadow. */
function strictTokens({ink,accent},dark,ground,tight,pane) {
  const tint=dark?'#E9EBF5':'#12131A'
  const step=amount=>{
    const color=mix(ground,tint,amount)
    return contrast(ink,color)>=4.6?color:mix(ground,dark?'#000000':'#FFFFFF',amount)
  }
  const wash=step(dark ? .065 : .045)
  const pop=pane??(dark?step(.12):step(0))
  const tightest=[tight,wash,pop].reduce((a,b)=>contrast(ink,a)<contrast(ink,b)?a:b)
  return {
    wash,pop,
    raise:dark?step(.1):step(0),
    surface:dark?step(.16):'#FFFFFF',
    faint:ensureContrast(mix(ground,tint,dark ? .54 : .56),tightest,4.6),
    neutral:ensureContrast(mix(ground,tint,dark ? .36 : .34),tight,3.05),
    idle:mix(ground,tint,dark ? .24 : .2),
    line:mix(ground,tint,dark ? .145 : .1),
    edge:mix(ground,tint,dark ? .21 : .18),
    'dock-panel':pop,'dock-edge':mix(ground,tint,dark ? .15 : .1),
    'dock-ink':ensureContrast(mix(ground,tint,.6),pop,4.6),
    'dock-hover':step(dark ? .16 : .06),'dock-active':step(dark ? .2 : .08),
    'ice-glow-opacity':'0',
    focus:tuned(accent,tight,3.55),
    rim:dark?'#FFFFFF14':'#FFFFFFE6',
    hair:dark?'#FFFFFF1A':'#00000014',
    shade:dark?'#000000B3':'#00000026'
  }
}

/** Elements whose card got a color of its own: the next colors may come without one. @type {WeakSet<HTMLElement>} */
const paned=new WeakSet()

/** The variable a token is written to: --ink, or --ice-ink where data-ice-prefix keeps the short names for the project.
 * @param {Element} node @param {string} name */
export const tokenName=(node,name)=>`--${name.startsWith('ice-')||!node.closest('[data-ice-prefix]')?'':'ice-'}${name}`

/** @param {HTMLElement} node @param {ReturnType<typeof themeTokens>} tokens */
export function applyTokens(node,tokens) {
  const card=tokens['ice-pane-bg'],usual=card&&sheetTokens(tokens,tokens.tone==='dark'),own=Boolean(card)&&(card!==usual['ice-pane-bg']||tokens['ice-side-bg']!==usual['ice-side-bg'])
  for (const [key,value] of Object.entries(tokens)) if(!written.has(key)||(own&&/-bg$/.test(key))) node.style.setProperty(tokenName(node,key),value)
  if(!own&&paned.has(node)) for(const key of ['ice-pane-bg','ice-side-bg']) node.style.removeProperty('--'+key)
  paned[own?'add':'delete'](node)
  node.style.colorScheme=tokens.tone
  node.dataset.tone=tokens.tone
}
