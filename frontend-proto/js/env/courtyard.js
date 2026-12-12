/* env/courtyard.js — закрытый двор (ограда, газон, деревья, скамья) */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {put}=APP;
APP.envBuilders=APP.envBuilders||{};
APP.envBuilders.courtyard=function(e,cfg,grp){const T=this.three;
        const w=12,d=10;grp.add(put(new T.Mesh(new T.BoxGeometry(w,0.2,d),new T.MeshStandardMaterial({name:'lawn',color:0x2f7d37,roughness:0.9})),{position:new T.Vector3(0,0.12,0),receiveShadow:true}));
        const fence=new T.MeshStandardMaterial({color:0x8a8f96,roughness:0.6});
        for(let x=-w/2;x<=w/2;x+=1.5){grp.add(put(new T.Mesh(new T.BoxGeometry(0.08,0.9,0.08),fence),{position:new T.Vector3(x,0.55,-d/2)}));grp.add(put(new T.Mesh(new T.BoxGeometry(0.08,0.9,0.08),fence),{position:new T.Vector3(x,0.55,d/2)}));}
        for(let z=-d/2;z<=d/2;z+=1.5){grp.add(put(new T.Mesh(new T.BoxGeometry(0.08,0.9,0.08),fence),{position:new T.Vector3(-w/2,0.55,z)}));grp.add(put(new T.Mesh(new T.BoxGeometry(0.08,0.9,0.08),fence),{position:new T.Vector3(w/2,0.55,z)}));}
        grp.add(this._tree(-3,-2,1));grp.add(this._tree(3,2,1.1));grp.add(this._tree(3,-3,0.9));
        grp.add(put(new T.Mesh(new T.BoxGeometry(2,0.1,0.5),new T.MeshStandardMaterial({color:0x7a5230})),{position:new T.Vector3(0,0.5,0)}));
};
})();
