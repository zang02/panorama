/* scene/context.js — кольцо городского контекста вокруг ЖК из моделей каталога (детерминированно от id ЖК).
   Не пересекает корпуса, объекты района, дороги и газон; фасады повёрнуты к ЖК. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const SET='kenney-city-commercial';

function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h>>>0;}
function rng(seed){let a=seed||1;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}

/** Круги-препятствия {x,z,r}: корпуса и объекты района. */
function obstacles(active,dims){
  const out=[];
  active.buildings.forEach(b=>{const d=b.kind==='parking'?{bw:b.perFloor*2.8+4,bd:9}:dims(b);out.push({x:b.x,z:b.z,r:Math.hypot(d.bw,d.bd)/2+3});});
  (active.env||[]).forEach(e=>{const c=APP.ENV_TYPES[e.type]||{};out.push({x:e.x,z:e.z,r:Math.hypot(c.w||6,c.d||6)/2+2.5});});
  return out;
}
/** Дороги движка (прямоугольники по осям): улица вдоль X при z=30 и вдоль Z при x=-34, ширина 9 м. */
const ROADS=[{x0:-1e3,x1:1e3,z0:25,z1:35},{x0:-39,x1:-29,z0:-1e3,z1:1e3}];
const LAWN={x0:-26,x1:26,z0:-24,z1:24};

/** Расстановка: список {model,x,z,rot,r}. Только данные — модели создаёт Scene. */
function plan(active,dims,catalog){
  const bs=active.buildings;if(!bs.length)return[];
  const cx=bs.reduce((a,b)=>a+b.x,0)/bs.length,cz=bs.reduce((a,b)=>a+b.z,0)/bs.length;
  const obs=obstacles(active,dims);
  const R0=Math.max(30,...obs.map(o=>Math.hypot(o.x-cx,o.z-cz)+o.r));
  const rnd=rng(hash(String(active.id||'complex')));
  const cat=Object.assign({near:[],towers:[],far:[]},catalog&&catalog.context,{models:catalog&&catalog.models});
  const placed=[],tries=900,rin=R0+8,rout=R0+75;
  const hitRoad=(x,z,r)=>ROADS.some(q=>x>q.x0-r&&x<q.x1+r&&z>q.z0-r&&z<q.z1+r);
  for(let i=0;i<tries&&placed.length<46;i++){
    const rr=rin+Math.sqrt(rnd())*(rout-rin),a=rnd()*Math.PI*2;
    const x=cx+Math.cos(a)*rr,z=cz+Math.sin(a)*rr,t=(rr-rin)/(rout-rin);
    const list=t<0.4?cat.near:t<0.72?(rnd()<0.35?cat.towers:cat.near):cat.far;
    if(!list.length)continue;
    const model=list[Math.floor(rnd()*list.length)];
    const info=cat.models&&cat.models[model];const r=info?Math.hypot(info.w,info.d)/2*0.9:6;
    if(hitRoad(x,z,r*0.8)||obs.some(o=>Math.hypot(o.x-x,o.z-z)<o.r+r))continue;
    if(x>LAWN.x0-r&&x<LAWN.x1+r&&z>LAWN.z0-r&&z<LAWN.z1+r)continue;
    if(placed.some(p=>Math.hypot(p.x-x,p.z-z)<p.r+r+1.2))continue;
    placed.push({model:SET+'/'+model,x:Math.round(x*10)/10,z:Math.round(z*10)/10,rot:Math.round((Math.atan2(cx-x,cz-z)*180/Math.PI+(rnd()<0.12?90:0))/90)*90,r});
  }
  return placed;
}
APP.contextPlan=plan;
APP.contextSet=SET;
})();
