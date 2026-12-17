/* shared/sun.js — солнце (контракт 1.8): порт contract/tools/sun.py один к одному, без зависимостей.
   Обычный скрипт без import/export, работает в окне и в Web Worker: регистрирует globalThis.ZHK3D.sun.
   Время — «местное» без пояса: строка 'YYYY-MM-DDTHH:MM[:SS]', объект {y,mo,d,h,mi,s} или Date (берутся UTC-поля как стенные часы).
   День — 'YYYY-MM-DD' | {y,mo,d} | Date. Восход/закат и шаги — в минутах от местной полуночи (число).
   Сцена: x — восток, z — юг (север = −z), y — вверх; northDeg — поворот сцены по часовой. */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
const ALMATY={lat:43.238,lon:76.889,northDeg:0,utcOffset:5};
const STEP_MIN=10,FACADE_MAX_DEG=85,SUNNY_H=3,PART_H=1;
const R=Math.PI/180,D=180/Math.PI;
const mod=(a,n)=>((a%n)+n)%n;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

function geoOf(g){g=g||{};return{lat:g.lat??ALMATY.lat,lon:g.lon??ALMATY.lon,northDeg:g.northDeg||0,utcOffset:g.utcOffset??ALMATY.utcOffset};}
function parseDay(d){
  if(typeof d==='string'){const m=d.match(/^(\d+)-(\d+)-(\d+)/);return{y:+m[1],mo:+m[2],d:+m[3]};}
  if(d instanceof Date)return{y:d.getUTCFullYear(),mo:d.getUTCMonth()+1,d:d.getUTCDate()};
  return{y:d.y,mo:d.mo,d:d.d};
}
function parseLocal(t){
  if(typeof t==='string'){const m=t.match(/^(\d+)-(\d+)-(\d+)[T ](\d+):(\d+)(?::(\d+(?:\.\d+)?))?/);
    return{y:+m[1],mo:+m[2],d:+m[3],h:+m[4],mi:+m[5],s:m[6]?+m[6]:0};}
  if(t instanceof Date)return{y:t.getUTCFullYear(),mo:t.getUTCMonth()+1,d:t.getUTCDate(),h:t.getUTCHours(),mi:t.getUTCMinutes(),s:t.getUTCSeconds()};
  return{y:t.y,mo:t.mo,d:t.d,h:t.h||0,mi:t.mi||0,s:t.s||0};
}
/** Юлианский век для местного момента (день + минуты от полуночи) и смещения пояса. */
function jcOf(day,minutes,off){
  const ms=Date.UTC(day.y,day.mo-1,day.d)+minutes*60000-off*3600000;
  return (ms/86400000+2440587.5-2451545)/36525;
}
function solar(t){
  const l0=mod(280.46646+t*(36000.76983+0.0003032*t),360);
  const m=357.52911+t*(35999.05029-0.0001537*t);
  const e=0.016708634-t*(0.000042037+0.0000001267*t);
  const mr=m*R;
  const c=Math.sin(mr)*(1.914602-t*(0.004817+0.000014*t))+Math.sin(2*mr)*(0.019993-0.000101*t)+Math.sin(3*mr)*0.000289;
  const tl=l0+c,omega=125.04-1934.136*t;
  const app=tl-0.00569-0.00478*Math.sin(omega*R);
  const eps0=23+(26+(21.448-t*(46.815+t*(0.00059-t*0.001813)))/60)/60;
  const eps=eps0+0.00256*Math.cos(omega*R);
  const decl=Math.asin(Math.sin(eps*R)*Math.sin(app*R))*D;
  const y=Math.tan(eps*R/2)**2,l0r=l0*R;
  const eot=4*D*(y*Math.sin(2*l0r)-2*e*Math.sin(mr)+4*e*y*Math.sin(mr)*Math.cos(2*l0r)-0.5*y*y*Math.sin(4*l0r)-1.25*e*e*Math.sin(2*mr));
  return[decl,eot];
}
function refraction(h){
  if(h>85)return 0;
  const te=Math.tan(h*R);let r;
  if(h>5)r=58.1/te-0.07/te**3+0.000086/te**5;
  else if(h>-0.575)r=1735+h*(-518.2+h*(103.4+h*(-12.79+h*0.711)));
  else r=-20.774/te;
  return r/3600;
}
function posMin(lat,lon,day,minutes,off){
  const[decl,eot]=solar(jcOf(day,minutes,off));
  const tst=mod(minutes+eot+4*lon-60*off,1440),ha=tst/4-180;
  const latr=lat*R,dr=decl*R,har=ha*R;
  const cz=clamp(Math.sin(latr)*Math.sin(dr)+Math.cos(latr)*Math.cos(dr)*Math.cos(har),-1,1);
  const zen=Math.acos(cz)*D;let alt=90-zen;alt+=refraction(alt);
  const sz=Math.sin(zen*R);let az;
  if(Math.abs(sz)<1e-9)az=180;
  else{const ca=clamp((Math.sin(latr)*cz-Math.sin(dr))/(Math.cos(latr)*sz),-1,1);
    az=Math.acos(ca)*D;az=ha>0?mod(az+180,360):mod(540-az,360);}
  return{azimuth:az,altitude:alt};
}
/** position(geo, localDate) → {azimuth°, altitude°}; geo=null → Алматы. */
function position(geo,when){
  const g=geoOf(geo),w=parseLocal(when);
  return posMin(g.lat,g.lon,w,w.h*60+w.mi+w.s/60,g.utcOffset);
}
function timesMin(lat,lon,day,off){
  const out=[];
  for(const sign of[-1,1]){let m=720;
    for(let i=0;i<6;i++){
      const[decl,eot]=solar(jcOf(day,m,off));
      const latr=lat*R,dr=decl*R;
      const cosh=(Math.cos(90.833*R)-Math.sin(latr)*Math.sin(dr))/(Math.cos(latr)*Math.cos(dr));
      if(cosh>1||cosh<-1)return null;
      const ha=Math.acos(cosh)*D,noon=720-4*lon-eot+60*off;
      m=noon+sign*4*ha;}
    out.push(m);}
  return out;
}
const hhmm=m=>{const t=Math.round(m);return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');};
/** times(geo, day) → {sunrise,sunset (мин от полуночи), sunriseText,sunsetText} | null */
function times(geo,day){
  const g=geoOf(geo),r=timesMin(g.lat,g.lon,parseDay(day),g.utcOffset);
  return r?{sunrise:r[0],sunset:r[1],sunriseText:hhmm(r[0]),sunsetText:hhmm(r[1])}:null;
}
/** Направление на солнце в сцене [x,y,z]. */
function sceneDir(az,alt,northDeg){
  const a=(az-(northDeg||0))*R,h=alt*R;
  return[Math.sin(a)*Math.cos(h),Math.sin(h),-Math.cos(a)*Math.cos(h)];
}
function rot(x,z,deg){const r=deg*R,c=Math.cos(r),s=Math.sin(r);return[x*c+z*s,-x*s+z*c];}
/** Препятствия: по секции жилых корпусов — [cx,cz,rot,полудлина,полуглубина,высота]. */
function boxes(buildings){
  const out=[];
  for(const b of buildings||[]){
    const g=b.geometry||{};
    if(b.kind!=='residential'||!g.sections||!g.sections.length)continue;
    const hd=g.depth/2;
    for(const s of g.sections){
      const[dx,dz]=rot((s.x0+s.x1)/2,0,b.rot);
      out.push([b.x+dx,b.z+dz,b.rot,(s.x1-s.x0)/2,hd,s.height]);}}
  return out;
}
function hit(p,d,bx){
  const[cx,cz,rt,hl,hd,h]=bx;
  const[lx,lz]=rot(p[0]-cx,p[2]-cz,-rt),[dx,dz]=rot(d[0],d[2],-rt);
  let t0=1e-6,t1=1e9;
  const sl=[[lx,dx,-hl,hl],[p[1],d[1],0,h],[lz,dz,-hd,hd]];
  for(let i=0;i<3;i++){const[o,v,lo,hi]=sl[i];
    if(Math.abs(v)<1e-12){if(o<lo||o>hi)return false;continue;}
    let a=(lo-o)/v,b=(hi-o)/v;if(a>b){const q=a;a=b;b=q;}
    t0=Math.max(t0,a);t1=Math.min(t1,b);if(t0>t1)return false;}
  return true;
}
/** Окна помещения: [{p:[x,y,z], n:[nx,nz]}] по Unit.facade. */
function unitWindows(unit,building){
  const g=building.geometry,hd=g.depth/2,sec=g.sections[unit.section-1],fy=sec.floorY;
  let y0,y1;
  if(fy&&fy.length){y0=fy[unit.floor-1];y1=fy[unit.floor];}
  else{const gh=g.groundFloorHeight,fh=g.floorHeight;
    y0=unit.floor===1?0:gh+(unit.floor-2)*fh;y1=y0+(unit.floor===1?gh:fh);}
  const y=(y0+y1)/2,out=[];
  for(const f of unit.facade||[]){
    const mid=(f.from+f.to)/2;let lx,lz,nx,nz;
    if(f.side==='front'){lx=mid;lz=hd+0.05;nx=0;nz=1;}
    else if(f.side==='back'){lx=mid;lz=-hd-0.05;nx=0;nz=-1;}
    else if(f.side==='start'){lx=g.sections[0].x0-0.05;lz=mid;nx=-1;nz=0;}
    else{lx=g.sections[g.sections.length-1].x1+0.05;lz=mid;nx=1;nz=0;}
    const[wx,wz]=rot(lx,lz,building.rot),[nnx,nnz]=rot(nx,nz,building.rot);
    out.push({p:[building.x+wx,y,building.z+wz],n:[nnx,nnz]});}
  return out;
}
/** Шаги дня (направления на солнце для высоты > 0) — общие для всех помещений; кэш последнего (geo, день). */
let stepKey='',stepVal=null;
function daySteps(g,dy,tm){
  const k=[g.lat,g.lon,g.northDeg,g.utcOffset,dy.y,dy.mo,dy.d].join('|');
  if(k===stepKey)return stepVal;
  const out=[];
  for(let t=tm[0];t<=tm[1];t+=STEP_MIN){
    const s=posMin(g.lat,g.lon,dy,t,g.utcOffset);
    if(s.altitude<=0)continue;
    const d=sceneDir(s.azimuth,s.altitude,g.northDeg);out.push({d,hz:Math.hypot(d[0],d[2])||1e-9});}
  stepKey=k;stepVal=out;return out;
}
/** Часы прямого солнца в окнах за день (шаг 10 мин). */
function insolation(unit,building,bxs,geo,day){
  const g=geoOf(geo),dy=parseDay(day),tm=timesMin(g.lat,g.lon,dy,g.utcOffset);
  const wins=unitWindows(unit,building);
  if(!wins.length||!tm)return 0;
  const cosmax=Math.cos(FACADE_MAX_DEG*R),steps=daySteps(g,dy,tm);let lit=0;
  for(let i=0;i<steps.length;i++){
    const d=steps[i].d,hz=steps[i].hz;
    for(const w of wins){
      if((d[0]*w.n[0]+d[2]*w.n[1])/hz<cosmax)continue;
      let blocked=false;
      for(let j=0;j<bxs.length;j++)if(hit(w.p,d,bxs[j])){blocked=true;break;}
      if(!blocked){lit++;break;}}}
  return lit*STEP_MIN/60;
}
function klass(h){return h>=SUNNY_H?'sunny':(h>=PART_H?'partial':'shade');}
/** Стороны света окон помещения (С, СВ, В, …) по нормалям фасадов с учётом northDeg. */
function windowSides(unit,building,geo){
  const nd=geoOf(geo).northDeg,names=['С','СВ','В','ЮВ','Ю','ЮЗ','З','СЗ'],set=[];
  for(const w of unitWindows(unit,building)){
    const az=mod(Math.atan2(w.n[0],-w.n[1])*D+nd,360); // азимут нормали от севера
    const nm=names[Math.round(az/45)%8];if(!set.includes(nm))set.push(nm);}
  return set;
}
Z.sun={ALMATY,STEP_MIN,position,times,sceneDir,boxes,unitWindows,insolation,klass,windowSides,geoOf};
})(typeof globalThis!=='undefined'?globalThis:typeof window!=='undefined'?window:this);
