/* ui/plans.js — SVG планировки и локатор квартиры в корпусе */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {STATUS}=APP;
function planSVG(u,finish){
  if(u.plan&&u.plan.length>=3&&u.category!=='parking')return planByContour(u,finish);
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
const {canon,SHORT,roomsFor,doorsFor,entranceFor,windowsFor,winMarks}=window.ZHK3D.roomLayout; // раскладка комнат — js/shared/roomlayout.js (общая с 3D-видом)
function planByContour(u,finish){
  u=canon(u);
  const xs=u.plan.map(p=>p[0]),zs=u.plan.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs);
  const W=x1-x0,Dp=z1-z0,ter=u.terrace,back=u.side==='back',tz=ter&&ter.kind!=='roof'?ter.depth:0,sc=Math.min(104/W,66/(Dp+tz)),M=9,VW=W*sc+2*M,VH=(Dp+tz)*sc+2*M+9;
  const sx=x=>M+(x-x0)*sc,sz=z=>M+(z-z0+(back?tz:0))*sc,open=finish==='rough'&&u.category==='apartment';
  const spans=u.facade||[],has=(side)=>spans.filter(f=>f.side===side);
  // фасад front — внизу (z больше), back — вверху; вход с коридора со стороны, противоположной фасаду
  const faceBottom=u.side!=='back';
  let rooms=roomsFor(u,W,Dp);
  if(!faceBottom&&u.side!=='through')rooms=rooms.map(([a,b,c,d,n])=>[W-c,Dp-d,W-a,Dp-b,n]); // поворот на 180°, чтобы фасад оказался сверху
  const r2=n=>Math.round(n*10)/10;
  const VX=Math.max(0,(112-VW)/2); // узкая квартира — по центру широкого поля, чтобы план не растягивался на всю высоту
  let svg=`<svg viewBox="${r2(-VX)} 0 ${r2(VW+2*VX)} ${r2(VH)}" class="w-full rounded-lg bg-black/30 border border-white/10" data-plan="contour">`;
  if(tz){const a=ter.plan.map(p=>p[0]),b=ter.plan.map(p=>p[1]),X=sx(Math.min(...a)),Y=sz(Math.min(...b)),w=(Math.max(...a)-Math.min(...a))*sc,h=ter.depth*sc;
    svg+=`<g data-terrace="${ter.kind}"><rect x="${r2(X)}" y="${r2(Y)}" width="${r2(w)}" height="${r2(h)}" fill="${ter.hedge?'#1f3a22':'#3a2f22'}" stroke="${ter.hedge?'#4d8a3f':'#a9805a'}" stroke-width="${ter.hedge?2.2:0.8}"/><text x="${r2(X+w/2)}" y="${r2(Y+h/2+1.2)}" text-anchor="middle" font-size="${w<32?2.6:3.4}" fill="#d9f0cf">${ZHK3D.terraces.nameOf(ter)} ${String(ter.area).replace('.',',')} м²</text></g>`;}
  if(open)svg+=`<rect data-open-plan x="${r2(sx(x0))}" y="${r2(sz(z0))}" width="${r2(W*sc)}" height="${r2(Dp*sc)}" fill="#0a0f1e"/><text x="${r2(sx(x0)+W*sc/2)}" y="${r2(sz(z0)+Dp*sc/2+1.2)}" text-anchor="middle" font-size="3.6" fill="#94a3b8">${W*sc<40?'Без перегородок':'Без перегородок, только несущие стены'}</text>`;
  else rooms.forEach(([a,b,c,d,n])=>{
    const w=(c-a)*sc,h=(d-b)*sc,nm=w<17?(SHORT[n]||n):n,fs=w<12?2.6:3.6;
    svg+=`<rect x="${r2(sx(x0+a))}" y="${r2(sz(z0+b))}" width="${r2(w)}" height="${r2(h)}" fill="#0a0f1e" stroke="#6366f1" stroke-width="0.6"/>`+
      `<text x="${r2(sx(x0+a)+w/2)}" y="${r2(sz(z0+b)+h/2+1.2)}" text-anchor="middle" font-size="${fs}" fill="#94a3b8">${nm}</text>`;
  });
  // двери: проём в стене и дуга; прихожая и коридор — одно помещение, стену между ними стираем
  if(u.category==='apartment'&&!open){
    doorsFor(rooms).forEach(d=>{const half=(d.w-(d.open?0.12:0))/2,x=d.axis==='x',P=(t,o)=>x?[sx(x0+d.c+t),sz(z0+d.fixed)+o]:[sx(x0+d.fixed)+o,sz(z0+d.c+t)];
      const p=P(-half,0),q=P(half,0);svg+=`<line x1="${r2(p[0])}" y1="${r2(p[1])}" x2="${r2(q[0])}" y2="${r2(q[1])}" stroke="#0a0f1e" stroke-width="1.4" data-${d.open?'open':'door'}/>`;
      if(!d.open){const rb=rooms[d.b],mid=x?(rb[1]+rb[3])/2:(rb[0]+rb[2])/2,o=(mid>d.fixed?1:-1)*(rb[4]==='С/у'?-1:1)*d.w*sc,l=P(-half,o),R=r2(d.w*sc);
        svg+=`<path d="M${r2(p[0])} ${r2(p[1])}L${r2(l[0])} ${r2(l[1])}A${R} ${R} 0 0 ${(o>0)===x?0:1} ${r2(q[0])} ${r2(q[1])}" fill="none" stroke="#a5b4fc" stroke-width="0.45"/>`;}});
  }
  // внешний контур — стены
  svg+=`<rect x="${r2(sx(x0))}" y="${r2(sz(z0))}" width="${r2(W*sc)}" height="${r2(Dp*sc)}" fill="none" stroke="#e2e8f0" stroke-width="1.6"/>`;
  // окна на фасадных участках: front — снизу, back — сверху, start/end — слева/справа
  const win=(ax,ay,bx,by)=>`<line x1="${r2(ax)}" y1="${r2(ay)}" x2="${r2(bx)}" y2="${r2(by)}" stroke="#38bdf8" stroke-width="2.6" stroke-linecap="butt"/>`;
  const fw=(f,v)=>u.category==='apartment'?windowsFor(rooms,v,f.from-x0,f.to-x0).map(([a,b])=>[a+x0,b+x0]):winMarks(f.from,f.to);
  has('front').forEach(f=>fw(f,Dp).forEach(([a,b])=>{svg+=win(sx(a),sz(z1),sx(b),sz(z1));}));
  has('back').forEach(f=>fw(f,0).forEach(([a,b])=>{svg+=win(sx(a),sz(z0),sx(b),sz(z0));}));
  has('start').forEach(f=>winMarks(f.from,f.to).forEach(([a,b])=>{svg+=win(sx(x0),sz(a),sx(x0),sz(b));}));
  has('end').forEach(f=>winMarks(f.from,f.to).forEach(([a,b])=>{svg+=win(sx(x1),sz(a),sx(x1),sz(b));}));
  // входная дверь: в стене у коридора (для сквозных — у ядра, слева)
  const pr=rooms.find(r=>r[4]==='Прихожая'),doorX=u.side==='through'?sx(rooms.mirror?x1:x0):pr?sx(x0+(pr[0]+pr[2])/2)-3:sx(x0)+Math.min(W*sc*0.18,9),doorY=u.side==='through'?sz(z0+((entranceFor(rooms)||{}).c||Dp/2)):(faceBottom?sz(z0):sz(z1));
  svg+=u.side==='through'?`<path d="M${r2(doorX)} ${r2(doorY-4)} v8" stroke="#f59e0b" stroke-width="2.2"/>`:
    `<path d="M${r2(doorX)} ${r2(doorY)} h6" stroke="#f59e0b" stroke-width="2.2"/><path d="M${r2(doorX)} ${r2(doorY)} a6 6 0 0 ${faceBottom?1:0} 6 ${faceBottom?5:-5}" fill="none" stroke="#f59e0b" stroke-width="0.5"/>`;
  svg+=`<text x="${r2(VW/2)}" y="${r2(VH-2.5)}" text-anchor="middle" font-size="3.8" fill="#64748b">${r2(W)} × ${r2(Dp)} м · окна: ${spans.filter(f=>f.side==='front'||f.side==='back').map(f=>f.side==='front'?'фасад':'двор').filter((v,i,a)=>a.indexOf(v)===i).map(v=>u.toret?'торец':v).join(' и ')}${u.corner?' + торец':''}${ter&&ter.kind==='roof'?' · терраса на кровле '+String(ter.area).replace('.',',')+' м²':''}</text>`;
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
  // угловая секция (контракт 1.15): холл у торцевой квартиры, на первом этаже — вестибюль и службы
  ZHK3D.sections.gaps(geo,sec,list,unit.floor).forEach(q=>{const w=(q.x1-q.x0)*sc;
    svg+=`<rect data-gap="${q.kind}" x="${r2(sx(q.x0))}" y="${r2(sz(-D/2))}" width="${r2(w)}" height="${r2((D/2-(geo.corridor||0)/2)*sc)}" fill="#1e293b" stroke="#475569" stroke-width="0.4"/>`+(w>22?`<text x="${r2(sx((q.x0+q.x1)/2))}" y="${r2(sz(-D/4))}" text-anchor="middle" font-size="5" fill="#94a3b8">${ZHK3D.sections.GAP[q.kind]}</text>`:'');});
  list.forEach(u=>{
    const xs=u.plan.map(p=>p[0]),zs=u.plan.map(p=>p[1]),a=Math.min(...xs),c=Math.max(...xs),d=Math.min(...zs),e=Math.max(...zs),sel=u.id===unit.id;
    const col=u.category==='commercial'?'#475569':STATUS[u.status].css;
    svg+=`<rect x="${r2(sx(a))}" y="${r2(sz(d))}" width="${r2((c-a)*sc)}" height="${r2((e-d)*sc)}" fill="${col}" fill-opacity="${sel?0.85:0.32}" stroke="${sel?'#fff':'#e2e8f0'}" stroke-width="${sel?1.6:0.5}"/>`;
    const cx=sx((a+c)/2),cy=sz((d+e)/2),w=(c-a)*sc,fs=w<28?3.8:5;
    svg+=`<text x="${r2(cx)}" y="${r2(cy-0.5)}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="#f8fafc">${ZHK3D.numbering.shortOf(u)}</text><text x="${r2(cx)}" y="${r2(cy+fs+0.5)}" text-anchor="middle" font-size="${fs-0.6}" fill="#e2e8f0">${u.area} м²</text>`;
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
