import * as T from 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.min.js';
export const FINGERS=[[1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]];
export const EDGES=[[0,1],[0,5],[0,9],[0,13],[0,17],[5,9],[9,13],[13,17],...FINGERS.flatMap(f=>f.slice(1).map((n,i)=>[f[i],n]))];
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), UP=V(0,1,0);
const rootLayout=[[-.51,.39,.06],[-.52,1.01,0],[-.17,1.11,0],[.17,1.055,0],[.47,.90,.025]], sizes=[[.46,.32,.245],[.47,.30,.24],[.53,.35,.255],[.49,.33,.23],[.375,.26,.21]];
const mix=(a,b,t)=>a+(b-a)*t;
export function preset(mode){const pts=[V(0,0,0)];FINGERS.forEach((f,i)=>{
 const [x,y,z]=rootLayout[i];pts[f[0]]=V(x,y,z);
 for(let j=1;j<4;j++){
  const a=mode==='fist'?(i===0?[.38,.56,.9]:[.98,2.01,2.67])[j-1]:mode==='pinch'?(i===0?[.37,.64,.83]:i===1?[.42,1.30,2.18]:[.17,.06,.1])[j-1]:[.05,.08,.13][j-1];
  const dx=(i===0?(mode==='open'?-.73:.36):(i-2.45)*(mode==='fist'?.018:.08));
  const dir=V(dx,Math.cos(a)*(i===0?.7:1),Math.sin(a)).normalize();
  pts[f[j]]=pts[f[j-1]].clone().addScaledVector(dir,sizes[i][j-1]);
 }
 if(mode==='pinch'&&i===1){const touch=pts[4].clone().add(V(-.055,.014,.015));const k=pts[6].clone().lerp(touch,.70).add(V(.015,.13,-.02));pts[7]=k;pts[8]=touch;}
 });return pts;}
export function tracked(world,img,mirror=true,handed=''){
 if(world?.length!==21 || img?.length!==21 || ![...world,...img].every(p=>[p.x,p.y,p.z].every(Number.isFinite)))return null;
 const sign=mirror?-1:1;
 const v=world.map(p=>V(sign*p.x,-p.y,-p.z)); const wrist=v[0].clone();
 const x=v[17].clone().sub(v[5]); const y=v[9].clone().sub(wrist); const len=y.length();
 if(len<.025||len>.22||x.length()<.025)return null;
 y.normalize();x.addScaledVector(y,-x.dot(y));if(x.length()<.012)return null;x.normalize();
 const z=new T.Vector3().crossVectors(x,y).normalize();
 // Palm crosses the thumb-side axis with the metacarpal axis; parity keeps depth offsets consistent across hands.
 const parity=(handed==='Left'?-1:1)*(mirror?1:-1);
 const pos=V(T.MathUtils.clamp(sign*(img[0].x-.5)*1.25,-.58,.58), T.MathUtils.clamp((.70-img[0].y)*1.5,-.58,.59), 0);
 const pts=[pos]; FINGERS.forEach((f,i)=>{
 const [a,b,c]=rootLayout[i]; pts[f[0]]=pos.clone().addScaledVector(x,a).addScaledVector(y,b).addScaledVector(z,c*parity);
 for(let j=1;j<4;j++){
   const d=v[f[j]].clone().sub(v[f[j-1]]);
   if(d.length()<.004)d.copy(y);else d.normalize();
   pts[f[j]]=pts[f[j-1]].clone().addScaledVector(d,sizes[i][j-1]);
 }
 }); return pts;
}
export function mountRig(target,opt={}) {
 let renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
 renderer.setClearColor(0x000000,0);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.19;target.append(renderer.domElement);
 const scene=new T.Scene(), cam=new T.OrthographicCamera(-2,2,2,-2,.1,40);
 cam.position.set(.32,1.16,9);cam.lookAt(0,1.1,0);
 scene.add(new T.HemisphereLight(0xe4ffda,0x3b352b,2.70));
 for(const [col,p,xyz] of [[0xffebc1,4.0,[-3,5,4]],[0xb9ffc5,3.4,[3,2,-4]],[0xc5dbe1,1.0,[2,-1,4]]]){
  const l=new T.DirectionalLight(col,p);l.position.set(...xyz);scene.add(l);
 }
 const mat=(color,metalness,roughness,plus={})=>new T.MeshStandardMaterial({color,metalness,roughness,...plus});
 const dark=mat(0x18201d,.62,.42), graphite=mat(0x3d4743,.56,.36), alloy=mat(0xbbbeb1,.55,.26), bright=mat(0xe9e6d8,.35,.29), bronze=mat(0xbc9764,.63,.3), jade=mat(0xa6db54,.28,.26,{emissive:0x638a24,emissiveIntensity:.45}), glass=mat(0x3b5936,.62,.29);
 const sphere=new T.SphereGeometry(1,20,14), cyl=new T.CylinderGeometry(1,1,1,16), cube=new T.BoxGeometry(1,1,1);
 const mesh=(g,m,x=0,y=0,z=0,sx=1,sy=1,sz=1)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);return o};
 const group=()=>new T.Group();
 const bevel=(outline,depth,b=.025)=>{
   const sh=new T.Shape();outline.forEach(([x,y],i)=>i?sh.lineTo(x,y):sh.moveTo(x,y));sh.closePath();
   const g=new T.ExtrudeGeometry(sh,{depth,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:3,curveSegments:8});g.translate(0,0,-depth/2);return g
 };
 const shell=bevel([[-.15,-.34],[.15,-.34],[.21,-.22],[.19,.29],[.10,.41],[-.10,.41],[-.18,.29],[-.21,-.20]],.13,.036);
 const palmG=bevel([[-.32,-.04],[.29,-.04],[.49,.23],[.56,.61],[.35,.88],[-.33,.93],[-.56,.70],[-.55,.27]],.25,.055);
 const palmFront=bevel([[-.27,.08],[.25,.08],[.39,.32],[.35,.69],[.16,.80],[-.23,.79],[-.40,.57],[-.36,.26]],.10,.041);
 const segment=[], joints=[];
 const pin=(m,x,y,z,r,l)=>{const o=mesh(cyl,m,x,y,z,r,l,r);o.rotation.x=Math.PI/2;return o;};
 const pal=group();scene.add(pal);pal.add(mesh(palmG,dark));
 for(const side of [-1,1]){
  pal.add(mesh(palmFront,side===1?alloy:graphite,0,0,.16*side));
  const core=bevel([[-.19,.30],[.16,.29],[.27,.46],[.13,.66],[-.10,.66],[-.26,.48]],.035,.026);
  pal.add(mesh(core,dark,0,0,side*.237),pin(bronze,0,.49,.26*side,.115,.055),pin(glass,0,.49,.292*side,.084,.034),pin(jade,0,.49,.315*side,.037,.014));
  for(let i=0;i<6;i++){const bar=mesh(cube,i%2===0?bronze:jade,-.132+i*.053,.192,side*.229,.023,.023,.018);bar.rotation.z=-.28;pal.add(bar)}
  for(const [x,y] of [[-.237,.70],[.239,.659],[-.21,.254],[.219,.245]])pal.add(pin(dark,x,y,.244*side,.033,.021),pin(bronze,x,y,.26*side,.019,.012));
 }
 const wrist=group();scene.add(wrist);wrist.add(mesh(cyl,graphite,0,-.225,0,.27,.42,.205),mesh(cyl,bronze,0,-.35,0,.282,.055,.216),mesh(cyl,dark,0,-.45,0,.25,.15,.191),mesh(cyl,alloy,0,-.16,0,.277,.05,.212));
 for(let i=0;i<13;i++){const a=i*Math.PI*2/13;const m=mesh(cube,i%3===0?bronze:dark,Math.cos(a)*.254,-.245,Math.sin(a)*.195,.027,.12,.027);m.rotation.y=-a;wrist.add(m);}
 for(let i=0;i<5;i++){
  const f=FINGERS[i]; const q=i===4?.81:i===0?1.1:1;
  for(let j=0;j<3;j++){
   const o=group(),w=q*[1,.83,.73][j];scene.add(o);
   const s=group();o.add(s);
   s.add(mesh(sphere,graphite,0,0,0,.118*w,.51,.105*w),mesh(shell,j%2===0?bright:alloy,0,0,.079*w,.53*w,.87,.77*w));
   s.add(mesh(shell,graphite,0,0,-.078*w,.49*w,.77,.67*w));
   for(const tt of [-1,1]){
    s.add(mesh(cube,bronze,tt*.078*w,.027,0,.021,.54,.040));
    s.add(mesh(cube,dark,tt*.071*w,.110,.149*w,.017,.20,.014));
   }
   s.add(mesh(cube,jade,0,.166,.153*w,.044*w,.105,.008),mesh(cube,dark,0,-.172,.156*w,.075*w,.046,.008));
   segment.push({a:f[j],b:f[j+1],o,s,w});
  }
  for(let j=0;j<4;j++){
   const o=group(),r=q*[.133,.103,.087,.074][j];scene.add(o);
   o.add(mesh(sphere,j===3?bright:dark,0,0,0,r,r,r),pin(bronze,0,0,0,r*.87,r*1.85),pin(graphite,0,0,r*.98,r*.56,r*.2),pin(jade,0,0,r*1.1,r*.23,r*.13));
   joints.push({k:f[j],o});
  }
 }
 const wirePoints=[];for(let i=0;i<197;i++){const a=2*Math.PI*i/196;wirePoints.push(V(Math.cos(a)*1.49,1.05+Math.sin(a)*1.49,-.68));}
 const reticle=new T.Line(new T.BufferGeometry().setFromPoints(wirePoints),new T.LineBasicMaterial({color:0xb2c8a9,transparent:true,opacity:.24}));scene.add(reticle);
 const ticks=[];for(let i=0;i<96;i++){const a=2*Math.PI*i/96;const p=r=>V(Math.cos(a)*r,1.05+Math.sin(a)*r,-.68);ticks.push(p(1.54),p(i%8===0?1.62:1.57));}
 scene.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(ticks),new T.LineBasicMaterial({color:0xb9c9b6,transparent:true,opacity:.35})));
 let pose=preset('open'), goal=pose.map(p=>p.clone()), stopped=false, rid=0,last=0,transition=false;
 const x=V(),y=V(),z=V(), dir=V(), side=V(), front=V(), mm=new T.Matrix4();
 const show=()=>{
  const w=pose[0],u=pose[9];y.copy(u).sub(w).normalize();x.copy(pose[17]).sub(pose[5]);x.addScaledVector(y,-x.dot(y)).normalize();z.crossVectors(x,y).normalize();
  mm.makeBasis(x,y,z);pal.quaternion.setFromRotationMatrix(mm);pal.position.copy(w);wrist.quaternion.copy(pal.quaternion);wrist.position.copy(w);
  for(const item of segment){
   const {a,b,o,s}=item, A=pose[a], B=pose[b];o.position.copy(A).lerp(B,.5);dir.copy(B).sub(A);
   const L=Math.max(.04,dir.length());dir.multiplyScalar(1/L);front.copy(z).addScaledVector(dir,-z.dot(dir));
   if(front.lengthSq()<.015){front.copy(y).addScaledVector(dir,-y.dot(dir));if(front.lengthSq()<.015)front.copy(x).addScaledVector(dir,-x.dot(dir));}
   front.normalize();side.crossVectors(dir,front).normalize();mm.makeBasis(side,dir,front);o.quaternion.setFromRotationMatrix(mm);s.scale.y=L*.92;
  }
  for(const {k,o} of joints){o.position.copy(pose[k]);o.quaternion.copy(pal.quaternion);}
  renderer.render(scene,cam);
 };
 const dims=()=>{const {clientWidth:w,clientHeight:h}=target;if(!w||!h)return;const r=w/h;const dy=r<.85?1.96:1.79;cam.left=-dy*r;cam.right=dy*r;cam.top=dy;cam.bottom=-dy;cam.updateProjectionMatrix();renderer.setSize(w,h,false);show();};
 const io=new ResizeObserver(dims);io.observe(target);
 const loop=t=>{if(stopped)return;const dt=Math.min(.08,Math.max(.008,(t-(last||t-16))/1000));last=t;const rate=opt.reduced?.matches?1:1-Math.exp(-dt*(transition?11:24));let delta=0;for(let i=0;i<21;i++){delta+=pose[i].distanceToSquared(goal[i]);pose[i].lerp(goal[i],rate)}if(delta>.000007)show();rid=requestAnimationFrame(loop);};
 renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();opt.onLost?.()});
 renderer.domElement.addEventListener('webglcontextrestored',()=>{dims();opt.onRestore?.()});
 dims();rid=requestAnimationFrame(loop);
 return {set(next,isPreset=false){if(next){goal=next;transition=isPreset;}},destroy(){stopped=true;cancelAnimationFrame(rid);io.disconnect();renderer.dispose();}};
}
