/* scene/insol-worker.js — Web Worker: инсоляция квартир ЖК за день (ZHK3D.sun.insolation по всем жилым корпусам района).
   Вход: {id, geo, day, boxes, buildings:{id:{x,z,rot,geometry}}, units:[{id,b,section,floor,facade}]}.
   Выход: {id, progress:0..1} и {id, done:true, hours:{unitId:часы}, ms}. */
importScripts('../shared/sun.js');
self.onmessage=e=>{
  const m=e.data,S=self.ZHK3D.sun,t0=Date.now(),hours={};
  for(let i=0;i<m.units.length;i++){
    const u=m.units[i],b=m.buildings[u.b];
    try{hours[u.id]=S.insolation(u,b,m.boxes,m.geo,m.day);}catch(err){hours[u.id]=null;}
    if(i%100===99)self.postMessage({id:m.id,progress:(i+1)/m.units.length});}
  self.postMessage({id:m.id,done:true,hours,ms:Date.now()-t0});
};
