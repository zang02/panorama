/* parking/core.js — диспетчер паркингов: тип берётся из реестра APP.parkingBuilders (above / underground / guest) */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {MATERIALS}=APP;
APP.buildingBuilders.parking=function(b,pivot,active){
  const T=this.three,mat=MATERIALS[b.material]||MATERIALS.concrete;const col=(b.color!=null)?b.color:0x9a9a92;
  const pt=b.ptype||'above';const n=b.perFloor;const units=active.units.filter(u=>u.buildingId===b.id);
  const fn=APP.parkingBuilders[pt]||APP.parkingBuilders.above;fn.call(this,{T,mat,col,n,units,b,pivot,active});
};
})();
