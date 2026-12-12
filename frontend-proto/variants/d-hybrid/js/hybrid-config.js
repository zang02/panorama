/* variants/d-hybrid/js/hybrid-config.js — применяет data/hybrid-config.json к корпусам ЖК (только в памяти страницы). */
(function(){
'use strict';
const APP=window.APP;
APP.applyHybridConfig=function(active,cfg){
  const m=(cfg&&cfg.models)||{};
  (active.buildings||[]).forEach(b=>{const c=m[b.code];if(c&&b.kind!=='parking'){b.model=c.model;if(c.modelFit)b.modelFit=c.modelFit;}});
};
APP.loadHybridConfig=function(){return fetch('data/hybrid-config.json').then(r=>r.ok?r.json():{}).catch(()=>({}));};
})();
