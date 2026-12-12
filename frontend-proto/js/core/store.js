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
    c.units.forEach(u=>{if(!u.mortgage)u.mortgage=eligiblePrograms(u);if(!u.category)u.category='apartment';});});
  st.active=st.complexes.find(c=>c.id===st.activeId)||st.complexes[0]||null;st.activeId=st.active?st.active.id:null;
  return st;
}
function load(){
  let st=null;
  try{const raw=localStorage.getItem(STORE);if(raw){const p=JSON.parse(raw);if(p&&Array.isArray(p.complexes)&&p.complexes.length)st=p;}}catch(e){}
  return normalize(st||demoProject());
}
function save(st){
  if(APP.mode==='api'){try{localStorage.setItem(ACTIVE_KEY,st.activeId||'');}catch(e){}return;}
  try{localStorage.setItem(STORE,JSON.stringify({v:st.v,activeId:st.activeId,complexes:st.complexes}))}catch(e){}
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
  try{const r=await fetch('data/demo-project.json',{cache:'no-store'});if(!r.ok)return;const p=await r.json();
    if(p&&Array.isArray(p.complexes)&&p.complexes.length){p.v=p.v||3;p.activeId=p.complexes[0].id;localStorage.setItem(STORE,JSON.stringify(p));}}catch(e){}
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
  return {id:c.id,name:c.name,geometryHash:c.geometryHash,updatedAt:c.updatedAt,loaded:true,
    buildings:c.buildings.map(b=>normBuilding(Object.assign({},b,{ptype:b.ptype||'above',rot:b.rot||0}))),
    env:c.env,units};
}
function summaryOf(s){return {id:s.id,name:s.name,loaded:false,buildings:[],units:[],env:[],
  buildingCount:s.buildingCount,unitCount:s.unitCount,freeCount:s.freeCount};}

/** Загрузка всего состояния. В API-режиме полностью загружается только активный ЖК, остальные — краткие сводки. */
async function loadAsync(preferId){
  if(APP.mode!=='api'){await seedDemo();return load();}
  const [list]=await Promise.all([APP.API.get('/complexes'),loadPrograms()]);
  let want=preferId;
  if(!want){try{want=localStorage.getItem(ACTIVE_KEY);}catch(e){}}
  const st={v:3,activeId:null,active:null,complexes:list.map(summaryOf)};
  const target=st.complexes.find(c=>c.id===want)||st.complexes[0];
  if(target){const full=await fetchComplex(target.id);st.complexes[st.complexes.indexOf(target)]=full;st.active=full;st.activeId=full.id;}
  return st;
}
/** Загрузить ЖК, если он ещё в виде сводки, и сделать активным. */
async function activate(st,id){
  let i=st.complexes.findIndex(c=>c.id===id);if(i<0)return null;
  if(APP.mode==='api'){st.complexes[i]=await fetchComplex(id);}
  st.active=st.complexes[i];st.activeId=id;save(st);return st.active;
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
    old.name=fresh.name;old.updatedAt=fresh.updatedAt;
  }
  return {geometry};
}
/** Обновить список ЖК (названия, счётчики), не трогая загруженный активный. */
async function reloadList(st){
  if(APP.mode!=='api')return;
  const list=await APP.API.get('/complexes');
  st.complexes=list.map(s=>st.complexes.find(c=>c.id===s.id&&c.loaded)||summaryOf(s));
  st.complexes.forEach(c=>{const s=list.find(x=>x.id===c.id);c.name=s.name;c.buildingCount=s.buildingCount;c.unitCount=s.unitCount;c.freeCount=s.freeCount;});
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
  const list=fin&&(fin.finishes||fin.items||fin);
  if(Array.isArray(list)){APP.finishList=list;APP.finishes={};list.forEach(f=>{APP.finishes[f.id]=f;});}
  if(mr&&mr.programs&&APP.applyPrograms)APP.applyPrograms(mr.programs);
}

/* ---------- сигнал между вкладками ---------- */
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('zhk'):null;
/** Админка сообщает витрине, что данные изменились. */
function notify(what){if(channel)channel.postMessage({t:what||'changed',at:Date.now()});}
function onChange(fn){if(channel)channel.addEventListener('message',e=>fn(e.data));}

Object.assign(APP,{loadRefs,STORE,loadLayouts,load,save,detectMode,loadAsync,activate,fetchComplex,reloadActive,reloadList,notify,onChange});
})();
