/* parking/guest.js — гостевой наземный паркинг (асфальт, разметка, шлагбаум, будка) */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {put,STATUS}=APP;
APP.parkingBuilders=APP.parkingBuilders||{};
APP.parkingBuilders.guest=function({T,mat,col,n,units,b,pivot,active}){
      const w=n*2.8+3, d=8;
      pivot.add(put(new T.Mesh(new T.BoxGeometry(w,0.14,d),new T.MeshStandardMaterial({name:'road',color:0x2f343b,roughness:0.9})),{position:new T.Vector3(0,0.1,0),receiveShadow:true}));
      units.forEach(u=>{const px=-(w-2)/2+(u.idx%n)*2.8+1.2;const cfg=STATUS[u.status];
        pivot.add(put(new T.Mesh(new T.BoxGeometry(2.4,0.02,4.6),new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.35})),{position:new T.Vector3(px,0.19,-1)}));
        const m=new T.MeshStandardMaterial({name:'car',color:cfg.base,emissive:cfg.em,emissiveIntensity:0.3,transparent:true,opacity:0.85});
        const box=new T.Mesh(new T.BoxGeometry(2.2,0.5,4.3),m);box.position.set(px,0.4,-1);box.userData={id:u.id};box.castShadow=true;pivot.add(box);this.hitboxes.push(box);
        this.unitMeshes.set(u.id,{grp:box,mat:m,edges:{material:{}}});});
      pivot.add(put(new T.Mesh(new T.BoxGeometry(2,2.4,2),new T.MeshStandardMaterial({color:0x0ea5e9,roughness:0.5})),{position:new T.Vector3(-w/2-1.5,1.2,d/2-1),castShadow:true}));
      pivot.add(put(new T.Mesh(new T.BoxGeometry(4,0.15,0.15),new T.MeshStandardMaterial({color:0xef4444})),{position:new T.Vector3(-w/2+2,1.1,d/2-1)}));

};
})();
