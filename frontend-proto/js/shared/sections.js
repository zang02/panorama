/* shared/sections.js — примыкания корпусов и угловые секции (контракт 1.15): порт contract/tools/sections.py, общий для прототипа и React.
   Building.joints = {start, end}: null — торец свободен, wall — к торцу примыкает соседний корпус, yard — у этого конца корпус примыкает к дворовому фасаду.
   ZHK3D.sections = {NAMES, joints, plan, corner, gaps, count}. Состав угловой секции — Layout.cornerSection каталога шаблонов. */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
const NAMES={'':'Свободен',wall:'Соседний корпус у торца',yard:'Корпус со стороны двора'},FLIP={start:'end',end:'start'},r2=v=>Math.round(v*100)/100;
const joints=b=>({start:(b.joints&&b.joints.start)||null,end:(b.joints&&b.joints.end)||null});
function mirror(s,L){const o=Object.assign({},s,{x0:r2(L-s.x1),x1:r2(L-s.x0)});if(FLIP[o.side])o.side=FLIP[o.side];if(o.corner)o.corner=FLIP[o.corner];return o;}
/** Состав секции si (с 0) из n: {slots, ground, core, entrance, yard} в координатах секции. */
function plan(lay,b,si,n){
  const j=joints(b),yard=si===0&&j.start==='yard'?'start':si===n-1&&j.end==='yard'?'end':null,c=lay.cornerSection;
  if(!yard||!c)return{slots:lay.slots,ground:lay.slots.filter(s=>s.side==='back'),core:lay.core,entrance:{x0:lay.core.x0,x1:lay.core.x1},yard:null};
  const f=yard==='start'?x=>x:x=>mirror(x,lay.sectionLength);
  return{slots:c.slots.map(f),ground:c.ground.map(f),core:f(c.core),entrance:f(c.lobby),yard};}
/** Число квартир корпуса по шаблону: {ground, typical} — на первом этаже и выше. */
function count(lay,b,floors){let ground=0,typical=0;floors.forEach((f,i)=>{const p=plan(lay,b,i,floors.length);if(lay.groundApartments)ground+=p.ground.length;typical+=Math.max(0,f-(lay.groundCommercial||lay.groundApartments?1:0))*p.slots.length;});return{ground,typical};}
/** Незанятые места дворовой полосы секции: холлы, вестибюль и служебные помещения угловой секции — [{x0, x1, kind: 'hall' | 'lobby' | 'service'}] в системе корпуса.
    units — помещения этажа этой секции; у обычных секций список пуст. */
function gaps(geo,sec,units,floor){
  const co=(geo.cores||[]).find(c=>c.section===sec.index),en=(geo.entrances||[]).find(e=>e.section===sec.index);if(!co||!en||en.side!=='back'||Math.abs(en.from-co.x0)<0.05&&Math.abs(en.to-co.x1)<0.05)return[];
  const busy=[[co.x0,co.x1]];units.forEach(u=>{if(u.section!==sec.index||u.floor!==floor||!u.plan||u.side==='front')return;const xs=u.plan.map(p=>p[0]);busy.push([Math.min(...xs),Math.max(...xs)]);});
  busy.sort((a,b)=>a[0]-b[0]);const out=[];let x=sec.x0;busy.concat([[sec.x1,sec.x1]]).forEach(([a,c])=>{if(a-x>0.3)out.push([x,a]);x=Math.max(x,c);});
  const res=[];out.forEach(([a,c])=>{if(floor>1){res.push({x0:a,x1:c,kind:'hall'});return;}
    const l0=Math.max(a,en.from),l1=Math.min(c,en.to);if(l1-l0<0.3){res.push({x0:a,x1:c,kind:'service'});return;}
    if(l0-a>0.3)res.push({x0:a,x1:l0,kind:'service'});res.push({x0:l0,x1:l1,kind:'lobby'});if(c-l1>0.3)res.push({x0:l1,x1:c,kind:'service'});});
  return res;}
const GAP={hall:'холл',lobby:'вестибюль',service:'службы'};
Z.sections={NAMES,GAP,joints,plan,count,gaps};
})(typeof globalThis!=='undefined'?globalThis:this);
