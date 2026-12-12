/* core/mortgage.js — ипотечные программы и правила */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const MORTGAGE=[
  {id:'base',name:'Базовая ставка',short:'Базовая',test:u=>true},
  {id:'gov',name:'Господдержка',short:'Господдержка',test:u=>u.category==='apartment'&&u.price<=12},
  {id:'family',name:'Семейная ипотека',short:'Семейная',test:u=>u.category==='apartment'&&u.rooms>=2&&u.price<=35},
  {id:'it',name:'IT-ипотека',short:'IT',test:u=>u.category==='apartment'&&u.price<=50},
  {id:'military',name:'Военная ипотека',short:'Военная',test:u=>u.category==='apartment'&&u.rooms<=2&&u.price<=18}
];
function eligiblePrograms(u){return MORTGAGE.filter(m=>{try{return m.test(u)}catch(e){return false}}).map(m=>m.id)}
Object.assign(APP,{MORTGAGE,eligiblePrograms});
})();
