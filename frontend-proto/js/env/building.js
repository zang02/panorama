/* env/building.js — здания района: больница, школа, магазин, жилой дом */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {put}=APP;
APP.envBuilders=APP.envBuilders||{};
APP.envBuilders.house=function(e,cfg,grp){const T=this.three;
        const body=new T.Mesh(new T.BoxGeometry(cfg.w,cfg.h,cfg.d),new T.MeshStandardMaterial({name:'wall_env',color:cfg.color,roughness:0.8}));body.position.y=cfg.h/2;body.castShadow=body.receiveShadow=true;grp.add(body);
        grp.add(put(new T.Mesh(new T.BoxGeometry(cfg.w+0.3,0.3,cfg.d+0.3),new T.MeshStandardMaterial({color:0x334155})),{position:new T.Vector3(0,cfg.h+0.1,0)}));
        for(let f=1;f<Math.round(cfg.h/2.2);f++)grp.add(put(new T.Mesh(new T.BoxGeometry(cfg.w*0.8,0.8,0.08),new T.MeshPhysicalMaterial({name:'glass',color:0x9ad8f0,transparent:true,opacity:0.45})),{position:new T.Vector3(0,f*2.2,cfg.d/2+0.02)}));
        if(e.type==='hospital'){const cm=new T.MeshStandardMaterial({color:0xffffff,emissive:0xff2222,emissiveIntensity:0.35});
          grp.add(put(new T.Mesh(new T.BoxGeometry(0.5,1.6,0.2),cm),{position:new T.Vector3(0,cfg.h*0.75,cfg.d/2+0.12)}));
          grp.add(put(new T.Mesh(new T.BoxGeometry(1.6,0.5,0.2),cm),{position:new T.Vector3(0,cfg.h*0.75,cfg.d/2+0.12)}));}
};
APP.envBuilders.hospital=APP.envBuilders.school=APP.envBuilders.shop=APP.envBuilders.house;
})();
