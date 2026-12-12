/* env/playground.js — детская площадка */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {put}=APP;
APP.envBuilders=APP.envBuilders||{};
APP.envBuilders.playground=function(e,cfg,grp){const T=this.three;
        grp.add(put(new T.Mesh(new T.CylinderGeometry(3.4,3.4,0.2,20),new T.MeshStandardMaterial({color:0xf97316,roughness:0.9})),{position:new T.Vector3(0,0.12,0)}));
        grp.add(put(new T.Mesh(new T.BoxGeometry(0.8,0.1,2.4),new T.MeshStandardMaterial({color:0xfbbf24})),{position:new T.Vector3(0,0.9,0),rotation:new T.Euler(-0.5,0,0),castShadow:true}));
        grp.add(put(new T.Mesh(new T.BoxGeometry(1,1.6,1),new T.MeshStandardMaterial({color:0xef4444})),{position:new T.Vector3(0,0.8,1),castShadow:true}));
        const bar=new T.MeshStandardMaterial({color:0x3b82f6});grp.add(put(new T.Mesh(new T.BoxGeometry(2.4,0.1,0.1),bar),{position:new T.Vector3(-1.5,1.6,-1)}));
        grp.add(put(new T.Mesh(new T.CylinderGeometry(0.05,0.05,1.6,6),bar),{position:new T.Vector3(-2.4,0.8,-1)}));grp.add(put(new T.Mesh(new T.CylinderGeometry(0.05,0.05,1.6,6),bar),{position:new T.Vector3(-0.6,0.8,-1)}));
};
})();
