/* scene/context.js — кольцо городского контекста вокруг ЖК из моделей каталога (детерминированно от id ЖК).
   Не пересекает корпуса, объекты района, дороги и газон; фасады повёрнуты к ЖК. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const SET='kenney-city-commercial';

function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h>>>0;}
function rng(seed){let a=seed||1;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}

/** Круги-препятствия {x,z,r}: объекты района (корпуса квартала и его площадка исключаются прямоугольником отдельно). */
function obstacles(active){
  const Z=(globalThis.ZHK3D&&globalThis.ZHK3D.handles)?globalThis.ZHK3D:undefined,cat=APP.envCatalog;
  return(active.env||[]).map(e=>{
    const f=Z?Z.footprint(e,cat):{w:(APP.ENV_TYPES[e.type]||{}).w||6,d:(APP.ENV_TYPES[e.type]||{}).d||6},a=(e.rot||0)*Math.PI/180;
    return{x:e.x,z:e.z,c:Math.cos(a),s:Math.sin(a),hw:(f.w||6)/2,hd:(f.d||6)/2,r:Math.hypot(f.w||6,f.d||6)/2};});
}
/** Круг (x,z,r) пересекает повёрнутый прямоугольник объекта района, расширенный на pad м. */
function hitsObstacle(o,x,z,r,pad){
  const dx=x-o.x,dz=z-o.z,lx=dx*o.c-dz*o.s,lz=dx*o.s+dz*o.c,qx=Math.max(Math.abs(lx)-o.hw-pad,0),qz=Math.max(Math.abs(lz)-o.hd-pad,0);
  return qx*qx+qz*qz<r*r;
}

/** Расстановка: список {model,x,z,rot,r}. Кольцо начинается за улицами вокруг квартала и обходит сами улицы.
    Только данные — модели создаёт Scene. */
function plan(active,dims,catalog){
  const bs=active.buildings;if(!bs.length)return[];
  const inf=(APP.Scene.site&&APP.Scene.site.union)||APP.Site.info(active,APP.Scene),rs=APP.Site.roads(inf),cx=inf.cx,cz=inf.cz;
  const pad=APP.Site.LAWN_PAD+3+2.5+10+6; // площадка + тротуар + газон + проезжая часть + запас
  const site={x0:inf.minX-pad,x1:inf.maxX+pad,z0:inf.minZ-pad,z1:inf.maxZ+pad};
  const obs=obstacles({env:APP.Scene.envAll||active.env});
  const rnd=rng(hash(String(active.id||'complex')));
  const cat=Object.assign({near:[],towers:[],far:[]},catalog&&catalog.context,{models:catalog&&catalog.models});
  const placed=[],tries=1800,span=Math.max(inf.hw,inf.hd);
  const rin=span+pad,rout=rin+85;
  const hitRoad=(x,z,r)=>rs.some(q=>x>q.x0-r-3&&x<q.x1+r+3&&z>q.z0-r-3&&z<q.z1+r+3);
  for(let i=0;i<tries&&placed.length<70;i++){
    const rr=rin*0.8+Math.sqrt(rnd())*(rout-rin*0.8),a=rnd()*Math.PI*2;
    const x=cx+Math.cos(a)*rr*(inf.hw/span*0.35+0.65),z=cz+Math.sin(a)*rr*(inf.hd/span*0.35+0.65),t=clamp01((rr-rin)/(rout-rin));
    const list=t<0.4?cat.near:t<0.72?(rnd()<0.35?cat.towers:cat.near):cat.far;
    if(!list.length)continue;
    const model=list[Math.floor(rnd()*list.length)];
    const info=cat.models&&cat.models[model];const r=info?Math.hypot(info.w,info.d)/2*0.9:6;
    if(x>site.x0-r&&x<site.x1+r&&z>site.z0-r&&z<site.z1+r)continue;
    if(hitRoad(x,z,r*0.8)||obs.some(o=>hitsObstacle(o,x,z,r,6)))continue;
    if(placed.some(p=>Math.hypot(p.x-x,p.z-z)<p.r+r+1.2))continue;
    // фасадом к ближайшей улице: поворот кратен 90°
    placed.push({model:SET+'/'+model,x:Math.round(x*10)/10,z:Math.round(z*10)/10,rot:Math.round((Math.atan2(cx-x,cz-z)*180/Math.PI+(rnd()<0.12?90:0))/90)*90,r});
  }
  return placed;
}
function clamp01(v){return Math.max(0,Math.min(1,v));}
APP.contextPlan=plan;APP.envObstacles=obstacles;
APP.contextSet=SET;
})();
