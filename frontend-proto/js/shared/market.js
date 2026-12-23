/* shared/market.js — линия коммерции, кухня-студия, ликвидность (контракт 1.12): названия и пересчёт при смене линии без сервера.
   Unit.line, Unit.kitchen и Unit.liquid считает сервер; во встроенной витрине они уже записаны. Правила — contract/tools/market.py. */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
const LINE={first:'Первая линия',alley:'На аллею',inner:'Внутренняя улица',yard:'Во двор'};
const KITCHEN={studio:'Кухня-студия',separate:'Отдельная кухня'};
const RULE=()=>root.APP&&root.APP.LIQUIDITY||{commercialArea:90};
const r1=v=>Math.round((v+1e-9)*10)/10;
/** Новая линия корпуса: line, liquid и цена его коммерции. lay — шаблон секции. */
function setLine(b,units,line,lay){
  const L=lay?lay.sectionLength*(b.sections||1):0;
  units.forEach(u=>{if(u.category!=='commercial'||!u.plan||!lay)return;const back=u.side==='back',xs=u.plan.map(p=>p[0]);
    u.line=back?'yard':line;
    if(line&&lay.commercialByLine)u.price=r1(u.area*lay.commercialByLine[back?'yard':line]);else if(lay.commercialPerM2)u.price=r1(u.area*lay.commercialPerM2*(back?0.85:1));
    u.liquid=u.line==='first'&&(u.area<=RULE().commercialArea||Math.min(...xs)<=-L/2+0.05||Math.max(...xs)>=L/2-0.05);});
}
/** Почему вариант высоколиквидный — одной строкой для карточки. */
function why(u){
  if(!u.liquid)return '';
  if(u.category==='commercial')return u.area<=RULE().commercialArea?'первая линия, компактная площадь':'первая линия, торец корпуса';
  return (u.rooms===0?'студия':u.rooms+'-комнатная')+(u.kitchen==='studio'?' с кухней-студией':'')+', средний этаж';
}
Z.market={LINE,KITCHEN,setLine,why};
})(typeof globalThis!=='undefined'?globalThis:this);
