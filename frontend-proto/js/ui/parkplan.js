/* ui/parkplan.js — «План паркинга»: SVG уровня подземного паркинга (места с номерами и статусами, проезды, колонны, рампа,
   лестницы, лифты, значок МГН) в окне с вкладками уровней, масштабом и перетаскиванием; мини-схема для карточки места. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {STATUS}=APP;
const r2=v=>Math.round(v*100)/100;
const bb=pl=>{const xs=pl.map(p=>p[0]),zs=pl.map(p=>p[1]);return{x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs)};};
const TYPE={standard:'Стандартное',wide:'Широкое (семейное)',accessible:'Для МГН'};
const fmtM=v=>(Math.round(v*10)/10).toLocaleString('ru-RU');

/** Значок МГН (пиктограмма кресла) в начале координат, размер ~1,2 м. */
function accIcon(cx,cy,s){
  return `<g transform="translate(${r2(cx)} ${r2(cy)}) scale(${s})"><circle r="0.62" fill="#1d6fd1"/><g stroke="#fff" stroke-width="0.09" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="-0.04" cy="-0.36" r="0.07" fill="#fff"/><path d="M-0.04,-0.26 V0.05 H0.2 L0.3,0.3 M-0.04,-0.12 H0.16"/><path d="M-0.04,0.12 A0.2,0.2 0 1 0 0.2,0.28"/></g></g>`;
}
/** Границы плана с рампой и полями: [x0,z0,x1,z1]. */
function extent(g,level){
  let x0=-g.width/2,x1=g.width/2,z0=-g.depth/2,z1=g.depth/2;
  if(g.ramp&&level===1){x0=Math.min(x0,g.ramp.x0,g.ramp.x1);x1=Math.max(x1,g.ramp.x0,g.ramp.x1);}
  return[x0-2,z0-2,x1+2,z1+2];
}
/** SVG-строка плана уровня. opts: {mini, sel (id места), cls}. */
function planSvg(active,b,level,opts){
  opts=opts||{};const g=b.geometry,mini=!!opts.mini,W=g.width,D=g.depth,E=extent(g,level),units=active.units.filter(u=>u.buildingId===b.id&&u.floor===level&&u.plan);
  let s=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r2(E[0])} ${r2(E[1])} ${r2(E[2]-E[0])} ${r2(E[3]-E[1])}" class="${opts.cls||'w-full'}" data-pp-level="${level}" font-family="Manrope,Arial,sans-serif">`;
  s+=`<defs><pattern id="pp-hatch${mini?'m':''}" width="0.9" height="0.9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="0.9" height="0.9" fill="#3a2e10"/><rect width="0.45" height="0.9" fill="#d9a41c"/></pattern></defs>`;
  s+=`<rect x="${-W/2}" y="${-D/2}" width="${W}" height="${D}" fill="#141c2e" stroke="#cbd5e1" stroke-width="0.5"/>`;
  g.aisles.forEach(a=>{const w=a.x1-a.x0,h=a.z1-a.z0;s+=`<rect x="${a.x0}" y="${a.z0}" width="${r2(w)}" height="${r2(h)}" fill="#26324b"/>`;
    s+=w>h?`<line x1="${a.x0+1}" y1="${r2((a.z0+a.z1)/2)}" x2="${a.x1-1}" y2="${r2((a.z0+a.z1)/2)}" stroke="#8aa0c4" stroke-width="0.12" stroke-dasharray="1.4 1.6"/>`
      :`<line y1="${a.z0+1}" x1="${r2((a.x0+a.x1)/2)}" y2="${a.z1-1}" x2="${r2((a.x0+a.x1)/2)}" stroke="#8aa0c4" stroke-width="0.12" stroke-dasharray="1.4 1.6"/>`;});
  // внутренняя рампа
  (g.innerRamps||[]).filter(r=>r.from===level||r.to===level).forEach(r=>{
    s+=`<rect x="${r.x0}" y="${r.z0}" width="${r2(r.x1-r.x0)}" height="${r2(r.z1-r.z0)}" fill="url(#pp-hatch${mini?'m':''})" opacity="0.55" stroke="#d9a41c" stroke-width="0.2"/>`;
    if(!mini)s+=`<text x="${r2((r.x0+r.x1)/2)}" y="${r2((r.z0+r.z1)/2)}" text-anchor="middle" font-size="1.7" font-weight="800" fill="#fff" paint-order="stroke" stroke="#000" stroke-width="0.3">${r.from===level?'↓ вниз':'↑ вверх'}</text>`;});
  // внешняя рампа (только уровень −1)
  if(g.ramp&&level===1){const r=g.ramp,x0=Math.min(r.x0,r.x1),x1=Math.max(r.x0,r.x1);
    s+=`<rect x="${x0}" y="${r.z0}" width="${r2(x1-x0)}" height="${r2(r.z1-r.z0)}" fill="url(#pp-hatch${mini?'m':''})" opacity="0.5" stroke="#d9a41c" stroke-width="0.2"/>`;
    if(!mini){const tx=r2((x0+x1)/2),tz=r2((r.z0+r.z1)/2);s+=`<text x="${tx}" y="${r2(tz-1)}" text-anchor="middle" font-size="2" font-weight="800" fill="#fff" paint-order="stroke" stroke="#000" stroke-width="0.35">Въезд / выезд</text><text x="${tx}" y="${r2(tz+2)}" text-anchor="middle" font-size="1.4" fill="#fde68a" paint-order="stroke" stroke="#000" stroke-width="0.3">рампа ${Math.round(r.slope*100)} %, ${fmtM(r.length)} м</text>`;}}
  // колонны
  const cs=g.columnSize||0.6;g.columns.forEach(c=>{s+=`<rect x="${r2(c[0]-cs/2)}" y="${r2(c[1]-cs/2)}" width="${cs}" height="${cs}" fill="#94a3b8"/>`;});
  // места
  const sel=opts.sel;
  units.forEach(u=>{const r=bb(u.plan),w=r.x1-r.x0,h=r.z1-r.z0,cfg=STATUS[u.status],cx=(r.x0+r.x1)/2,cz=(r.z0+r.z1)/2,on=u.id===sel;
    s+=`<g class="pp-spot" data-id="${u.id}" style="cursor:pointer"><rect x="${r2(r.x0+0.06)}" y="${r2(r.z0+0.06)}" width="${r2(w-0.12)}" height="${r2(h-0.12)}" fill="${cfg.css}" fill-opacity="${on?0.95:0.5}" stroke="${on?'#fff':'#e2e8f0'}" stroke-width="${on?0.28:0.07}"/>`;
    if(!mini){s+=`<text transform="translate(${r2(cx+0.33)} ${r2(cz)}) rotate(-90)" text-anchor="middle" font-size="1.05" font-weight="700" fill="#f8fafc" pointer-events="none">${u.number.replace(/^[^-]*-/,'')}</text>`;
      if(u.spotType==='accessible')s+=accIcon(cx-0.5,cz+(h/2-0.9)*(cz<0?-1:1),1.1);}
    s+='</g>';
    if(mini&&on)s+=`<circle cx="${r2(cx)}" cy="${r2(cz)}" r="3.2" fill="none" stroke="#fff" stroke-width="0.7"/>`;});
  // лестницы и лифты
  g.stairs.forEach(t=>{s+=`<rect x="${t.x0}" y="${t.z0}" width="${r2(t.x1-t.x0)}" height="${r2(t.z1-t.z0)}" fill="#7c5e1a" stroke="#f1d58a" stroke-width="0.15"/>`;
    for(let z=t.z0+0.5;z<t.z1;z+=0.55)s+=`<line x1="${t.x0+0.3}" x2="${t.x1-0.3}" y1="${r2(z)}" y2="${r2(z)}" stroke="#f1d58a" stroke-width="0.07"/>`;
    if(!mini)s+=`<text x="${r2((t.x0+t.x1)/2)}" y="${r2(t.z1+1.4)}" text-anchor="middle" font-size="1" fill="#f1d58a">лестница</text>`;});
  g.lifts.forEach(l=>{const cx=(l.x0+l.x1)/2,cz=(l.z0+l.z1)/2;
    s+=`<rect x="${l.x0}" y="${l.z0}" width="${r2(l.x1-l.x0)}" height="${r2(l.z1-l.z0)}" fill="#3b82f6" fill-opacity="0.22" stroke="#60a5fa" stroke-width="0.15"/><rect x="${r2(cx-1.3)}" y="${r2(cz-1.3)}" width="2.6" height="2.6" fill="#1d4ed8" stroke="#bfdbfe" stroke-width="0.15"/>`;
    s+=`<text x="${r2(cx)}" y="${r2(cz+0.45)}" text-anchor="middle" font-size="${mini?1.6:1.15}" font-weight="800" fill="#fff" pointer-events="none">${l.label}</text>`;});
  if(!mini)s+=`<text x="${-W/2+0.5}" y="${-D/2-0.7}" font-size="1.4" fill="#94a3b8">${b.name} · уровень −${level} · отметка ${g.levels[level-1].floorY.toLocaleString('ru-RU')} м</text>`;
  return s+'</svg>';
}
/** Мини-схема для карточки места. */
function miniSvg(active,unit){
  const b=active.buildings.find(x=>x.id===unit.buildingId);if(!b||!b.geometry||b.geometry.type!=='underground')return '';
  return planSvg(active,b,unit.floor,{mini:true,sel:unit.id,cls:'w-full rounded-lg bg-black/30 border border-white/10'});
}

/* ---------- окно ---------- */
let win=null,state={level:1,b:null,vb:null,base:null};
const $=id=>document.getElementById(id);
function legend(){
  const sw=(bg,r)=>`<span style="display:inline-block;width:12px;height:12px;border-radius:${r||'3px'};background:${bg};margin-right:6px;vertical-align:-2px"></span>`;
  const it=h=>`<span style="white-space:nowrap">${h}</span>`;
  return[['free','Свободно'],['reserved','Бронь'],['sold','Продано']].map(([k,t])=>it(sw(STATUS[k].css)+t)).join('')
   +it(sw('#1d6fd1','50%')+'МГН')+it(sw('#3b82f6')+'Лифт')+it(sw('#7c5e1a')+'Лестница')+it(sw('repeating-linear-gradient(45deg,#d9a41c 0 3px,#3a2e10 3px 6px)')+'Рампа');
}
function layout(){
  if(!win)return;const card=$('card'),open=card&&!card.classList.contains('hidden');
  win.style.right=(open&&innerWidth>=900?'414px':'16px');win.style.left=innerWidth>=900?'344px':'12px';
}
function render(){
  const A=state.active,b=state.b,g=b.geometry,lv=state.level;
  win.querySelector('[data-pp-tabs]').innerHTML=g.levels.map(l=>`<button data-lv="${l.level}" class="px-3 py-1.5 rounded-xl text-xs font-semibold ${l.level===lv?'bg-indigo-600 text-white':'bg-ink-800 text-slate-300'}">Уровень −${l.level}</button>`).join('');
  const un=A.units.filter(u=>u.buildingId===b.id&&u.floor===lv),free=un.filter(u=>u.status==='free').length;
  win.querySelector('[data-pp-stat]').textContent=`${un.length} мест, свободно ${free}`;
  const host=win.querySelector('[data-pp-host]');host.innerHTML=planSvg(A,b,lv,{sel:state.sel,cls:''});
  const svg=host.firstElementChild;svg.style.touchAction='none';svg.style.width='100%';svg.style.height='100%';svg.style.display='block';
  state.base=svg.getAttribute('viewBox').split(' ').map(Number);state.vb=state.vb&&state.keepVb?state.vb:state.base.slice();state.keepVb=false;
  svg.setAttribute('viewBox',state.vb.join(' '));
  bind(svg);
}
function bind(svg){
  const setVb=()=>svg.setAttribute('viewBox',state.vb.map(r2).join(' '));
  const tip=win.querySelector('[data-pp-tip]');
  const pt=e=>{const r=svg.getBoundingClientRect(),v=state.vb,k=Math.min(r.width/v[2],r.height/v[3]),ox=(r.width-v[2]*k)/2,oy=(r.height-v[3]*k)/2;return[v[0]+(e.clientX-r.left-ox)/k,v[1]+(e.clientY-r.top-oy)/k,k];};
  svg.addEventListener('wheel',e=>{e.preventDefault();const p=pt(e),f=e.deltaY<0?0.8:1.25,v=state.vb,B=state.base;
    const w=Math.min(B[2],Math.max(B[2]/12,v[2]*f)),h=w*B[3]/B[2];state.vb=[p[0]-(p[0]-v[0])*w/v[2],p[1]-(p[1]-v[1])*h/v[3],w,h];setVb();},{passive:false});
  let drag=null,moved=0;
  svg.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,vb:state.vb.slice()};moved=0;});
  svg.addEventListener('pointermove',e=>{
    if(drag){const r=svg.getBoundingClientRect(),k=Math.min(r.width/drag.vb[2],r.height/drag.vb[3]);moved=Math.max(moved,Math.hypot(e.clientX-drag.x,e.clientY-drag.y));
      if(moved>4){state.vb=[drag.vb[0]-(e.clientX-drag.x)/k,drag.vb[1]-(e.clientY-drag.y)/k,drag.vb[2],drag.vb[3]];setVb();tip.classList.add('hidden');return;}}
    const g=e.target.closest&&e.target.closest('.pp-spot');
    if(!g){tip.classList.add('hidden');return;}
    const u=state.active.units.find(z=>z.id===g.dataset.id);if(!u)return;
    tip.innerHTML=APP.parkTipHTML?APP.parkTipHTML(u):u.number;tip.classList.remove('hidden');
    const wr=win.getBoundingClientRect();let l=e.clientX-wr.left+14,t=e.clientY-wr.top+14;if(l+240>wr.width)l-=260;if(t+170>wr.height)t-=180;tip.style.left=l+'px';tip.style.top=t+'px';});
  svg.addEventListener('pointerleave',()=>{tip.classList.add('hidden');drag=null;});
  svg.addEventListener('pointerup',e=>{const was=moved;drag=null;if(was>4)return;
    const g=e.target.closest&&e.target.closest('.pp-spot');if(g&&APP.onParkSpot)APP.onParkSpot(g.dataset.id);});
}
function zoom(f){
  const svg=win.querySelector('svg');if(!svg)return;const v=state.vb,B=state.base;
  if(f===0){state.vb=B.slice();}else{const w=Math.min(B[2],Math.max(B[2]/12,v[2]*f)),h=w*B[3]/B[2];state.vb=[v[0]+(v[2]-w)/2,v[1]+(v[3]-h)/2,w,h];}
  svg.setAttribute('viewBox',state.vb.map(r2).join(' '));
}
/** Открывает окно плана для паркинга b (по умолчанию — первый подземный с геометрией); sel — подсвеченное место. */
function open(active,b,sel){
  b=b||active.buildings.find(x=>x.kind==='parking'&&x.geometry&&x.geometry.type==='underground');if(!b)return;
  if(!win){win=document.createElement('div');win.id='park-plan';
    win.className='fixed glass rounded-2xl shadow-2xl flex flex-col overflow-hidden';win.style.cssText='top:132px;bottom:76px;z-index:25;display:flex;flex-direction:column;overflow:hidden';
    win.innerHTML=`<div style="flex:none" class="flex flex-wrap items-center gap-3 px-4 py-2.5 border-b border-white/10">
        <h3 class="font-bold text-sm flex items-center gap-2"><i class="fa-solid fa-square-parking text-sky-400"></i>План паркинга</h3>
        <div data-pp-tabs class="flex gap-1"></div><span data-pp-stat class="text-xs text-slate-400"></span>
        <div class="ml-auto flex items-center gap-1"><button data-z="0.8" class="w-8 h-8 rounded-lg bg-ink-800 hover:bg-ink-800/60" aria-label="Приблизить"><i class="fa-solid fa-plus"></i></button><button data-z="1.25" class="w-8 h-8 rounded-lg bg-ink-800 hover:bg-ink-800/60" aria-label="Отдалить"><i class="fa-solid fa-minus"></i></button><button data-z="0" class="px-2.5 h-8 rounded-lg bg-ink-800 hover:bg-ink-800/60 text-xs">Весь уровень</button>
        <button data-close class="w-8 h-8 rounded-lg bg-ink-800 hover:bg-ink-800/60 ml-1" aria-label="Закрыть"><i class="fa-solid fa-xmark"></i></button></div></div>
      <div style="position:relative;flex:1 1 0;min-height:0;overflow:hidden;background:#0b1220"><div data-pp-host style="position:absolute;inset:0;padding:8px"></div><div data-pp-tip class="hidden pointer-events-none glass rounded-xl p-3 text-xs" style="position:absolute;z-index:10;width:230px"></div></div>
      <div style="flex:none" class="px-4 py-2 border-t border-white/10 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-300">${legend()}<span class="ml-auto text-slate-500">колесо — масштаб, перетаскивание — сдвиг, клик по месту — карточка</span></div>`;
    document.body.appendChild(win);
    win.addEventListener('click',e=>{
      const lv=e.target.closest('[data-lv]');if(lv){state.level=+lv.dataset.lv;state.vb=null;render();return;}
      const z=e.target.closest('[data-z]');if(z){zoom(+z.dataset.z);return;}
      if(e.target.closest('[data-close]'))close();});
  }
  state.active=active;state.b=b;state.sel=sel||null;
  if(sel){const u=active.units.find(z=>z.id===sel);if(u)state.level=u.floor;}
  state.vb=null;win.style.display='flex';layout();render();
}
function close(){if(win)win.style.display='none';}
function isOpen(){return !!win&&win.style.display!=='none';}
/** Подсветить выбранное место на плане (без сброса масштаба). */
function select(id){if(!isOpen())return;state.sel=id;const u=state.active.units.find(z=>z.id===id);if(u&&u.floor!==state.level){state.level=u.floor;state.vb=null;}else state.keepVb=true;render();layout();}
APP.ParkPlan={planSvg,miniSvg,open,close,isOpen,select,layout,TYPE};
})();
