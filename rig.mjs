import * as T from 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.min.js';

export const FINGERS=[[1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]];
export const EDGES=[[0,1],[0,5],[0,9],[0,13],[0,17],[5,9],[9,13],[13,17],...FINGERS.flatMap(f=>f.slice(1).map((n,i)=>[f[i],n]))];
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const rootLayout=[[-.51,.39,.06],[-.52,1.01,0],[-.17,1.11,0],[.17,1.055,0],[.47,.90,.025]];
const sizes=[[.46,.32,.245],[.47,.30,.24],[.53,.35,.255],[.49,.33,.23],[.375,.26,.21]];
// A pinch uses inverse kinematics rather than shortening the index finger to reach the thumb.
function pinchChain(root, lengths, seeds, target){
 const a=[root.clone(),...seeds.map(k=>V(...k)),target.clone()];
 for(let it=0;it<14;it++){
  a[3].copy(target);
  for(let j=2;j>=0;j--)a[j].sub(a[j+1]).setLength(lengths[j]).add(a[j+1]);
  a[0].copy(root);
  for(let j=1;j<4;j++)a[j].sub(a[j-1]).setLength(lengths[j-1]).add(a[j-1]);
  if(a[3].distanceToSquared(target)<1e-8)break;
 }
 return a;
}
export function preset(mode='open'){
 const hand=mode==='paper'?'open':mode==='rock'?'fist':mode;
 const pts=[V()];
 FINGERS.forEach((f,i)=>{
  const root=V(...rootLayout[i]);pts[f[0]]=root;
  if(hand==='pinch'&&i<2){
   const k=i===0?pinchChain(root,sizes[0],[[-.81,.66,.25],[-.85,.95,.43]],V(-.690,1.167,.485)):
    pinchChain(root,sizes[1],[[-.64,1.42,.19],[-.67,1.43,.47]],V(-.678,1.220,.501));
   for(let j=1;j<4;j++)pts[f[j]]=k[j];return;
  }
  const tucked=hand==='fist'||(hand==='scissors'&&i>2);
  if(i===0){
   const bends=hand==='fist'||hand==='scissors'?[[.08,.66,.745],[.83,.41,.37],[.89,.31,-.25]]:hand==='ready'?[[-.72,.45,.48],[-.40,.66,.51],[.02,.71,.67]]:[[-.78,.53,.19],[-.70,.70,.13],[-.52,.85,.03]];
   bends.forEach((b,j)=>pts[f[j+1]]=pts[f[j]].clone().addScaledVector(V(...b).normalize(),sizes[i][j]));return;
  }
  const curl=tucked?[1.14+.036*(i-1),2.50+.045*(i-1),3.45-.03*i]:hand==='ready'?[.28+.085*i,.55+.15*i,.79+.19*i]:[.015+.015*i,.036+.016*i,.066+.014*i];
  const spread=tucked?[-.04,-.01,.015,.04][i-1]:hand==='scissors'?[-.44,.27,.07,.14][i-1]:[-.205,-.028,.116,.272][i-1];
  for(let j=1;j<4;j++){
   const k=curl[j-1],s=spread*(j===1?1:.86);
   const d=V(Math.sin(s)*Math.cos(k),Math.cos(s)*Math.cos(k),Math.sin(k));
   pts[f[j]]=pts[f[j-1]].clone().addScaledVector(d,sizes[i][j-1]);
  }
 });
 // The opponent has its own presentation angle. Never rotate or decorate the user's tracked coordinates.
 const q=new T.Quaternion().setFromEuler(new T.Euler(hand==='fist'?-.23:-.070,hand==='fist'?-.48:hand==='ready'?-.39:-.18,hand==='scissors'?-.035:-.075,'YXZ'));
 return pts.map(p=>p.applyQuaternion(q));
}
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

/* The six stones, the chased armour and the textile liner are all lightweight procedural geometry.
   One rigid skeleton drives the whole object; there is no physics service, camera read or image storage here. */
const TAU=Math.PI*2;
const unit=(p)=>Math.sign(p)*Math.pow(Math.abs(p),.82);
function surface(positions,indices,uvs){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setIndex(indices);if(uvs)g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));g.computeVertexNormals();return g;}
// Bilaterally rounded, longitudinally tapered form. Shared ring vertices keep metal highlights continuous.
function loft(rows,n=20){
 const p=[],ii=[],u=[];for(let j=0;j<rows.length;j++){
  const [y,cx,cz,rx,rz]=rows[j];for(let k=0;k<n;k++){
   const a=TAU*k/n;p.push(cx+rx*unit(Math.cos(a)), y,cz+rz*unit(Math.sin(a)));u.push(k/n,j/(rows.length-1));
   if(j){const at=(j-1)*n+k,nx=(j-1)*n+(k+1)%n;ii.push(at,at+n,nx+n,at,nx+n,nx);}
  }
 }
 for(let k=1;k<n-1;k++){ii.push(0,k,k+1);const o=(rows.length-1)*n;ii.push(o,o+k+1,o+k);}
 const g=surface(p,ii,u);g.userData.shell=true;return g;
}
function patch(points,base,rise,thick=.035,convex=.02){
 // A contoured forged plate; the rim and crown have independently curved bevels.
 const pts=points.map(([x,y])=>[x,y]);let area=0;
 for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length];area+=a[0]*b[1]-b[0]*a[1];}if(area<0)pts.reverse();
 const cx=pts.reduce((s,p)=>s+p[0],0)/pts.length,cy=pts.reduce((s,p)=>s+p[1],0)/pts.length,n=pts.length,pp=[],ii=[];
 const rings=[[.91,-thick],[1,-thick*.35],[1,0],[.94,rise*.48],[.78,rise*.8],[.38,rise]];
 rings.forEach(([s,z],j)=>{pts.forEach(([x,y],i)=>{const xx=cx+(x-cx)*s,yy=cy+(y-cy)*s;pp.push(xx,yy,base+(typeof convex==='function'?convex(xx,yy):convex*(1-Math.min(1,Math.abs(xx)*1.4)))+z);if(j){const o=(j-1)*n+i,k=(j-1)*n+(i+1)%n;ii.push(o,k,k+n,o,k+n,o+n);}});});
 for(let i=1;i<n-1;i++){const o=(rings.length-1)*n;ii.push(o,o+i,o+i+1);ii.push(0,i+1,i);}const g=surface(pp,ii);g.userData.shell=true;return g;
}
function softbox(){
 // A small procedural HDR studio with broad warm cards, dark flags, and two narrow cool strips.
 // Gives gold proper reflected forms, without a texture request or a heavyweight HDRI download.
 const w=256,h=128, d=new Uint16Array(w*h*4), H=T.DataUtils.toHalfFloat;
 const cards=[[-.46,.51,.72,36,7.5,[1,.84,.65]],[.73,.39,.45,80,9,[.80,.86,1]],[-.70,.07,.64,230,18,[1,.90,.70]],[.55,-.02,-.84,70,6,[.62,.72,1]],[.0,.97,-.12,5,2,[1,.83,.64]],[.05,-.29,.94,160,6,[.89,.75,.60]]].map(([x,y,z,k,b,c])=>[V(x,y,z).normalize(),k,b,c]);
 for(let y=0;y<h;y++){const lat=((y+.5)/h-.5)*Math.PI,sy=Math.sin(lat),cl=Math.cos(lat);for(let x=0;x<w;x++){
  const lon=((x+.5)/w-.5)*TAU,sx=Math.cos(lon)*cl,sz=Math.sin(lon)*cl,base=.13+.27*Math.max(0,sy),out=[base*1.02,base*.95,base*.86];
  for(const [p,k,b,c] of cards){const f=b*Math.exp(k*(sx*p.x+sy*p.y+sz*p.z-1));for(let l=0;l<3;l++)out[l]+=f*c[l];}
  const o=4*(y*w+x);for(let k=0;k<3;k++)d[o+k]=H(out[k]);d[o+3]=H(1);
 }}
 const tex=new T.DataTexture(d,w,h,T.RGBAFormat,T.HalfFloatType);tex.mapping=T.EquirectangularReflectionMapping;tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;return tex;
}
// Very fine beaten-brass tool marks. Reusable, generated locally, and never sampled from a camera.
function patina(){const n=256, d=new Uint8Array(n*n);let s=0x564367;const r=()=>((s=(1664525*s+1013904223)>>>0)/4294967296);for(let j=0;j<n;j++){let band=r()*16;for(let i=0;i<n;i++){band=band*.986+r()*.24;d[j*n+i]=130+band+Math.sin(j*.33)*4+(r()-.5)*17;}}
 for(let k=0;k<86;k++){const x=Math.floor(r()*n),y=Math.floor(r()*n),l=4+Math.round(r()*29),slope=(r()-.5)*.33;for(let t=0;t<l;t++)d[((y+Math.round(t*slope)+n)%n)*n+(x+t)%n]=150+(k%13);}
 const tx=new T.DataTexture(d,n,n,T.RedFormat);tx.magFilter=T.LinearFilter;tx.minFilter=T.LinearMipMapLinearFilter;tx.generateMipmaps=true;tx.wrapS=tx.wrapT=T.RepeatWrapping;tx.needsUpdate=true;return tx;}
export function mountRig(target,opt={}){
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance',stencil:false});
 renderer.setClearColor(0,0);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;target.append(renderer.domElement);
 const scene=new T.Scene(),cam=new T.OrthographicCamera(-2,2,2,-2,.1,44);
 const env=softbox(),grain=patina();scene.environment=env;scene.environmentIntensity=.90;
 scene.add(new T.HemisphereLight(0xfbf2df,0x43495a,1.12));
 for(const [col,int,p] of [[0xffe9c4,2.50,[-3.9,5.5,4.7]],[0xb7c9f1,1.56,[3.1,2.7,-3.8]],[0xffe5ba,1.05,[1.6,-.6,3.8]]]){const l=new T.DirectionalLight(col,int);l.position.set(...p);scene.add(l);}
 const m=(color,metalness,roughness,extra={})=>new T.MeshStandardMaterial({color,metalness,roughness,...extra});
 const gold=m(0xc49544,.93,.30,{bumpMap:grain,bumpScale:.0009}), high=m(0xf3d397,.92,.225), antique=m(0x8f5f2f,.90,.36,{bumpMap:grain,bumpScale:.0012}), bronze=m(0x64422d,.84,.40), iron=m(0x302b2d,.81,.34), leather=m(0x332a2a,.12,.67,{bumpMap:grain,bumpScale:.0016}), groove=m(0x35271f,.41,.46);
 const mats=[gold,high,antique,bronze,iron,leather,groove], geometries=[],data=new Map(), bones=[],segments=[],hinges=[];
 const bone=()=>{const o=new T.Bone();bones.push(o);scene.add(o);return bones.length-1;};const palm=bone();
 const v=V(),nn=V(),mat4=new T.Matrix4(),normm=new T.Matrix3(),qs=new T.Quaternion(),ps=V(),ss=V();
 // Top-surface lookup lets engraving, fasteners and overlays conform to the forging instead of z-fighting.
 const atlas=new Map(),unitCell=.1;
 function cacheFace(b,x0,y0,z0,x1,y1,z1,x2,y2,z2){
  const det=(y1-y2)*(x0-x2)+(x2-x1)*(y0-y2);if(Math.abs(det)<1e-9)return;
  const t=[x0,y0,z0,x1,y1,z1,x2,y2,z2,1/det];let grid=atlas.get(b);if(!grid){grid=new Map();atlas.set(b,grid);}
  for(let ix=Math.floor(Math.min(x0,x1,x2)/unitCell);ix<=Math.floor(Math.max(x0,x1,x2)/unitCell);ix++)for(let iy=Math.floor(Math.min(y0,y1,y2)/unitCell);iy<=Math.floor(Math.max(y0,y1,y2)/unitCell);iy++){const key=(ix+100)*1000+iy;let list=grid.get(key);if(!list)grid.set(key,list=[]);list.push(t);}
 }
 function top(b,x,y,fallback){const list=atlas.get(b)?.get((Math.floor(x/unitCell)+100)*1000+Math.floor(y/unitCell));if(!list)return fallback;let max=-Infinity;for(const [x0,y0,z0,x1,y1,z1,x2,y2,z2,k] of list){const a=((y1-y2)*(x-x2)+(x2-x1)*(y-y2))*k,v=((y2-y0)*(x-x2)+(x0-x2)*(y-y2))*k,w=1-a-v;if(a>=-.0001&&v>=-.0001&&w>=-.0001)max=Math.max(max,a*z0+v*z1+w*z2);}return Number.isFinite(max)?max:fallback;}
 const add=(b,g,material,loc=[0,0,0],rot=[0,0,0],scale=[1,1,1])=>{
  const group=data.get(material)||{p:[],n:[],b:[],uv:[],i:[]};data.set(material,group);const off=group.b.length;
  mat4.compose(ps.set(...loc),qs.setFromEuler(new T.Euler(...rot)),ss.set(...scale));normm.getNormalMatrix(mat4);const P=g.getAttribute('position'),N=g.getAttribute('normal'),I=g.index;
  for(let j=0;j<P.count;j++){v.fromBufferAttribute(P,j).applyMatrix4(mat4);nn.fromBufferAttribute(N,j).applyMatrix3(normm).normalize();group.p.push(v.x,v.y,v.z);if(g.attributes.color){(group.c??=[]).push(g.attributes.color.getX(j),g.attributes.color.getY(j),g.attributes.color.getZ(j));}group.n.push(nn.x,nn.y,nn.z);group.b.push(b);group.uv.push((v.x+v.z*.42)*2.8,(v.y+v.z*.59)*2.8);}
  for(let j=0;j<(I?I.count:P.count);j++)group.i.push(off+(I?I.getX(j):j));
  if(g.userData.shell){const ix=k=>3*(off+(I?I.getX(k):k));for(let k=0;k<(I?I.count:P.count);k+=3){const a=ix(k),b1=ix(k+1),c=ix(k+2);cacheFace(b,group.p[a],group.p[a+1],group.p[a+2],group.p[b1],group.p[b1+1],group.p[b1+2],group.p[c],group.p[c+1],group.p[c+2]);}}
  geometries.push(g);
 };
 const cyl=new T.CylinderGeometry(1,1,1,24),hex=new T.CylinderGeometry(1,1,1,6),lo=new T.SphereGeometry(1,18,11);
 const ell=(b,m0,loc,scale,rot)=>add(b,lo,m0,loc,rot,scale);
 const plate=(b,m0,pts,z,crown=.032,th=.03,bias=.015)=>{
  const g=patch(pts,z,crown,th,bias),P=g.attributes.position;
  for(let i=0;i<P.count;i++){const x=P.getX(i),y=P.getY(i),b0=z+(typeof bias==='function'?bias(x,y):bias*(1-Math.min(1,Math.abs(x)*1.4)));const h=top(b,x,y,b0);P.setZ(i,P.getZ(i)+Math.max(0,h+.005-b0));}g.computeVertexNormals();add(b,g,m0);
 };
 const tube=(b,m0,coords,r=.012,segments=15,rad=6)=>{const curve=new T.CatmullRomCurve3(coords.map(a=>V(...a)),false,'centripetal');add(b,new T.TubeGeometry(curve,segments,r,rad,false),m0);};
 const disc=(b,m0,x,y,z,r,d,axis='z',s=1,type=cyl)=>add(b,type,m0,[x,y,z],axis==='z'?[Math.PI/2,0,0]:[0,0,Math.PI/2],axis==='z'?[r,d,r*s]:[r,d,r*s]);
 const rivet=(b,x,y,z,r=.021)=>{z=top(b,x,y,z)+.005;disc(b,bronze,x,y,z,r,.011);disc(b,high,x,y,z+.008,r*.68,.012);disc(b,groove,x,y,z+.015,r*.30,.004,'z',1,hex);};
 const row=(y,rx,rz,cx=0,cz=0)=>[y,cx,cz,rx,rz];
 const rim=(b,palette,pts,r=.012)=>tube(b,palette,pts,r,Math.max(12,pts.length*4));
 // Sculpted palm core, lined with umber leather; antiqued bronze shows only at the panel breaks.
 add(palm,loft([row(-.14,.245,.14),row(-.045,.33,.19),row(.18,.435,.208,-.018),row(.40,.524,.234,-.055),row(.60,.57,.232,-.063),row(.79,.55,.224,-.015),row(.94,.49,.181),row(1.02,.37,.127),row(1.055,.20,.085,-.04)],28),bronze);
 const back=(x,y)=>.026-.11*x*x-.036*(y-.47)**2;
 const A=[[-.335,.008],[-.132,-.034],[.066,.064],[-.014,.227],[-.146,.393],[-.306,.54],[-.436,.60],[-.492,.506],[-.473,.26]];
 const B=[[-.06,.002],[.19,-.056],[.331,.051],[.421,.286],[.493,.566],[.418,.699],[.256,.746],[.131,.662],[.085,.515],[.094,.33],[.035,.17]];
 const C=[[-.495,.609],[-.365,.711],[-.226,.84],[.005,.937],[.22,.909],[.446,.761],[.474,.694],[.384,.648],[.248,.697],[.083,.77],[-.069,.748],[-.25,.651],[-.414,.545]];
 plate(palm,antique,A,.171,.046,.054,back);plate(palm,gold,B,.168,.053,.055,back);plate(palm,gold,C,.168,.047,.048,back);
 // Hand-engraved chevrons follow each brace. The highlights sit asymmetrically beside the cut like actual chased tooling.
 const chase=(b,arr,r=.008)=>{const curve=new T.CatmullRomCurve3(arr.map(a=>V(...a))),pts=curve.getPoints(12).map(p=>[p.x,p.y,top(b,p.x,p.y,p.z)+.001]);rim(b,bronze,pts,r*.76);rim(b,high,pts.map(([x,y,z])=>[x+.004,y+.003,z+.002]),r*.38);};
 // Double-faceted tapering relief, with polished ridge and brushed side planes cut from the same plate.
 const relief=(b,coords,width,ht,metal=gold)=>{const curve=new T.CatmullRomCurve3(coords.map(([x,y])=>V(x,y,0))),p=[],ids=[],n=26;
  for(let j=0;j<=n;j++){const t=j/n,v=curve.getPoint(t),tan=curve.getTangent(t),w=width*(.042+.958*Math.sin(Math.PI*t)**.68);for(const q of [-1,-.56,0,.56,1]){const x=v.x-q*w*tan.y,y=v.y+q*w*tan.x;p.push(x,y,top(b,x,y,.23)+.003+(1-Math.abs(q))*ht*(.16+.84*Math.sin(Math.PI*t)));}
   if(j)for(let i=0;i<4;i++){const a=(j-1)*5+i;ids.push(a,a+5,a+6,a,a+6,a+1);}}
  add(b,surface(p,ids),metal);
 };
 for(const path of [[[-.427,.47,.224],[-.39,.31,.242],[-.303,.14,.245],[-.168,.068,.239],[-.072,.10,.239]],[[.318,.15,.242],[.353,.30,.242],[.405,.48,.238],[.389,.57,.238]],[[.268,.12,.243],[.308,.27,.246],[.339,.38,.244]],[[.043,.112,.249],[.126,.203,.244],[.174,.322,.244]],[[.099,.739,.23],[.20,.775,.229],[.291,.748,.228]]])chase(palm,path);
 for(let i=0;i<3;i++){const h=.056*i;rim(palm,high,[[-.436,.48+h,.225],[-.34,.54+h,.23],[-.26,.58+h,.232]],.007);}
 // Four linked metacarpal housings bridge the palm all the way to its moving knuckles; no unconnected finger beads.
 for(let i=1;i<5;i++){
  const [x,y]=rootLayout[i],x0=x*.69, z=.13; add(palm,loft([row(-.15,.055,.069),row(-.095,.119,.087),row(.065,.133,.112),row(.14,.093,.075)],18),antique,[x*.95,y-.08,z-.065],[0,0,-x*.23]);
  tube(palm,high,[[x0,.704,.191],[x*.79,.81,.205],[x*.91,y-.11,.182],[x*.965,y-.031,.127]],.021,15);
 }
 // Crownward flutes connect the housings to the boss; crisp spines break the broad gold mass into shifting light.
 for(const [curve,w,h] of [
  [[[-.458,.874],[-.423,.784],[-.346,.712],[-.184,.661]],.029,.022],
  [[[-.201,.978],[-.224,.875],[-.205,.795],[-.123,.733]],.027,.024],
  [[[.154,.940],[.154,.856],[.122,.801],[.065,.757]],.022,.022],
  [[[.407,.806],[.365,.755],[.274,.706],[.184,.642]],.022,.022],
  [[[-.416,.572],[-.364,.468],[-.277,.342],[-.173,.245],[-.066,.109]],.040,.025],
  [[[.334,.573],[.276,.491],[.249,.349],[.185,.220],[.087,.086]],.045,.029],
  [[[-.351,.463],[-.339,.378],[-.292,.307]],.012,.011],
  [[[.358,.489],[.327,.375],[.281,.302]],.014,.012]])relief(palm,curve,w,h);
 // Distinct asymmetric thenar armour and matching non-dorsal grip plates for a rotating live wrist.
 add(palm,loft([row(-.23,.075,.094),row(-.17,.118,.143),row(.095,.157,.167),row(.218,.095,.084)],22),gold,[-.474,.444,.003],[0,-.15,-.33]);
 const grip=(m0,x,y,z,sx,sy,rot=0)=>{ell(palm,m0,[x,y,z],[sx,sy,.055],[0,0,rot]);};
 grip(leather,-.26,.44,-.197,.205,.37,-.42);grip(leather,.262,.399,-.195,.186,.32,.30);grip(antique,0,.75,-.214,.331,.18,-.055);
 for(const s of [-1,1])for(let n=0;n<5;n++){const y=.219+n*.078;rim(palm,n===2?antique:bronze,[[s*.12,y+.095,-.24],[s*.24,y+.052,-.252],[s*.352,y+.021,-.226]],.013);}
 // Wrist gimbal plus a flared, engraved vambrace. Its tapered underside is finished as carefully as its upper surface.
 add(palm,loft([row(-.765,.345,.225),row(-.748,.372,.243),row(-.699,.363,.238),row(-.568,.329,.218),row(-.355,.282,.20),row(-.263,.252,.181)],32),antique);
 add(palm,loft([row(-.79,.323,.217),row(-.775,.372,.243),row(-.726,.374,.247),row(-.711,.358,.236)],36),high);
 add(palm,loft([row(-.728,.366,.240),row(-.712,.37,.243),row(-.70,.365,.239)],36),groove);
 add(palm,loft([row(-.345,.255,.177),row(-.285,.258,.178),row(-.239,.24,.179),row(-.08,.225,.173),row(-.036,.25,.168)],24),leather);
 for(const j of [-.255,-.207,-.159,-.111])add(palm,loft([row(j-.017,.243,.182),row(j-.004,.251,.194),row(j+.012,.243,.181)],24),bronze);
 const cuff=[[-.267,-.688],[-.247,-.497],[-.189,-.336],[-.108,-.27],[-.01,-.198],[.083,-.294],[.203,-.363],[.246,-.467],[.284,-.684],[.174,-.72],[-.104,-.735]];
 plate(palm,gold,cuff,.167,.056,.045,(x,y)=>.014-.60*x*x-.125*(y+.60));
 for(const s of [-1,1]){
  const k=(x,y)=>[s*x,y,.218-.38*x*x-.082*(y+.62)];
  chase(palm,[k(.225,-.670),k(.179,-.529),k(.124,-.421),k(.052,-.370)],.009);
  chase(palm,[k(.170,-.668),k(.117,-.538),k(.065,-.470)],.007);
  for(let j=0;j<4;j++)rim(palm,high,[[s*.274,-.625+j*.041,.145],[s*.297,-.641+j*.041,.109],[s*.317,-.648+j*.041,.062]],.0065);
 }
 rim(palm,high,[[0,-.266,.195],[-.009,-.442,.226],[.002,-.598,.240],[.004,-.694,.247]],.010);
 for(const s of [-1,1]){relief(palm,[[s*.252,-.678],[s*.232,-.564],[s*.182,-.448],[s*.102,-.343]],.033,.026);relief(palm,[[s*.103,-.687],[s*.087,-.572],[s*.035,-.474]],.017,.017,high);}
 for(const [x,y,z] of [[-.431,.36,.232],[.388,.364,.237],[-.322,.674,.226],[.306,.692,.226],[-.217,-.665,.210],[.218,-.659,.211]])rivet(palm,x,y,z,.024);
 // The pavilion, girdle, crown and tiny table are deliberately not a sphere. Each cut has independent optical colour.
 const jewel=new T.MeshPhysicalMaterial({color:0xffffff,vertexColors:true,roughness:.105,metalness:.28,ior:1.58,clearcoat:.32,clearcoatRoughness:.07,specularIntensity:.32,envMapIntensity:.29});mats.push(jewel);
 jewel.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.09;');};
 const band=(radii,depths,n=30)=>{const p=[],ii=[];for(let j=0;j<radii.length;j++)for(let k=0;k<n;k++){const a=TAU*k/n;p.push(radii[j]*Math.cos(a),radii[j]*Math.sin(a),depths[j]);if(j){const o=(j-1)*n+k,nx=(j-1)*n+(k+1)%n;ii.push(o,nx,nx+n,o,nx+n,o+n);}}return surface(p,ii);};
 const ring=band([.69,1.02,1.10,1.055,.89],[0,.045,.095,.156,.177]), inset=band([.86,1.004,1.025,.932],[.02,.10,.135,.154]);
 function cut(cr,rx,ry,sz,variation){
  const count=12,coords=[],colors=[],c=new T.Color(cr),pales=c.clone().lerp(new T.Color(0xffedd6),.17),dark=c.clone().multiplyScalar(.105);
  const p=(i,r,z,o=0)=>{const a=TAU*(i+o)/count+(variation%3)*.043;const shift=.014*Math.sin(3*a+.6*variation);return [(r+shift)*rx*Math.cos(a),(r+shift)*ry*Math.sin(a),z*sz];};
  function tri(a,b,c0,shade){coords.push(...a,...b,...c0);const k=shade<.53?dark.clone().lerp(c,shade/.53):c.clone().lerp(pales,(shade-.53)/.47);for(let i=0;i<3;i++)colors.push(k.r,k.g,k.b);}
  for(let j=0;j<count;j++){
   const o=(j+1)%count,a=p(j,.98,.14),b=p(o,.98,.14),c1=p(j,.72,.48,.44),c2=p(o,.72,.48,.44),d=p(j,.37,.64,.1),e=p(o,.37,.64,.1),low=p(j,.37,-.42,.33),h=(j*7+variation*3)%13;
   tri(low,b,a,.12+h*.014);tri(a,b,c1,.13+h*.030);tri(b,c2,c1,.28+(h%7)*.073);tri(c1,c2,e,.23+(h%4)*.16);tri(c1,e,d,.47+(h%5)*.085);tri(d,e,[0,.064*ry,.68*sz],.46+(h%4)*.025);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(coords,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
 }
 function stone(x,y,z,rx,ry,color,k,angle=0){
  const rot=[0,0,angle];add(palm,ring,antique,[x,y,z-.008],rot,[rx*1.14,ry*1.14,rx*1.2]);add(palm,ring,high,[x,y,z+.009],rot,[rx*1.045,ry*1.045,rx*1.38]);add(palm,inset,groove,[x,y,z+.021],rot,[rx*.995,ry*.995,rx*1.18]);
  add(palm,cut(color,rx*.956,ry*.956,rx,k),jewel,[x,y,z+.025],rot);
  const n=k===0?8:4;for(let j=0;j<n;j++){const a=(j+.5)*TAU/n, xx=rx*Math.cos(a),yy=ry*Math.sin(a);const P=(s,h)=>[x+s*(xx*Math.cos(angle)-yy*Math.sin(angle)),y+s*(xx*Math.sin(angle)+yy*Math.cos(angle)),z+h];rim(palm,high,[P(1.15,.008),P(1.02,.035),P(.91,.044)],k===0?.014:.010);}
 }
 // A sunburst boss ties six independently coloured stones into the same piece of jewellery.
 const boss=[[-.245,.552],[-.172,.704],[-.02,.801],[.105,.727],[.226,.595],[.224,.446],[.146,.338],[.022,.217],[-.081,.27],[-.228,.398]];
 plate(palm,antique,boss,.216,.053,.038,back);plate(palm,gold,boss.map(([x,y])=>[x*.91,(y-.51)*.90+.51]),.247,.04,.033,back);
 for(let j=0;j<18;j++){const a=-.45+TAU*j/18, at=(r,s,z)=>[Math.cos(a)*r-.012,Math.sin(a)*s+.507,z];rim(palm,j%3===0?high:groove,[at(.173,.202,.292),at(.197,.234,.286),at(.219,.266,.272)],j%3===0?.010:.005);}
 stone(-.012,.508,.301,.156,.183,0xeab023,0,-.18);
 stone(-.487,.971,.181,.093,.109,0x7139ba,1,-.18);stone(-.173,1.057,.191,.099,.111,0x125fce,2,.07);stone(.164,1.002,.189,.091,.108,0xb61c3d,3,-.08);stone(.439,.869,.167,.081,.099,0xd86518,4,.17);stone(-.508,.474,.201,.077,.103,0x168954,5,-.37);
 // Interlocking phalange shells. Fingertips terminate in a single armoured thimble, not an extra painted joint.
 for(let i=0;i<5;i++){
  const f=FINGERS[i],scale=[1.08,1.0,1.04,.96,.82][i];
  for(let j=0;j<3;j++){
   const b=bone(),l=sizes[i][j],w=[.132,.109,.100][j]*scale,h=w*.91;segments.push({a:f[j],b:f[j+1],bone:b,L:l,thumb:i===0});
   // Woven undersuit, armoured side flanges, and a raised median ridge like a forged suit of plate.
   add(b,loft([row(-.51*l,w*.64,h*.60),row(-.39*l,w*.84,h*.81),row(.20*l,w*.83,h*.82),row(.45*l,w*.64,h*.76),row(.52*l,w*.35,h*.38)],18),leather);
   if(j<2){
    add(b,loft([row(-.44*l,w*.64,h*.79,0,.004),row(-.38*l,w*.92,h*.98,0,.008),row(-.235*l,w,h,0,.009),row(.16*l,w*.88,h*.94,0,.007),row(.34*l,w*.81,h*.79),row(.39*l,w*.66,h*.65)],20),j===0?gold:antique);
    const o=[[-.83*w,-.31*l],[-.43*w,-.40*l],[.28*w,-.37*l],[.81*w,-.23*l],[.72*w,.185*l],[.34*w,.32*l],[-.12*w,.39*l],[-.64*w,.22*l]];
    plate(b,j===0?gold:high,o,h*.73,w*.23,w*.115,(x,y)=>.010-.78*x*x);
    for(const s of [-1,1]){
     rim(b,j===0?high:gold,[[s*w*.91,-.25*l,h*.38],[s*w*.88,-.02*l,h*.51],[s*w*.77,.20*l,h*.44]],.009);
     rim(b,bronze,[[s*w*.96,-.26*l,-h*.16],[s*w*1.017,0,-h*.25],[s*w*.84,.24*l,-h*.19]],.010);
    }
    const islong=j===0;for(let k=0;k<(islong?2:1);k++){
     const yy=l*(-.14+.13*k);chase(b,[[-.60*w,yy+.072*l,h*.96],[-.12*w,yy-.04*l,h*1.083],[.43*w,yy+.018*l,h*1.006]],.0049);
    }
   }else{
    add(b,loft([row(-.51*l,w*.65,h*.65),row(-.40*l,w*.91,h*.89),row(-.16*l,w*.99,h*.99,0,.004),row(.16*l,w*.90,h*.96,0,.009),row(.36*l,w*.75,h*.79,0,.013),row(.48*l,w*.49,h*.56,0,.014),row(.54*l,w*.14,h*.21,0,.01)],24),gold);
    plate(b,high,[[-w*.56,-l*.28],[-w*.27,-l*.34],[w*.39,-l*.26],[w*.57,-l*.10],[w*.43,l*.245],[0,l*.365],[-w*.47,l*.211]],h*.78,w*.16,w*.08,.005);
    rim(b,antique,[[-w*.75,-l*.27,h*.64],[-w*.36,-l*.34,h*.84],[w*.06,-l*.34,h*.96],[w*.49,-l*.26,h*.75]],.009);
   }
   if(j<2){relief(b,[[-w*.49,-l*.27],[-w*.51,-l*.10],[-w*.35,l*.12],[-w*.08,l*.27]],w*.113,w*.073,high);relief(b,[[w*.55,-l*.24],[w*.49,-l*.09],[w*.39,l*.145]],w*.077,w*.063,gold);}
   // Palmar contact patina: independently rounded pieces rather than a texture stamped onto a flat face.
   ell(b,j===2?bronze:leather,[0,.029*l,-h*.73],[.73*w,(j===2?.36:.30)*l,.35*h]);
   if(j<2)for(let k=0;k<3;k++){const t=(-.18+.13*k)*l;rim(b,antique,[[-.55*w,t+.025*l,-.91*h],[0,t,-1.07*h],[.52*w,t+.035*l,-.91*h]],.007);}
   // The flexure is a transverse knuckle axle with flush caps, physically aligned as the distal link curls.
   const hbone=bone(),r=[.124,.097,.078][j]*scale;hinges.push({k:f[j],a:f[j],b:f[j+1],bone:hbone,thumb:i===0});
   ell(hbone,iron,[0,0,0],[r*.88,r,r*.95]);
   disc(hbone,bronze,0,0,0,r*.72,r*1.82,'x');
   for(const s of [-1,1]){disc(hbone,antique,s*r*.80,0,0,r*.79,r*.32,'x');disc(hbone,high,s*r*.988,0,0,r*.52,r*.083,'x');disc(hbone,groove,s*r*1.036,0,0,r*.23,r*.023,'x',1,hex);}
   // Articulating lamellae bridge the visible root while leaving each finger with a single convincing silhouette.
   for(let k=0;k<(j===0?3:2);k++){const a=-1.15+k*.39,z=Math.cos(a)*r*.82,yy=Math.sin(a)*r*.85;
    rim(hbone,antique,[[-r*.74,yy,z*.63],[-r*.37,yy*1.04,z+.006],[r*.32,yy*1.04,z+.006],[r*.76,yy,z*.63]],.0105);
   }
  }
 }
 const skeleton=new T.Skeleton(bones),meshes=[];
 for(const [material,g] of data){const gg=surface(g.p,g.i,g.uv);gg.setAttribute('normal',new T.Float32BufferAttribute(g.n,3));const bii=new Uint16Array(g.b.length*4),ww=new Float32Array(g.b.length*4);g.b.forEach((b,i)=>{bii[i*4]=b;ww[i*4]=1;});gg.setAttribute('skinIndex',new T.Uint16BufferAttribute(bii,4));gg.setAttribute('skinWeight',new T.Float32BufferAttribute(ww,4));if(g.c)gg.setAttribute('color',new T.Float32BufferAttribute(g.c,3));const sm=new T.SkinnedMesh(gg,material);sm.frustumCulled=false;sm.bind(skeleton,new T.Matrix4());scene.add(sm);meshes.push(sm);}
 // Drop construction buffers; the renderer keeps only the eight material batches and the small skeleton.
 for(const g of new Set(geometries))g.dispose();geometries.length=0;data.clear();atlas.clear();
 let pose=preset('open'),goal=pose.map(p=>p.clone()),stopped=false,rid=0,last=0,transition=false,dirty=true,drawn=false,live=false,width=1,height=1;
 const X=V(),Y=V(),Z=V(),d=V(),axis=V(),front=V(),M=new T.Matrix4();
 const frame=(A,B,thumb)=>{d.copy(B).sub(A);const len=d.length();if(len<.00001)d.copy(Y);else d.divideScalar(len);
  axis.copy(X);if(thumb)axis.addScaledVector(Y,.88);axis.addScaledVector(d,-axis.dot(d));
  if(axis.lengthSq()<.025){axis.crossVectors(d,Z);if(thumb&&axis.dot(X)<0)axis.negate();if(axis.lengthSq()<.005)axis.copy(Y).addScaledVector(d,-Y.dot(d));}
  axis.normalize();front.crossVectors(axis,d).normalize();M.makeBasis(axis,d,front);return Math.max(.001,len);
 };
 function show(){
  const wrist=pose[0];X.copy(pose[17]).sub(pose[5]);Y.copy(pose[9]).sub(wrist).addScaledVector(X,.1717).normalize();X.addScaledVector(Y,-X.dot(Y)).normalize();Z.crossVectors(X,Y).normalize();M.makeBasis(X,Y,Z);bones[palm].quaternion.setFromRotationMatrix(M);bones[palm].position.copy(wrist);
  for(const p of segments){const B=bones[p.bone],A=pose[p.a],E=pose[p.b],L=frame(A,E,p.thumb);B.quaternion.setFromRotationMatrix(M);B.position.copy(A).lerp(E,.5);B.scale.set(1,L/p.L,1);}
  for(const p of hinges){const B=bones[p.bone];frame(pose[p.a],pose[p.b],p.thumb);B.quaternion.setFromRotationMatrix(M);B.position.copy(pose[p.k]);}
  renderer.render(scene,cam);drawn=true;
 }
 function framing(){const r=width/height;const half=Math.max(live?1.72:1.65,(live?1.21:1.12)/r);cam.left=-half*r;cam.right=half*r;cam.top=half;cam.bottom=-half;const x=live?0:-.18,y=.76;cam.position.set(x-.99,y+.35,9);cam.lookAt(x,y,0);cam.updateProjectionMatrix();}
 function dims(){const w=target.clientWidth,h=target.clientHeight;if(!w||!h)return;width=w;height=h;framing();renderer.setSize(w,h,false);dirty=true;show();}
 const io=new ResizeObserver(dims);io.observe(target);
 function tick(t){rid=0;if(stopped)return;const dt=Math.max(.005,Math.min(.1,(t-(last||t-16))/1000));last=t;const gain=opt.reduced?.matches?1:1-Math.exp(-dt*(transition?16:64));let d2=0;
  for(let i=0;i<21;i++){const dd=pose[i].distanceToSquared(goal[i]);d2+=dd;if(dd>1e-10)pose[i].lerp(goal[i],gain);}
  if(dirty||!drawn||d2>1e-8){show();dirty=false;}
  if(d2>1e-7&&gain<1)rid=requestAnimationFrame(tick);
 }
 const kick=()=>{if(!rid&&!stopped){last=0;rid=requestAnimationFrame(tick);}};
 const lost=e=>{e.preventDefault();opt.onLost?.();},restored=()=>{dims();opt.onRestore?.();};renderer.domElement.addEventListener('webglcontextlost',lost);renderer.domElement.addEventListener('webglcontextrestored',restored);
 dims();return {
  set(next,isPreset=false){if(!next||stopped)return;const newLive=!isPreset;if(newLive!==live){live=newLive;framing();dirty=true;}goal=next;transition=isPreset;kick();},
  snap(next){if(!next||stopped)return;goal=next;for(let i=0;i<21;i++)pose[i].copy(next[i]);dirty=true;show();},
  destroy(){if(stopped)return;stopped=true;cancelAnimationFrame(rid);io.disconnect();renderer.domElement.removeEventListener('webglcontextlost',lost);renderer.domElement.removeEventListener('webglcontextrestored',restored);for(const sm of meshes)sm.geometry.dispose();mats.forEach(o=>o.dispose());skeleton.dispose();env.dispose();grain.dispose();renderer.dispose();renderer.domElement.remove();}
 };
}
