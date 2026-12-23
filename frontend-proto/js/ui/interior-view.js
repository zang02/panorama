/* ui/interior-view.js — окно «3D-вид в отделке» поверх страницы: ZHK3D.interior.viewer + переключатель отделок с ценами,
   «С мебелью», повороты на 90°. Состояние отделки общее с карточкой квартиры: выбор в окне вызывает onFinish.
   APP.InteriorView.open({unit, building, label, finish, onFinish}) / close() / current() */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let ov=null,V=null,ctx=null,prevFocus=null,lastLeft=null;
const NAME={rough:'Черновая',whitebox:'Предчистовая',turnkey:'Чистовая'};
const finName=k=>((APP.finishes||{})[k]||{}).short||NAME[k]||k;
const DESC={rough:'только несущие стены, окна и входная дверь',whitebox:'штукатурка, стяжка, радиаторы, гидроизоляция санузла',turnkey:'окрашенные стены, ламинат, плитка, двери, сантехника'};
function fmtM(v){return window.APP&&APP.fmtMln?APP.fmtMln(v):String(v)+' млн ₸';}
function webgl(){try{const c=document.createElement('canvas');return !!(c.getContext('webgl')||c.getContext('experimental-webgl'));}catch(e){return false;}}
function current(){return V?{viewer:V,unit:ctx.unit,finish:V.state.finish,furniture:V.state.furniture}:null;}
function close(){
  if(!ov)return;
  document.removeEventListener('keydown',onKey,true);
  if(V){lastLeft=V.dispose();V=null;}
  ov.remove();ov=null;window.__itr=null;ctx=null;
  if(prevFocus&&prevFocus.focus&&document.contains(prevFocus))prevFocus.focus();
}
function onKey(e){
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
  else if(e.key==='ArrowLeft'&&V){V.rotate(-1);}else if(e.key==='ArrowRight'&&V){V.rotate(1);}
}
function paint(){
  if(!ov||!V)return;
  ov.querySelectorAll('[data-itr-fin]').forEach(b=>{const on=b.dataset.itrFin===V.state.finish;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);});
  const f=ov.querySelector('.itr-furn');f.classList.toggle('on',V.state.furniture);f.style.display=V.state.finish==='rough'&&ctx.unit.category==='apartment'?'none':'';ov.querySelector('[data-itr-furn]').checked=V.state.furniture;
  const sub=ov.querySelector('.itr-sub'),u=ctx.unit;
  sub.textContent=[u.category==='apartment'?(u.rooms?u.rooms+'-комн.':'студия'):'Коммерческое помещение',String(u.area).replace('.',',')+' м²'+(u.terrace?' + '+ZHK3D.terraces.nameOf(u.terrace).toLowerCase()+' '+String(u.terrace.area).replace('.',',')+' м²':''),ctx.fins.length?finName(V.state.finish)+' · '+(DESC[V.state.finish]||''):(u.category==='commercial'?'пустой зал':'')].filter(Boolean).join(' · ');
}
function open(o){
  close();
  const u=o.unit,b=o.building||{},I=window.ZHK3D&&window.ZHK3D.interior;if(!I)return null;
  const fins=I.finishesOf(u);
  const finish=fins.includes(o.finish)?o.finish:(fins.includes('turnkey')?'turnkey':fins[fins.length-1]||'whitebox');
  ctx={unit:u,building:b,fins,onFinish:o.onFinish};prevFocus=document.activeElement;
  ov=document.createElement('div');ov.id='itr';ov.className='itr-ov';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');ov.setAttribute('aria-label','3D-вид в отделке');
  ov.innerHTML=`<div class="itr-box"><div class="itr-head"><div><b data-itr-title>${esc(o.label||u.label||u.number)}${b.name?' · '+esc(b.name):''}</b><span class="itr-sub"></span></div>
    <button type="button" class="itr-x" data-itr-close aria-label="Закрыть"><i class="fa-solid fa-xmark"></i></button></div>
    <div class="itr-view" id="itr-view"><div class="itr-rot"><button type="button" class="itr-btn" data-itr-rot="-1" aria-label="Повернуть против часовой на 90°" title="Повернуть на 90°"><i class="fa-solid fa-rotate-left"></i></button><button type="button" class="itr-btn" data-itr-rot="1" aria-label="Повернуть по часовой на 90°" title="Повернуть на 90°"><i class="fa-solid fa-rotate-right"></i></button></div><div class="itr-hint">Вращение — мышью или пальцем, масштаб — колесом или щипком</div></div>
    <div class="itr-foot"><div class="itr-fins" role="group" aria-label="Отделка">${fins.map(k=>`<button type="button" class="itr-fin" data-itr-fin="${k}"><b>${esc(finName(k))}</b><span>${fmtM(u.finishPrices[k])}</span></button>`).join('')}</div>
    <label class="itr-furn"><input type="checkbox" data-itr-furn> С мебелью</label></div></div>`;
  document.body.appendChild(ov);
  const host=ov.querySelector('#itr-view');
  if(!webgl()){host.insertAdjacentHTML('afterbegin','<div class="itr-nogl">Не удалось запустить 3D в этом браузере</div>');}
  else{
    V=I.viewer(host,{unit:u,building:b,finish,furniture:!!o.furniture});window.__itr=V;
  }
  ov.addEventListener('click',e=>{
    if(e.target===ov||e.target.closest('[data-itr-close]'))return close();
    const r=e.target.closest('[data-itr-rot]');if(r&&V)return V.rotate(+r.dataset.itrRot);
    const f=e.target.closest('[data-itr-fin]');
    if(f&&V){V.set({finish:f.dataset.itrFin});paint();if(ctx.onFinish)ctx.onFinish(u.id,f.dataset.itrFin);}
  });
  ov.querySelector('[data-itr-furn]').addEventListener('change',e=>{if(V){V.set({furniture:e.target.checked});paint();}});
  document.addEventListener('keydown',onKey,true);
  paint();
  const x=ov.querySelector('[data-itr-close]');if(x)x.focus();
  return V;
}
APP.InteriorView={open,close,current,get lastLeft(){return lastLeft;}};
})();
