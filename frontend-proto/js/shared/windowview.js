/* shared/windowview.js — «Вид из окна» (этап 16): камера сцены встаёт в окно выбранной комнаты на высоте глаз; осмотр — перетаскиванием, зум — колесом или щипком.
   Окно и подписи — свой слой поверх сцены, один для прототипа и React. Комнаты и окна — из раскладки ZHK3D.interior.layout.
     windows(u,b,geo,baseY,buildings) → [{room, wall, pos:[x,y,z], n:[nx,nz], az, side, w}] — по одному, самому широкому, окну на комнату и сторону
     open({unit,building,geo,label,camera,baseY,invalidate,onClose,views}) → {close, set(i), state}. Хозяин сцены на это время останавливает своё управление камерой. */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
const EYE=1.6,OUT=1.05,R=Math.PI/180;
const SIDE=['север','северо-восток','восток','юго-восток','юг','юго-запад','запад','северо-запад'];
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function floorY(u,b){const g=b.geometry||{},s=(g.sections||[]).find(x=>x.index===(u.section||1))||(g.sections||[])[0],fy=s&&s.floorY;if(fy&&fy.length)return fy[u.floor-1];const gh=g.groundFloorHeight||3,fh=g.floorHeight||3;return u.floor<=1?0:gh+(u.floor-2)*fh;}
function windows(u,b,geo,baseY,buildings){
  if(!Z.interior||!u.plan||!b)return[];const L=Z.interior.layout(u,b,'turnkey'),F=Z.roomLayout.frame(u),a=(+b.rot||0)*R,c=Math.cos(a),s=Math.sin(a),y=(baseY||0)+floorY(u,b)+EYE,best=new Map();
  const list=L.windows.length||!(L.entrance&&L.entrance.glass)?L.windows:[{wall:L.entrance.wall,a:L.entrance.c-L.entrance.w/2,b:L.entrance.c+L.entrance.w/2}]; // витрина коммерции
  // точка в окне: середина, а если её закрывает соседний корпус — открытая часть окна
  list.forEach(w=>[0.5,0.2,0.8].some(t=>{const m=w.a+(w.b-w.a)*t,hz=w.wall==='z0'||w.wall==='z1',mx=hz?m:w.wall==='x0'?0:L.W,mz=hz?(w.wall==='z0'?0:L.Dp):m;
    const r=L.rooms.find(q=>mx>q.x0-1e-6&&mx<q.x1+1e-6&&mz>q.z0-1e-6&&mz<q.z1+1e-6)||{id:-1,name:'Окно'};
    const [nx,nz]=F.dir(hz?0:w.wall==='x0'?-1:1,hz?(w.wall==='z0'?-1:1):0),at=F.at(mx,mz),lx=at[0]+nx*OUT,lz=at[1]+nz*OUT;
    const wn=[nx*c+nz*s,-nx*s+nz*c],az=((Math.atan2(wn[0],-wn[1])/R+((geo&&geo.northDeg)||0))%360+360)%360,key=r.id+w.wall,q={room:r.name,wall:w.wall,pos:[b.x+lx*c+lz*s,y,b.z-lx*s+lz*c],n:wn,az,side:SIDE[Math.round(az/45)%8],w:w.b-w.a};
    if(Z.market&&Z.market.walled(buildings,b.id,q.pos[0],q.pos[2],y-(baseY||0)))return false;
    if(!best.has(key)||best.get(key).w<q.w)best.set(key,q);return true;}));
  const ord=q=>/остиная|Студия|Торговый/.test(q.room)?0:/Мастер/.test(q.room)?1:/пальня/.test(q.room)?2:3,l=[...best.values()].sort((p,q)=>ord(p)-ord(q)),n={};
  l.forEach(q=>{n[q.room]=(n[q.room]||0)+1;});const i={};l.forEach(q=>{i[q.room]=(i[q.room]||0)+1;q.title=q.room+(n[q.room]>1?' '+i[q.room]:'');});return l;}
const CSS=`.wv{position:fixed;inset:0;z-index:90;touch-action:none;cursor:grab;outline:none;user-select:none;-webkit-user-select:none;font-family:inherit;color:#fff}.wv:active{cursor:grabbing}
.wv-fr{position:absolute;inset:0;pointer-events:none;border:clamp(8px,1.6vw,22px) solid #eef1f4;border-bottom-width:clamp(12px,2.4vw,34px);box-shadow:inset 0 0 0 2px #b9c2cc,inset 0 0 38px rgba(8,14,28,.35)}
.wv-top{position:absolute;left:calc(clamp(16px,2.6vw,38px) + env(safe-area-inset-left));right:calc(clamp(16px,2.6vw,38px) + env(safe-area-inset-right));top:calc(clamp(16px,2.6vw,38px) + env(safe-area-inset-top));display:flex;gap:10px;align-items:flex-start;justify-content:space-between;pointer-events:none}
.wv-t{background:rgba(10,15,30,.82);border-radius:16px;padding:10px 14px;font-size:13px;line-height:1.35;max-width:min(420px,70vw)}.wv-t b{display:block;font-size:15px}.wv-t span{color:#cbd5e1}
.wv-x{pointer-events:auto;flex:none;min-width:44px;height:44px;padding:0 14px;border-radius:14px;border:0;background:rgba(10,15,30,.82);color:#fff;font:700 14px inherit;font-family:inherit;cursor:pointer}
.wv-g{display:flex;gap:8px;pointer-events:none}.wv-x[aria-pressed=true]{background:#4f46e5}.wv-m{position:absolute;inset:0;pointer-events:none;overflow:hidden}.wv-l{position:absolute;transform:translate(-50%,-100%);white-space:nowrap;font-size:12.5px;font-weight:700}.wv-l span{display:block;background:rgba(10,15,30,.82);border-radius:10px;padding:5px 10px}.wv-l em{font-style:normal;font-weight:500;color:#cbd5e1;margin-left:3px}.wv-l b{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px}.wv-l i{position:absolute;left:50%;top:100%;width:1.5px;background:rgba(10,15,30,.6)}
.wv-bot{position:absolute;left:0;right:0;bottom:calc(clamp(22px,3.4vw,50px) + env(safe-area-inset-bottom));display:flex;justify-content:center;pointer-events:none;padding:0 clamp(16px,2.6vw,38px)}
.wv-r{pointer-events:auto;display:flex;gap:6px;overflow-x:auto;background:rgba(10,15,30,.82);border-radius:18px;padding:6px;max-width:100%}
.wv-b{flex:none;min-height:44px;padding:4px 14px;border-radius:13px;border:0;background:transparent;color:#cbd5e1;font-size:13px;font-weight:700;font-family:inherit;cursor:pointer;text-align:left}.wv-b small{display:block;font-weight:500;font-size:11px;opacity:.8}.wv-b[aria-pressed=true]{background:#6366f1;color:#fff}
.wv button:focus-visible{outline:2px solid #a5b4fc;outline-offset:2px}
body[data-window-view]>*:not(#stage):not(#root):not(.wv){visibility:hidden!important}body[data-window-view] [data-testid=showcase]>*:not([data-testid=scene]){visibility:hidden!important}body[data-window-view] [data-scene-labels]{visibility:hidden!important}`;
let cur=null;
function open(o){
  if(cur)cur.close();const list=windows(o.unit,o.building,o.geo,o.baseY,o.buildings);if(!list.length)return null;
  if(!document.getElementById('wv-css')){const s=document.createElement('style');s.id='wv-css';s.textContent=CSS;document.head.appendChild(s);}
  const cam=o.camera,keep={p:cam.position.clone(),q:cam.quaternion.clone(),fov:cam.fov,near:cam.near},prev=document.activeElement;
  const st={i:0,yaw:0,pitch:-4,fov:62},el=document.createElement('div');el.className='wv';el.tabIndex=-1;el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Вид из окна');
  el.innerHTML=`<div class="wv-fr"></div><div class="wv-top"><div class="wv-t" data-wv-title></div><button type="button" class="wv-x" data-wv-close>Закрыть</button></div><div class="wv-bot"><div class="wv-r" role="group" aria-label="Окна квартиры">${list.map((w,i)=>`<button type="button" class="wv-b" data-wv="${i}" aria-pressed="false">${esc(w.title)}<small>на ${esc(w.side)}</small></button>`).join('')}</div></div>`;
  document.body.appendChild(el);document.body.dataset.windowView='1';
  /* направления на ориентиры города (shared/citymap.js): подпись на линии горизонта с расстоянием; сам ориентир могут закрывать дома */
  const CM=Z.cityMap,marks=document.createElement('div');marks.className='wv-m';let lm=[],onLm=true;el.insertBefore(marks,el.querySelector('.wv-top'));
  if(CM&&CM.covers(o.geo))CM.load().then(D=>{if(cur!==api)return;const F=CM.frame(o.geo,D),a=((o.geo.northDeg)||0)*R,co=Math.cos(a),si=Math.sin(a);
    lm=D.landmarks.map(l=>{const dx=l[2]-F.p.x,dz=l[3]-F.p.z;return{t:l[1],c:CM.COL[l[0]],x:dx*co+dz*si,z:-dx*si+dz*co};});const b=document.createElement('button');b.type='button';b.className='wv-x';b.dataset.wvLm='';b.setAttribute('aria-pressed','true');b.textContent='Ориентиры';const x=el.querySelector('[data-wv-close]'),w=document.createElement('div');w.className='wv-g';x.replaceWith(w);w.append(b,x);apply();},()=>{});
  function drawMarks(){
    if(!lm.length||!onLm){marks.textContent='';return;}const w=list[st.i],W=innerWidth,H=innerHeight,v=cam.position.clone(),used=[],out=[];cam.updateMatrixWorld();
    lm.map(l=>({l,d:Math.hypot(l.x-w.pos[0],l.z-w.pos[2])})).filter(q=>q.d>250&&q.d<14000).sort((p,q)=>p.d-q.d).forEach(({l,d})=>{
      const k=Math.min(1,1500/d);v.set(w.pos[0]+(l.x-w.pos[0])*k,w.pos[1]+6,w.pos[2]+(l.z-w.pos[2])*k);const dx=v.x-w.pos[0],dz=v.z-w.pos[2],q=v.clone().applyMatrix4(cam.matrixWorldInverse);if(q.z>-1||dx*w.n[0]+dz*w.n[1]<=0)return;v.project(cam);
      const x=(v.x+1)/2*W,y=(1-v.y)/2*H,tw=l.t.length*7.4+58;if(used.length>9||x<tw/2+14||x>W-tw/2-14||y<90||y>H-120)return;let r=0;while(r<3&&used.some(u=>u[1]===r&&Math.abs(u[0]-x)<(u[2]+tw)/2))r++;if(r===3||y-46-r*34<86)return;used.push([x,r,tw]);
      out.push(`<div class="wv-l" style="left:${x.toFixed(1)}px;top:${(y-34-r*34).toFixed(1)}px"><i style="height:${26+r*34}px"></i><span><b style="background:${l.c}"></b>${esc(l.t)} <em>${CM.km(d)}</em></span></div>`);});
    marks.innerHTML=out.join('');}
  const apply=()=>{const w=list[st.i],base=Math.atan2(w.n[0],w.n[1]),a=base-st.yaw*R,p=st.pitch*R;cam.position.set(w.pos[0],w.pos[1],w.pos[2]);
    cam.lookAt(w.pos[0]+Math.sin(a)*Math.cos(p),w.pos[1]+Math.sin(p),w.pos[2]+Math.cos(a)*Math.cos(p));const asp=innerWidth/innerHeight,f=asp<1?Math.min(88,st.fov*1.25):st.fov;if(cam.fov!==f||cam.near!==0.2){cam.fov=f;cam.near=0.2;cam.updateProjectionMatrix();}drawMarks();if(o.invalidate)o.invalidate();};
  const set=i=>{st.i=i;st.yaw=0;st.pitch=o.unit.floor>5?-9:-4;const w=list[i],u=o.unit;el.querySelector('[data-wv-title]').innerHTML=`<b>Вид из окна · ${esc(w.title)}</b><span>${esc(o.label||'')}${o.label?' · ':''}${u.floor} этаж, окно на ${esc(w.side)}. Тяните, чтобы осмотреться</span>`;
    el.querySelectorAll('[data-wv]').forEach((b,k)=>b.setAttribute('aria-pressed',k===i));apply();};
  const cl=(v,a,b)=>Math.max(a,Math.min(b,v)),pts=new Map();let pinch=0;
  el.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;pts.set(e.pointerId,[e.clientX,e.clientY]);try{el.setPointerCapture(e.pointerId);}catch(x){}pinch=0;});
  el.addEventListener('pointermove',e=>{const p=pts.get(e.pointerId);if(!p)return;const d=[e.clientX-p[0],e.clientY-p[1]];pts.set(e.pointerId,[e.clientX,e.clientY]);
    if(pts.size>1){const v=[...pts.values()],l=Math.hypot(v[0][0]-v[1][0],v[0][1]-v[1][1]);if(pinch)st.fov=cl(st.fov*pinch/l,22,75);pinch=l;}
    else{const k=cam.fov/innerHeight;st.yaw=cl(st.yaw-d[0]*k,-78,78);st.pitch=cl(st.pitch+d[1]*k,-60,40);}apply();});
  const up=e=>{pts.delete(e.pointerId);pinch=0;};el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);
  el.addEventListener('wheel',e=>{e.preventDefault();st.fov=cl(st.fov*(e.deltaY>0?1.08:0.925),22,75);apply();},{passive:false});
  el.addEventListener('click',e=>{const b=e.target.closest('[data-wv]');if(b)set(+b.dataset.wv);else if(e.target.closest('[data-wv-close]'))api.close();else if(e.target.closest('[data-wv-lm]')){onLm=!onLm;e.target.closest('[data-wv-lm]').setAttribute('aria-pressed',onLm);drawMarks();}});
  const key=e=>{const K={ArrowLeft:[-6,0],ArrowRight:[6,0],ArrowUp:[0,5],ArrowDown:[0,-5]}[e.key];if(e.key==='Escape'){e.preventDefault();e.stopPropagation();api.close();}else if(K){e.preventDefault();e.stopPropagation();st.yaw=cl(st.yaw+K[0],-78,78);st.pitch=cl(st.pitch+K[1],-60,40);apply();}
    else if(e.key==='Tab'){const f=[...el.querySelectorAll('button')],i=f.indexOf(document.activeElement);e.preventDefault();f[(i+(e.shiftKey?-1:1)+f.length)%f.length].focus();}};
  document.addEventListener('keydown',key,true);addEventListener('resize',apply);
  const api={list,state:st,element:el,set,apply,close(){if(cur!==api)return;cur=null;document.removeEventListener('keydown',key,true);removeEventListener('resize',apply);el.remove();delete document.body.dataset.windowView;
    cam.position.copy(keep.p);cam.quaternion.copy(keep.q);cam.fov=keep.fov;cam.near=keep.near;cam.updateProjectionMatrix();if(o.onClose)o.onClose();if(o.invalidate)o.invalidate();if(prev&&prev.focus&&document.contains(prev))prev.focus();}};
  cur=api;if(o.onOpen)o.onOpen();set(0);el.querySelector('[data-wv-close]').focus();return api;}
Z.windowView={windows,open,current:()=>cur,EYE};
})(typeof globalThis!=='undefined'?globalThis:this);
