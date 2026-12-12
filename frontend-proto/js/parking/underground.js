/* parking/underground.js — подземный паркинг (озеленённая кровля, стеклянный павильон, рампа, уровни под землёй) */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {put,STATUS}=APP;
APP.parkingBuilders=APP.parkingBuilders||{};
APP.parkingBuilders.underground=function({T,mat,col,n,units,b,pivot,active}){
      if(b.geometry&&b.geometry.type==='underground'&&APP.Parking3D&&units.some(u=>u.plan)){APP.Parking3D.build(this,{T,b,units,pivot,active});return;}
      const w=n*2.6+3, d=8, levelH=2.2;
      pivot.add(put(new T.Mesh(new T.BoxGeometry(w+2,0.3,d+2),new T.MeshStandardMaterial({name:'lawn',color:0x3e6b39,roughness:0.95})),{position:new T.Vector3(0,0.15,0),receiveShadow:true}));
      pivot.add(put(new T.Mesh(new T.BoxGeometry(4,2.6,3),new T.MeshPhysicalMaterial({color:mat.glass,transparent:true,opacity:0.5,roughness:0.1,metalness:0.3})),{position:new T.Vector3(w/2-2,1.3,d/2-1.5),castShadow:true}));
      pivot.add(put(new T.Mesh(new T.BoxGeometry(3.4,0.2,6),new T.MeshStandardMaterial({color:0x2b2f36})),{position:new T.Vector3(-w/2+2,-0.6,d/2+2),rotation:new T.Euler(0.28,0,0)}));
      const sign=this._label('P ↓',{sx:2.2,sy:1.3,bg:'rgba(37,99,235,0.85)',fg:'#fff'});sign.position.set(b.x+(w/2-2),0.2+3.2,b.z+(d/2-1.5));this.labelGroup.add(sign);
      units.forEach(u=>{const lvl=u.floor;const px=-(w-2)/2+(u.idx%n)*2.6+1.3;const py=-0.8-(lvl-1)*levelH;const cfg=STATUS[u.status];
        if(u.idx%n===0)pivot.add(put(new T.Mesh(new T.BoxGeometry(w,0.12,d),new T.MeshStandardMaterial({color:0x3a3f47,transparent:true,opacity:0.5})),{position:new T.Vector3(0,py-0.4,0)}));
        const m=new T.MeshStandardMaterial({color:cfg.base,emissive:cfg.em,emissiveIntensity:0.35,transparent:true,opacity:0.9});
        const box=new T.Mesh(new T.BoxGeometry(2.2,0.6,4.2),m);box.position.set(px,py,-1);box.userData={id:u.id};pivot.add(box);this.hitboxes.push(box);
        this.unitMeshes.set(u.id,{grp:box,mat:m,edges:{material:{}}});});

};
})();
