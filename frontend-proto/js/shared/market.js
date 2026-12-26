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
function why(u,b){
  if(!u.liquid)return '';if(u.category==='commercial')return 'первая линия: большой поток людей';
  const side=u.side==='through'?'front':u.side,main=b&&b.views?(u.views||[]).filter(k=>b.views.some(v=>v.kind===k&&v.side===side&&u.floor>=v.floorMin&&(v.section==null||v.section===(u.section||1)))):u.views||[];
  return 'из гостиной вид '+main.map(k=>VIEW_ON[k]).join(', ')+', средний этаж';}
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
/** Секции корпусов прямоугольниками в мире: [x0,x1,z0,z1,верх,id корпуса]; считается один раз на список корпусов. */
const boxCache=new WeakMap();
function boxesOf(buildings){let l=boxCache.get(buildings);if(l)return l;l=[];
  buildings.forEach(b=>{const g=b.geometry;if(b.kind!=='residential'||!g||!g.sections)return;const a=(+b.rot||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a),h=g.depth/2;
    g.sections.forEach(q=>{const P=[[q.x0,-h],[q.x1,-h],[q.x0,h],[q.x1,h]].map(([x,z])=>[b.x+x*c+z*s,b.z-x*s+z*c]),X=P.map(p=>p[0]),Y=P.map(p=>p[1]);l.push([Math.min(...X),Math.max(...X),Math.min(...Y),Math.max(...Y),q.height,b.id]);});});
  boxCache.set(buildings,l);return l;}
/** Точка перед окном занята соседним корпусом: дома очереди стоят вплотную, у угловых квартир часть фасада закрыта. */
const walled=(buildings,id,x,z,y)=>!!buildings&&boxesOf(buildings).some(q=>q[5]!==id&&y<q[4]&&x>q[0]&&x<q[1]&&z>q[2]&&z<q[3]);
const COMPASS={n:'Север',e:'Восток',s:'Юг',w:'Запад'};
/** Стороны света окон (n, e, s, w) — по нормалям фасадов, с учётом угла севера ЖК; стороны, закрытые соседним корпусом (buildings), не считаются. */
function compassOf(u,b,geo,buildings){
  if(!b||!u.facade)return[];const a=(+b.rot||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a),nd=(geo&&geo.northDeg)||0,got=new Set();
  const g=b.geometry,sec=g&&(g.sections||[]).find(q=>q.index===(u.section||1)),y=sec&&sec.floorY?sec.floorY[u.floor-1]+1.5:1.5,hd=g?g.depth/2:0;
  u.facade.forEach(f=>{
    if(buildings&&g&&sec){const n=8,o=1;let free=0;for(let i=0;i<n;i++){const m=f.from+(f.to-f.from)*(i+0.5)/n,[lx,lz]=f.side==='front'?[m,hd+o]:f.side==='back'?[m,-hd-o]:f.side==='start'?[g.sections[0].x0-o,m]:[g.sections[g.sections.length-1].x1+o,m];
      if(!walled(buildings,b.id,b.x+lx*c+lz*s,b.z-lx*s+lz*c,y))free++;}if(free/n*(f.to-f.from)<1.2)return;}
    const [x,z]=f.side==='front'?[0,1]:f.side==='back'?[0,-1]:f.side==='start'?[-1,0]:[1,0],wx=x*c+z*s,wz=-x*s+z*c;
    const az=((Math.atan2(wx,-wz)*180/Math.PI+nd)%360+360)%360;got.add('nesw'[Math.round(az/90)%4]);});
  return Object.keys(COMPASS).filter(k=>got.has(k));}
/** Крайний ли этаж: first — первый, last — последний этаж секции. */
const EDGE={first:'Первый',last:'Последний'};
function edgeOf(u,b){const g=b&&b.geometry,s=g&&(g.sections||[]).find(x=>x.index===(u.section||1)),n=s?s.floors:b?b.floors:0;return[...(u.floor===1?['first']:[]),...(n>1&&u.floor===n?['last']:[])];}
Z.market={walled,COMPASS,compassOf,EDGE,edgeOf,LINE,KITCHEN,VIEW,VIEW_ON,FOOT,setLine,why,viewsText,parkingNear,parkingText};
})(typeof globalThis!=='undefined'?globalThis:this);
