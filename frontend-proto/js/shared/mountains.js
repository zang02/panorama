/* shared/mountains.js — горы на горизонте (Geo.mountainsDeg — азимут хребта, 180 — на юге, как Заилийский Алатау в Алматы).
   Рельеф условный: предгорья, еловый пояс, скалы и снег; один меш с цветами вершин, без тумана сцены (дымка — в цвете). */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
const fract=v=>v-Math.floor(v),h2=(x,y)=>fract(Math.sin(x*127.1+y*311.7)*43758.5453),sm=t=>t*t*(3-2*t),cl=(v,a,b)=>Math.max(a,Math.min(b,v));
function noise(x,y){const i=Math.floor(x),j=Math.floor(y),u=sm(x-i),v=sm(y-j);return(h2(i,j)*(1-u)+h2(i+1,j)*u)*(1-v)+(h2(i,j+1)*(1-u)+h2(i+1,j+1)*u)*v;}
function ridged(x,y){let s=0,a=0.5,n=0;for(let o=0;o<5;o++){const r=1-Math.abs(2*noise(x,y)-1);s+=a*r*r;n+=a;x=x*2.03+17.7;y=y*2.03+9.2;a*=0.52;}return s/n;}
/** Направление на горы в сцене: [x, z] (северный угол учтён). */
function dir(geo){const a=((geo.mountainsDeg||0)-(geo.northDeg||0))*Math.PI/180;return[Math.sin(a),-Math.cos(a)];}
/** opts: {geo, cx, cz, inner — где начинается рельеф, ground — цвет земли у подножия}. Возвращает Mesh. */
function build(T,opts){
  const gain=opts.gain==null?0.78:opts.gain,g=opts.geo,r0=opts.inner||1300,r1=r0+2300,H=opts.height||r1*0.155,d=dir(g),az0=Math.atan2(d[0],d[1]),half=1.45,NA=220,NR=64;
  const P=[],C=[],I=[],HZ=[],col=T.Color,G=new col(opts.ground==null?0x586b4e:opts.ground),FOOT=new col(0x71804f),WOOD=new col(0x35513f),ROCK=new col(0x6b6a6e),SNOW=new col(0xf6fafd),HAZE=new col(0x9db6cf),c=new col();
  for(let i=0;i<=NR;i++){const t=i/NR,r=r0+(r1-r0)*t;
    for(let j=0;j<=NA;j++){const u=j/NA*2-1,a=az0+u*half,x=Math.sin(a)*r,z=Math.cos(a)*r;
      const side=sm(cl((1-Math.abs(u))/0.45,0,1)),rise=Math.pow(cl(t/0.82,0,1),1.7)*(1-0.35*cl((t-0.82)/0.18,0,1));
      const n=ridged(x/760+3.1,z/760+7.7),big=0.62+0.5*noise(x/1500+1.3,z/1500+4.1),foot=noise(x/210,z/210)*0.05*sm(cl(t/0.15,0,1));
      const h=H*side*(rise*big*(0.42+0.78*n)+foot),y=h-0.4;
      P.push(opts.cx+x,y,opts.cz+z);
      const e=h/H+(noise(x/90,z/90)-0.5)*0.12;
      c.copy(G);c.lerp(FOOT,cl(t/0.06,0,1));c.lerp(WOOD,sm(cl((e-0.04)/0.07,0,1)));c.lerp(ROCK,sm(cl((e-0.27)/0.1,0,1)));c.lerp(SNOW,sm(cl((e-0.5-0.22*(1-n))/0.07,0,1)));
      C.push(c.r,c.g,c.b);HZ.push(cl(0.05+0.33*t,0,1));}}
  const w=NA+1;for(let i=0;i<NR;i++)for(let j=0;j<NA;j++){const a=i*w+j,b=a+1,q=a+w,e=q+1;I.push(a,b,q,b,e,q);}
  let geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(P,3));geo.setAttribute('color',new T.Float32BufferAttribute(C,3));geo.setIndex(I);
  geo.computeVertexNormals();
  const nr=geo.attributes.normal;let up=0;for(let i=0;i<nr.count;i++)up+=nr.getY(i);if(up<0){const ix=geo.index.array;for(let i=0;i<ix.length;i+=3){const q=ix[i];ix[i]=ix[i+1];ix[i+1]=q;}geo.computeVertexNormals();}
  // рельеф: боковой свет запечён в цвет (склоны, обращённые к городу, в полдень в тени — без этого хребет выглядит плоским), затем дымка
  const n=geo.attributes.normal,ca=geo.attributes.color,L=[-d[1]*0.72-d[0]*0.25,0.62,d[0]*0.72-d[1]*0.25];
  for(let i=0;i<n.count;i++){const q=n.getX(i)*L[0]+n.getY(i)*L[1]+n.getZ(i)*L[2],k=0.42+0.95*Math.max(0,q)*Math.max(0.6,1.15-n.getY(i)*0.35),z=HZ[i],b=HZ[i]<0.07?1:k;
    const w=1-(1-gain)*Math.min(1,(HZ[i]-0.05)/0.04),f=(v,h)=>(Math.min(1,v*b)*(1-z)+h*z)*w;ca.setXYZ(i,f(ca.getX(i),HAZE.r),f(ca.getY(i),HAZE.g),f(ca.getZ(i),HAZE.b));}
  const m=new T.Mesh(geo,new T.MeshLambertMaterial({color:0xffffff,vertexColors:true,fog:false}));m.name='mountains';m.raycast=()=>{};m.frustumCulled=false;m.userData={inner:r0,outer:r1,height:H,dir:d};return m;}
/** Камера «Горы»: с противоположной от гор стороны, невысоко — хребет встаёт за домами. box: {cx,cz,R,maxH}. */
function view(geo,box){const d=dir(geo),D=box.R*1.35+box.maxH;return{pos:[box.cx-d[0]*D,box.maxH*1.15+D*0.06,box.cz-d[1]*D],target:[box.cx+d[0]*box.R*0.2,box.maxH*0.95,box.cz+d[1]*box.R*0.2]};}
Z.mountains={build,dir,view,has:g=>!!g&&g.mountainsDeg!=null};
})(typeof globalThis!=='undefined'?globalThis:this);
