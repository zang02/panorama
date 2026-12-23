/* core/store.js — хранилище данных, общее для витрины и админки.
   Два режима: «api» (страница открыта с бэкенда, данные из /api/v1) и «demo» (localStorage — открытие файлом или артефактом).
   В обоих режимах данные приводятся к структуре прототипа {v:3, activeId, complexes:[{id,name,buildings,units,env}]}. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {eligiblePrograms,demoProject,MORTGAGE}=APP;
const STORE='zhk_city_v3', ACTIVE_KEY='zhk_active_id', PAGE=500;
APP.mode='demo';

/* ---------- демо-режим: localStorage ---------- */
/** Поля корпуса контракта 1.2: без layout — сетка прототипа (sections=1, sectionFloors=null, geometry=null). */
function normBuilding(b){
  if(b.layout==null)b.layout=null;
  if(b.sections==null)b.sections=1;
  if(b.sectionFloors===undefined)b.sectionFloors=null;
  if(b.geometry===undefined)b.geometry=null;
  return b;
}
function normalize(st){
  st.complexes.forEach(c=>{if(!c.env)c.env=[];c.buildings.forEach(b=>{if(b.ptype==null)b.ptype='above';if(b.rot==null)b.rot=0;});
    c.buildings.forEach(normBuilding);
    c.units.forEach(u=>{if(!u.mortgage)u.mortgage=eligiblePrograms(u);if(!u.category)u.category='apartment';});
    fillSales(c);renumber(c);});
  st.active=st.complexes.find(c=>c.id===st.activeId)||st.complexes[0]||null;st.activeId=st.active?st.active.id:null;
  return st;
}
/** Контракт 1.10: реальная нумерация (Unit.no, npNo, label) в режиме без сервера считается в браузере (ZHK3D.numbering — порт numbering.py);
    старое сохранение браузера дополняется. Номера пересчитываются при каждом изменении состава помещений (админка → commit). */
function renumber(c){if(c&&c.units&&c.units.length&&window.ZHK3D&&window.ZHK3D.numbering)window.ZHK3D.numbering.apply(c);return c;}
/** Контракт 1.9: сохранение браузера без salesStage/handover (корпуса), quotas (объекты) и finance (ЖК) дополняется из встроенной витрины по названию ЖК и id (для объектов — ещё по номеру);
    ЖК без пары в витрине: стадия ДДУ, без срока сдачи, без квот, все программы. Ничего не затирается — берутся только отсутствующие поля. */
function fillSales(c){
  const needB=c.buildings.some(b=>b.salesStage===undefined),needU=c.units.some(u=>u.quotas===undefined),needC=c.finance===undefined;
  if(!needB&&!needU&&!needC)return;
  const sc=demoByName().get(c.name)||null;
  if(needB){const byId=new Map(),byCode=new Map();((sc&&sc.buildings)||[]).forEach(b=>{byId.set(b.id,b);byCode.set((b.phase||'')+'|'+(b.code||''),b);});
    c.buildings.forEach(b=>{if(b.salesStage!==undefined)return;const s=byId.get(b.id)||byCode.get((b.phase||'')+'|'+(b.code||''));b.salesStage=s&&s.salesStage?s.salesStage:'ddu';b.handover=s&&s.handover!==undefined?s.handover:null;});}
  if(needU){const byId=new Map(),byNum=new Map();((sc&&sc.units)||[]).forEach(u=>{byId.set(u.id,u);byNum.set(u.number,u);});
    c.units.forEach(u=>{if(u.quotas!==undefined)return;const s=byId.get(u.id)||byNum.get(u.number);u.quotas=s&&s.quotas?s.quotas.slice():[];});}
  if(needC)c.finance=sc&&sc.finance!==undefined?sc.finance:null;
}
/** ЖК встроенной витрины (js/core/demo-data.js) по названию — для дополнения сохранённого проекта и восстановления ссылок. */
function demoByName(){const d=demoProject();const m=new Map();(d.complexes||[]).forEach(c=>m.set(c.name,c));return m;}
/** Сохранённый проект + ЖК витрины, которых в нём нет по названию (ничего не удаляется); ссылки {_seed:true} — из витрины. */
function mergeDemo(st){
  const seed=demoByName();
  st.complexes=st.complexes.map(c=>c&&c._seed&&seed.has(c.name)?Object.assign(seed.get(c.name),{id:c.id}):c).filter(c=>c&&!c._seed);
  const have=new Set(st.complexes.map(c=>c.name));
  seed.forEach((c,name)=>{if(!have.has(name))st.complexes.push(c);});
  return st;
}
/** Названия ЖК, которые сохранены в браузере из прежней версии витрины: в них нет новых квартир и цен. */
function staleSeeds(st){if(APP.mode==='api')return [];const seed=demoByName();return st.complexes.filter(c=>seed.has(c.name)&&c.seedRev!==APP.SEED_REV).map(c=>c.name);}
/** Обновить такие ЖК из витрины. Статусы помещений переносятся по номеру; правки корпусов, цен и двора заменяются новыми данными. */
function refreshSeeds(st){
  const seed=demoByName(),stale=new Set(staleSeeds(st));
  st.complexes=st.complexes.map(c=>{if(!stale.has(c.name))return c;
    const f=Object.assign(seed.get(c.name),{id:c.id}),was=new Map((c.units||[]).map(u=>[u.category+u.number,u.status]));
    f.units.forEach(u=>{const s=was.get(u.category+u.number);if(s)u.status=s;});f.edited=true;return f;});
  normalize(st);st.neighbors=demoNeighbors(st,st.active);APP.Fin.invalidate();save(st);return st;
}
/** Соседи по району в демо-режиме — прямо из проекта (без квартир). */
function demoNeighbors(st,active){
  if(!active||!active.district)return [];
  return st.complexes.filter(c=>c.district===active.district&&c.id!==active.id).map(c=>({id:c.id,name:c.name,district:c.district,geo:c.geo||null,
    buildings:c.buildings.map(b=>Object.assign({},b,{ptype:b.ptype||'above',rot:b.rot||0})),env:c.env||[]}));
}
function load(){
  let st=null;
  try{const raw=localStorage.getItem(STORE);if(raw){const p=JSON.parse(raw);if(p&&Array.isArray(p.complexes)&&p.complexes.length)st=mergeDemo(p);}}catch(e){}
  st=normalize(st||demoProject());st.neighbors=demoNeighbors(st,st.active);
  initFinance(st,st.finance);return st;
}
/** Каталог способов покупки: сохранённый (правки админки) или встроенный; Unit.financing считается в браузере (в хранилище не пишется). */
function initFinance(st,cat){
  st.finance=cat||APP.Fin.embedded();APP.finCatalog=st.finance;APP.Fin.invalidate();
}
/** edited — вызов после правки активного ЖК (админка, бронь). Нетронутые ЖК витрины сохраняются ссылкой: так они обновляются вместе с проектом. */
function save(st,edited){
  if(edited&&st.active)st.active.edited=true;
  if(APP.mode==='api'){try{localStorage.setItem(ACTIVE_KEY,st.activeId||'');}catch(e){}return;}
  const put=cs=>localStorage.setItem(STORE,JSON.stringify({v:st.v,activeId:st.activeId,finance:st.finance||null,complexes:cs}));
  const fresh=c=>!c.edited&&c.seedRev===APP.SEED_REV,ref=c=>({id:c.id,name:c.name,_seed:true});
  try{put(st.complexes.map(c=>fresh(c)?ref(c):c));return;}catch(e){}
  // не помещается в хранилище браузера (~5 МБ): ЖК витрины, кроме активного, сохраняются ссылкой и при загрузке берутся из витрины
  const seed=demoByName();
  try{put(st.complexes.map(c=>fresh(c)||(c.id!==st.activeId&&seed.has(c.name))?ref(c):c));}catch(e){}
}

/* ---------- каталог секционных шаблонов ---------- */
let layoutsP=null;
/** Каталог шаблонов: API-режим — GET /layouts, демо-режим по http(s) — data/layouts.json (копия contract/layouts.json); файлом — пусто. */
function loadLayouts(){
  if(!layoutsP)layoutsP=(async()=>{
    try{
      if(APP.mode==='api')return (await APP.API.get('/layouts')).layouts||[];
      if(/^https?:$/.test(location.protocol)){const r=await fetch('data/layouts.json',{cache:'no-store'});if(r.ok)return (await r.json()).layouts||[];}
    }catch(e){}
    return [];
  })();
  return layoutsP;
}
/** Демо-режим без сохранённого проекта: стартовые данные из data/demo-project.json (секционный квартал), иначе — встроенное демо units.js. */
async function seedDemo(){
  let raw=null;try{raw=localStorage.getItem(STORE);}catch(e){}
  if(raw||!/^https?:$/.test(location.protocol))return;
  try{const r=await fetch('data/showcase.json',{cache:'no-store'});if(!r.ok)return;const p=await r.json();
    if(p&&Array.isArray(p.complexes)&&p.complexes.length){p.complexes.forEach(c=>{c.seedRev=APP.SEED_REV;});p.v=p.v||3;p.activeId=p.complexes[0].id;localStorage.setItem(STORE,JSON.stringify(p));}}catch(e){}
}

/* ---------- API-режим ---------- */
/** Режим выбирается один раз при старте страницы: API, если GET /api/v1/health отвечает. */
async function detectMode(){
  APP.mode=(/^https?:$/.test(location.protocol)&&await APP.API.health())?'api':'demo';
  return APP.mode;
}
/** Ипотечные программы сервера подменяют справочник прототипа (массив меняется на месте — ссылки на него остаются верными). */
async function loadPrograms(){
  const progs=await APP.API.get('/mortgage/programs');
  APP.applyPrograms(progs.map(p=>({id:p.id,name:p.name,short:p.short,note:p.note,all:[]})));
}
/** Перечитать каталог с сервера (API-режим): правка в админке в другой вкладке. */
async function reloadFinance(st){if(APP.mode!=='api')return;st.finance=await loadFinance();APP.finCatalog=st.finance;APP.Fin.invalidate();}
/** Каталог GET /finance (контракт 1.9); сервер без него — встроенный каталог, расчёт вычисляется в браузере. */
async function loadFinance(){
  try{return await APP.API.get('/finance');}catch(e){return APP.Fin.embedded();}
}
async function loadUnits(id){
  const items=[];
  for(let offset=0;;offset+=PAGE){
    const page=await APP.API.get(`/complexes/${id}/units`,{limit:PAGE,offset});
    items.push(...page.items);
    if(!page.items.length||items.length>=page.total)break;
  }
  return items;
}
/** Полный ЖК в структуре прототипа: корпуса и район из /complexes/{id}, все квартиры постранично. */
async function fetchComplex(id){
  const [c,units]=await Promise.all([APP.API.get('/complexes/'+id),loadUnits(id)]);
  const full={id:c.id,name:c.name,district:c.district||null,geo:c.geo||null,finance:c.finance===undefined?null:c.finance,geometryHash:c.geometryHash,updatedAt:c.updatedAt,loaded:true,
    buildings:c.buildings.map(b=>normBuilding(Object.assign({},b,{ptype:b.ptype||'above',rot:b.rot||0}))),
    env:c.env,units};
  if(units.some(u=>!u.label))renumber(full); // сервер без контракта 1.10 — считаем сами
  return full;
}
function summaryOf(s){return {id:s.id,name:s.name,district:s.district||null,loaded:false,buildings:[],units:[],env:[],
  buildingCount:s.buildingCount,unitCount:s.unitCount,freeCount:s.freeCount};}

/* ---------- район (контракт 1.7): соседние ЖК того же Complex.district — только корпуса и объекты района, без квартир ---------- */
const ctxCache=new Map();
/** Соседи активного ЖК по району: [{id,name,district,buildings,env}] (GET /complexes/{id} каждого; кэш по id и geometryHash не нужен — состав района меняется редко). */
async function loadNeighbors(st,active){
  if(APP.mode!=='api'||!active||!active.district)return [];
  const ids=st.complexes.filter(c=>c.district===active.district&&c.id!==active.id);
  const out=await Promise.all(ids.map(async c=>{
    const key=c.id+'|'+(c.buildingCount||'');
    if(!ctxCache.has(key))ctxCache.set(key,APP.API.get('/complexes/'+c.id).then(x=>({id:x.id,name:x.name,district:x.district||null,geo:x.geo||null,
      buildings:x.buildings.map(b=>Object.assign({},b,{ptype:b.ptype||'above',rot:b.rot||0})),env:x.env||[]})).catch(()=>{ctxCache.delete(key);return null;}));
    return ctxCache.get(key);}));
  return out.filter(Boolean);
}
/** Короткое название ЖК без «ЖК» и кавычек: «ЖК «Arena City Park»» → «Arena City Park». */
function shortName(n){return String(n||'').replace(/^\s*ЖК\s*/i,'').replace(/[«»"]/g,'').trim();}
/** Очереди ЖК: буквы Building.phase жилых корпусов по алфавиту (пусто — у ЖК без очередей). */
function phasesOf(c){const s=new Set();(c&&c.buildings||[]).forEach(b=>{if(b.phase&&b.kind==='residential')s.add(b.phase);});return[...s].sort();}

/** Загрузка всего состояния. В API-режиме полностью загружается только активный ЖК, остальные — краткие сводки. */
async function loadAsync(preferId){
  if(APP.mode!=='api'){await seedDemo();return load();}
  const [list,fin]=await Promise.all([APP.API.get('/complexes'),loadFinance(),loadPrograms()]);
  APP.finCatalog=fin;APP.Fin.invalidate();
  let want=preferId;
  if(!want){try{want=localStorage.getItem(ACTIVE_KEY);}catch(e){}}
  const st={v:3,activeId:null,active:null,complexes:list.map(summaryOf),neighbors:[]};
  const target=st.complexes.find(c=>c.id===want)||st.complexes[0];
  if(target){const [full,nb]=await Promise.all([fetchComplex(target.id),loadNeighbors(st,target)]);
    st.complexes[st.complexes.indexOf(target)]=full;st.active=full;st.activeId=full.id;st.neighbors=nb;}
  st.finance=fin;
  return st;
}
/** Загрузить ЖК, если он ещё в виде сводки, и сделать активным. */
async function activate(st,id){
  let i=st.complexes.findIndex(c=>c.id===id);if(i<0)return null;
  if(APP.mode==='api'){const [full,nb]=await Promise.all([fetchComplex(id),loadNeighbors(st,st.complexes[i])]);st.complexes[i]=full;st.neighbors=nb;}
  st.active=st.complexes[i];st.activeId=id;if(APP.mode!=='api')st.neighbors=demoNeighbors(st,st.active);save(st);return st.active;
}
/** Перечитать активный ЖК с сервера (после правок и при обновлении данных). Возвращает {geometry:true}, если сцену нужно пересобрать. */
async function reloadActive(st){
  if(APP.mode!=='api'||!st.active)return {geometry:false};
  const old=st.active,idx=st.complexes.indexOf(old);
  let fresh;
  try{fresh=await fetchComplex(old.id);}
  catch(e){if(e.status===404){return {geometry:true,gone:true};}throw e;}
  const sig=c=>c.geometryHash+'|'+c.units.map(u=>u.id).join(',')+'|'+JSON.stringify([c.buildings,c.env]);
  const geometry=sig(fresh)!==sig(old);
  if(geometry){st.complexes[idx]=fresh;st.active=fresh;}
  else{ // геометрия та же — обновляем поля на месте, чтобы ссылки сцены остались верными
    const byId=new Map(old.units.map(u=>[u.id,u]));
    fresh.units.forEach(u=>Object.assign(byId.get(u.id),u));
    old.name=fresh.name;old.updatedAt=fresh.updatedAt;old.finance=fresh.finance;APP.Fin.invalidate();
  }
  return {geometry};
}
/** Обновить список ЖК (названия, счётчики), не трогая загруженный активный. */
async function reloadList(st){
  if(APP.mode!=='api')return;
  const list=await APP.API.get('/complexes');
  st.complexes=list.map(s=>st.complexes.find(c=>c.id===s.id&&c.loaded)||summaryOf(s));
  st.complexes.forEach(c=>{const s=list.find(x=>x.id===c.id);c.name=s.name;c.district=s.district||null;c.buildingCount=s.buildingCount;c.unitCount=s.unitCount;c.freeCount=s.freeCount;});
  if(!st.complexes.includes(st.active)){st.active=st.complexes.find(c=>c.loaded)||null;st.activeId=st.active?st.active.id:null;}
}

/* ---------- справочники: каталог объектов района, отделки, правила ипотеки ---------- */
/** Справочник: API-режим — GET path, демо-режим — копия data/<file> (по http(s)); иначе null. */
async function loadRef(path,file){
  try{
    if(APP.mode==='api')return await APP.API.get(path);
    if(/^https?:$/.test(location.protocol)){const r=await fetch('data/'+file,{cache:'no-store'});if(r.ok)return await r.json();}
  }catch(e){}
  return null;
}
/** Каталог объектов района (APP.envCatalog), отделки (APP.finishes: {id:{title,short,includes}}), правила ипотеки. */
async function loadRefs(){
  const [env,fin,mr]=await Promise.all([loadRef('/env-catalog','env-catalog.json'),loadRef('/finishes','finishes.json'),
    APP.mode==='api'?Promise.resolve(null):loadRef('','mortgage-rules.json')]);
  if(env&&env.types)APP.envCatalog=env;
  const fd=fin||APP.DEMO_FINISHES,list=fd&&(fd.finishes||fd.items||fd); // страница файлом: названия отделок — из demo-data.js
  if(Array.isArray(list)){APP.finishList=list;APP.finishes={};list.forEach(f=>{APP.finishes[f.id]=f;});}
  if(mr&&mr.programs&&APP.applyPrograms)APP.applyPrograms(mr.programs);
}

/* ---------- сигнал между вкладками ---------- */
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('zhk'):null;
/** Админка сообщает витрине, что данные изменились. */
function notify(what){if(channel)channel.postMessage({t:what||'changed',at:Date.now()});}
function onChange(fn){if(channel)channel.addEventListener('message',e=>fn(e.data));}

Object.assign(APP,{staleSeeds,refreshSeeds,renumber,reloadFinance,loadNeighbors,shortName,phasesOf,loadRefs,STORE,loadLayouts,load,save,detectMode,loadAsync,activate,fetchComplex,reloadActive,reloadList,notify,onChange});
})();
