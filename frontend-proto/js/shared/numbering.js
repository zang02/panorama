/* shared/numbering.js — реальная нумерация помещений (контракт 1.10): порт contract/tools/numbering.py один к одному.
   Обычный скрипт без import/export: регистрирует globalThis.ZHK3D.numbering (в Node — ещё и module.exports).
   numberUnits(buildings, units) → {unit id: {no, npNo, label}}; apply(complex) проставляет no/npNo/label в объекты ЖК.
   Нашёл расхождение с эталоном — править numbering.py, не этот файл. */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
const NP_ORDER=['commercial','storage','parking'];
const NAMES={commercial:'Коммерческое помещение',storage:'Кладовая',parking:'Машино-место'};
/** Естественная сортировка кодов: A2 < A10 (токены — числа и строки, как re.split(r'(\d+)') в Python). */
function natural(code){return String(code||'').split(/(\d+)/).map(t=>/^\d+$/.test(t)?parseInt(t,10):t);}
function cmpTok(a,b){
  for(let i=0;i<Math.min(a.length,b.length);i++){
    const x=a[i],y=b[i];
    if(typeof x===typeof y){if(x<y)return -1;if(x>y)return 1;}
    else return typeof x==='number'?-1:1; // в Python сравнение int и str — ошибка; на практике не встречается
  }
  return a.length-b.length;
}
/** Сравнение кортежей-ключей. */
function cmpKey(a,b){
  for(let i=0;i<a.length;i++){
    const x=a[i],y=b[i];
    let c;
    if(Array.isArray(x))c=cmpTok(x,y);else if(typeof x==='string')c=x<y?-1:x>y?1:0;else c=x-y;
    if(c)return c;
  }
  return 0;
}
function sortBy(list,key){return list.map(u=>[key(u),u]).sort((p,q)=>cmpKey(p[0],q[0])).map(p=>p[1]);}
function label(category,no,npNo){return category==='apartment'?`кв. ${no}`:`${NAMES[category]} № ${no} (${npNo})`;}
function numberUnits(buildings,units){
  const border=new Map(sortBy(buildings,b=>[natural(b.code||'')]).map((b,i)=>[b.id,i]));
  const phase=new Map(buildings.map(b=>[b.id,b.phase||'']));
  const groups=new Map();
  units.forEach(u=>{const k=phase.has(u.buildingId)?phase.get(u.buildingId):'';if(!groups.has(k))groups.set(k,[]);groups.get(k).push(u);});
  const out={};
  groups.forEach(us=>{
    sortBy(us.filter(u=>u.category==='apartment'),u=>[border.get(u.buildingId),u.section||0,u.floor,u.idx,u.number])
      .forEach((u,i)=>{out[u.id]={no:i+1,npNo:null,label:label('apartment',i+1,null)};});
    let np=0;
    NP_ORDER.forEach(cat=>{
      sortBy(us.filter(u=>u.category===cat),u=>[border.get(u.buildingId),Math.abs(u.floor),u.section||0,u.idx,u.number])
        .forEach((u,i)=>{np++;out[u.id]={no:i+1,npNo:np,label:label(cat,i+1,np)};});
    });
  });
  return out;
}
/** Проставить Unit.no/npNo/label всем помещениям ЖК {buildings, units} (на месте); возвращает ЖК. */
function apply(c){
  if(!c||!c.units)return c;
  const m=numberUnits(c.buildings||[],c.units);
  c.units.forEach(u=>{const r=m[u.id];if(r){u.no=r.no;u.npNo=r.npNo;u.label=r.label;}else{u.label=u.label||u.number;}});
  return c;
}
/** Подпись для людей: label или, если его нет, внутренний код. */
const labelOf=u=>(u&&(u.label||u.number))||'';
/** Короткий номер на плане: «125» у квартиры, «№ 15» у нежилого. */
const shortOf=u=>!u?'':u.category==='apartment'?String(u.no==null?(u.number||'').replace(/^[^-]*-/,''):u.no):(u.no!=null?'№ '+u.no:(u.number||'').replace(/^[^-]*-/,''));
/** Поиск «125», «кв 125», «паркинг 15», «кладовая 7», «коммерция 3»: [{category|null, no}] или null, если запрос не номер. */
function parseQuery(q){
  const m=/^\s*(?:(кв(?:артира)?|(?:парк|маш|клад|ком|нежил)[а-яё-]*(?:\s+[а-яё]+)?)\.?\s*)?(?:№\s*)?(\d+)\s*$/i.exec(String(q||''));
  if(!m)return null;
  const w=(m[1]||'').toLowerCase();
  const category=!w?null:w.startsWith('кв')?'apartment':(w.startsWith('парк')||w.startsWith('маш'))?'parking':w.startsWith('клад')?'storage':'commercial';
  return {category,no:+m[2]};
}
/** Подходит ли помещение запросу: «125» и «кв 125» — квартира № 125, «паркинг 15» — машино-место № 15, «кладовая 7», «коммерция 3». */
function matches(u,q){
  const p=typeof q==='string'?parseQuery(q):q;if(!p)return false;
  return u.category===(p.category||'apartment')&&u.no===p.no;
}
const api={natural,label,numberUnits,apply,labelOf,shortOf,parseQuery,matches,NP_ORDER,NAMES};
Z.numbering=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
