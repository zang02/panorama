/* variants/d-hybrid/js/tour-main.js — страница тура: пробует Photo Sphere Viewer (CDN), при неудаче — запасной просмотрщик. */
const APP=window.APP,{STATUS,CATS,MORTGAGE,planSVG,locatorSVG}=APP,TOUR=APP.TOUR;
const $=id=>document.getElementById(id);
const qs=new URLSearchParams(location.search),embed=qs.get('embed')==='1',forced=qs.get('engine');
if(embed)$('btnClose').style.display='';
const T0=performance.now();
let D,cur=null,adapter=null,yaw=0,fov=1.15;
window.TOURSTATE={engine:null,node:null,errors:[],ms:{},getYaw:()=>yaw};

/* ---------- боковая панель: корпус / квартира ---------- */
function openBuilding(bid){
  const b=D.active.buildings.find(x=>x.id===bid);if(!b)return;
  const us=D.active.units.filter(u=>u.buildingId===bid);const free=us.filter(u=>u.status==='free');
  const p=$('panel');p.style.display='block';
  p.innerHTML=`<div style="display:flex;justify-content:space-between"><div><h2>${b.name}</h2><span class="sub">${b.kind==='parking'?'Паркинг':'Жилой корпус'} · ${b.floors} эт. · свободно ${free.length} из ${us.length}</span></div><button class="x" onclick="closePanel()">✕</button></div>
   <div class="ulist">${free.slice(0,60).map(u=>`<button class="ub" onclick="openUnit('${u.id}')">${u.number}<small>${u.category==='apartment'?u.rooms+'К · ':''}${u.area} м² · ${TOUR.fmtPrice(u)}</small></button>`).join('')||'<span class="sub">Свободных нет</span>'}</div>`;
}
function openUnit(id){
  const u=D.active.units.find(z=>z.id===id);if(!u)return;const c=STATUS[u.status],rub=Math.round(u.price*1e6);
  const progs=u.category==='parking'?'':`<div class="box"><div class="sub">Проходит по ипотеке</div>${(u.mortgage||[]).map(mid=>{const m=MORTGAGE.find(x=>x.id===mid);return `<span class="chip">${m?m.short:mid}</span>`}).join('')||'<span class="sub">нет программ</span>'}</div>`;
  const p=$('panel');p.style.display='block';
  p.innerHTML=`<div style="display:flex;justify-content:space-between"><div><h2>${u.number}</h2><span class="chip" style="color:${c.css}">${c.t}</span><div class="sub" style="margin-top:3px">${CATS[u.category]} · этаж ${u.floor} · вид ${u.category==='parking'?((APP.PARKING_TYPES[u.view]||{}).name||u.view):u.view}</div></div><button class="x" onclick="closePanel()">✕</button></div>
   <div class="box"><div class="sub">Планировка</div>${planSVG(u)}</div><div class="box"><div class="sub">Где в корпусе</div>${locatorSVG(D.active,u)}</div>
   <div class="box"><div class="kv"><span>Площадь</span><b>${u.area} м²</b></div><div class="kv"><span>Цена за м²</span><b>${Math.round(rub/u.area).toLocaleString('ru-RU')} ₽</b></div><div class="kv"><span>Стоимость</span><b style="color:#34d399;font-size:15px">${rub.toLocaleString('ru-RU')} ₽</b></div></div>${progs}
   ${embed?`<button class="x" style="width:100%;margin-top:10px;background:#4f46e5" onclick="parent.postMessage({type:'zhk-select',number:'${u.number}'},'*')">Показать в 3D-сцене</button>`:''}
   <button class="x" style="width:100%;margin-top:8px" onclick="openBuilding('${u.buildingId}')">← К списку корпуса</button>`;
}
window.closePanel=()=>$('panel').style.display='none';window.openBuilding=openBuilding;window.openUnit=openUnit;
function onMarker(d){if(d.type==='link')goTo(d.id,{fromLink:true});else if(d.type==='building')openBuilding(d.id);else if(d.type==='unit')openUnit(d.id);}

/* ---------- мини-карта ---------- */
function renderMini(){
  const rects=D.active.buildings.map(b=>{const dim=APP.Scene._dims(b);const w=b.kind==='parking'?(b.perFloor*2.6+2):dim.bw,d=b.kind==='parking'?7:dim.bd;
    return `<rect x="${-w/2}" y="${-d/2}" width="${w}" height="${d}" transform="translate(${b.x} ${b.z}) rotate(${b.rot||0})" fill="${b.kind==='parking'?'#475569':'#6366f1'}" opacity=".65" rx=".6"/><text x="${b.x}" y="${b.z+1}" font-size="3" fill="#fff" text-anchor="middle">${b.code}</text>`}).join('');
  const pts=D.tour.points.map(p=>`<g onclick="goTo('${p.id}')" style="cursor:pointer"><circle cx="${p.pos[0]}" cy="${p.pos[2]}" r="${p.id===cur?2.6:1.9}" fill="${p.id===cur?'#22d3ee':'#e2e8f0'}" stroke="#05080f" stroke-width=".5"/></g>`).join('');
  const c=D.tour.points.find(p=>p.id===cur);
  const R=12,a0=yaw-fov*0.8/2*1.2,a1=yaw+fov*0.8/2*1.2;
  const cone=c?`<path id="cone" d="M${c.pos[0]} ${c.pos[2]} L${c.pos[0]+Math.sin(a0)*R} ${c.pos[2]-Math.cos(a0)*R} L${c.pos[0]+Math.sin(a1)*R} ${c.pos[2]-Math.cos(a1)*R} Z" fill="#22d3ee" opacity=".3"/>`:'';
  $('mini').innerHTML=`<svg viewBox="-40 -22 70 56"><rect x="-40" y="-22" width="70" height="56" fill="#0f172a" rx="2"/><rect x="-40" y="25" width="70" height="9" fill="#1e293b"/>${rects}${cone}${pts}</svg>`;
}
function updCone(){if(!isFinite(yaw)||!isFinite(fov))return;const c=D&&D.tour.points.find(p=>p.id===cur),el=document.getElementById('cone');if(!c||!el)return;
  const R=12,a0=yaw-fov*0.8,a1=yaw+fov*0.8;el.setAttribute('d',`M${c.pos[0]} ${c.pos[2]} L${c.pos[0]+Math.sin(a0)*R} ${c.pos[2]-Math.cos(a0)*R} L${c.pos[0]+Math.sin(a1)*R} ${c.pos[2]-Math.cos(a1)*R} Z`);}
function renderChips(){$('pts').innerHTML=D.tour.points.map(p=>`<button class="pt ${p.id===cur?'on':''}" onclick="goTo('${p.id}')">${p.name}</button>`).join('');}

/* ---------- переход ---------- */
function goTo(id,opt){
  const p=D.tour.points.find(x=>x.id===id);if(!p||id===cur&&!(opt&&opt.force))return;
  let ny=null;if(opt&&opt.fromLink&&cur){const c=D.tour.points.find(x=>x.id===cur);ny=TOUR.dirTo(c.pos,p.pos).yaw;}
  const fromChip=!(opt&&opt.fromLink);
  cur=id;TOURSTATE.node=id;renderChips();renderMini();
  adapter.show(p,TOUR.markers(p,D.tour,D.active),{yaw:ny!=null?ny:(p.view?p.view.yaw:null),pitch:ny!=null?0:(p.view?p.view.pitch:null)});
}
window.goTo=goTo;

/* ---------- адаптеры ---------- */
const loadScript=src=>new Promise((res,rej)=>{const e=document.createElement('script');e.src=src;e.onload=res;e.onerror=()=>rej(new Error('не загрузился '+src));document.head.appendChild(e);});
async function fallbackAdapter(reason){
  // Three.js r128 и запасной просмотрщик грузятся только когда нужны (чтобы не конфликтовать с three из PSV)
  if(!window.THREE)await loadScript('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js');
  if(!window.MiniPano)await loadScript('js/tour-fallback.js');
  const mp=new MiniPano($('viewer'),{onMarker,onYaw:(y,f)=>{yaw=y;fov=f;updCone();}});
  TOURSTATE.engine='fallback';$('badge').textContent='запасной просмотрщик'+(reason?` (${reason})`:'');
  return{show:(p,m,o)=>mp.setPoint(p,m,o),mp};
}
async function psvAdapter(){
  const t0=performance.now();
  const timeout=new Promise((_,rej)=>setTimeout(()=>rej(new Error('таймаут загрузки PSV 8с')),8000));
  const mods=await Promise.race([Promise.all([import('@photo-sphere-viewer/core'),import('@photo-sphere-viewer/markers-plugin'),import('@photo-sphere-viewer/virtual-tour-plugin')]),timeout]);
  const [{Viewer},{MarkersPlugin},{VirtualTourPlugin}]=mods;
  // стили должны быть загружены ДО создания Viewer (PSV это проверяет)
  await Promise.all(['core','markers-plugin','virtual-tour-plugin'].map(n=>new Promise((res,rej)=>{const l=document.createElement('link');l.rel='stylesheet';
    l.href=`https://cdn.jsdelivr.net/npm/@photo-sphere-viewer/${n}@5.15.1/index.css`;l.onload=res;l.onerror=()=>rej(new Error('css '+n));document.head.appendChild(l);})));
  TOURSTATE.ms.psvImport=Math.round(performance.now()-t0);
  const nodes=D.tour.points.map(p=>{const m=TOUR.markers(p,D.tour,D.active);return{id:p.id,panorama:p.file,name:p.name,caption:p.name,
    links:m.links.map(l=>({nodeId:l.id,position:{yaw:l.yaw,pitch:l.pitch},name:l.name})),
    markers:[...m.buildings.map(b=>({id:'b-'+b.id,position:{yaw:b.yaw,pitch:b.pitch},anchor:'bottom center',
        html:`<div class="mk-b">${b.name}<small>${b.kind==='parking'?'паркинг':'свободно '+b.free}</small></div>`,data:{type:'building',id:b.id}})),
      ...m.units.map(u=>({id:'u-'+u.id,position:{yaw:u.yaw,pitch:u.pitch},anchor:'center center',size:{width:15,height:15},
        html:`<div class="mk-u" style="background:${u.color}"></div>`,data:{type:'unit',id:u.id}}))]};});
  const sp0=D.tour.points.find(p=>p.id===D.start)||{};const viewer=new Viewer({container:$('viewer'),defaultYaw:sp0.view?sp0.view.yaw:0,defaultPitch:sp0.view?sp0.view.pitch:0,navbar:['zoom','move','caption','fullscreen'],defaultZoomLvl:30,mousewheelCtrlKey:false,
    plugins:[[MarkersPlugin,{}],[VirtualTourPlugin,{nodes,startNodeId:D.start,positionMode:'manual',renderMode:'3d',dataMode:'client',preload:false,
      transitionOptions:{effect:'fade',showLoader:false,speed:'30rpm',rotation:true}}]]});
  const vt=viewer.getPlugin(VirtualTourPlugin),mk=viewer.getPlugin(MarkersPlugin);
  mk.addEventListener('select-marker',e=>onMarker(e.marker.config.data));
  vt.addEventListener('node-changed',e=>{if(e.node.id!==cur){cur=e.node.id;TOURSTATE.node=cur;renderChips();renderMini();}});
  viewer.addEventListener('position-updated',e=>{yaw=e.position.yaw;updCone();});
  viewer.addEventListener('zoom-updated',e=>{const z=e.zoomLevel;if(isFinite(z))fov=1.7-z/100*1.2;});
  TOURSTATE.engine='psv';TOURSTATE.psv={viewer,vt,mk};$('badge').textContent='Photo Sphere Viewer 5.15';
  return{show:(p,m,o)=>vt.setCurrentNode(p.id,{rotation:false}).then(ok=>{if(ok&&o&&o.yaw!=null)viewer.rotate({yaw:o.yaw,pitch:o.pitch||0});}).catch(e=>TOURSTATE.errors.push(String(e))),viewer};
}

(async function(){
  try{D=await TOUR.load();}catch(e){$('msg').style.display='grid';$('msg').textContent='Нет data/tour.json: '+e.message;return;}
  D.start=qs.get('point')&&D.tour.points.some(p=>p.id===qs.get('point'))?qs.get('point'):D.tour.start||D.tour.points[0].id;
  cur=D.start;TOURSTATE.node=cur;renderChips();renderMini();
  if(forced==='fallback')adapter=await fallbackAdapter('принудительно');
  else{try{adapter=await psvAdapter();}catch(e){TOURSTATE.errors.push('PSV: '+(e&&e.message||e));try{adapter=await fallbackAdapter('PSV не загрузился');}catch(e2){TOURSTATE.errors.push('fallback: '+e2.message);$('msg').style.display='grid';$('msg').textContent='Не удалось загрузить просмотрщик панорам';return;}}}
  if(TOURSTATE.engine==='fallback'){const p0=D.tour.points.find(p=>p.id===cur);adapter.show(p0,TOUR.markers(p0,D.tour,D.active),{yaw:p0.view?p0.view.yaw:null,pitch:p0.view?p0.view.pitch:null});}
  TOURSTATE.ms.ready=Math.round(performance.now()-T0);
  if(qs.get('unit'))openUnit(qs.get('unit'));
})();
