/* ui/plans.js — SVG планировки и локатор квартиры в корпусе */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {STATUS}=APP;
function planSVG(u){
  if(u.category==='parking')return `<svg viewBox="-2 -2 124 74" class="w-full rounded-lg bg-black/30 border border-white/10"><rect x="8" y="8" width="104" height="54" fill="#0a0f1e" stroke="#6366f1" stroke-width="1.2"/><rect x="40" y="18" width="40" height="34" fill="none" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="4,3"/><text x="60" y="38" text-anchor="middle" font-size="8" fill="#94a3b8">Машино-место</text></svg>`;
  if(u.category==='commercial')return `<svg viewBox="-2 -2 124 74" class="w-full rounded-lg bg-black/30 border border-white/10"><rect x="6" y="6" width="108" height="58" fill="#0a0f1e" stroke="#e2e8f0" stroke-width="2"/><line x1="12" y1="62" x2="108" y2="62" stroke="#38bdf8" stroke-width="3"/><text x="60" y="30" text-anchor="middle" font-size="8" fill="#e2e8f0">Торговый зал</text><text x="60" y="52" text-anchor="middle" font-size="6.5" fill="#38bdf8">Витрина, вход с улицы</text></svg>`;
  const L={1:[[0,0,70,58,'Комната'],[70,0,50,38,'Кухня'],[70,38,50,52,'С/у'],[0,58,70,32,'Прихожая']],
  2:[[0,0,58,50,'Спальня'],[58,0,62,50,'Гостиная'],[0,50,40,40,'Кухня'],[40,50,40,40,'Холл'],[80,50,40,40,'С/у']],
  3:[[0,0,40,46,'Спальня'],[40,0,40,46,'Спальня'],[80,0,40,46,'Гостиная'],[0,46,40,44,'Кухня'],[40,46,40,44,'Холл'],[80,46,40,44,'С/у']],
  4:[[0,0,40,44,'Спальня'],[40,0,44,44,'Гостиная'],[84,0,36,44,'Спальня'],[0,44,36,46,'Кухня'],[36,44,30,46,'С/у'],[66,44,54,46,'Мастер']]};
  const rooms=(L[u.rooms]||L[2]).map(([x,y,w,h,t])=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#0a0f1e" stroke="#6366f1" stroke-width="1.2"/><text x="${x+w/2}" y="${y+h/2+2}" text-anchor="middle" font-size="6" fill="#94a3b8">${t}</text>`).join('');
  return `<svg viewBox="-2 -2 124 94" class="w-full rounded-lg bg-black/30 border border-white/10">${rooms}</svg>`;
}

/* ---------- Локатор: где квартира на фасаде (схема этаж×секция) ---------- */
function locatorSVG(active,unit){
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
Object.assign(APP,{planSVG,locatorSVG});
})();
