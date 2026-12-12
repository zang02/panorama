/* env/stop.js — остановка */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {put}=APP;
APP.envBuilders=APP.envBuilders||{};
APP.envBuilders.stop=function(e,cfg,grp){const T=this.three;
        grp.add(put(new T.Mesh(new T.CylinderGeometry(0.08,0.08,2.4,8),new T.MeshStandardMaterial({color:0x64748b})),{position:new T.Vector3(0,1.2,0)}));
        grp.add(put(new T.Mesh(new T.BoxGeometry(3,0.12,1.3),new T.MeshStandardMaterial({color:cfg.color,roughness:0.5})),{position:new T.Vector3(1,2.3,0),castShadow:true}));
        grp.add(put(new T.Mesh(new T.BoxGeometry(2.4,0.1,0.4),new T.MeshStandardMaterial({color:0x7a5230})),{position:new T.Vector3(1,0.5,0)}));
};
})();
