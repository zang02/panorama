/* variants/d-hybrid/js/tour-core.js — данные тура и геометрия маркеров (общие для Photo Sphere Viewer и запасного просмотрщика).
   Соглашение: центр equirect-кадра = направление −Z сцены; yaw растёт вправо (к +X): yaw=atan2(dx,−dz), pitch=atan2(dy,hypot(dx,dz)). */
(function(){
'use strict';
const APP=window.APP,{STATUS,CATS,GFH,FH,Scene}=APP;
const TOUR=APP.TOUR={};
TOUR.load=async function(){
  const state=APP.load(),active=state.active;
  const j=await fetch('data/tour.json').then(r=>r.json());
  const tour=j.tours[active.name]||Object.values(j.tours)[0];
  return {state,active,tour};
};
const dirTo=(p,t)=>{const dx=t[0]-p[0],dy=t[1]-p[1],dz=t[2]-p[2],h=Math.hypot(dx,dz);return{yaw:Math.atan2(dx,-dz),pitch:Math.atan2(dy,h),dist:Math.hypot(dx,dy,dz)};};
TOUR.dirTo=dirTo;
const rotY=(x,z,deg)=>{const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return[x*c+z*s,-x*s+z*c];};
TOUR.buildingHeight=b=>b.kind==='parking'?(b.ptype==='underground'?2:b.floors*1.7):GFH+(b.floors-1)*FH;
TOUR.unitWorld=function(b,u){
  const dim=Scene._dims(b),isC=u.category==='commercial';
  const lx=-(b.perFloor*dim.slot)/2+dim.slot/2+u.idx*dim.slot,ly=0.5+(isC?GFH/2:GFH+(u.floor-2)*FH+FH/2),lz=dim.bd/2;
  const[rx,rz]=rotY(lx,lz,b.rot||0);const[nx,nz]=rotY(0,1,b.rot||0);
  return{pos:[b.x+rx,ly,b.z+rz],normal:[nx,0,nz]};
};
/* маркеры для точки: стрелки-переходы, подписи корпусов, точки свободных квартир */
TOUR.markers=function(point,tour,active,opt){
  opt=opt||{};const P=point.pos;
  const links=(point.links||[]).map(id=>tour.points.find(p=>p.id===id)).filter(Boolean).map(t=>{
    const d=dirTo(P,t.pos);const ground=P[1]<5&&t.pos[1]<5;
    return{id:t.id,name:t.name,yaw:d.yaw,pitch:ground?-0.2:Math.max(-1.1,Math.min(0.9,d.pitch)),dist:d.dist};});
  const buildings=active.buildings.map(b=>{
    const h=TOUR.buildingHeight(b),d=dirTo(P,[b.x,h+2.2,b.z]);
    const us=active.units.filter(u=>u.buildingId===b.id);
    const free=us.filter(u=>u.status==='free').length;
    return{id:b.id,name:b.name,yaw:d.yaw,pitch:d.pitch,dist:d.dist,free,total:us.length,kind:b.kind};});
  const units=[],obs=TOUR.obstacles(active);
  if(opt.units!==false)active.buildings.forEach(b=>{if(b.kind==='parking')return;
    active.units.filter(u=>u.buildingId===b.id&&u.status==='free').forEach(u=>{
      const w=TOUR.unitWorld(b,u),v=[P[0]-w.pos[0],P[1]-w.pos[1],P[2]-w.pos[2]];
      const dist=Math.hypot(v[0],v[1],v[2]);
      if(dist>(opt.maxDist||75)||(v[0]*w.normal[0]+v[2]*w.normal[2])<=0.5)return;   // фасад не обращён к точке / слишком далеко
      if(TOUR.blocked(P,[w.pos[0]+w.normal[0]*0.7,w.pos[1],w.pos[2]+w.normal[2]*0.7],obs))return;   // закрыт другим зданием
      const d=dirTo(P,w.pos);units.push({id:u.id,number:u.number,yaw:d.yaw,pitch:d.pitch,dist,color:STATUS[u.status].css});});});
  return{links,buildings,units};
};
/* ---- затенение: отрезок «точка → квартира» не должен пересекать здания (ориентированные боксы) ---- */
TOUR.obstacles=function(active){
  const obs=[];
  active.buildings.forEach(b=>{
    if(b.kind==='parking'){if((b.ptype||'above')!=='above')return;obs.push({cx:b.x,cz:b.z,cy:0.2+b.floors*1.7/2,hx:(b.perFloor*2.6+2)/2,hy:b.floors*1.7/2,hz:3.5,rot:b.rot||0});return;}
    const dim=Scene._dims(b),h=GFH+(b.floors-1)*FH;obs.push({cx:b.x,cz:b.z,cy:0.2+h/2,hx:dim.bw/2,hy:h/2,hz:dim.bd/2,rot:b.rot||0});});
  (active.env||[]).forEach(e=>{const c=APP.ENV_TYPES[e.type];if(!c||!c.w||!c.h||e.type==='installation')return;
    obs.push({cx:e.x,cz:e.z,cy:c.h/2,hx:c.w/2,hy:c.h/2,hz:c.d/2,rot:e.rot||0});});
  return obs;
};
TOUR.blocked=function(A,B,obs){
  for(const o of obs){
    const[ax,az]=rotY(A[0]-o.cx,A[2]-o.cz,-o.rot),[bx,bz]=rotY(B[0]-o.cx,B[2]-o.cz,-o.rot);
    const a=[ax,A[1]-o.cy,az],d=[bx-ax,B[1]-A[1],bz-az],h=[o.hx,o.hy,o.hz];let t0=0,t1=1,ok=true;
    for(let i=0;i<3;i++){
      if(Math.abs(d[i])<1e-9){if(Math.abs(a[i])>h[i]){ok=false;break;}}
      else{let u=(-h[i]-a[i])/d[i],v=(h[i]-a[i])/d[i];if(u>v)[u,v]=[v,u];t0=Math.max(t0,u);t1=Math.min(t1,v);if(t0>t1){ok=false;break;}}}
    if(ok)return true;}
  return false;
};
TOUR.fmtPrice=u=>u.price<3?Math.round(u.price*1000).toLocaleString('ru-RU')+' тыс ₽':u.price.toFixed(1)+' млн ₽';
})();
