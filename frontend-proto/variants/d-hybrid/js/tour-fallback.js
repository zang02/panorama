/* variants/d-hybrid/js/tour-fallback.js — собственный минимальный equirect-просмотрщик на Three.js (r128).
   Запасной вариант, если Photo Sphere Viewer не загрузился (нет CDN / старый браузер). Один шейдер на весь экран:
   по лучу камеры считаем lon/lat и берём пиксель панорамы — те же формулы, что при рендере (tools/render_panos.py). */
(function(){
'use strict';
class MiniPano{
  constructor(container,cb){
    const T=THREE;this.cb=cb||{};this.el=container;this.yaw=0;this.pitch=0;this.fov=1.15;this.texCache={};this.items=[];
    const r=this.r=new T.WebGLRenderer({antialias:false});r.setPixelRatio(Math.min(devicePixelRatio,2));container.appendChild(r.domElement);
    r.domElement.style.cssText='position:absolute;inset:0;width:100%;height:100%;cursor:grab;touch-action:none';
    this.layer=document.createElement('div');this.layer.style.cssText='position:absolute;inset:0;overflow:hidden;pointer-events:none';container.appendChild(this.layer);
    this.scene=new T.Scene();this.cam=new T.OrthographicCamera(-1,1,1,-1,0,1);
    this.mat=new T.ShaderMaterial({uniforms:{tex:{value:null},yaw:{value:0},pitch:{value:0},fov:{value:this.fov},aspect:{value:1}},
      vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`uniform sampler2D tex;uniform float yaw,pitch,fov,aspect;varying vec2 vUv;
        void main(){vec2 p=(vUv-.5)*2.;float f=tan(fov*.5);
          vec3 fw=vec3(sin(yaw)*cos(pitch),sin(pitch),-cos(yaw)*cos(pitch));vec3 rt=normalize(cross(fw,vec3(0.,1.,0.)));vec3 up=cross(rt,fw);
          vec3 d=normalize(fw+rt*p.x*aspect*f+up*p.y*f);
          vec2 uv=vec2(atan(d.x,-d.z)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.14159265+.5);gl_FragColor=vec4(texture2D(tex,uv).rgb,1.);}`});
    this.scene.add(new T.Mesh(new T.PlaneGeometry(2,2),this.mat));
    this._bind();addEventListener('resize',()=>this._resize());this._resize();this._loop();
  }
  _resize(){const W=this.el.clientWidth||innerWidth,H=this.el.clientHeight||innerHeight;this.W=W;this.H=H;this.r.setSize(W,H,false);this.mat.uniforms.aspect.value=W/H;}
  _bind(){const d=this.r.domElement;let drag=null;
    d.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY};d.setPointerCapture(e.pointerId);d.style.cursor='grabbing';});
    d.addEventListener('pointermove',e=>{if(!drag)return;const k=this.fov/this.H;this.yaw-=(e.clientX-drag.x)*k;this.pitch+=(e.clientY-drag.y)*k;
      this.pitch=Math.max(-1.45,Math.min(1.45,this.pitch));drag={x:e.clientX,y:e.clientY};});
    d.addEventListener('pointerup',()=>{drag=null;d.style.cursor='grab';});
    d.addEventListener('wheel',e=>{e.preventDefault();this.fov=Math.max(0.5,Math.min(1.8,this.fov*(1+e.deltaY*0.001)));},{passive:false});}
  _tex(url){if(this.texCache[url])return this.texCache[url];
    return this.texCache[url]=new Promise((res,rej)=>new THREE.TextureLoader().load(url,t=>{t.minFilter=THREE.LinearFilter;t.generateMipmaps=false;t.wrapS=THREE.RepeatWrapping;res(t)},undefined,rej));}
  async setPoint(point,markers,opt){
    opt=opt||{};const fade=document.getElementById('fade');if(fade)fade.style.opacity=1;
    const t=await this._tex(point.file);this.mat.uniforms.tex.value=t;
    if(opt.yaw!=null)this.yaw=opt.yaw;this.pitch=opt.pitch!=null?opt.pitch:(point.pos[1]>10?-0.35:0);
    this._markers(markers);if(fade)setTimeout(()=>fade.style.opacity=0,60);
    if(this.cb.onNode)this.cb.onNode(point.id);
  }
  _markers(m){
    this.layer.innerHTML='';this.items=[];const add=(cls,html,dir,data,style)=>{const el=document.createElement('div');el.className='fm';el.style.pointerEvents='auto';
      el.innerHTML=`<div class="${cls}" style="${style||''}">${html}</div>`;el.firstChild.addEventListener('click',e=>{e.stopPropagation();this.cb.onMarker&&this.cb.onMarker(data);});
      this.layer.appendChild(el);this.items.push({el,yaw:dir.yaw,pitch:dir.pitch,kind:data.type});};
    m.units.forEach(u=>add('mk-u','',u,{type:'unit',id:u.id},'background:'+u.color));
    m.buildings.forEach(b=>add('mk-b',`${b.name}<small>${b.kind==='parking'?'паркинг':'свободно '+b.free}</small>`,b,{type:'building',id:b.id}));
    m.links.forEach(l=>add('mk-l',`<i>➜</i>${l.name}`,l,{type:'link',id:l.id}));
  }
  _project(yaw,pitch){const f=Math.tan(this.fov/2),asp=this.W/this.H;
    const fw=[Math.sin(this.yaw)*Math.cos(this.pitch),Math.sin(this.pitch),-Math.cos(this.yaw)*Math.cos(this.pitch)];
    let rt=[-fw[2],0,fw[0]];const n=Math.hypot(rt[0],rt[2])||1;rt=[rt[0]/n,0,rt[2]/n];
    const up=[rt[1]*fw[2]-rt[2]*fw[1],rt[2]*fw[0]-rt[0]*fw[2],rt[0]*fw[1]-rt[1]*fw[0]];
    const d=[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)];
    const z=d[0]*fw[0]+d[1]*fw[1]+d[2]*fw[2];if(z<=0.05)return null;
    const x=d[0]*rt[0]+d[1]*rt[1]+d[2]*rt[2],y=d[0]*up[0]+d[1]*up[1]+d[2]*up[2];
    const px=x/(z*f*asp),py=y/(z*f);if(Math.abs(px)>1.15||Math.abs(py)>1.15)return null;
    return[(px*.5+.5)*this.W,(.5-py*.5)*this.H];}
  _loop(){const step=()=>{this._raf=requestAnimationFrame(step);
    const u=this.mat.uniforms;u.yaw.value=this.yaw;u.pitch.value=this.pitch;u.fov.value=this.fov;this.r.render(this.scene,this.cam);
    this.items.forEach(it=>{const p=this._project(it.yaw,it.pitch);if(!p){it.el.style.display='none';return;}it.el.style.display='';
      it.el.style.transform=`translate(${p[0]}px,${p[1]}px) translate(-50%,-50%)`;});
    if(this.cb.onYaw)this.cb.onYaw(this.yaw,this.fov);};step();}
  destroy(){cancelAnimationFrame(this._raf);this.r.dispose();this.el.innerHTML='';}
}
window.MiniPano=MiniPano;
})();
