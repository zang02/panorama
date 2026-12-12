/* parking/above.js — надземный многоуровневый паркинг */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {put,STATUS}=APP;
APP.parkingBuilders=APP.parkingBuilders||{};
APP.parkingBuilders.above=function({T,mat,col,n,units,b,pivot,active}){
    const levelH=1.7,hgt=b.floors*levelH,w=n*2.6+2,d=7;
    const shell=new T.Mesh(new T.BoxGeometry(w,hgt,d),new T.MeshStandardMaterial({name:'wall_concrete',color:col,roughness:0.85}));shell.position.y=hgt/2+0.2;shell.castShadow=shell.receiveShadow=true;pivot.add(shell);
    for(let f=0;f<b.floors;f++)pivot.add(put(new T.Mesh(new T.BoxGeometry(w-1.2,0.75,d+0.1),new T.MeshStandardMaterial({color:0x0b1220,roughness:0.5})),{position:new T.Vector3(0,0.2+f*levelH+levelH*0.55,0)}));
    pivot.add(put(new T.Mesh(new T.BoxGeometry(w+0.4,0.3,d+0.4),new T.MeshStandardMaterial({color:mat.trim})),{position:new T.Vector3(0,hgt+0.3,0),castShadow:true}));
    units.forEach(u=>{const px=-(w-2)/2+(u.idx%n)*2.6+1.3,py=0.2+(u.floor-1)*levelH+levelH*0.55;const cfg=STATUS[u.status];
      const m=new T.MeshStandardMaterial({name:'window',color:cfg.base,emissive:cfg.em,emissiveIntensity:0.3,transparent:true,opacity:0.9});
      const box=new T.Mesh(new T.BoxGeometry(2.1,0.7,0.3),m);box.position.set(px,py,d/2+0.08);box.userData={id:u.id};box.castShadow=true;pivot.add(box);this.hitboxes.push(box);
      this.unitMeshes.set(u.id,{grp:box,mat:m,edges:{material:{}}});});
    pivot.add(put(new T.Mesh(new T.BoxGeometry(3,0.2,5),new T.MeshStandardMaterial({color:0x2b2f36})),{position:new T.Vector3(-w/2+1.5,0.4,d/2+3),rotation:new T.Euler(-0.2,0,0)}));
};
})();
