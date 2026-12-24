/* core/units.js — генерация данных ЖК, корпусов и квартир */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {eligiblePrograms}=APP;
function uid(p){return p+'_'+Math.random().toString(36).slice(2,8)}
const COMM_PURPOSE=['Кофейня','Магазин','Аптека','Салон','Офис'];
const ROOM_TPL=[{r:1,a:42,p:9},{r:2,a:64,p:14},{r:3,a:88,p:19},{r:2,a:58,p:13},{r:4,a:124,p:26}];

function genUnits(b){
  const u=[]; let seed=(b.name.charCodeAt(0)||65)+b.floors*7+b.perFloor;
  const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
  if(b.kind==='parking'){
    const levels=Math.max(1,b.floors);
    for(let lvl=1;lvl<=levels;lvl++)for(let i=0;i<b.perFloor;i++){
      const x=rnd();const status=x<.5?'free':x<.85?'reserved':'sold';
      const o={id:uid('u'),buildingId:b.id,category:'parking',number:`${b.code}-${lvl}${String(i+1).padStart(2,'0')}`,
        floor:lvl,idx:i,rooms:0,area:13.5,price:Math.round((1.4+rnd()*0.8)*10)/10,status,view:(b.ptype||'above')};
      o.mortgage=eligiblePrograms(o);u.push(o);
    }
    return u;
  }
  for(let f=1;f<=b.floors;f++)for(let i=0;i<b.perFloor;i++){
    const x=rnd();const status=x<(f<3?.4:.62)?'free':x<.85?'reserved':'sold';
    if(f===1){
      const area=Math.round((55+i*14+rnd()*8)*10)/10;
      const o={id:uid('u'),buildingId:b.id,category:'commercial',number:`${b.code}-К${i+1}`,
        floor:1,idx:i,rooms:0,area,price:Math.round(area*0.14*10)/10,status,
        purpose:COMM_PURPOSE[i%COMM_PURPOSE.length],view:'витрина, 1-я линия'};
      o.mortgage=eligiblePrograms(o);u.push(o);
    }else{
      const t=ROOM_TPL[(f+i)%ROOM_TPL.length];
      const area=Math.round((t.a+(rnd()*8-4))*10)/10;
      const price=Math.round((t.p+(f-2)*0.4)*10)/10;
      const o={id:uid('u'),buildingId:b.id,category:'apartment',number:`${b.code}-${f}${String(i+1).padStart(2,'0')}`,
        floor:f,idx:i,rooms:t.r,area,price,status,view:['во двор','на город','на парк','панорамный'][(f+i)%4]};
      o.mortgage=eligiblePrograms(o);u.push(o);
    }
  }
  return u;
}
function makeBuilding(opt){
  return Object.assign({id:uid('b'),name:'Корпус',code:'A',kind:'residential',frame:'slab',material:'glass',
    color:null,floors:10,perFloor:4,x:0,z:0,rot:0,ptype:'above'},opt);
}
function makeComplex(name){
  const bA=makeBuilding({name:'Корпус 1',code:'A',frame:'terraced',material:'clinker',floors:12,perFloor:4,x:-11,z:-3,rot:0});
  const bB=makeBuilding({name:'Корпус 2',code:'B',frame:'slab',material:'glass',floors:9,perFloor:3,x:8,z:-6,rot:0});
  const bP=makeBuilding({name:'Паркинг',code:'P',kind:'parking',frame:'slab',material:'concrete',floors:2,perFloor:8,x:12,z:10,rot:0,ptype:'above'});
  const c={id:uid('cx'),name,buildings:[bA,bB,bP],units:[],
    env:[
      {id:uid('e'),type:'hospital',name:'Городская больница',x:-26,z:16,rot:0},
      {id:uid('e'),type:'school',name:'Школа №7',x:24,z:18,rot:0},
      {id:uid('e'),type:'shop',name:'ТЦ «Плаза»',x:-24,z:-18,rot:0},
      {id:uid('e'),type:'house',name:'Жилой дом',x:26,z:-16,rot:0},
      {id:uid('e'),type:'stop',name:'Остановка «Центр»',x:-2,z:21,rot:0},
      {id:uid('e'),type:'courtyard',name:'Закрытый двор',x:-2,z:3,rot:0},
      {id:uid('e'),type:'playground',name:'Детская площадка',x:3,z:6,rot:0},
      {id:uid('e'),type:'guard',name:'КПП / охрана',x:-13,z:14,rot:0}
    ]};
  c.units=[...genUnits(bA),...genUnits(bB),...genUnits(bP)];
  return c;
}
/** Версия встроенной витрины: увеличивается, когда у готовых ЖК меняется состав квартир или цены (12 — сквозные квартиры и линии коммерции). */
const SEED_REV=13;
/** Демо без API: проект из data/demo-project.json (js/core/demo-data.js, контракт 1.2: секционные корпуса «Аврора»);
    если файл данных не подключён — прежний ЖК-сетка. */
function demoProject(){
  if(APP.DEMO_PROJECT&&APP.DEMO_PROJECT.complexes&&APP.DEMO_PROJECT.complexes.length){
    const d=JSON.parse(JSON.stringify(APP.DEMO_PROJECT));d.complexes.forEach(c=>{c.seedRev=SEED_REV;});return{v:3,activeId:d.complexes[0].id,complexes:d.complexes};}
  const c=makeComplex('ЖК «Аврора»');return{v:3,activeId:c.id,complexes:[c]};
}
Object.assign(APP,{SEED_REV,uid,genUnits,makeBuilding,makeComplex,demoProject,COMM_PURPOSE});
})();
