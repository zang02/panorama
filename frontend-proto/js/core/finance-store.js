/* core/finance-store.js — способы покупки и ипотека (контракт 1.9): каталог, вычисляемое Unit.financing, подписи стадий и сроков сдачи.
   Расчёты — ZHK3D.finance (js/shared/finance.js). Каталог: API-режим — GET/PUT /finance, демо-режим и файл — встроенный APP.DEMO_FINANCE
   (js/core/demo-data.js), правки админки лежат в сохранении проекта (state.finance, см. store.js). */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const F=()=>window.ZHK3D&&window.ZHK3D.finance;
const FALLBACK_STAGE={presale:'Pre-sales',ddu:'ДДУ',ready:'Сдан'};
const ROMAN=['','I','II','III','IV'];
const PAY_NAMES={full:'100 % оплата',installment:'Рассрочка',tradein:'Trade-in',mortgage:'Ипотека'};

/** Копия встроенного каталога (контракт: contract/finance-programs.json на момент сборки). */
function embedded(){return APP.DEMO_FINANCE?JSON.parse(JSON.stringify(APP.DEMO_FINANCE)):null;}
/** «2027-Q4» → «IV кв. 2027». */
function qText(h){const m=/^(\d{4})-Q([1-4])$/.exec(h||'');return m?`${ROMAN[+m[2]]} кв. ${m[1]}`:'';}
/** Стадия очереди: «ДДУ · сдача IV кв. 2027», «Pre-sales · сдача II кв. 2029», «Сдан». Без salesStage — ДДУ. */
function stageText(b,cat){
  const st=(b&&b.salesStage)||'ddu',names=(cat&&cat.stages)||FALLBACK_STAGE;
  if(st==='ready')return names.ready||'Сдан';
  return (names[st]||FALLBACK_STAGE[st])+(b&&b.handover?' · сдача '+qText(b.handover):'');
}
function bmap(c){const m=new Map();(c.buildings||[]).forEach(b=>m.set(b.id,b));return m;}
/* Unit.financing. API-режим: поле объекта (сервер считает по правилу 6 контракта); демо-режим и файл — считается здесь по каталогу
   и запоминается до invalidate() (после правки каталога, стадии корпуса, программ ЖК или квот). В хранилище браузера не пишется. */
const cache=new WeakMap();let ver=0;
function invalidate(){ver++;}
function of(u,c,cat){
  if(APP.mode==='api'&&u.financing)return u.financing;
  const e=cache.get(u);if(e&&e.v===ver&&e.c===c)return e.f;
  const f=compute(u,c,cat);cache.set(u,{v:ver,c,f});return f;
}
function compute(u,c,cat){
  cat=cat||APP.finCatalog;const f=F();
  if(!f||!cat)return {programs:[],methods:['full']};
  const b=(c._bm&&c._bm.v===ver?c._bm.m:(()=>{const m=bmap(c);Object.defineProperty(c,'_bm',{value:{v:ver,m},writable:true,configurable:true,enumerable:false});return m;})()).get(u.buildingId)||{};
  return f.financing(cat,u,b,c);
}
/** Программы каталога для выбора: включённые и с условиями, по банкам. */
function programsByBank(cat){
  cat=cat||APP.finCatalog;if(!cat)return [];
  return cat.banks.map(b=>({bank:b,programs:cat.programs.filter(p=>p.bank===b.id&&p.enabled!==false&&p.kind!=='todo')})).filter(g=>g.programs.length);
}
const bankName=(cat,id)=>{const b=((cat||APP.finCatalog||{}).banks||[]).find(x=>x.id===id);return b?b.name:id;};
const progOf=(cat,id)=>((cat||APP.finCatalog||{}).programs||[]).find(p=>p.id===id);
/** Месяцев до сдачи корпуса (от сегодня); нет срока сдачи — null. */
function monthsLeft(b,today){return b&&b.handover&&F()?F().handoverMonths(b.handover,today||new Date()):null;}

/* Заявки демо-режима (страница открыта файлом): хранятся в браузере вместе с расчётом — их показывает админка. */
const LEADS_KEY='zhk_leads_demo';
function demoLeads(complexId){
  try{const l=JSON.parse(localStorage.getItem(LEADS_KEY)||'[]');return Array.isArray(l)?l.filter(x=>!complexId||x.complexId===complexId):[];}catch(e){return [];}
}
function addDemoLead(l){
  let all=[];try{all=JSON.parse(localStorage.getItem(LEADS_KEY)||'[]');if(!Array.isArray(all))all=[];}catch(e){}
  all.unshift(Object.assign({id:'ld_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),createdAt:new Date().toISOString()},l));
  try{localStorage.setItem(LEADS_KEY,JSON.stringify(all.slice(0,200)));}catch(e){}
}

APP.Fin={demoLeads,addDemoLead,embedded,qText,stageText,of,compute,invalidate,programsByBank,bankName,progOf,monthsLeft,PAY_NAMES};
})();
