/* core/mortgage.js — ипотечные программы Казахстана и правила подбора.
   Источник правил — contract/mortgage-rules.json (в демо-режиме копия data/mortgage-rules.json, в API-режиме — GET /mortgage/programs).
   Объект подходит под программу, если выполнены все условия all: {field, op: eq|lte|gte, value}; price — млн ₸. Ниже — копия на случай, если справочник не загрузился. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const FALLBACK=[
  {id:'bank',name:'Ипотека банков',short:'Банк',note:'рыночная ставка, первоначальный взнос от 20–30 %',all:[]},
  {id:'install',name:'Рассрочка от застройщика',short:'Рассрочка',note:'без переплаты, взнос от 20–30 %, остаток до сдачи дома',all:[]},
  {id:'nauryz',name:'«Наурыз» (Отбасы банк)',short:'Наурыз',note:'7 % или 9 %, до 19 лет; жильё до 36 млн ₸ в Астане и Алматы',all:[{field:'category',op:'eq',value:'apartment'},{field:'price',op:'lte',value:36}]},
  {id:'p72025',name:'«7-20-25»',short:'7-20-25',note:'7 %, взнос от 20 %, до 25 лет, только первичное жильё; заём до 30 млн ₸ в Астане и Алматы',all:[{field:'category',op:'eq',value:'apartment'},{field:'price',op:'lte',value:37.5}]}];
const OPS={eq:(a,b)=>a===b,lte:(a,b)=>a!=null&&a<=b,gte:(a,b)=>a!=null&&a>=b};
const prog=p=>({id:p.id,name:p.name,short:p.short,note:p.note||'',all:p.all||[],test:u=>(p.all||[]).every(c=>(OPS[c.op]||OPS.eq)(u[c.field],c.value))});
const MORTGAGE=FALLBACK.map(prog);
/** Подменяет программы (массив меняется на месте — ссылки на него остаются верными). */
function applyPrograms(list){MORTGAGE.splice(0,MORTGAGE.length,...list.map(prog));}
function eligiblePrograms(u){return MORTGAGE.filter(m=>{try{return m.test(u)}catch(e){return false}}).map(m=>m.id)}
Object.assign(APP,{MORTGAGE,eligiblePrograms,applyPrograms});
})();
