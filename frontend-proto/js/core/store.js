/* core/store.js — сохранение (localStorage), общее для витрины и админки */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {eligiblePrograms,demoProject}=APP;
const STORE='zhk_city_v3';
function load(){
  let st=null;
  try{const raw=localStorage.getItem(STORE);if(raw){const p=JSON.parse(raw);if(p&&Array.isArray(p.complexes)&&p.complexes.length)st=p;}}catch(e){}
  if(!st)st=demoProject();
  st.complexes.forEach(c=>{if(!c.env)c.env=[];c.buildings.forEach(b=>{if(b.ptype==null)b.ptype='above';if(b.rot==null)b.rot=0;});
    c.units.forEach(u=>{if(!u.mortgage)u.mortgage=eligiblePrograms(u);if(!u.category)u.category='apartment';});});
  st.active=st.complexes.find(c=>c.id===st.activeId)||st.complexes[0];st.activeId=st.active.id;
  return st;
}
function save(st){try{localStorage.setItem(STORE,JSON.stringify({v:st.v,activeId:st.activeId,complexes:st.complexes}))}catch(e){}}
Object.assign(APP,{STORE,load,save});
})();
