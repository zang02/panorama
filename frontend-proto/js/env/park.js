/* env/park.js — сквер / парк */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {put}=APP;
APP.envBuilders=APP.envBuilders||{};
APP.envBuilders.park=function(e,cfg,grp){const T=this.three;
        grp.add(put(new T.Mesh(new T.CylinderGeometry(4,4,0.2,20),new T.MeshStandardMaterial({name:'lawn',color:0x2f6b33})),{position:new T.Vector3(0,0.12,0)}));
        for(let i=0;i<5;i++){const a=i/5*6.28;grp.add(this._tree(Math.cos(a)*2.6,Math.sin(a)*2.6,1));}
};
})();
