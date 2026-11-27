// Landmark stabilizer. Hold sub-threshold drift, but open the gate on
// sustained local finger motion or larger deliberate pose change.
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const norm=(x,y,z)=>Math.hypot(x,y,z);
const clone=v=>v.constructor===Object?{x:v.x,y:v.y,z:v.z}:new v.constructor(v.x,v.y,v.z);
const copy=(dst,src)=>{dst.x=src.x;dst.y=src.y;dst.z=src.z;};
export function createSteady({overlay=false}={}){
 let state=null, last=0;
 const reset=()=>{state=null;last=0;};
 function update(points,ms){
  if(!points?.length||!Number.isFinite(ms))return null;
  if(!state||points.length!==state.length||ms-last>480){
    state=points.map(v=>({p:clone(v), hold:clone(v), prev:clone(v), run:0, slow:0, moving:false}));
    last=ms;
    return points.map(clone);
  }
  const dt=clamp((ms-last)*.001,.013,.14);last=ms;
  let settled=0;
  const values=points.map((raw,i)=>{
   const st=state[i], p=st.p, prev=st.prev, h=st.hold;
   const dx=raw.x-h.x,dy=raw.y-h.y,dz=raw.z-h.z;
   const d=norm(dx,dy,dz);
   const rawSpeed=norm(raw.x-prev.x,raw.y-prev.y,raw.z-prev.z)/dt;
   const stop=overlay?.0045:i===0?.024:.031, start=overlay?.006:i===0?.036:.044, fast=overlay?.013:i===0?.065:.084;
   st.run=d>start?st.run+1:0;
   if(!st.moving&&(d>fast||st.run>=2)) {st.moving=true;st.slow=0;}
   if(st.moving){
     if(rawSpeed<(overlay?.10:.34)&&norm(raw.x-p.x,raw.y-p.y,raw.z-p.z)<stop)st.slow++;else st.slow=0;
     const speed=norm(raw.x-p.x,raw.y-p.y,raw.z-p.z)/dt;
     const a=1-Math.exp(-2*Math.PI*(3.2+Math.min(13,speed*(overlay?13:2.9)))*dt);
     p.x+=(raw.x-p.x)*a;p.y+=(raw.y-p.y)*a;p.z+=(raw.z-p.z)*a;
     copy(h,p);
     if(st.slow>=3){st.moving=false;st.run=0;}
   }else settled++;
   copy(prev,raw);
   return clone(p);
  });
  return settled===points.length?null:values;
 }
 return {update,reset};
}
