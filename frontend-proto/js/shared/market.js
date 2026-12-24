/* shared/market.js — линия коммерции, виды из окон, ликвидность (контракт 1.12–1.13): названия и пересчёт при смене линии без сервера.
   Unit.line, kitchen, views и liquid считает сервер; во встроенной витрине они уже записаны. Правила — contract/tools/market.py. */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
const LINE={first:'Первая линия',alley:'На аллею',inner:'Внутренняя улица',yard:'Во двор'};
const KITCHEN={studio:'Кухня-студия',separate:'Отдельная кухня'};
const VIEW={mountains:'Горы',lake:'Парк с озером',landmark:'Достопримечательность',city:'Город',park:'Парк, аллея'};
const VIEW_ON={mountains:'на горы',lake:'на парк с озером',landmark:'на достопримечательность',city:'на город',park:'на парк или аллею'};
/** Проходимость у входа — условная оценка по линии, не замер. */
const FOOT={first:['Высокая','большая улица, рядом парк или центр'],alley:['Средняя','прогулочная аллея'],inner:['Низкая','малая улица между домами'],yard:['Низкая','вход со двора']};
const r1=v=>Math.round((v+1e-9)*10)/10;
/** Новая линия корпуса: line, liquid и цена его коммерции. lay — шаблон секции. */
function setLine(b,units,line,lay){
  units.forEach(u=>{if(u.category!=='commercial'||!u.plan||!lay)return;const back=u.side==='back';
    u.line=back?'yard':line;
    if(line&&lay.commercialByLine)u.price=r1(u.area*lay.commercialByLine[back?'yard':line]);else if(lay.commercialPerM2)u.price=r1(u.area*lay.commercialPerM2*(back?0.85:1));
    u.liquid=u.line==='first';});}
const viewsText=u=>(u.views||[]).map(k=>VIEW_ON[k]).join(', ');
/** Почему вариант высоколиквидный — одной строкой для карточки. */
function why(u){
  if(!u.liquid)return '';if(u.category==='commercial')return 'первая линия: большой поток людей';
  const top=(u.views||[]).find(k=>k!=='park'),t=viewsText(u);return 'вид '+t+(top?'':', средний этаж');}
/** Гостевая парковка у входа помещения: {name, spots, distance} или null. b — корпус, env — объекты района. */
function parkingNear(u,b,env,catalog){
  if(!b||u.category!=='commercial'||!u.plan||!Z.footprint)return null;const zs=u.plan.map(p=>p[1]),xs=u.plan.map(p=>p[0]),lx=(Math.min(...xs)+Math.max(...xs))/2,lz=u.side==='back'?Math.min(...zs):Math.max(...zs);
  const a=(+b.rot||0)*Math.PI/180,X=b.x+lx*Math.cos(a)+lz*Math.sin(a),Y=b.z-lx*Math.sin(a)+lz*Math.cos(a),sd=u.side==='back'?-1:1,nx=sd*Math.sin(a),nz=sd*Math.cos(a);let best=null;
  (env||[]).forEach(e=>{if(e.type!=='guest_parking')return;const f=Z.footprint(e,catalog),q=(+e.rot||0)*Math.PI/180,dx=X-e.x,dz=Y-e.z,ex=dx*Math.cos(q)-dz*Math.sin(q),ez=dx*Math.sin(q)+dz*Math.cos(q);
    if((e.x-X)*nx+(e.z-Y)*nz<0)return; // парковка за домом — не у входа
    const d=Math.hypot(Math.max(0,Math.abs(ex)-f.w/2),Math.max(0,Math.abs(ez)-f.d/2));if(d<=40&&(!best||d<best.distance))best={name:e.name,spots:Z.guestSpots(e,catalog),distance:d};});
  return best;}
/** Строка карточки о парковке. */
function parkingText(u,b,env,catalog){const p=parkingNear(u,b,env,catalog);if(p)return `${p.spots} гостевых мест ${p.distance<6?'у входа':'в '+Math.round(p.distance)+' м'}`;return u.line==='inner'?'места вдоль улицы':'рядом нет';}
Z.market={LINE,KITCHEN,VIEW,VIEW_ON,FOOT,setLine,why,viewsText,parkingNear,parkingText};
})(typeof globalThis!=='undefined'?globalThis:this);
