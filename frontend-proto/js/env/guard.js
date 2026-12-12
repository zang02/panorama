/* env/guard.js — охранная будка и шлагбаум */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {put}=APP;
APP.envBuilders=APP.envBuilders||{};
APP.envBuilders.guard=function(e,cfg,grp){const T=this.three;
        grp.add(put(new T.Mesh(new T.BoxGeometry(2.2,2.6,2.2),new T.MeshStandardMaterial({color:cfg.color,roughness:0.5})),{position:new T.Vector3(0,1.3,0),castShadow:true}));
        grp.add(put(new T.Mesh(new T.BoxGeometry(2.4,0.9,2.4),new T.MeshPhysicalMaterial({color:0x9ad8f0,transparent:true,opacity:0.5,roughness:0.1})),{position:new T.Vector3(0,1.7,0)}));
        grp.add(put(new T.Mesh(new T.BoxGeometry(5,0.15,0.15),new T.MeshStandardMaterial({color:0xef4444})),{position:new T.Vector3(3,1.2,0)}));
};
})();
