/* b-common.js — общее для рендерера и просмотрщика: хэш геометрии ЖК.
   Хэш меняется, когда меняется то, что видно на кадрах (корпуса, паркинги, объекты района).
   Статусы, цены, комнатность, ипотека на кадры НЕ влияют — они берутся из данных вживую. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
function fnv(s){let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}return h.toString(16).padStart(8,'0');}
function geoHash(c){
  const b=(c.buildings||[]).map(b=>[b.id,b.kind,b.frame,b.material,b.color,b.floors,b.perFloor,b.x,b.z,b.rot||0,b.ptype||''].join('|')).join(';');
  const e=(c.env||[]).map(e=>[e.id,e.type,e.x,e.z,e.rot||0,e.css||'',e.customCss||'',e.model||''].join('|')).join(';'); // model входит в геометрию (контракт 1.1)
  return fnv(b+'#'+e);
}
APP.geoHash=geoHash;
})();
