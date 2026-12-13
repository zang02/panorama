/* ui/plans.js — SVG планировки и локатор квартиры в корпусе */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {STATUS}=APP;
function planSVG(u){
  if(u.plan&&u.plan.length>=3&&u.category!=='parking')return planByContour(u);
  if(u.category==='parking')return `<svg viewBox="-2 -2 124 74" class="w-full rounded-lg bg-black/30 border border-white/10"><rect x="8" y="8" width="104" height="54" fill="#0a0f1e" stroke="#6366f1" stroke-width="1.2"/><rect x="40" y="18" width="40" height="34" fill="none" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="4,3"/><text x="60" y="38" text-anchor="middle" font-size="8" fill="#94a3b8">Машино-место</text></svg>`;
  if(u.category==='commercial')return `<svg viewBox="-2 -2 124 74" class="w-full rounded-lg bg-black/30 border border-white/10"><rect x="6" y="6" width="108" height="58" fill="#0a0f1e" stroke="#e2e8f0" stroke-width="2"/><line x1="12" y1="62" x2="108" y2="62" stroke="#38bdf8" stroke-width="3"/><text x="60" y="30" text-anchor="middle" font-size="8" fill="#e2e8f0">Торговый зал</text><text x="60" y="52" text-anchor="middle" font-size="6.5" fill="#38bdf8">Витрина, вход с улицы</text></svg>`;
  const L={1:[[0,0,70,58,'Комната'],[70,0,50,38,'Кухня'],[70,38,50,52,'С/у'],[0,58,70,32,'Прихожая']],
  2:[[0,0,58,50,'Спальня'],[58,0,62,50,'Гостиная'],[0,50,40,40,'Кухня'],[40,50,40,40,'Холл'],[80,50,40,40,'С/у']],
  3:[[0,0,40,46,'Спальня'],[40,0,40,46,'Спальня'],[80,0,40,46,'Гостиная'],[0,46,40,44,'Кухня'],[40,46,40,44,'Холл'],[80,46,40,44,'С/у']],
  4:[[0,0,40,44,'Спальня'],[40,0,44,44,'Гостиная'],[84,0,36,44,'Спальня'],[0,44,36,46,'Кухня'],[36,44,30,46,'С/у'],[66,44,54,46,'Мастер']]};
  const rooms=(L[u.rooms]||L[2]).map(([x,y,w,h,t])=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#0a0f1e" stroke="#6366f1" stroke-width="1.2"/><text x="${x+w/2}" y="${y+h/2+2}" text-anchor="middle" font-size="6" fill="#94a3b8">${t}</text>`).join('');
  return `<svg viewBox="-2 -2 124 94" class="w-full rounded-lg bg-black/30 border border-white/10">${rooms}</svg>`;
}

/* ---------- Планировка по контуру (контракт 1.2): комнаты в контуре квартиры, окна на фасадных участках ---------- */
// шаблоны: полоса у входа (top) — прихожая, санузел, кухня; полоса у фасада (bot) — комнаты. Вес — доля ширины.
const TPL={
  0:{top:[['Прихожая',1.2],['С/у',1],['Кухня',1.8]],bot:[['Студия',1]]},
  1:{top:[['Прихожая',1.2],['С/у',1],['Кухня',1.8]],bot:[['Гостиная',1.1],['Спальня',1]]},
  2:{top:[['Прихожая',1.1],['С/у',1],['Кухня',2],['Гардероб',0.8]],bot:[['Гостиная',1.2],['Спальня',1]]},
  3:{top:[['Прихожая',1],['С/у',0.9],['С/у',0.8],['Кухня',2]],bot:[['Гостиная',1.2],['Спальня',1],['Спальня',1]]},
  4:{top:[['Прихожая',1],['С/у',0.8],['С/у',0.8],['Кухня',1.9],['Гардероб',0.7]],bot:[['Гостиная',1.3],['Спальня',1],['Спальня',1],['Мастер-спальня',1.1]]}
};
const SHORT={'Прихожая':'Прих.','Гостиная':'Гост.','Спальня':'Спал.','Гардероб':'Гард.','Студия':'Студия','Кухня':'Кухня','С/у':'С/у','Торговый зал':'Торговый зал','Подсобное':'Подс.','Холл':'Холл','Столовая':'Столовая','Мастер-спальня':'Мастер','Детская':'Детская'};
function strip(list,u0,u1,v0,v1){const sum=list.reduce((a,x)=>a+x[1],0);let x=u0;
  return list.map(([n,w])=>{const w2=(u1-u0)*w/sum,r=[x,v0,x+w2,v1,n];x+=w2;return r;});}
/** Комнаты в канонической системе «вход сверху, фасад снизу»: [[u0,v0,u1,v1,имя]], размеры W×Dp (м). */
function roomsFor(u,W,Dp){
  if(u.category==='commercial')return[[0,0,W*0.7,Dp*0.28,'Подсобное'],[W*0.7,0,W,Dp*0.28,'С/у'],[0,Dp*0.28,W,Dp,'Торговый зал']];
  if(u.side==='through'||Dp>10){ // сквозная квартира премиум: фасад — гостиная и кухня, двор — спальни
    const a=Dp*0.38,c=Dp*0.24;
    return[...strip([['Спальня',1],['Спальня',1],['Мастер-спальня',1.2]],0,W,0,a),...strip([['Холл',1.2],['С/у',0.8],['С/у',0.8],['Гардероб',1]],0,W,a,a+c),...strip([['Гостиная',1.5],['Столовая',1]],0,W,a+c,Dp)];}
  const t=TPL[Math.max(0,Math.min(4,u.rooms|0))],th=Math.min(2.6,Dp*0.34);
  return[...strip(t.top,0,W,0,th),...strip(t.bot,0,W,th,Dp)];
}
/** Метки окон по пролёту: ~1 окно на 2,9 м, как в 3D-модели. */
function winMarks(a,b){const n=Math.max(1,Math.round((b-a)/2.9)),bay=(b-a)/n,ww=Math.max(1.1,Math.min(2.4,bay*0.58)),o=[];for(let i=0;i<n;i++){const c=a+(i+0.5)*bay;o.push([c-ww/2,c+ww/2]);}return o;}
function planByContour(u){
  const xs=u.plan.map(p=>p[0]),zs=u.plan.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs);
  const W=x1-x0,Dp=z1-z0,sc=Math.min(104/W,66/Dp),M=9,VW=W*sc+2*M,VH=Dp*sc+2*M+9;
  const sx=x=>M+(x-x0)*sc,sz=z=>M+(z-z0)*sc;
  const spans=u.facade||[],has=(side)=>spans.filter(f=>f.side===side);
  // фасад front — внизу (z больше), back — вверху; вход с коридора со стороны, противоположной фасаду
  const faceBottom=u.side!=='back';
  let rooms=roomsFor(u,W,Dp);
  if(!faceBottom&&u.side!=='through')rooms=rooms.map(([a,b,c,d,n])=>[W-c,Dp-d,W-a,Dp-b,n]); // поворот на 180°, чтобы фасад оказался сверху
  const r2=n=>Math.round(n*10)/10;
  let svg=`<svg viewBox="0 0 ${r2(VW)} ${r2(VH)}" class="w-full rounded-lg bg-black/30 border border-white/10" data-plan="contour">`;
  rooms.forEach(([a,b,c,d,n])=>{
    const w=(c-a)*sc,h=(d-b)*sc,nm=w<17?(SHORT[n]||n):n,fs=w<12?2.6:3.6;
    svg+=`<rect x="${r2(sx(x0+a))}" y="${r2(sz(z0+b))}" width="${r2(w)}" height="${r2(h)}" fill="#0a0f1e" stroke="#6366f1" stroke-width="0.6"/>`+
      `<text x="${r2(sx(x0+a)+w/2)}" y="${r2(sz(z0+b)+h/2+1.2)}" text-anchor="middle" font-size="${fs}" fill="#94a3b8">${nm}</text>`;
  });
  // внешний контур — стены
  svg+=`<rect x="${r2(sx(x0))}" y="${r2(sz(z0))}" width="${r2(W*sc)}" height="${r2(Dp*sc)}" fill="none" stroke="#e2e8f0" stroke-width="1.6"/>`;
  // окна на фасадных участках: front — снизу, back — сверху, start/end — слева/справа
  const win=(ax,ay,bx,by)=>`<line x1="${r2(ax)}" y1="${r2(ay)}" x2="${r2(bx)}" y2="${r2(by)}" stroke="#38bdf8" stroke-width="2.6" stroke-linecap="butt"/>`;
  has('front').forEach(f=>winMarks(f.from,f.to).forEach(([a,b])=>{svg+=win(sx(a),sz(z1),sx(b),sz(z1));}));
  has('back').forEach(f=>winMarks(f.from,f.to).forEach(([a,b])=>{svg+=win(sx(a),sz(z0),sx(b),sz(z0));}));
  has('start').forEach(f=>winMarks(f.from,f.to).forEach(([a,b])=>{svg+=win(sx(x0),sz(a),sx(x0),sz(b));}));
  has('end').forEach(f=>winMarks(f.from,f.to).forEach(([a,b])=>{svg+=win(sx(x1),sz(a),sx(x1),sz(b));}));
  // входная дверь: в стене у коридора (для сквозных — у ядра, слева)
  const doorX=u.side==='through'?sx(x0)+0:sx(x0)+Math.min(W*sc*0.18,9),doorY=u.side==='through'?sz(z0+Dp/2):(faceBottom?sz(z0):sz(z1));
  svg+=u.side==='through'?`<path d="M${r2(sx(x0))} ${r2(doorY-4)} v8" stroke="#f59e0b" stroke-width="2.2"/>`:
    `<path d="M${r2(doorX)} ${r2(doorY)} h6" stroke="#f59e0b" stroke-width="2.2"/><path d="M${r2(doorX)} ${r2(doorY)} a6 6 0 0 ${faceBottom?1:0} 6 ${faceBottom?5:-5}" fill="none" stroke="#f59e0b" stroke-width="0.5"/>`;
  svg+=`<text x="${r2(VW/2)}" y="${r2(VH-2.5)}" text-anchor="middle" font-size="3.8" fill="#64748b">${r2(W)} × ${r2(Dp)} м · окна: ${spans.filter(f=>f.side==='front'||f.side==='back').map(f=>f.side==='front'?'фасад':'двор').filter((v,i,a)=>a.indexOf(v)===i).join(' и ')}${u.corner?' + торец':''}</text>`;
  return svg+'</svg>';
}

/* ---------- План этажа секции: квартиры по контурам, ядро, коридор, подписи ---------- */
function floorPlanSVG(active,unit){
  const b=active.buildings.find(x=>x.id===unit.buildingId),geo=b&&(APP.geometryOf&&APP.geometryOf(b));if(!geo)return '';
  const sec=geo.sections[(unit.section||1)-1];if(!sec)return '';
  const list=active.units.filter(u=>u.buildingId===b.id&&u.floor===unit.floor&&u.section===unit.section&&u.plan);
  const core=(geo.cores||[]).find(c=>c.section===unit.section),D=geo.depth,L=sec.x1-sec.x0;
  const sc=Math.min(300/L,150/D),M=14,VW=L*sc+2*M+6,VH=D*sc+2*M+10;
  const sx=x=>M+(x-sec.x0)*sc,sz=z=>M+10+(z+D/2)*sc,r2=n=>Math.round(n*10)/10;
  let svg=`<svg viewBox="0 0 ${r2(VW)} ${r2(VH)}" class="w-full rounded-lg bg-black/30 border border-white/10" data-plan="floor">`;
  svg+=`<text x="${r2(VW/2)}" y="9" text-anchor="middle" font-size="7" fill="#94a3b8">${b.name}: секция ${unit.section}, ${unit.floor} этаж</text>`;
  svg+=`<rect x="${r2(sx(sec.x0))}" y="${r2(sz(-D/2))}" width="${r2(L*sc)}" height="${r2(D*sc)}" fill="#0f172a" stroke="#e2e8f0" stroke-width="1.6"/>`;
  if(geo.corridor>0)svg+=`<rect x="${r2(sx(sec.x0))}" y="${r2(sz(-geo.corridor/2))}" width="${r2(L*sc)}" height="${r2(geo.corridor*sc)}" fill="#1e293b"/><text x="${r2(sx(sec.x0)+4)}" y="${r2(sz(0)+2)}" font-size="5" fill="#64748b">коридор</text>`;
  if(core)svg+=`<rect x="${r2(sx(core.x0))}" y="${r2(sz(core.z0))}" width="${r2((core.x1-core.x0)*sc)}" height="${r2((core.z1-core.z0)*sc)}" fill="#334155" stroke="#94a3b8" stroke-width="0.6" stroke-dasharray="2,1.5"/><text x="${r2(sx((core.x0+core.x1)/2))}" y="${r2(sz((core.z0+core.z1)/2))}" text-anchor="middle" font-size="5" fill="#cbd5e1">лестница</text><text x="${r2(sx((core.x0+core.x1)/2))}" y="${r2(sz((core.z0+core.z1)/2)+6)}" text-anchor="middle" font-size="5" fill="#cbd5e1">лифты</text>`;
  list.forEach(u=>{
    const xs=u.plan.map(p=>p[0]),zs=u.plan.map(p=>p[1]),a=Math.min(...xs),c=Math.max(...xs),d=Math.min(...zs),e=Math.max(...zs),sel=u.id===unit.id;
    const col=u.category==='commercial'?'#475569':STATUS[u.status].css;
    svg+=`<rect x="${r2(sx(a))}" y="${r2(sz(d))}" width="${r2((c-a)*sc)}" height="${r2((e-d)*sc)}" fill="${col}" fill-opacity="${sel?0.85:0.32}" stroke="${sel?'#fff':'#e2e8f0'}" stroke-width="${sel?1.6:0.5}"/>`;
    const cx=sx((a+c)/2),cy=sz((d+e)/2),w=(c-a)*sc,fs=w<28?3.8:5;
    svg+=`<text x="${r2(cx)}" y="${r2(cy-0.5)}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="#f8fafc">${u.number.replace(/^[^-]*-/,'')}</text><text x="${r2(cx)}" y="${r2(cy+fs+0.5)}" text-anchor="middle" font-size="${fs-0.6}" fill="#e2e8f0">${u.area} м²</text>`;
  });
  (geo.entrances||[]).filter(en=>en.section===unit.section&&unit.floor===1).forEach(en=>{svg+=`<rect x="${r2(sx(en.from)+3)}" y="${r2(sz(-D/2)-1.5)}" width="${r2((en.to-en.from)*sc-6)}" height="3" fill="#f59e0b"/>`;});
  svg+=`<text x="${r2(VW/2)}" y="${r2(VH-2)}" text-anchor="middle" font-size="4.6" fill="#64748b">вверху — двор, внизу — фасад на город</text>`;
  return svg+'</svg>';
}

/* ---------- Локатор: где квартира на фасаде (схема этаж×секция) ---------- */
function locatorGrid(active,unit){
  const b=active.buildings.find(x=>x.id===unit.buildingId);if(!b)return '';
  const cols=b.perFloor, rows=b.floors, cw=Math.min(22,Math.floor(300/cols)), ch=12, W=cols*cw+40, H=rows*ch+24;
  let cells='';
  for(let f=rows;f>=1;f--){
    const y=(rows-f)*ch+4;
    cells+=`<text x="12" y="${y+ch-3}" text-anchor="end" font-size="7" fill="#64748b">${f}</text>`;
    for(let i=0;i<cols;i++){
      const un=active.units.find(u=>u.buildingId===b.id&&u.floor===f&&u.idx===i);
      const x=20+i*cw;const sel=un&&un.id===unit.id;
      const fill=sel?'#6366f1':(un?(un.category==='commercial'?'#334155':STATUS[un.status].css):'#1e293b');
      cells+=`<rect x="${x}" y="${y}" width="${cw-2}" height="${ch-2}" rx="1.5" fill="${fill}" opacity="${sel?1:(un?0.55:0.15)}" ${sel?'stroke="#fff" stroke-width="1.2"':''}/>`;
    }
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="w-full rounded-lg bg-black/30 border border-white/10"><text x="${W/2}" y="${H-4}" text-anchor="middle" font-size="7" fill="#64748b">${b.name}: этаж ${unit.floor}, секция ${unit.idx+1}</text>${cells}</svg>`;
}
function locatorSVG(active,unit){
  if(unit.category==='parking'&&unit.spotType&&APP.ParkPlan)return APP.ParkPlan.miniSvg(active,unit);
  const b=active.buildings.find(x=>x.id===unit.buildingId);
  if(b&&unit.plan&&(APP.geometryOf&&APP.geometryOf(b))){const r=floorPlanSVG(active,unit);if(r)return r;}
  return locatorGrid(active,unit);
}
Object.assign(APP,{planSVG,locatorSVG,floorPlanSVG});
})();
