/* core/css.js — загружаемый CSS для доп. объектов (инсталляции и т.д.).
   Любой объект района может ссылаться на css-файл (e.css) и/или иметь свой локальный CSS (e.customCss),
   который хранится вместе с данными ЖК и применяется только к этому объекту (класс .zhk-o-<id>). */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const loaded={};
function loadCSS(url){
  if(!url||typeof document==='undefined')return Promise.resolve();
  if(loaded[url])return loaded[url];
  loaded[url]=new Promise(res=>{const l=document.createElement('link');l.rel='stylesheet';l.href=url;l.onload=()=>res(true);l.onerror=()=>res(false);document.head.appendChild(l);});
  return loaded[url];
}
function injectCSS(id,text){
  if(typeof document==='undefined')return;
  let s=document.getElementById('zhk-css-'+id);
  if(!s){s=document.createElement('style');s.id='zhk-css-'+id;document.head.appendChild(s);}
  s.textContent=text||'';
}
// читаем значения CSS-переменных у элемента-«образца» объекта
function readVars(cls,id,extra){
  const def={color:'#a855f7',w:2,h:4,d:2,shape:'box',glow:0.3,label:''};
  if(typeof document==='undefined'||!document.body||!window.getComputedStyle)return def;
  const el=document.createElement('div');el.className=cls+' zhk-o-'+id;el.style.cssText='position:absolute;left:-9999px;visibility:hidden';document.body.appendChild(el);
  const cs=getComputedStyle(el),v=n=>cs.getPropertyValue(n).trim();
  const num=(n,d)=>{const x=parseFloat(v(n));return isFinite(x)?x:d};
  const out={color:v('--obj-color')||def.color,w:num('--obj-w',def.w),h:num('--obj-h',def.h),d:num('--obj-d',def.d),
    shape:(v('--obj-shape')||def.shape).replace(/['"]/g,''),glow:num('--obj-glow',def.glow),label:(v('--obj-label')||'').replace(/^['"]|['"]$/g,'')};
  el.remove();return out;
}
Object.assign(APP,{loadCSS,injectCSS,readVars});
})();
