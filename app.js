'use strict';
const examples={
  home:['Матовое стекло','«Матовое стекло» — оформление по умолчанию.'],
  'liquid-home':['Liquid Glass','Прозрачные панели с преломлением и светом по краям.'],
  'flat-home':['Просто','Плоский интерфейс без стеклянных эффектов.']
};
const controls=[...document.querySelectorAll('[data-style]')], shot=document.getElementById('style-image'), caption=document.getElementById('style-caption');
controls.forEach(button=>button.addEventListener('click',()=>{
  const id=button.dataset.style, [style,label]=examples[id];
  shot.src='./assets/'+id+'.webp';shot.alt='Реальный интерфейс плеера в стиле «'+style+'»';caption.textContent=label;
  controls.forEach(other=>other.setAttribute('aria-pressed',String(other===button)));
}));
const bass=document.getElementById('low'), high=document.getElementById('high');
const lines=[...document.querySelectorAll('.ribbon path:not(.baseline)')];
// Adapted from desktop/src/components/music/soundwave/wave-stage.tsx (MIT).
// The app drives these four envelopes from the audio engine; the page uses test inputs.
function redraw(){
  const low=Number(bass.value)/100, treble=Number(high.value)/100;
  const phase=low*.78+treble*.51;
  for(let l=0;l<lines.length;l++){
    const k=l/(lines.length-1), drive=(1-k)*low+k*treble;
    const spread=145*.4*drive*(1-k*.3), points=[];
    for(let x=0;x<=760;x+=4){
      const u=x/760, env=.3*Math.sin(Math.PI*u)+.7*Math.abs(Math.sin(2*Math.PI*u))**1.2;
      const shape=.6*Math.sin(u*(7+l*2)+phase*(1+l*.35))+.4*Math.sin(u*(13-l)-phase*.8);
      points.push(x+' '+(72.5+env*spread*shape).toFixed(2));
    }
    lines[l].setAttribute('d','M'+points.join('L'));
  }
}
[bass,high].forEach(input=>input.addEventListener('input',redraw));redraw();

const dialog=document.getElementById('screenshot-dialog');
const large=document.getElementById('dialog-image'), close=document.getElementById('dialog-close');
const zoom=document.getElementById('dialog-zoom'), scroll=document.getElementById('dialog-scroll');
let opener=null;
function setZoom(isZoom){
  dialog.classList.toggle('zoom',isZoom);zoom.setAttribute('aria-pressed',String(isZoom));
  zoom.textContent=isZoom?'По размеру экрана':'Приблизить';
  if(!isZoom){scroll.scrollLeft=0;scroll.scrollTop=0;}
}
document.querySelectorAll('[data-enlarge]').forEach(button=>button.addEventListener('click',()=>{
  const source=document.getElementById(button.dataset.enlarge);
  if(!dialog.showModal){location.href=source.currentSrc||source.src;return;}
  opener=button;large.src=source.currentSrc||source.src;large.alt=source.alt;
  setZoom(false);dialog.showModal();document.body.classList.add('dialog-open');close.focus();
}));
zoom.addEventListener('click',()=>setZoom(zoom.getAttribute('aria-pressed')!=='true'));
close.addEventListener('click',()=>dialog.close());
dialog.addEventListener('close',()=>{document.body.classList.remove('dialog-open');opener?.focus({preventScroll:true});});
const artifacts=[...document.querySelectorAll('[data-expires]')];
function renderArtifacts(){
  let count=0;
  artifacts.forEach(a=>{a.hidden=Date.now()>=Date.parse(a.dataset.expires);if(!a.hidden)count++;});
  document.getElementById('mac-note').hidden=count===0;
  document.getElementById('mac-expired').hidden=count!==0;
}
renderArtifacts();document.addEventListener('visibilitychange',()=>{if(!document.hidden)renderArtifacts();});
