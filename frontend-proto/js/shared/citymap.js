/* shared/citymap.js — карта города с ориентирами (этап 17), одна для прототипа и React: улицы, дома, вода и парки OpenStreetMap, корпуса ЖК на своём месте,
   направление окон квартиры, расстояние и время до ориентиров. Рисует на canvas, без внешних плиток и сети: данные — shared/city-almaty.js, грузятся при первом открытии.
     load() → Promise<данные>            open(o) → {close, state, select(i), view(x,z,s), project(x,z)}
     o: {complexes:[{id,name,geo,buildings,env}], complexId, unit, building, label, sub, buildings (для закрытых окон), counts:{id корпуса: квартир по фильтру}, stats(b)→строка, onOpen3d(complexId, buildingId), onClose}
     place(geo) → {x, z, inside}         target(c, i) → {road, min, foot, line, az, exact} — путь от ЖК c до ориентира i
   Координаты карты: метры от (lat0, lon0), x — восток, z — юг; север вверху. */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{},R=Math.PI/180;
const here=typeof document!=='undefined'&&document.currentScript&&document.currentScript.src||'';
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),cl=(v,a,b)=>Math.max(a,Math.min(b,v));
const SIDE=['север','северо-восток','восток','юго-восток','юг','юго-запад','запад','северо-запад'];
const COL={metro:'#d22630',transport:'#6d4bc4',shop:'#e07a00',park:'#2f9e44',sport:'#0b7fab',culture:'#b03a8c',mount:'#5b6b7a',study:'#3b5bdb',health:'#d6336c'};
/* значки ориентиров: контур в квадрате 24 × 24 */
const ICO={metro:'M4 19V6l8 9 8-9v13',transport:'M6 4h12v11H6zM6 10h12M8 19l2-4M16 19l-2-4',shop:'M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0',park:'M12 21v-6M12 3l6 8h-3l4 5H5l4-5H6z',sport:'M12 3a9 9 0 1 0 .01 0M3 12h18M12 3c4 5 4 13 0 18M12 3c-4 5-4 13 0 18',
  culture:'M4 20h16M6 20V10M10 20V10M14 20V10M18 20V10M3 10l9-6 9 6z',mount:'M2 20L9 7l4 7 3-4 6 10z',study:'M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5',health:'M12 5v14M5 12h14'};
/* ---------- данные ---------- */
let loading=null,D=null;
function reader(L){const b=atob(L.d);let i=0,x=0,z=0;const u=L.unit;
  const v=()=>{let r=0,k=1;for(;;){const c=b.charCodeAt(i++);r+=(c&127)*k;if(c<128)return r;k*=128;}},s=()=>{const q=v();return q&1?-(q+1)/2:q/2;};
  const run=()=>{const n=v(),P=new Float32Array(n*2);for(let k=0;k<n;k++){x+=s();z+=s();P[k*2]=x*u;P[k*2+1]=z*u;}return P;};return{v,run,n:L.n};}
const boxOf=P=>{let a=1e9,b=-1e9,c=1e9,d=-1e9;for(let i=0;i<P.length;i+=2){if(P[i]<a)a=P[i];if(P[i]>b)b=P[i];if(P[i+1]<c)c=P[i+1];if(P[i+1]>d)d=P[i+1];}return[a,b,c,d];};
const each=(L,f)=>{const r=reader(L),o=[];for(let i=0;i<r.n;i++)o.push(f(r,i));return o;};
function decode(src){
  const L=src.layers,q=o=>{o.bb=boxOf(o.P||o.rings[0]);return o;},nums=src.nums.split('|'),d=Object.assign({},src);
  d.roads=each(L.roads,r=>q({cls:r.v(),name:r.v(),P:r.run()}));
  d.areas=each(L.areas,r=>q({kind:r.v(),rings:Array.from({length:r.v()},()=>r.run())}));
  d.rivers=each(L.rivers,r=>q({w:r.v(),P:r.run()}));d.rail=each(L.rail,r=>q({P:r.run()}));
  d.houses=each(L.houses,(r,i)=>q({h:r.v(),kind:r.v(),name:r.v(),P:r.run(),num:nums[i]}));
  d.lines=each(L.lines,r=>q({cls:r.v(),w:r.v()/2,P:r.run()}));
  d.surf=each(L.surf,r=>q({kind:r.v(),rings:Array.from({length:r.v()},()=>r.run())}));
  d.paths=each(L.paths,r=>r.run());return d;}
function load(){
  if(D)return Promise.resolve(D);if(loading)return loading;
  const get=Z.cityData?Promise.resolve():Z.cityMap.source?Z.cityMap.source():new Promise((ok,no)=>{const s=document.createElement('script');s.src=here?here.replace(/citymap\.js(\?.*)?$/,'city-almaty.js'):'js/shared/city-almaty.js';s.onload=ok;s.onerror=()=>no(new Error('Файл карты не загрузился'));document.head.appendChild(s);});
  loading=get.then(()=>{if(!Z.cityData)throw new Error('Файл карты не загрузился');return D=decode(Z.cityData);});loading.catch(()=>{loading=null;});return loading;}
/** Есть ли карта для этого места (без загрузки данных): границы Алматы, как bounds в city-almaty.js. */
const AREA=[43.12767,43.39898,76.73734,77.07038];
const covers=geo=>!!geo&&geo.lat>AREA[0]&&geo.lat<AREA[1]&&geo.lon>AREA[2]&&geo.lon<AREA[3];
/** Точка геокоординат на карте; inside — карта для этого места есть. */
function place(geo,d){d=d||D||Z.cityData;if(!geo||!d)return null;const x=(geo.lon-d.lon0)*d.kx,z=-(geo.lat-d.lat0)*d.kz,b=d.bounds;return{x,z,inside:x>b[0]&&x<b[1]&&z>b[2]&&z<b[3]};}
/** Перевод из системы ЖК в карту: поворот на northDeg и сдвиг. */
function frame(geo,d){const p=place(geo,d),a=((geo&&geo.northDeg)||0)*R,c=Math.cos(a),s=Math.sin(a);return{p,at:(x,z)=>[p.x+x*c-z*s,p.z+x*s+z*c],dir:(x,z)=>[x*c-z*s,x*s+z*c]};}
const res=c=>(c.buildings||[]).filter(b=>b.kind==='residential');
function shapes(c,d){
  const F=frame(c.geo,d),out=[];
  res(c).forEach(b=>{const g=b.geometry,a=(+b.rot||0)*R,co=Math.cos(a),si=Math.sin(a),at=(x,z)=>F.at(b.x+x*co+z*si,b.z-x*si+z*co),secs=g?g.sections.map(s=>[s.x0,s.x1,g.depth/2,s.height]):[[-12,12,8,(b.floors||9)*3]];
    out.push({b,secs:secs.map(([x0,x1,h,H])=>{const P=[];[[x0,-h],[x1,-h],[x1,h],[x0,h]].forEach(p=>P.push(...at(p[0],p[1])));return{P:Float32Array.from(P),h:H};}),at,c:at(0,0)});});
  return out;}
function centre(c,d){const B=res(c),F=frame(c.geo,d);if(!B.length)return F.at(0,0);return F.at(B.reduce((s,b)=>s+b.x,0)/B.length,B.reduce((s,b)=>s+b.z,0)/B.length);}
/** Путь от ЖК до ориентира i. Маршруты посчитаны заранее для мест ЖК проекта; для остальных — оценка: прямая × 1,3, 30 км/ч. */
function target(c,i,from){
  const o=centre(c,D),l=D.landmarks[i],p=from||o,line=Math.hypot(l[2]-p[0],l[3]-p[1]),az=(Math.atan2(l[2]-p[0],-(l[3]-p[1]))/R+360)%360;
  let k=-1,best=350;D.routes.forEach((r,j)=>{const q=Math.hypot(r.at[0]-o[0],r.at[1]-o[1]);if(q<best){best=q;k=j;}});
  if(k<0)return{road:Math.round(line*1.3),min:Math.max(1,Math.round(line*1.3/500)),foot:Math.round(line*1.3),line,az,exact:false,path:null};
  const [road,min,foot]=D.routes[k].to[i],start=Math.hypot(D.paths[k*D.landmarks.length+i][0]-o[0],D.paths[k*D.landmarks.length+i][1]-o[1]);
  return{road:road+Math.round(start),min:Math.max(1,Math.round(min+start/250)),foot:foot==null?null:foot+Math.round(start),line,az,exact:true,path:D.paths[k*D.landmarks.length+i]};}
const km=m=>m<950?Math.round(m/50)*50+' м':(m<9950?(m/1000).toFixed(1).replace('.',','):Math.round(m/1000))+' км';
const hm=m=>m<60?m+' мин':Math.floor(m/60)+' ч'+(m%60?' '+m%60+' мин':'');
const side=az=>SIDE[Math.round(az/45)%8];
/** Стороны окон квартиры на карте: [{az, x, z}] — середина открытого фасадного участка и азимут его нормали. */
function facing(u,b,c,d,buildings){
  if(!u||!b||!u.facade||!b.geometry)return[];const F=frame(c.geo,d),a=(+b.rot||0)*R,co=Math.cos(a),si=Math.sin(a),g=b.geometry,hd=g.depth/2,sec=g.sections[(u.section||1)-1]||g.sections[0],y=(sec.floorY?sec.floorY[u.floor-1]:0)+1.5,out=[];
  u.facade.forEach(f=>{const m=(f.from+f.to)/2,[lx,lz,nx,nz]=f.side==='front'?[m,hd,0,1]:f.side==='back'?[m,-hd,0,-1]:f.side==='start'?[g.sections[0].x0,m,-1,0]:[g.sections[g.sections.length-1].x1,m,1,0];
    const wx=b.x+(lx+nx)*co+(lz+nz)*si,wz=b.z-(lx+nx)*si+(lz+nz)*co;if(Z.market&&Z.market.walled(buildings,b.id,wx,wz,y))return;
    const n=F.dir(nx*co+nz*si,-nx*si+nz*co),p=F.at(wx,wz);out.push({az:(Math.atan2(n[0],-n[1])/R+360)%360,x:p[0],z:p[1]});});
  return out;}
/* ---------- оформление ---------- */
const CSS=`.cm{position:fixed;inset:0;z-index:88;background:#f3f1ea;color:#e2e8f0;font-family:inherit;display:flex;outline:none}
.cm canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab;outline:none}.cm canvas:active{cursor:grabbing}.cm canvas:focus-visible{box-shadow:inset 0 0 0 3px #6366f1}
.cm-p{position:absolute;left:calc(14px + env(safe-area-inset-left));top:calc(14px + env(safe-area-inset-top));bottom:calc(14px + env(safe-area-inset-bottom));width:360px;display:flex;flex-direction:column;background:#111933;border:1px solid rgba(148,163,200,.28);border-radius:20px;overflow:hidden;box-shadow:0 18px 40px rgba(10,16,34,.35)}
.cm-h{padding:14px 16px 10px;display:flex;gap:10px;align-items:flex-start}.cm-h h2{margin:0;font-size:17px;font-weight:800;color:#fff;line-height:1.25}.cm-h p{margin:4px 0 0;font-size:12.5px;line-height:1.4;color:#a9b4cc}.cm-h>div{flex:1;min-width:0}
.cm button{font-family:inherit;cursor:pointer}.cm button:focus-visible{outline:2px solid #a5b4fc;outline-offset:2px}
.cm-x{flex:none;min-width:44px;height:44px;padding:0 13px;border-radius:13px;border:0;background:#24305a;color:#fff;font-weight:700;font-size:13px}
.cm-c{flex:none;display:flex;flex-wrap:wrap;gap:6px;padding:2px 16px 10px}.cm-c button{min-height:34px;padding:4px 11px;border-radius:11px;border:1px solid rgba(148,163,200,.3);background:transparent;color:#cbd5e1;font-size:12.5px;font-weight:600}
.cm-c button i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px}.cm-c button[aria-pressed=true]{background:#e2e8f0;border-color:#e2e8f0;color:#111933}
.cm-s{margin:0 12px 10px;padding:12px 14px;border-radius:14px;background:#1c274d;font-size:13px;line-height:1.45}.cm-s b{display:block;font-size:15px;color:#fff;margin-bottom:2px}.cm-s span{color:#a9b4cc}.cm-s dl{display:flex;gap:18px;margin:8px 0 6px}.cm-s dt{font-size:11.5px;color:#a9b4cc}.cm-s dd{margin:0;font-size:16px;font-weight:800;color:#fff}
.cm-s .cm-a{margin-top:9px;min-height:44px;width:100%;border:0;border-radius:12px;background:#4f46e5;color:#fff;font-weight:700;font-size:13.5px}
.cm-l{flex:1;min-height:0;overflow-y:auto;padding:0 8px 10px;list-style:none;margin:0}.cm-l button{width:100%;display:flex;align-items:center;gap:10px;min-height:46px;padding:6px 9px;border:0;border-radius:12px;background:transparent;color:#e2e8f0;text-align:left;font-size:13.5px}
.cm-l button:hover{background:rgba(148,163,200,.14)}.cm-l button[aria-pressed=true]{background:#2b3a72}.cm-l svg{flex:none;width:26px;height:26px;padding:5px;border-radius:9px;fill:none;stroke:#fff;stroke-width:2;stroke-linejoin:round;stroke-linecap:round;box-sizing:border-box}.cm-l span{flex:1;min-width:0}.cm-l small{flex:none;text-align:right;font-size:12px;color:#a9b4cc;line-height:1.3}.cm-l small b{display:block;font-size:13px;color:#fff}
.cm-z{position:absolute;right:calc(14px + env(safe-area-inset-right));top:calc(14px + env(safe-area-inset-top));display:flex;flex-direction:column;gap:8px;align-items:flex-end}.cm-z button{min-width:46px;height:46px;border-radius:14px;border:1px solid rgba(30,41,70,.14);background:#fff;color:#1c274d;font-size:22px;font-weight:700;box-shadow:0 4px 14px rgba(20,30,60,.16)}.cm-z button.t{font-size:13px;padding:0 14px}.cm-z button[aria-pressed=true]{background:#4f46e5;color:#fff}
.cm-f{position:absolute;right:calc(10px + env(safe-area-inset-right));bottom:calc(8px + env(safe-area-inset-bottom));font-size:11.5px;color:#4a5160;background:rgba(255,255,255,.82);padding:3px 8px;border-radius:8px}.cm-f a{color:inherit}
.cm-g{display:none}
@media (max-width:719px){.cm-p{left:0;right:0;top:auto;bottom:0;width:auto;max-height:46%;border-radius:20px 20px 0 0;padding-bottom:env(safe-area-inset-bottom)}.cm-p[data-min] .cm-l,.cm-p[data-min] .cm-c{display:none}.cm-c{flex-wrap:nowrap;overflow-x:auto;padding-bottom:8px}.cm-c button{flex:none;min-height:40px}.cm-h{padding:12px 14px 8px}
 .cm-g{display:block;position:absolute;left:50%;top:0;width:88px;height:22px;margin-left:-44px;border:0;background:transparent;padding:0}.cm-g:after{content:'';display:block;width:42px;height:4px;border-radius:9px;background:#5a688f;margin:8px auto 0}.cm-f{bottom:auto;top:calc(8px + env(safe-area-inset-top));right:auto;left:calc(10px + env(safe-area-inset-left))}.cm-s{margin-bottom:8px}}`;
const PAL={ground:'#f3f1ea',built:'#f0ede5',park:'#cfe7ba',wood:'#c2dcab',water:'#a4d3f1',sport:'#d5e6c3',rail:'#a9a39a'};
const RW=[24,20,15,12,8];
let cur=null;
function open(o){
  if(cur)cur.close();
  if(!document.getElementById('cm-css')){const s=document.createElement('style');s.id='cm-css';s.textContent=CSS;document.head.appendChild(s);}
  const prev=document.activeElement,cx=o.complexes.find(c=>c.id===o.complexId)||o.complexes[0],el=document.createElement('div');
  el.className='cm';el.tabIndex=-1;el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Карта города');
  el.innerHTML=`<canvas tabindex="0" aria-label="Карта: стрелки двигают, плюс и минус меняют масштаб"></canvas><div class="cm-z"><button type="button" data-cm-in aria-label="Приблизить">+</button><button type="button" data-cm-out aria-label="Отдалить">−</button><button type="button" class="t" data-cm-home>К дому</button><button type="button" class="t" data-cm-city>Весь город</button></div>
    <div class="cm-p"><button type="button" class="cm-g" data-cm-min aria-label="Свернуть или развернуть список"></button><div class="cm-h"><div><h2 data-cm-title></h2><p data-cm-sub></p></div><button type="button" class="cm-x" data-cm-close>Закрыть</button></div><div data-cm-sel></div><div class="cm-c" role="group" aria-label="Виды ориентиров"></div><ul class="cm-l" aria-label="Ориентиры по расстоянию"></ul></div>
    <div class="cm-f">© участники <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></div>`;
  document.body.appendChild(el);const $=s=>el.querySelector(s),cv=$('canvas'),g=cv.getContext('2d');
  const st={x:0,z:0,s:0.3,kinds:new Set(),sel:-1,bld:null,cx:cx?cx.id:null,ready:false};
  let raf=0,W=0,H=0,dpr=1,sh=[],wins=[],home=null,moving=0,hits=[],alive=true;
  const px=(x,z)=>[(x-st.x)*st.s+W/2,(z-st.z)*st.s+H/2];
  /** Свободная от панели область: центр и размеры, чтобы дом и ориентиры не прятались под списком. */
  const free=()=>{const p=$('.cm-p').getBoundingClientRect();return W>719?{x:p.right+(W-p.right)/2,y:H/2,w:W-p.right-90,h:H-90}:{x:W/2,y:p.top/2+10,w:W-50,h:p.top-90};};
  function view(x,z,s){const f=free();st.s=cl(s,0.02,5);st.x=x-(f.x-W/2)/st.s;st.z=z-(f.y-H/2)/st.s;ask();}
  function fit(P){const x0=Math.min(...P.map(p=>p[0])),x1=Math.max(...P.map(p=>p[0])),z0=Math.min(...P.map(p=>p[1])),z1=Math.max(...P.map(p=>p[1])),f=free();view((x0+x1)/2,(z0+z1)/2,Math.min(1.2,f.w/Math.max(60,x1-x0)*0.86,f.h/Math.max(60,z1-z0)*0.8));}
  const ask=()=>{if(!raf&&alive)raf=requestAnimationFrame(()=>{raf=0;draw();});};
  function size(){W=el.clientWidth;H=el.clientHeight;dpr=Math.min(2,devicePixelRatio||1);cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);ask();}
  /* ---------- отрисовка ---------- */
  function draw(){
    if(!alive||!W)return;const s=st.s,x0=st.x-W/2/s,x1=st.x+W/2/s,z0=st.z-H/2/s,z1=st.z+H/2/s,vis=b=>b[1]>x0&&b[0]<x1&&b[3]>z0&&b[2]<z1;
    g.setTransform(dpr,0,0,dpr,0,0);g.fillStyle=PAL.ground;g.fillRect(0,0,W,H);if(!D||!st.ready)return;
    g.setTransform(dpr*s,0,0,dpr*s,dpr*(W/2-st.x*s),dpr*(H/2-st.z*s));g.lineJoin=g.lineCap='round';
    const add=(P,close)=>{g.moveTo(P[0],P[1]);for(let i=2;i<P.length;i+=2)g.lineTo(P[i],P[i+1]);if(close)g.closePath();};
    const fill=(L,c)=>{g.beginPath();let n=0;L.forEach(a=>{if(vis(a.bb)){a.rings.forEach(r=>add(r,true));n++;}});if(n){g.fillStyle=c;g.fill('evenodd');}};
    const by=(L,k)=>L.filter(a=>a.kind===k);
    if(!D._a)D._a=[3,2,0,1].map(k=>by(D.areas,k)),D._s=[2,4,1].map(k=>by(D.surf,k)),D._r=[4,3,2,1,0].map(k=>D.roads.filter(r=>r.cls===k)),D._l=[9,8,7,6,5].map(k=>D.lines.filter(r=>r.cls===k));
    [PAL.built,PAL.wood,PAL.park].forEach((c,i)=>fill(D._a[i],c));
    if(s>0.2){fill(D._s[0],PAL.wood);fill(D._s[1],PAL.sport);}
    fill(D._a[3],PAL.water);if(s>0.2)fill(D._s[2],PAL.water);
    const line=(L,c,w,dash)=>{g.beginPath();let n=0;L.forEach(a=>{if(vis(a.bb)){add(a.P);n++;}});if(!n)return;g.strokeStyle=c;g.lineWidth=w;g.setLineDash(dash||[]);g.stroke();g.setLineDash([]);};
    D.rivers.forEach(r=>{if(vis(r.bb)&&(s>0.06||r.w>8)){g.beginPath();add(r.P);g.strokeStyle=PAL.water;g.lineWidth=Math.max(r.w,1.2/s);g.stroke();}});
    // проезды и дорожки
    if(s>0.45){if(s>0.9){line(D._l[2],'#d8d2c6',Math.max(1.6,1/s),[4,3]);line(D._l[0],'#d8d2c6',Math.max(1.4,1/s),[4,3]);}line(D._l[4],'#dcd6ca',Math.max(5.4,1.8/s));line(D._l[3],'#e6e0d4',Math.max(6,1.8/s));line(D._l[4],'#fff',Math.max(4,1/s));}
    // свои проезды, аллеи и скверы ЖК
    plan(s);
    line(D.rail,PAL.rail,Math.max(3,1.6/s));if(s>0.12)line(D.rail,'#fff',Math.max(1.6,0.8/s),[14,14]);
    const mw=[2.6,2.2,1.5,1.0,0.6],min=[0,0.026,0.05,0.1,0.2];
    [0,1].forEach(pass=>D._r.forEach((L,i)=>{const k=4-i;if(s<min[k])return;const w=Math.max(RW[k],mw[k]/s*(k<3?1.6:1.3)),big=k<2;if(pass===0)line(L,big?'#dfa94a':'#d5cfc2',w+Math.max(1.6,1.5/s));else line(L,big?'#ffdf8c':k===2?'#fff3cf':'#fff',w);}));
    // дома города
    const near=s>1.05;if(s>0.3){const T=[[],[],[]];D.houses.forEach(h=>{if(vis(h.bb))T[h.h>=14?2:h.kind===5||h.h<6?0:1].push(h);});
      if(near)solids(T[0].concat(T[1],T[2]).map(h=>({P:h.P,h:h.h,c:h.h>=14?0:h.h<6?2:1})),x0,x1,z0,z1);
      else T.forEach((L,i)=>{if(!L.length)return;g.beginPath();L.forEach(h=>add(h.P,true));g.fillStyle=['#ddd6c8','#d3cabb','#c9bdac'][i];g.fill();if(s>0.6){g.strokeStyle='#bdb2a0';g.lineWidth=0.7/s;g.stroke();}});}
    // корпуса ЖК
    if(s>0.045){const L=[];sh.forEach(c=>c.list.forEach(b=>b.secs.forEach(q=>L.push({P:q.P,h:q.h,c:b.b.id===(st.bld||o.building&&o.building.id)?5:c.c.id===st.cx?4:3}))));if(near)solids(L,x0,x1,z0,z1);else L.forEach(q=>{g.beginPath();add(q.P,true);g.fillStyle=TOP[q.c];g.fill();g.strokeStyle='#2b2f77';g.lineWidth=0.8/s;g.stroke();});}
    g.setTransform(dpr,0,0,dpr,0,0);overlay(s);}
  const TOP=['#d6cbbb','#e0d8cb','#e8e1d5','#a5b0ea','#6f78e8','#ff8a3d'],SIDEC=['#b3a692','#c3b8a6','#cfc6b6','#7a86cc','#4950bd','#cf5f18'];
  /** Объёмные дома: крыша сдвинута от центра экрана пропорционально высоте, стены — между контурами. */
  function solids(L,x0,x1,z0,z1){
    const cam=700/st.s*Math.max(1,H/900),cx0=st.x,cz0=st.z;L.forEach(q=>{const b=q.P;q.d=Math.hypot(b[0]-cx0,b[1]-cz0);q.k=q.h/Math.max(60,cam-q.h);});L.sort((a,b)=>b.d-a.d||a.h-b.h);
    L.forEach(q=>{const P=q.P,n=P.length,k=q.k,t=new Float32Array(n);for(let i=0;i<n;i+=2){t[i]=P[i]+(P[i]-cx0)*k;t[i+1]=P[i+1]+(P[i+1]-cz0)*k;}
      g.beginPath();for(let i=0;i<n;i+=2){const j=(i+2)%n;g.moveTo(P[i],P[i+1]);g.lineTo(P[j],P[j+1]);g.lineTo(t[j],t[j+1]);g.lineTo(t[i],t[i+1]);g.closePath();}g.fillStyle=SIDEC[q.c];g.fill('nonzero');
      g.beginPath();g.moveTo(t[0],t[1]);for(let i=2;i<n;i+=2)g.lineTo(t[i],t[i+1]);g.closePath();g.fillStyle=TOP[q.c];g.fill();g.strokeStyle=SIDEC[q.c];g.lineWidth=0.7/st.s;g.stroke();});}
  /** Внутренние улицы, аллеи и скверы ЖК из объектов района. */
  function plan(s){if(s<0.12)return;
    // дворы очередей
    sh.forEach(c=>{if(!c.yards){const m=new Map();c.list.forEach(b=>{if(!b.b.phase)return;const q=m.get(b.b.phase)||[1e9,-1e9,1e9,-1e9];b.secs.forEach(v=>{for(let i=0;i<8;i+=2){q[0]=Math.min(q[0],v.P[i]);q[1]=Math.max(q[1],v.P[i]);q[2]=Math.min(q[2],v.P[i+1]);q[3]=Math.max(q[3],v.P[i+1]);}});m.set(b.b.phase,q);});c.yards=c.c.geo.northDeg?[]:[...m.values()];}
      g.fillStyle='#e0edd2';c.yards.forEach(q=>g.fillRect(q[0]+4,q[2]+4,q[1]-q[0]-8,q[3]-q[2]-8));});
   const K={lane:'#fff',driveway:'#fff',promenade:'#eadfca',alley:'#d9ecc8',park:PAL.park,sports:PAL.sport,courtyard:null,guest_parking:'#e1ddd4'};
    sh.forEach(c=>{const F=c.F;(c.c.env||[]).forEach(e=>{const col=K[e.type];if(!col||!e.w||!e.d)return;const a=(+e.rot||0)*R,co=Math.cos(a),si=Math.sin(a),P=[[-e.w/2,-e.d/2],[e.w/2,-e.d/2],[e.w/2,e.d/2],[-e.w/2,e.d/2]].map(p=>F.at(e.x+p[0]*co+p[1]*si,e.z-p[0]*si+p[1]*co));
      g.beginPath();P.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.closePath();g.fillStyle=col;g.fill();if(e.type==='lane'){g.strokeStyle='#d5cfc2';g.lineWidth=1.2;g.stroke();}});});}
  const font=(n,w)=>`${w||600} ${n}px Manrope, "Segoe UI", system-ui, sans-serif`;
  function text(t,x,y,o2){g.font=font(o2.n||12,o2.w);g.textAlign=o2.al||'center';g.textBaseline='middle';g.lineJoin='round';g.strokeStyle=o2.halo||'rgba(255,255,255,.92)';g.lineWidth=o2.hw||3.5;g.strokeText(t,x,y);g.fillStyle=o2.c||'#3b4252';g.fillText(t,x,y);}
  function overlay(s){
    hits=[];const used=[],room=(x,y,w,h)=>{if(x+w<0||x-w>W||y+h<0||y-h>H)return false;for(const q of used)if(Math.abs(q[0]-x)<q[2]+w&&Math.abs(q[1]-y)<q[3]+h)return false;used.push([x,y,w,h]);return true;};
    const f=free(),stp=[50,100,200,500,1000,2000,5000,10000].find(v=>v*s>=70)||10000,bx=W>719?f.x-stp*s/2:W-stp*s-16,byy=W>719?H-24:$('.cm-p').getBoundingClientRect().top-16;used.push([bx+stp*s/2,byy-6,stp*s/2+6,14]);
    // маршрут или прямая до выбранного ориентира
    if(st.sel>=0){const t=st.t,l=D.landmarks[st.sel],a=px(home[0],home[1]),b=px(l[2],l[3]);g.lineCap=g.lineJoin='round';
      const P=t.path?[home,...pairs(t.path),[l[2],l[3]]].map(p=>px(p[0],p[1])):[a,b];
      [['#fff',9],['#2563eb',5]].forEach(([c,w])=>{g.beginPath();P.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.strokeStyle=c;g.lineWidth=w;if(!t.path&&w===5)g.setLineDash([2,10]);g.stroke();g.setLineDash([]);});}
    // стороны окон квартиры
    wins.forEach(w=>{const p=px(w.x,w.z),r=cl(170*s,54,120),a=(w.az-90)*R,q=g.createRadialGradient(p[0],p[1],2,p[0],p[1],r);q.addColorStop(0,'rgba(255,122,30,.75)');q.addColorStop(1,'rgba(255,122,30,.12)');g.beginPath();g.moveTo(p[0],p[1]);g.arc(p[0],p[1],r,a-0.72,a+0.72);g.closePath();g.fillStyle=q;g.fill();g.strokeStyle='rgba(200,80,0,.75)';g.lineWidth=1.5;g.stroke();});
    // ориентиры: сначала выбранный, затем ближние
    const order=st.list.slice();if(st.sel>=0){order.splice(order.indexOf(st.sel),1);order.unshift(st.sel);}
    // метка дома
    const hp=px(home[0],home[1]);{const t=o.unit?(o.label||'Квартира'):cx.name;g.font=font(13.5,800);const w=g.measureText(t).width/2+13,y=hp[1]-34;used.push([hp[0],y,w,16],[hp[0],hp[1]-8,12,14]);g.beginPath();g.moveTo(hp[0],hp[1]-4);g.lineTo(hp[0]-8,y+13);g.lineTo(hp[0]+8,y+13);g.closePath();g.fillStyle='#4338ca';g.fill();rr(hp[0]-w,y-15,w*2,30,11);g.fillStyle='#4338ca';g.fill();g.strokeStyle='#fff';g.lineWidth=2;g.stroke();g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';g.fillText(t,hp[0],y+0.5);g.beginPath();g.arc(hp[0],hp[1],5,0,7);g.fillStyle='#4338ca';g.fill();g.stroke();}
    // другие ЖК проекта
    sh.forEach(c=>{if(c.c.id===cx.id)return;const p=px(c.o[0],c.o[1]),t=c.c.name.replace(/^ЖК /,'').replace(/[«»]/g,'');if(s<0.1&&Math.hypot(p[0]-hp[0],p[1]-hp[1])<60)return;g.font=font(12.5,800);const w=g.measureText(t).width/2+10;if(!room(p[0],p[1],w,14))return;rr(p[0]-w,p[1]-13,w*2,26,10);g.fillStyle='#fff';g.fill();g.strokeStyle='#4338ca';g.lineWidth=1.8;g.stroke();g.fillStyle='#312e81';g.fillText(t,p[0],p[1]+0.5);hits.push({x:p[0],y:p[1],w,h:16,cx:c.c.id});});
    // число квартир по фильтру на корпусах
    if(s>0.55)sh.forEach(c=>c.list.forEach(b=>{const n=o.counts&&o.counts[b.b.id];if(!n)return;const p=px(b.c[0],b.c[1]),t=String(n);g.font=font(12,800);const w=Math.max(11,g.measureText(t).width/2+7);if(!room(p[0],p[1],w,10))return;rr(p[0]-w,p[1]-11,w*2,22,11);g.fillStyle='#065f46';g.fill();g.fillStyle='#fff';g.fillText(t,p[0],p[1]+0.5);}));
    order.forEach(i=>{const l=D.landmarks[i],p=px(l[2],l[3]),on=i===st.sel;if(p[0]<-40||p[0]>W+40||p[1]<-40||p[1]>H+40)return;const r=on?15:11;if(!on&&!room(p[0],p[1],r,r))return;if(on)used.push([p[0],p[1],r,r]);
      g.beginPath();g.arc(p[0],p[1],r,0,7);g.fillStyle=COL[l[0]];g.fill();g.strokeStyle='#fff';g.lineWidth=2.2;g.stroke();g.save();const k=(on?17:13)/24;g.translate(p[0]-12*k,p[1]-12*k);g.scale(k,k);g.strokeStyle='#fff';g.lineWidth=2.4;g.lineJoin=g.lineCap='round';g.stroke(paths[l[0]]);g.restore();
      hits.push({x:p[0],y:p[1],w:18,h:18,i});g.font=font(12.5,700);const w=g.measureText(l[1]).width;
      if(room(p[0]+r+5+w/2,p[1],w/2+2,8))text(l[1],p[0]+r+5,p[1],{al:'left',n:12.5,w:700,c:COL[l[0]]});else if(room(p[0],p[1]+r+10,w/2+2,8))text(l[1],p[0],p[1]+r+10,{n:12.5,w:700,c:COL[l[0]]});});
    if(s>0.5)D.stops.forEach(q=>{const p=px(q[1],q[2]);if(p[0]<0||p[0]>W||p[1]<0||p[1]>H||!room(p[0],p[1],7,7))return;rr(p[0]-7,p[1]-7,14,14,4);g.fillStyle='#0e7490';g.fill();g.fillStyle='#fff';g.font=font(10,800);g.textAlign='center';g.textBaseline='middle';g.fillText('A',p[0],p[1]+0.5);
      if(s>0.85){g.font=font(11.5);const w=g.measureText(q[0]).width;if(room(p[0]+11+w/2,p[1],w/2+2,7))text(q[0],p[0]+11,p[1],{al:'left',n:11.5,c:'#0e7490'});}});
    const scale=()=>{g.lineCap='round';g.strokeStyle='#fff';g.lineWidth=5;g.beginPath();g.moveTo(bx,byy);g.lineTo(bx+stp*s,byy);g.stroke();g.strokeStyle='#3b4252';g.lineWidth=2;g.stroke();text(stp<1000?stp+' м':stp/1000+' км',bx+stp*s/2,byy-11,{n:11.5});};scale();
    if(moving)return;
    if(s<0.12)D.districts.forEach(q=>{const p=px(q[1],q[2]),t=q[0].toUpperCase();g.font=font(12,700);const w=g.measureText(t).width/2+4;if(room(p[0],p[1],w,9))text(t,p[0],p[1],{n:12,w:700,c:'#7b7466'});});
    // названия улиц — вдоль самого длинного отрезка, не чаще раза на 260 px
    const seen={},lim=[0.03,0.045,0.13,0.4,0.62];[4,3,2,1,0].forEach(i=>{const k=4-i;if(s<lim[k])return;D._r[i].forEach(q=>{if(!q.name)return;if(!q.m)q.m=longest(q.P);const m=q.m,p=px(m[0],m[1]);if(p[0]<20||p[0]>W-20||p[1]<20||p[1]>H-20)return;const t=D.names[q.name-1],fs=k<2?12.5:11.5;g.font=font(fs);const w=g.measureText(t).width;if(m[3]*s<w*0.8)return;
      if((seen[t]||[]).some(c=>Math.hypot(c[0]-p[0],c[1]-p[1])<260))return;let a=m[2];if(a>Math.PI/2)a-=Math.PI;if(a<-Math.PI/2)a+=Math.PI;const hw=Math.abs(Math.cos(a))*w/2+6,hh=Math.abs(Math.sin(a))*w/2+6;if(!room(p[0],p[1],hw,hh))return;(seen[t]=seen[t]||[]).push(p);g.save();g.translate(p[0],p[1]);g.rotate(a);text(t,0,0,{n:fs,c:k<2?'#6b5320':'#5b6270'});g.restore();});});
    if(s>1.7)D.houses.forEach(h=>{if(!h.num||!h.name)return;const x=(h.bb[0]+h.bb[1])/2,z=(h.bb[2]+h.bb[3])/2,p=px(x,z);if(p[0]<0||p[0]>W||p[1]<0||p[1]>H||(h.bb[1]-h.bb[0])*s<18)return;if(room(p[0],p[1],8,6))text(h.num,p[0],p[1],{n:10.5,c:'#6b6252',hw:2.4});});}
  const pairs=P=>{const q=[];for(let i=0;i<P.length;i+=2)q.push([P[i],P[i+1]]);return q;};
  function rr(x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();}
  /** Самый длинный почти прямой участок линии: [x, z, угол, длина]. */
  function longest(P){let b=[P[0],P[1],0,0];for(let i=0;i+3<P.length;i+=2){let L=0;const a=Math.atan2(P[i+3]-P[i+1],P[i+2]-P[i]);for(let j=i;j+3<P.length;j+=2){const q=Math.atan2(P[j+3]-P[j+1],P[j+2]-P[j]);if(Math.abs(Math.atan2(Math.sin(q-a),Math.cos(q-a)))>0.16)break;L+=Math.hypot(P[j+2]-P[j],P[j+3]-P[j+1]);if(L>b[3])b=[(P[i]+P[j+2])/2,(P[i+1]+P[j+3])/2,a,L];}}return b;}
  const paths={};Object.keys(ICO).forEach(k=>{paths[k]=new Path2D(ICO[k]);});
  /* ---------- список и выбор ---------- */
  function lists(){
    const all=D.landmarks.map((l,i)=>i).filter(i=>!st.kinds.size||st.kinds.has(D.landmarks[i][0]));st.dist=st.dist||D.landmarks.map((l,i)=>target(cx,i,home));
    st.list=all.sort((a,b)=>st.dist[a].road-st.dist[b].road);
    $('.cm-c').innerHTML=Object.entries(D.kinds).map(([k,t])=>`<button type="button" data-cm-kind="${k}" aria-pressed="${st.kinds.has(k)}"><i style="background:${COL[k]}"></i>${esc(t)}</button>`).join('');
    $('.cm-l').innerHTML=st.list.map(i=>{const l=D.landmarks[i],t=st.dist[i];return `<li><button type="button" data-cm-i="${i}" aria-pressed="${i===st.sel}"><svg viewBox="0 0 24 24" style="background:${COL[l[0]]}" aria-hidden="true"><path d="${ICO[l[0]]}"/></svg><span>${esc(l[1])}</span><small><b>${km(t.road)}</b>${hm(t.min)}</small></button></li>`;}).join('');}
  /** Окна квартиры, обращённые к точке: отклонение от нормали не больше 60°. */
  const looks=az=>wins.some(w=>Math.abs((az-w.az+540)%360-180)<=60);
  function card(){
    const box=$('[data-cm-sel]');if(st.sel>=0){const l=D.landmarks[st.sel],t=st.t,ft=t.foot!=null&&t.foot<6000?Math.round(t.foot/80):0;
      box.innerHTML=`<div class="cm-s" data-cm-card="landmark" role="status"><b>${esc(l[1])}</b><dl><div><dt>${t.exact?'По дорогам':'Примерно'}</dt><dd>${km(t.road)}</dd></div><div><dt>На машине</dt><dd>${hm(t.min)}</dd></div>${ft?`<div><dt>Пешком</dt><dd>${hm(ft)}</dd></div>`:''}</dl><span>На ${side(t.az)} от дома, по прямой ${km(t.line)}.${wins.length?(looks(t.az)?' Окна квартиры выходят в эту сторону.':' Окна квартиры выходят в другую сторону.'):''} Время без пробок.</span></div>`;return;}
    if(st.pick){const c=o.complexes.find(q=>q.id===st.pick.cx),b=st.pick.b,s=b&&o.stats?o.stats(b):'';
      box.innerHTML=`<div class="cm-s" data-cm-card="${b?'building':'complex'}" role="status"><b>${esc(b?b.name:c.name)}</b><span>${b?`Этажей: ${b.floors}`:`Корпусов: ${res(c).length}`}${s?'. '+esc(s):''}</span>${o.onOpen3d?`<button type="button" class="cm-a" data-cm-open>${b?'Показать корпус в 3D':'Открыть ЖК в 3D'}</button>`:''}</div>`;return;}
    box.innerHTML='';}
  function select(i){st.sel=i===st.sel?-1:i;st.pick=null;st.bld=null;st.t=st.sel>=0?st.dist[st.sel]:null;lists();card();if(st.sel>=0){const l=D.landmarks[st.sel],P=st.t.path?pairs(st.t.path):[];fit([home,[l[2],l[3]],...P]);const e=$(`[data-cm-i="${i}"]`);if(e)e.scrollIntoView({block:'nearest'});}else ask();}
  function pick(p){st.sel=-1;st.t=null;st.pick=p;st.bld=p&&p.b?p.b.id:null;lists();card();ask();}
  function tap(x,y){
    const h=hits.filter(q=>Math.abs(q.x-x)<=q.w+4&&Math.abs(q.y-y)<=q.h+4).sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];if(h)return h.cx?pick({cx:h.cx}):select(h.i);
    const wx=(x-W/2)/st.s+st.x,wz=(y-H/2)/st.s+st.z;for(const c of sh)for(const b of c.list)if(b.secs.some(q=>inside(q.P,wx,wz)))return pick({cx:c.c.id,b:b.b});
    if(st.sel>=0||st.pick){st.sel=-1;st.t=null;pick(null);}}
  const inside=(P,x,z)=>{let r=false;for(let i=0,j=P.length-2;i<P.length;j=i,i+=2)if(P[i+1]>z!==P[j+1]>z&&x<(P[j]-P[i])*(z-P[i+1])/(P[j+1]-P[i+1])+P[i])r=!r;return r;};
  /* ---------- управление ---------- */
  function zoom(k,x,y){x=x==null?free().x:x;y=y==null?free().y:y;const wx=(x-W/2)/st.s+st.x,wz=(y-H/2)/st.s+st.z;st.s=cl(st.s*k,0.02,5);st.x=wx-(x-W/2)/st.s;st.z=wz-(y-H/2)/st.s;keep();ask();}
  const keep=()=>{const b=D&&D.bounds;if(b){st.x=cl(st.x,b[0],b[1]);st.z=cl(st.z,b[2],b[3]);}};
  const pts=new Map();let pinch=0,trail=0,mt=0;
  const settle=()=>{clearTimeout(mt);moving=1;mt=setTimeout(()=>{moving=0;ask();},110);};
  cv.addEventListener('pointerdown',e=>{pts.set(e.pointerId,[e.clientX,e.clientY]);try{cv.setPointerCapture(e.pointerId);}catch(x){}pinch=0;if(pts.size===1)trail=0;});
  cv.addEventListener('pointermove',e=>{const p=pts.get(e.pointerId);if(!p){cv.style.cursor=hits.some(q=>Math.abs(q.x-e.clientX)<q.w&&Math.abs(q.y-e.clientY)<q.h)?'pointer':'';return;}
    const d=[e.clientX-p[0],e.clientY-p[1]];pts.set(e.pointerId,[e.clientX,e.clientY]);trail+=Math.hypot(d[0],d[1]);if(trail<4)return;
    if(pts.size>1){const v=[...pts.values()],l=Math.hypot(v[0][0]-v[1][0],v[0][1]-v[1][1]),mx=(v[0][0]+v[1][0])/2,my=(v[0][1]+v[1][1])/2;st.x-=d[0]/2/st.s;st.z-=d[1]/2/st.s;if(pinch)zoom(l/pinch,mx,my);pinch=l;}
    else{st.x-=d[0]/st.s;st.z-=d[1]/st.s;keep();}settle();ask();});
  const up=e=>{const had=pts.delete(e.pointerId);pinch=0;if(had&&e.type==='pointerup'&&!pts.size&&trail<6&&st.ready)tap(e.clientX,e.clientY);};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  cv.addEventListener('wheel',e=>{e.preventDefault();if(!st.ready)return;settle();zoom(Math.exp(-cl(e.deltaY,-120,120)*0.0024),e.clientX,e.clientY);},{passive:false});
  cv.addEventListener('dblclick',e=>{if(st.ready)zoom(1.8,e.clientX,e.clientY);});
  el.addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;const d=t.dataset;
    if('cmClose'in d)api.close();else if(!st.ready)return;else if('cmIn'in d)zoom(1.6);else if('cmOut'in d)zoom(1/1.6);else if('cmHome'in d)start();else if('cmCity'in d)fit([[-10500,-9500],[5500,8800]]);
    else if('cmMin'in d){const p=$('.cm-p');p.toggleAttribute('data-min');ask();}
    else if(d.cmKind){st.kinds.has(d.cmKind)?st.kinds.delete(d.cmKind):st.kinds.add(d.cmKind);if(st.sel>=0&&st.kinds.size&&!st.kinds.has(D.landmarks[st.sel][0])){st.sel=-1;st.t=null;card();}lists();ask();const f=$(`[data-cm-kind="${d.cmKind}"]`);if(f)f.focus({preventScroll:true});}
    else if(d.cmI!=null){select(+d.cmI);const f=$(`[data-cm-i="${d.cmI}"]`);if(f)f.focus({preventScroll:true});}
    else if('cmOpen'in d){const p=st.pick;api.close();o.onOpen3d(p.cx,p.b?p.b.id:null);}});
  const key=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();api.close();return;}
    if(e.key==='Tab'){const f=[...el.querySelectorAll('button,canvas,a')].filter(q=>q.offsetParent!==null),i=f.indexOf(document.activeElement);e.preventDefault();f[(i+(e.shiftKey?-1:1)+f.length)%f.length].focus();return;}
    if(document.activeElement!==cv||!st.ready)return;const K={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(K){e.preventDefault();st.x+=K[0]*80/st.s;st.z+=K[1]*80/st.s;keep();ask();}else if(e.key==='+'||e.key==='='){e.preventDefault();zoom(1.4);}else if(e.key==='-'){e.preventDefault();zoom(1/1.4);}};
  document.addEventListener('keydown',key,true);const ro=typeof ResizeObserver!=='undefined'?new ResizeObserver(size):null;if(ro)ro.observe(el);else addEventListener('resize',size);
  /** Начальный вид: дом и ближайшие ориентиры. */
  function start(){if(st.sel>=0)select(st.sel);const n=st.dist.map((t,i)=>i).sort((a,b)=>st.dist[a].line-st.dist[b].line).slice(0,3).map(i=>D.landmarks[i]);const r=Math.min(2600,Math.max(1100,...n.map(l=>Math.hypot(l[2]-home[0],l[3]-home[1]))));const f=free();view(home[0],home[1],Math.min(f.w,f.h)/2/r*0.92);}
  const api={state:st,element:el,select,view,project:px,get list(){return st.list;},get hits(){return hits;},windows:()=>wins,
    close(){if(!alive)return;alive=false;if(cur===api)cur=null;cancelAnimationFrame(raf);clearTimeout(mt);document.removeEventListener('keydown',key,true);if(ro)ro.disconnect();else removeEventListener('resize',size);el.remove();if(o.onClose)o.onClose();if(prev&&prev.focus&&document.contains(prev))prev.focus();}};
  cur=api;size();$('[data-cm-title]').textContent=o.unit?(o.label||'Квартира на карте'):(cx?cx.name:'Карта');$('[data-cm-sub]').textContent='Загружаем карту…';$('[data-cm-close]').focus();
  const fail=t=>{$('[data-cm-sub]').textContent=t;$('.cm-z').style.display='none';st.failed=true;};
  api.ready=load().then(()=>{if(!alive)return;const p=cx&&place(cx.geo,D);if(!p)return fail('У этого ЖК не указаны координаты. Их задают в админке: ЖК, широта и долгота.');if(!p.inside)return fail(`Карта для этого адреса ещё не загружена: пока есть только ${D.city}.`);
    sh=o.complexes.filter(c=>{const q=place(c.geo,D);return q&&q.inside;}).map(c=>({c,F:frame(c.geo,D),list:shapes(c,D),o:centre(c,D)}));
    if(o.unit&&o.building){wins=facing(o.unit,o.building,cx,D,o.buildings||cx.buildings);const b=shapes({geo:cx.geo,buildings:[o.building]},D)[0],xs=(o.unit.plan||[[0,0]]).map(q=>q[0]),zs=(o.unit.plan||[[0,0]]).map(q=>q[1]);home=b.at((Math.min(...xs)+Math.max(...xs))/2,(Math.min(...zs)+Math.max(...zs))/2);}else home=centre(cx,D);
    st.ready=true;const near=D.stops.map(q=>[q[0],Math.hypot(q[1]-home[0],q[2]-home[1])]).sort((a,b)=>a[1]-b[1])[0];
    const w=[...new Set(wins.map(q=>side(q.az)))];$('[data-cm-sub]').textContent=[o.sub||'',o.unit?(w.length?'Окна на '+w.join(' и ')+' — оранжевый сектор':''):'',near&&near[1]<2500?`Остановка «${near[0]}» — ${km(near[1]*1.25)}`:''].filter(Boolean).join('. ')+'.';
    if(D.siteNote&&D.sites.some(q=>Math.hypot(q[0]-home[0],q[1]-home[1])<600))$('.cm-f').insertAdjacentText('beforeend',' · '+D.siteNote);
    lists();start();},e=>{if(alive)fail(e.message||'Карта не загрузилась');});
  return api;}
Z.cityMap={AREA,covers,load,open,place,frame,target,facing,shapes,centre,km,hm,side,COL,current:()=>cur,get data(){return D;},source:null};
})(typeof globalThis!=='undefined'?globalThis:this);
