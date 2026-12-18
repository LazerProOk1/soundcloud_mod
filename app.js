const presets={
orbit:{n:2,m:3,rad:.40,tilt:.62,phase:34,fig:'01',name:'Орбита',caption:'Проекция гармонического узла',notes:[0,7,10,14,12,7,5,10],spectrum:[.75,.26,.13],hue:48},
spiral:{n:3,m:2,rad:.47,tilt:.87,phase:112,fig:'02',name:'Спираль',caption:'Три оборота вокруг общей оси',notes:[0,3,7,12,15,12,7,3],spectrum:[.70,.41,.19],hue:162},
pulse:{n:2,m:5,rad:.29,tilt:.74,phase:208,fig:'03',name:'Пульс',caption:'Пять петель на двойном обороте',notes:[0,12,0,7,3,15,10,7],spectrum:[.59,.18,.38],hue:291}};
const TAU=Math.PI*2;
function instrumentPaths(p,phase,turn=0,count=60,steps=176){
  const paths=[];const a=phase*Math.PI/180, tilt=p.tilt+.15*Math.sin(a), c=Math.cos(tilt),s=Math.sin(tilt), spin=-.58+turn,cs=Math.cos(spin),ss=Math.sin(spin);
  for(let i=0;i<count;i++){
    const u=i/(count-1), f=(u-.5)*.81, pts=[];
    for(let j=0;j<=steps;j++){const v=j/steps*TAU, b=v*p.m+a*.58, t=v*p.n+f*.42;
      const r=1+(p.rad+f*.35)*Math.cos(b)+f*.27;
      const x=r*Math.cos(t),y=r*Math.sin(t),z=(p.rad+.04+f*.25)*Math.sin(b)+f*.41;
      const xx=x*cs-y*ss, yy=x*ss+y*cs,py=yy*c-z*s,pz=yy*s+z*c, dz=1+.09*pz;
      pts.push([360+(xx*.95+py*.17)*185*dz,238+(-xx*.26+py*1.04)*152*dz]);
    }
    const hue=p.hue+36*(1-u), sat=p===presets.orbit?62:68,lum=38+36*Math.sin(Math.PI*(.08+u*.88));
    paths.push({pts,color:'hsl('+hue+' '+sat+'% '+lum+'%)',width:u>.8?1.18:.85});
  } return paths;
}
(() => {
'use strict';
const $=id=>document.getElementById(id);
let p=presets.orbit, phase=p.phase;
const canvas=$('scope'),ctx=canvas.getContext('2d'),plot=$('plot');
let active=false, ctxAudio=null, master=null, tick=null, nextNote=0, step=0;
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
let last=0, frame=0, elapsed=0, visible=true;
function rails(ctx){
  ctx.strokeStyle='#a8baa038';ctx.lineWidth=1;ctx.beginPath();
  [[80,70],[640,70],[80,410],[640,410]].forEach(([x,y])=>{ctx.moveTo(x-5,y);ctx.lineTo(x+5,y);ctx.moveTo(x,y-5);ctx.lineTo(x,y+5);});ctx.stroke();
  ctx.fillStyle='#92a48a';ctx.font='11px monospace';ctx.fillText('λ',73,246);ctx.fillText('φ',634,246);
}
function draw(rot=0){
  if(!ctx)return;
  const w=plot.clientWidth,h=plot.clientHeight;if(!w||!h)return;
  const dpr=Math.min(window.devicePixelRatio||1,2),cw=Math.round(w*dpr),ch=Math.round(h*dpr);
  if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;}
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cw,ch);
  const k=Math.min(cw/720,ch/470);
  ctx.setTransform(k,0,0,k,(cw-720*k)/2,(ch-470*k)/2);
  rails(ctx);ctx.lineJoin='round';
  instrumentPaths(p,phase,rot,48,152).forEach(({pts,color,width})=>{ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();for(let j=0;j<pts.length;j++){let [x,y]=pts[j];if(j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();});
  plot.classList.add('rendered');
}
function loop(t){frame=0;if(!active||document.hidden||!visible||reduce.matches)return;if(t-last>=72){elapsed+=(last?Math.min(t-last,130):0)/1000;last=t;draw(.25*Math.sin(elapsed*.62));}frame=requestAnimationFrame(loop);}
function frames(){if(frame)cancelAnimationFrame(frame);frame=0;last=0;if(active&&!reduce.matches&&visible&&!document.hidden)frame=requestAnimationFrame(loop);else draw(0);}
const range=$('phase');function setPhase(v){phase=Number(v);range.value=phase;$('phase-value').textContent=phase+'°';draw();}
range.addEventListener('input',()=>setPhase(range.value));
let gesture=null;
plot.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0)return;gesture={id:e.pointerId,x:e.clientX,y:e.clientY,phase,scrub:false};});
plot.addEventListener('pointermove',e=>{if(!gesture||gesture.id!==e.pointerId)return;const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
 if(!gesture.scrub){if(Math.abs(dy)>7&&Math.abs(dy)>Math.abs(dx)){gesture=null;return;}if(Math.abs(dx)<5)return;gesture.scrub=true;try{plot.setPointerCapture(e.pointerId);}catch{}}
 setPhase(((Math.round(gesture.phase+dx/Math.max(1,plot.clientWidth)*360)%360)+360)%360);
});
for(const evt of ['pointerup','pointercancel','lostpointercapture'])plot.addEventListener(evt,()=>{gesture=null;});
function preset(k){p=presets[k];document.querySelectorAll('[data-preset]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.preset===k)));$('fig-number').textContent=p.fig;$('fig-name').textContent=p.name;$('fig-caption').textContent=p.caption;$('fig-ratio').textContent=p.n+' : '+p.m;step=0;setPhase(p.phase);}
document.querySelectorAll('[data-preset]').forEach(b=>b.addEventListener('click',()=>preset(b.dataset.preset)));
function note(at,n){const gain=ctxAudio.createGain(), dur=.32;const f=146.83*Math.pow(2,p.notes[n%p.notes.length]/12);gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(.12,at+.018);gain.gain.exponentialRampToValueAtTime(.0001,at+dur);gain.connect(master);
  const os=ctxAudio.createOscillator(),real=new Float32Array(5),imag=new Float32Array(5);p.spectrum.forEach((v,i)=>{const a=i*phase*Math.PI/180;real[i+1]=v*Math.sin(a);imag[i+1]=v*Math.cos(a)});os.setPeriodicWave(ctxAudio.createPeriodicWave(real,imag));os.frequency.value=f;os.connect(gain);os.start(at);os.stop(at+dur+.02);os.onended=()=>{os.disconnect();gain.disconnect();};}
function schedule(){if(!active||!ctxAudio)return;const now=ctxAudio.currentTime;if(nextNote<now)nextNote=now+.018;while(nextNote<now+.14){note(nextNote,step++);nextNote+=.25;}}
let starting=false, generation=0;const audioButton=$('sound');
function updateAudioUI(){audioButton.setAttribute('aria-pressed',String(active));audioButton.setAttribute('aria-label',active?'Выключить звук':'Включить звук');$('sound-label').textContent=active?'Остановить':'Послушать';$('sound-icon').setAttribute('href','./icons.svg#'+(active?'stop':'play'));frames();}
function silence(){generation++;active=false;starting=false;clearInterval(tick);if(master&&ctxAudio){master.gain.cancelScheduledValues(ctxAudio.currentTime);master.gain.setTargetAtTime(0,ctxAudio.currentTime,.012);}const prev=ctxAudio;ctxAudio=null;master=null;if(prev)setTimeout(()=>{if(prev.state!=='closed')prev.close().catch(()=>{});},70);updateAudioUI();}
audioButton.addEventListener('click',async()=>{
 if(active||starting){silence();return;}starting=true;const epoch=++generation;
 try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Error();ctxAudio=new Audio();await ctxAudio.resume();if(epoch!==generation)return;if(document.hidden){silence();return;}master=ctxAudio.createGain();master.gain.value=.5;master.connect(ctxAudio.destination);nextNote=ctxAudio.currentTime+.02;step=0;active=true;starting=false;$('audio-status').textContent='';updateAudioUI();schedule();tick=setInterval(schedule,55);}
 catch{if(epoch!==generation)return;silence();$('audio-status').textContent='Браузер не включил звук. Фигура и регуляторы по-прежнему работают.';}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(active||starting))silence();else frames();});window.addEventListener('pagehide',silence);
if('ResizeObserver'in window)new ResizeObserver(()=>draw()).observe(plot);else window.addEventListener('resize',()=>draw());
if('IntersectionObserver'in window)new IntersectionObserver(e=>{visible=e[0].isIntersecting;frames();}).observe(plot);reduce.addEventListener?.('change',frames);
const content={sound:['01','eq','Десять полос','Эквалайзер настраивает низкие, средние и высокие частоты. Кроссфейд сглаживает переход между треками.'],lyrics:['02','lines','Текст в такт','Плеер подсвечивает текущую строку по времени воспроизведения, если для композиции найден синхронизированный текст.'],queue:['03','queue','Следующий трек','Собирай очередь, меняй порядок и включай перемешивание. Уже закэшированные треки можно слушать офлайн.']};
document.querySelectorAll('[data-feature]').forEach(b=>b.addEventListener('click',()=>{const v=content[b.dataset.feature];document.querySelectorAll('[data-feature]').forEach(a=>a.setAttribute('aria-pressed',String(a===b)));$('plate-fig').textContent='Рис. '+v[0];$('plate-art').querySelector('use').setAttribute('href','./plates.svg#'+v[1]);$('plate-title').textContent=v[2];$('plate-desc').textContent=v[3];}));
draw();})();
