/* shared/roomlayout.js — раскладка комнат квартиры по размеру и типу: общая для 2D-плана (ui/plans.js) и 3D-вида в разрезе (shared/interior3d.js).
   Обычный скрипт: регистрирует ZHK3D.roomLayout = {frame, canon, TPL, SHORT, CORR, strip, roomsFor, doorsFor, entranceFor, windowsFor, winMarks}. Система координат — «вход сверху (v=0), фасад снизу (v=Dp)». */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
// Коридор — полоса CORR м во всю ширину между зоной у входа (прихожая, санузлы, гардероб) и комнатами у фасада; прихожая открыта в него,
// двери во все комнаты — только из коридора и прихожей (проходных комнат нет). top — у входа, bot — у фасада; вес — доля ширины.
const CORR=1.15;
const TPL={
  0:{top:[['Прихожая',1.2],['С/у',1.1],['Кухня',1.5]],bot:[['Студия',1]]},
  1:{top:[['Прихожая',1.2],['С/у',1.2],['Гардероб',0.8]],bot:[['Гостиная',1.35],['Кухня',1]]},
  2:{top:[['Прихожая',1.1],['С/у',1.1],['Кухня',1.8]],bot:[['Гостиная',1.2],['Спальня',1]]},
  3:{top:[['Прихожая',1],['С/у',0.9],['С/у',0.8],['Кухня',1.8]],bot:[['Гостиная',1.2],['Спальня',1],['Спальня',1]]},
  4:{top:[['Прихожая',1],['С/у',0.8],['С/у',0.8],['Кухня',1.8],['Гардероб',0.7]],bot:[['Гостиная',1.3],['Спальня',1],['Спальня',1],['Мастер-спальня',1.1]]}
};
/** Кухня-студия (контракт 1.12, Unit.kitchen = 'studio'): кухня объединена с гостиной, у фасада кухня-гостиная и спальня. */
const TPL_K={1:{top:[['Прихожая',1.2],['С/у',1.2],['Гардероб',0.8]],bot:[['Кухня-гостиная',1.35],['Спальня',1]]},
  2:{top:[['Прихожая',1.1],['С/у',1.1],['Гардероб',0.9]],bot:[['Кухня-гостиная',1.5],['Спальня',1]]}};
const SHORT={'Кухня-гостиная':'Кух.-гост.','Прихожая':'Прих.','Коридор':'Кор.','Гостиная':'Гост.','Спальня':'Спал.','Гардероб':'Гард.','Студия':'Студия','Кухня':'Кухня','С/у':'С/у','Торговый зал':'Торговый зал','Подсобное':'Подс.','Холл':'Холл','Столовая':'Столовая','Мастер-спальня':'Мастер','Детская':'Детская'};
function strip(list,u0,u1,v0,v1){const sum=list.reduce((a,x)=>a+x[1],0);let x=u0;
  return list.map(([n,w])=>{const w2=(u1-u0)*w/sum,r=[x,v0,x+w2,v1,n];x+=w2;return r;});}
/** Комнаты в канонической системе «вход сверху, фасад снизу»: [[u0,v0,u1,v1,имя]], размеры W×Dp (м). */
function roomsFor(u,W,Dp){
  if(u.category==='commercial')return[[0,0,W*0.7,Dp*0.28,'Подсобное'],[W*0.7,0,W,Dp*0.28,'С/у'],[0,Dp*0.28,W,Dp,'Торговый зал']];
  if(u.side==='through'||Dp>10){ // сквозная: двор — спальни, коридор, санузлы и холл, фасад — гостиная и столовая; холл соединяет коридор с обеими
    // квартира у начала корпуса: лестница справа — план зеркальный, вход в правом торце коридора
    const mirror=(u.facade||[]).some(f=>f.side==='start'),out=l=>{const r=mirror?l.map(([p,q,s,t,n])=>[W-s,q,W-p,t,n]):l;r.mirror=mirror;return r;};
    if(W<8.5){ // распашонка: две спальни во двор, гостиная и кухня на улицу; коридор — напротив межквартирного, холл посередине — из него двери и в кухню, и в гостиную
      const a=Dp*0.42,c=a+CORR,e=c+2.1;
      return out([...strip([['Спальня',1],['Спальня',1]],0,W,0,a),[0,a,W,c,'Коридор'],...strip([['С/у',1.75],['Холл',2.3],['Гардероб',2.55]],0,W,c,e),...strip([['Кухня',1],['Гостиная',1.35]],0,W,e,Dp)]);}
    const a=Dp*0.36,c=a+CORR,e=c+Dp*0.18;
    return out([...strip([['Спальня',1],['Спальня',1],['Мастер-спальня',1.2]],0,W,0,a),[0,a,W,c,'Коридор'],...strip([['С/у',0.9],['Гардероб',0.8],['Холл',1.4],['С/у',0.9]],0,W,c,e),...strip([['Гостиная',1.5],['Столовая',1]],0,W,e,Dp)]);}
  const t=u.kitchen==='studio'&&TPL_K[u.rooms|0]||TPL[Math.max(0,Math.min(4,u.rooms|0))],th=Math.min(2.2,Dp*0.3);let top=t.top,bot=t.bot;
  // широкая квартира: кухня — у фасада с окном, на её месте гардероб
  if(bot.length>1&&!bot.some(q=>/^Кухня/.test(q[0]))&&W/(bot.length+1)>=2.5){bot=[bot[0],['Кухня',0.9],...bot.slice(1)];top=top.filter(q=>q[0]!=='Кухня');if(!top.some(q=>q[0]==='Гардероб'))top=[...top,['Гардероб',0.9]];}
  return[...strip(top,0,W,0,th),[0,th,W,th+CORR,'Коридор'],...strip(bot,0,W,th+CORR,Dp)];
}
const isHall=n=>n==='Прихожая'||n==='Холл',isPass=n=>n==='Коридор'||isHall(n);
/** Двери квартиры по раскладке roomsFor: [{a,b (номера комнат: из коридора/прихожей → в комнату), axis, fixed, c, w, open}].
    open — прихожая и коридор одно помещение, стены между ними нет. */
function doorsFor(rooms){
  const E=1e-6,out=[],share=(A,B)=>{ // общая стена
    if(Math.abs(A[3]-B[1])<E||Math.abs(B[3]-A[1])<E){const f=Math.max(A[0],B[0]),t=Math.min(A[2],B[2]);return t-f>E?{axis:'x',fixed:Math.abs(A[3]-B[1])<E?A[3]:B[3],from:f,to:t}:null;}
    if(Math.abs(A[2]-B[0])<E||Math.abs(B[2]-A[0])<E){const f=Math.max(A[1],B[1]),t=Math.min(A[3],B[3]);return t-f>E?{axis:'z',fixed:Math.abs(A[2]-B[0])<E?A[2]:B[2],from:f,to:t}:null;}
    return null;};
  const pass=rooms.map((r,i)=>i).filter(i=>isPass(rooms[i][4])).sort((p,q)=>(rooms[q][4]==='Коридор')-(rooms[p][4]==='Коридор'));
  rooms.forEach((r,i)=>{
    if(r[4]==='Коридор')return;
    if(isHall(r[4])){const c=pass.find(k=>rooms[k][4]==='Коридор'),e=c!=null&&share(rooms[c],r);if(e)out.push({a:c,b:i,axis:e.axis,fixed:e.fixed,c:(e.from+e.to)/2,w:e.to-e.from,open:true});return;}
    for(const k of pass){const e=share(rooms[k],r);if(!e||e.to-e.from<0.9)continue;
      const wet=r[4]==='С/у',w=Math.min(wet||r[4]==='Гардероб'?0.8:0.9,e.to-e.from-0.2),narrow=wet&&Math.min(r[2]-r[0],r[3]-r[1])<1.9;
      out.push({a:k,b:i,axis:e.axis,fixed:e.fixed,c:narrow?e.to-w/2-0.1:(e.from+e.to)/2,w,open:false});break;}
  });
  return out;
}
/** Вход: стена квартиры ('z0' — у прихожей, 'x0' — торец коридора у сквозной) и центр двери. */
function entranceFor(rooms){
  const co=rooms.find(r=>r[4]==='Коридор'),pr=rooms.find(r=>r[4]==='Прихожая');
  return pr?{wall:'z0',c:(pr[0]+pr[2])/2}:co?{wall:rooms.mirror?'x1':'x0',c:(co[1]+co[3])/2}:null;
}
/** Метки окон по пролёту: ~1 окно на 2,9 м, как в 3D-модели. */
function winMarks(a,b){const n=Math.max(1,Math.round((b-a)/2.9)),bay=(b-a)/n,ww=Math.max(1.1,Math.min(2.4,bay*0.58)),o=[];for(let i=0;i<n;i++){const c=a+(i+0.5)*bay;o.push([c-ww/2,c+ww/2]);}return o;}
/** Окна фасада по комнатам: у каждой комнаты у стены v своё окно (шире 4,2 м — два), ни одно не попадает на перегородку. v — 0 или Dp. */
function windowsFor(rooms,v,a,b){
  const o=[];rooms.forEach(r=>{if(Math.abs(r[1]-v)>1e-6&&Math.abs(r[3]-v)>1e-6)return;
    const f=Math.max(a,r[0]),t=Math.min(b,r[2]),w=t-f;if(w<1.2)return;const n=w>4.2?2:1,bay=w/n,ww=Math.max(0.9,Math.min(2.1,bay*0.55));
    for(let i=0;i<n;i++){const c=f+(i+0.5)*bay;o.push([c-ww/2,c+ww/2]);}});return o;}
/** Система плана квартиры: габарит W × Dp (фасад внизу, вход сверху) и перевод в систему корпуса — at(mx, mz) → [x, z], dir(nx, nz) → [x, z].
    turn: 0 — окна на front, 180 — во двор, 90 и 270 — только на торец (угловая секция, контракт 1.15: side = start | end). */
function frame(u){
  const xs=u.plan.map(p=>p[0]),zs=u.plan.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs),w=x1-x0,d=z1-z0;
  if(u.side==='start')return{turn:90,W:d,Dp:w,at:(x,z)=>[x1-z,z0+x],dir:(x,z)=>[-z,x]};
  if(u.side==='end')return{turn:270,W:d,Dp:w,at:(x,z)=>[x0+z,z1-x],dir:(x,z)=>[z,-x]};
  if(u.side==='back'&&d<=10)return{turn:180,W:w,Dp:d,at:(x,z)=>[x1-x,z1-z],dir:(x,z)=>[-x,-z]};
  return{turn:0,W:w,Dp:d,at:(x,z)=>[x0+x,z0+z],dir:(x,z)=>[x,z]};}
/** Квартира с окнами только на торец — как обычная с окнами на front: план и фасад повёрнуты; остальные возвращаются как есть. */
function canon(u){
  if(!u||!u.plan||(u.side!=='start'&&u.side!=='end'))return u;const f=frame(u);
  return Object.assign({},u,{side:'front',toret:u.side,plan:[[0,0],[f.W,0],[f.W,f.Dp],[0,f.Dp]],facade:(u.facade||[]).map(()=>({side:'front',from:0,to:f.W}))});}
Z.roomLayout={frame,canon,TPL,SHORT,CORR,strip,roomsFor,doorsFor,entranceFor,windowsFor,winMarks};
})(typeof globalThis!=='undefined'?globalThis:this);
