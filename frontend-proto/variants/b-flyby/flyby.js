/* flyby.js — просмотрщик облёта: кадры (canvas) + SVG-полигоны квартир. Данные квартир — живые.
   API-режим: данные из /api/v1, кадры — манифест последней готовой задачи рендера (GET /complexes/{id}/render-jobs, kind=frames, state=done → manifestUrl).
   Демо-режим (localStorage): кадры и полигоны — из polygons/<complexId>.json (tools/render_frames.py). Без tailwind и без three.js. */
(function(){
'use strict';
const {STATUS,CATS,MORTGAGE,planSVG,locatorSVG,geoHash,API}=APP;
const isApi=()=>APP.mode==='api';
const $=id=>document.getElementById(id);
const T0=performance.now();
let st=null,active=null,job=null,man=null,imgs={},fi=0,ei=0,drag=null,playT=null,selId=null;
const F={cat:'all',status:'all',rooms:'all',mort:'all'};
const cv=$('cv'),ctx=cv.getContext('2d'),ov=$('ov');
const fmtP=p=>p.toFixed(1).replace('.0','')+' млн ₽';

/* ---------- выбор ЖК, манифест ---------- */
function fillSelect(){
  $('cx').innerHTML=st.complexes.map(c=>`<option value="${c.id}">${c.name.replace(/[&<>"]/g,ch=>'&#'+ch.charCodeAt(0)+';')}</option>`).join('');if(active)$('cx').value=active.id;
}
async function getJSON(u){const r=await fetch(u+(u.includes('?')?'&':'?')+'t='+Date.now());if(!r.ok)throw new Error(r.status);return r.json();}
async function open(){
  stopPlay();man=null;job=null;imgs={};$('banner').hidden=true;$('empty').hidden=true;ctx.clearRect(0,0,1280,720);ov.innerHTML='';
  fillSelect();fillMort();
  if(!active){showEmpty();return;}
  if(isApi()){
    try{job=await latestFramesJob(active.id);if(job)man=await getJSON(job.manifestUrl);}catch(e){job=null;man=null;}
  }else{
    try{man=await getJSON('polygons/'+active.id+'.json');}catch(e){man=null;}
  }
  if(!man&&!isApi()&&!sessionStorage.getItem('zhkB_auto')){ // свежий браузер: данные демо-ЖК случайны — подхватываем демо-проект, по которому рендерили
    try{const idx=await getJSON('polygons/index.json');if(idx.some(x=>x.name===active.name)){const p=await getJSON('data/project.json');
      sessionStorage.setItem('zhkB_auto','1');localStorage.setItem(APP.STORE,JSON.stringify(p));st=APP.load();active=st.active;return open();}}catch(e){}}
  if(!man){showEmpty();return;}
  cv.width=man.w;cv.height=man.h;ov.setAttribute('viewBox',`0 0 ${man.w} ${man.h}`);
  fi=0;ei=0;checkStale();preload();updateAll();
}
/** Последняя готовая задача рендера кадров ЖК (список приходит новыми сверху) */
async function latestFramesJob(id){
  const jobs=await API.get(`/complexes/${id}/render-jobs`);
  return jobs.find(j=>j.kind==='frames'&&j.state==='done'&&j.manifestUrl)||null;
}
function showEmpty(){
  $('empty').hidden=false;$('stats').textContent='';
  $('emptyDemo').hidden=isApi();$('emptyApi').hidden=!isApi();
  $('emptyWhy').textContent=!active?'Нет жилых комплексов. Создайте ЖК в админ-панели.'
    :isApi()?'Для «'+active.name+'» ещё нет готового рендера облёта. Запустите рендер кадров на сервере в админ-панели — после завершения облёт появится здесь.'
    :'«'+active.name+'» (id '+active.id+') не имеет отрендеренных кадров. Кадры привязаны к id ЖК и создаются отдельно командой ниже.';
  $('hud').textContent='';$('found').textContent='';$('load').style.display='none';
}
function checkStale(){
  const b=$('banner');const msgs=[];
  if(isApi()){ // сервер хранит хэш геометрии в ЖК и в задаче рендера
    const stale=!!job.geometryHash&&job.geometryHash!==active.geometryHash;
    b.innerHTML=stale?'⚠ Рендер устарел: геометрия ЖК изменилась после рендера — здания на кадрах не совпадают с данными. Запустите рендер заново в админ-панели.':'';
    b.hidden=!stale;b.className='banner'+(stale?' err':'');
    const inFr=new Set();man.list.forEach(f=>Object.keys(f.units).forEach(k=>inFr.add(k)));
    man._stale=stale;man._missing=active.units.filter(u=>!inFr.has(u.id));return;
  }
  const h=geoHash(active);
  if(h!==man.hash)msgs.push('⚠ Геометрия ЖК изменилась после рендера (хэш '+man.hash+' → '+h+'): кадры устарели — здания на картинке не совпадают с данными. Перерендерьте кадры: <code>python3 tools/render_frames.py --project project.json</code>. Полигоны могут лежать не на тех окнах.');
  const inFrames=new Set();man.list.forEach(f=>Object.keys(f.units).forEach(k=>inFrames.add(k)));
  const missing=active.units.filter(u=>!inFrames.has(u.id));
  if(h===man.hash&&missing.length)msgs.push('В данных есть объекты без полигонов ('+missing.length+') — они скрыты на фасаде (подземный паркинг, обратная сторона) и доступны из списка слева.');
  const unknown=[...inFrames].filter(id=>!active.units.some(u=>u.id===id)).length;
  if(unknown)msgs.push('На кадрах есть полигоны удалённых квартир: '+unknown+'.');
  b.innerHTML=msgs.join('<br>');b.hidden=!msgs.length;b.className='banner'+(h!==man.hash?' err':'');
  man._stale=h!==man.hash;man._missing=missing;
}

/* ---------- загрузка кадров ---------- */
function frameAt(e,i){return man.list[e*man.frames+i];}
function preload(){
  const n=man.list.length;let done=0;$('load').style.display='';$('loadt').textContent='Загрузка кадров 0/'+n;
  const order=[];for(let k=0;k<man.frames;k++)order.push(k);
  const seq=[];for(let e=0;e<man.elevs.length;e++)for(const k of order)seq.push([e,k]);
  seq.sort((a,b)=>(a[0]-b[0])||0); // сначала текущая высота
  const token=man;
  seq.forEach(([e,i])=>{
    const f=frameAt(e,i);const im=new Image();im.onload=()=>{
      if(token!==man)return;imgs[e+'_'+i]=im;done++;$('bar').style.width=(done/n*100)+'%';$('loadt').textContent='Загрузка кадров '+done+'/'+n;
      if(e===ei&&i===fi&&!window.__tFirst){window.__tFirst=Math.round(performance.now()-T0);}
      if(e===ei&&i===fi)draw();
      if(done===n){window.__tAll=Math.round(performance.now()-T0);setTimeout(()=>{$('load').style.display='none'},400);}
    };im.src=f.img;
  });
}

/* ---------- отрисовка ---------- */
function match(u){
  if(F.cat!=='all'&&u.category!==F.cat)return false;
  if(F.status!=='all'&&u.status!==F.status)return false;
  if(F.rooms!=='all'&&!(u.category==='apartment'&&u.rooms===+F.rooms))return false;
  if(F.mort!=='all'&&!(u.mortgage||[]).includes(F.mort))return false;
  return true;
}
function draw(){
  if(!man)return;const im=imgs[ei+'_'+fi];
  if(im)ctx.drawImage(im,0,0,man.w,man.h);
  const f=frameAt(ei,fi);const byId=new Map(active.units.map(u=>[u.id,u]));
  let html='',vis=0;
  Object.entries(f.units).forEach(([id,poly])=>{
    const u=byId.get(id);if(!u)return;const m=match(u);if(m)vis++;
    html+=`<polygon data-id="${id}" class="${u.status}${m?'':' dim'}${id===selId?' sel':''}" points="${poly.map(p=>p.join(',')).join(' ')}"/>`;
  });
  ov.innerHTML=html;
  $('hud').textContent=`Кадр ${fi+1}/${man.frames} · азимут ${Math.round(f.az)}° · высота ${ei+1}/${man.elevs.length} · полигонов ${Object.keys(f.units).length}`;
  $('found').textContent=`Подходит на этом ракурсе: ${vis}`;
}
function updateAll(){
  const total=active.units.length,free=active.units.filter(u=>u.status==='free').length;
  $('stats').textContent=`Всего ${total} · свободно ${free} · кадров ${man.list.length} · ${man.stats&&man.stats.bytes?(man.stats.bytes/1e6).toFixed(1)+' МБ':(man.stats&&man.stats.engine)||''}`;
  hiddenList();draw();
}
function hiddenList(){
  const list=(man._missing||[]).filter(match);
  $('hcount').textContent=(man._missing||[]).length;
  $('hlist').innerHTML=list.slice(0,40).map(u=>`<button data-h="${u.id}">${u.number} · ${CATS[u.category]} · ${STATUS[u.status].t}</button>`).join('');
}
function setFrame(i,e){
  const n=man.frames;fi=((i%n)+n)%n;if(e!=null)ei=Math.max(0,Math.min(man.elevs.length-1,e));draw();
}

/* ---------- карточки ---------- */
function programs(u){return (u.mortgage||[]).map(id=>{const m=MORTGAGE.find(x=>x.id===id);return m?`<span>${m.short}</span>`:''}).join('')||'<span>нет программ</span>';}
function specRows(u){return `<div class="row"><span class="mut">Тип</span><span>${CATS[u.category]}${u.rooms?' · '+u.rooms+' комн.':''}</span></div>
<div class="row"><span class="mut">Этаж</span><span>${u.floor}</span></div>
<div class="row"><span class="mut">Площадь</span><span>${u.area} м²</span></div>
<div class="row"><span class="mut">Цена</span><span><b>${fmtP(u.price)}</b></span></div>`;}
const badge=u=>`<span class="badge" style="background:${STATUS[u.status].css}33;color:${STATUS[u.status].css}">${STATUS[u.status].t}</span>`;
const unit=id=>active.units.find(u=>u.id===id);
function showTip(id,x,y){
  const u=unit(id);if(!u){return;}const t=$('tip');
  t.innerHTML=`<div class="t1">${u.number}${badge(u)}</div>${planSVG(u)}${specRows(u)}`;t.hidden=false;
  const w=230,hh=t.offsetHeight;let lx=x+16,ly=y+16;if(lx+w>innerWidth)lx=x-w-16;if(ly+hh>innerHeight)ly=innerHeight-hh-8;t.style.left=lx+'px';t.style.top=Math.max(8,ly)+'px';
}
function hideTip(){$('tip').hidden=true;}
function select(id,keepFrame){
  selId=id;const u=unit(id);if(!u)return;
  const f=frameAt(ei,fi);const visibleHere=!!f.units[id];
  $('card').innerHTML=`<div class="t1" style="font-size:17px">${u.number}${badge(u)}</div>${planSVG(u)}<h4>Где в корпусе</h4>${locatorSVG(active,u)}
    <h4>Характеристики</h4>${specRows(u)}<div class="row"><span class="mut">Вид</span><span>${u.view||'—'}</span></div>
    <h4>Ипотека</h4><div class="chips">${programs(u)}</div>
    ${visibleHere?'':'<p class="mut">Не видна с этого ракурса.</p>'}
    <button class="big" id="goto">Показать на облёте</button>
    <button class="big pri" id="book" ${u.status!=='free'?'disabled':''}>${u.status==='free'?'Забронировать':'Недоступна'}</button>`;
  $('goto').onclick=()=>gotoUnit(id);
  $('book').onclick=()=>toast('Заявка на '+u.number+' (демо)');
  draw();
}
function gotoUnit(id){
  let best=null;man.list.forEach(f=>{const v=f.v[id];if(v!=null&&(!best||v>best.v+0.001||(Math.abs(v-best.v)<=0.001&&Math.abs(f.i-fi)<Math.abs(best.f.i-fi))))best={f,v};});
  if(!best){toast('Эта квартира не видна ни с одного ракурса');return;}
  setFrame(best.f.i,best.f.e);
}
function toast(t){const e=$('toast');e.textContent=t;e.classList.add('on');setTimeout(()=>e.classList.remove('on'),1800);}

/* ---------- ввод ---------- */
const wrap=$('wrap');
function startPlay(){if(playT)return;$('play').textContent='❚❚ Стоп';playT=setInterval(()=>setFrame(fi+1),110);}
function stopPlay(){if(playT){clearInterval(playT);playT=null;}$('play').textContent='▶ Облёт';}
wrap.addEventListener('pointerdown',e=>{if(!man)return;stopPlay();drag={x:e.clientX,y:e.clientY,i:fi,e:ei,moved:false,t:e.target};});
addEventListener('pointermove',e=>{
  if(drag){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.abs(dx)+Math.abs(dy)>5){drag.moved=true;wrap.classList.add('drag');hideTip();}
    if(drag.moved){const step=Math.max(8,wrap.clientWidth/man.frames/1.6);setFrame(drag.i-Math.round(dx/step),man.elevs.length>1?drag.e+(dy>40?-1:dy<-40?1:0):null);return;}}
  const el=e.target.closest&&e.target.closest('#ov polygon[data-id]');
  if(el&&!drag){showTip(el.dataset.id,e.clientX,e.clientY);}else hideTip();
});
addEventListener('pointerup',e=>{
  if(!drag)return;const d=drag;drag=null;wrap.classList.remove('drag');
  if(!d.moved){const el=e.target.closest&&e.target.closest('#ov polygon[data-id]');if(el)select(el.dataset.id);}
});
wrap.addEventListener('pointerleave',hideTip);
wrap.addEventListener('wheel',e=>{if(!man)return;e.preventDefault();stopPlay();setFrame(fi+(e.deltaY>0?1:-1));},{passive:false});
addEventListener('keydown',e=>{if(!man)return;if(e.key==='ArrowLeft')setFrame(fi-1);if(e.key==='ArrowRight')setFrame(fi+1);});
$('prev').onclick=()=>{stopPlay();setFrame(fi-1)};$('next').onclick=()=>{stopPlay();setFrame(fi+1)};
$('play').onclick=()=>playT?stopPlay():startPlay();
$('up').onclick=()=>man&&setFrame(fi,ei-1);$('down').onclick=()=>man&&setFrame(fi,ei+1);
document.querySelectorAll('.seg').forEach(s=>s.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  s.querySelectorAll('button').forEach(x=>x.classList.remove('on'));b.classList.add('on');F[s.dataset.f]=b.dataset.v;if(man){hiddenList();draw();}}));
function fillMort(){$('f-mort').innerHTML='<option value="all">Любая</option>'+MORTGAGE.map(m=>`<option value="${m.id}">${m.name}</option>`).join('');$('f-mort').value=F.mort;}
$('f-mort').onchange=e=>{F.mort=e.target.value;if(man){hiddenList();draw();}};
$('hlist').addEventListener('click',e=>{const b=e.target.closest('button[data-h]');if(b)select(b.dataset.h);});
$('cx').onchange=async e=>{active=await APP.activate(st,e.target.value);open();};
$('loadDemo').onclick=async()=>{try{const p=await getJSON('data/project.json');localStorage.setItem(APP.STORE,JSON.stringify(p));st=APP.load();active=st.active;open();}catch(e){toast('Нет data/project.json');}};
$('copyProj').onclick=()=>{const t=$('projTxt');t.value=JSON.stringify({v:st.v,activeId:st.activeId,complexes:st.complexes});t.hidden=false;t.select();try{document.execCommand('copy');toast('Скопировано — сохраните как project.json');}catch(e){}};
/* данные изменились в админке: статусы и цены обновляются вживую, геометрия → предупреждение «рендер устарел» */
function onDataChanged(){if(man){checkStale();updateAll();if(selId&&unit(selId))select(selId);}}
async function refreshApi(){
  if(!isApi()||!active)return;
  try{await APP.reloadActive(st);active=st.active;if(!active)return open();
    const j=await latestFramesJob(active.id);
    if((j&&j.id)!==(job&&job.id)){return open();}   // появился новый рендер
    onDataChanged();}catch(e){/* нет связи — остаёмся на показанных данных */}
}
APP.onChange(refreshApi);addEventListener('focus',refreshApi);setInterval(()=>{if(!document.hidden)refreshApi();},30000);
addEventListener('storage',e=>{if(e.key!==APP.STORE||isApi())return;const id=active.id;st=APP.load();active=st.complexes.find(c=>c.id===id)||st.active;onDataChanged();});

async function init(){
  await APP.detectMode();
  $('mode').textContent=isApi()?'Данные: API':'Демо-режим';$('mode').dataset.mode=APP.mode;
  try{st=await APP.loadAsync();active=st.active;}catch(e){st={complexes:[]};active=null;}
  await open();window.__ready=true;
}
init();
window.__fly={get state(){return{fi,ei,sel:selId,stale:man&&man._stale,job:job&&job.id}},setFrame,select};
})();
