/* buildings/residential.js — жилой корпус: каркасы tower/slab/terraced/lshape, материалы, окна-квартиры */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {put,STATUS,MATERIALS,GFH,FH}=APP;
APP.buildingBuilders.residential=function(b,pivot,active){
    const T=this.three,mat=MATERIALS[b.material]||MATERIALS.glass;
    const core=(b.color!=null)?b.color:mat.core;
    const wallMat=new T.MeshStandardMaterial({name:'wall_'+(MATERIALS[b.material]?b.material:'glass'),color:core,roughness:mat.rough,metalness:mat.metal});
    const trimMat=new T.MeshStandardMaterial({name:'trim',color:mat.trim,roughness:0.6,metalness:mat.metal+0.1});
    const Z3=window.ZHK3D||{},PH=Z3.photoMat,fid=PH&&Z3.facadeTexId(b.material);
    if(fid){PH(wallMat,fid,{tint:b.material==='clinker'?0.8:0.4});PH(trimMat,'concrete-smooth',{tint:0.25});}
    const dim=this._dims(b),h=GFH+(b.floors-1)*FH;
    const terr=b.frame==='terraced';

    pivot.add(put(new T.Mesh(new T.BoxGeometry(dim.bw+1.4,0.6,dim.bd+1.4),trimMat),{position:new T.Vector3(0,0.3,0),receiveShadow:true}));
    const shell=new T.Mesh(new T.BoxGeometry(dim.bw-0.4,h,dim.bd-0.4),wallMat);shell.position.y=h/2+0.3;shell.castShadow=shell.receiveShadow=true;pivot.add(shell);
    for(let i=0;i<=b.perFloor;i++){const px=-(b.perFloor*dim.slot)/2+i*dim.slot;pivot.add(put(new T.Mesh(new T.BoxGeometry(0.34,h,dim.bd+0.1),trimMat),{position:new T.Vector3(px,h/2+0.3,0),castShadow:true}));}
    for(let f=1;f<b.floors;f++){const y=0.3+GFH+(f-1)*FH;pivot.add(put(new T.Mesh(new T.BoxGeometry(dim.bw+0.3,0.18,dim.bd+0.3),trimMat),{position:new T.Vector3(0,y,0)}));}
    pivot.add(put(new T.Mesh(new T.BoxGeometry(dim.bw+0.6,0.5,dim.bd+0.6),trimMat),{position:new T.Vector3(0,h+0.3,0),castShadow:true}));
    pivot.add(put(new T.Mesh(new T.BoxGeometry(dim.bw*0.4,1.2,dim.bd*0.4),wallMat),{position:new T.Vector3(dim.bw*0.2,h+1.1,0),castShadow:true}));
    pivot.add(put(new T.Mesh(new T.BoxGeometry(2.2,2.6,0.3),new T.MeshPhysicalMaterial({name:'door',color:0x101722,metalness:0.4,roughness:0.2})),{position:new T.Vector3(0,1.6,dim.bd/2+0.05)}));
    pivot.add(put(new T.Mesh(new T.BoxGeometry(3.4,0.2,1.6),trimMat),{position:new T.Vector3(0,3,dim.bd/2+0.7),castShadow:true}));

    const glassMat=new T.MeshPhysicalMaterial({name:'glass',color:mat.glass,transparent:true,opacity:0.5,roughness:0.08,metalness:0.2});
    for(let f=1;f<=b.floors;f++){const y=0.3+(f===1?GFH/2:GFH+(f-2)*FH+FH/2);pivot.add(put(new T.Mesh(new T.BoxGeometry(dim.bw*0.82,(f===1?GFH:FH)*0.52,0.1),glassMat),{position:new T.Vector3(0,y,-dim.bd/2-0.02)}));}

    active.units.filter(u=>u.buildingId===b.id).forEach(u=>{
      const isComm=u.category==='commercial';const fl=isComm?GFH:FH;
      const shrink=(terr&&u.floor>Math.ceil(b.floors*0.6))?(u.floor-Math.ceil(b.floors*0.6))*0.5:0;
      const uw=dim.slot-0.5-shrink*0.3, uh=fl-0.5, ud=0.5;
      const px=-(b.perFloor*dim.slot)/2+dim.slot/2+u.idx*dim.slot;
      const py=0.3+(isComm?GFH/2:GFH+(u.floor-2)*FH+FH/2);
      const pz=dim.bd/2/* окно на плоскости фасада: утопленное в стену не видно ни на рендере, ни на кадрах облёта */;const cfg=STATUS[u.status];
      const grp=new T.Group();grp.position.set(px,py,pz);
      const gm=new T.MeshPhysicalMaterial({name:'window',color:cfg.base,emissive:cfg.em,emissiveIntensity:0.25,transparent:true,opacity:0.9,roughness:0.12,metalness:0.2});
      const win=new T.Mesh(new T.BoxGeometry(uw*0.9,uh*(isComm?0.82:0.62),ud),gm);win.position.z=0.02;win.castShadow=true;win.userData={id:u.id};grp.add(win);this.hitboxes.push(win);
      grp.add(put(new T.Mesh(new T.BoxGeometry(uw,uh,0.18),new T.MeshStandardMaterial({name:'trim',color:mat.trim,roughness:0.5})),{position:new T.Vector3(0,0,-0.12)}));
      grp.add(put(new T.Mesh(new T.BoxGeometry(uw*0.9,0.06,ud+0.02),new T.MeshStandardMaterial({name:'trim',color:mat.trim})),{position:new T.Vector3(0,0,0.04)}));
      if(!isComm){
        grp.add(put(new T.Mesh(new T.BoxGeometry(uw*0.78,0.14,0.9),trimMat),{position:new T.Vector3(0,-uh/2+0.1,0.5),castShadow:true}));
        grp.add(put(new T.Mesh(new T.BoxGeometry(uw*0.78,0.6,0.05),new T.MeshPhysicalMaterial({name:'glass',color:mat.glass,transparent:true,opacity:0.4,roughness:0.1})),{position:new T.Vector3(0,-uh/2+0.42,0.92)}));
      }else{
        grp.add(put(new T.Mesh(new T.BoxGeometry(uw*0.9,0.5,0.1),new T.MeshStandardMaterial({name:'trim',color:mat.trim})),{position:new T.Vector3(0,uh/2+0.1,0.1)}));
      }
      const edge=new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(uw*0.9,uh*(isComm?0.82:0.62),ud)),new T.LineBasicMaterial({color:cfg.base,transparent:true,opacity:0.7}));edge.position.copy(win.position);grp.add(edge);
      pivot.add(grp);this.unitMeshes.set(u.id,{grp,mat:gm,edges:edge});
    });

    for(let f=1;f<=b.floors;f++){const y=0.3+(f===1?GFH/2:GFH+(f-2)*FH+FH/2);
      const lab=this._label(''+f,{sx:1.1,sy:1.1,fs:40,bg:'rgba(10,15,30,0.55)',fg:'#cbd5e1'});
      const wx=-(b.perFloor*dim.slot)/2-1.1;const p=new T.Vector3(wx,0,dim.bd/2);p.applyAxisAngle(new T.Vector3(0,1,0),(b.rot||0)*Math.PI/180);
      lab.position.set(b.x+p.x,0.2+y,b.z+p.z);this.labelGroup.add(lab);}
  };
})();
