import {createSteady} from './steady.mjs';

const Q=id=>document.getElementById(id);
const video=Q('feed'),canvas=Q('overlay'),ctx=canvas.getContext('2d'),button=Q('camera'),feed=Q('scope');
const moves=[...document.querySelectorAll('[data-pose]')],reduced=matchMedia('(prefers-reduced-motion: reduce)');
const steady=createSteady(), overlaySteady=createSteady({overlay:true});
let rig,api,stream=null,controller=null,tracker=null,active=false,mirror=true,token=0,idFrame=0,usingVideoFrame=false,seen=false,lastGood=0,pose='open',lastOverlay=0;
function mode(s,h,on=false){
 Q('state').textContent=s;Q('hint').textContent=h;Q('lamp').classList.toggle('live',on);
}
function setBtn(label){button.replaceChildren(Object.assign(document.createElement('span'),{textContent:'◉'}),document.createTextNode(label));button.firstChild.setAttribute('aria-hidden','true');}
function reset(){
 active=false;token++;
 if(usingVideoFrame)video.cancelVideoFrameCallback?.(idFrame);else cancelAnimationFrame(idFrame);
 controller?.abort();controller=null;tracker?.close();tracker=null;
 stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;feed.hidden=true;
 ctx?.clearRect(0,0,canvas.width,canvas.height);seen=false;lastGood=0;lastOverlay=0;steady.reset();overlaySteady.reset();
 moves.forEach(b=>b.disabled=false);setBtn('Enable camera');Q('hintLabel').textContent='WITHOUT A CAMERA';Q('data').textContent='21 KEYPOINTS';
 if(rig&&api)rig.set(api.preset(pose),true);
}
function draw(points){
 if(!ctx)return;
 const w=video.videoWidth,h=video.videoHeight;if(!w||!h)return;
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
 ctx.clearRect(0,0,w,h);if(!points)return;
 const x=i=>(mirror?1-points[i].x:points[i].x)*w,y=i=>points[i].y*h;
 ctx.strokeStyle='#ffdb93df';ctx.lineWidth=Math.max(2,w/340);ctx.beginPath();
 for(const [a,b] of api.EDGES){ctx.moveTo(x(a),y(a));ctx.lineTo(x(b),y(b));}ctx.stroke();
 ctx.fillStyle='#fff0bc';
 for(let i=0;i<points.length;i++){ctx.beginPath();ctx.arc(x(i),y(i),Math.max(2.8,w/210),0,Math.PI*2);ctx.fill()}
}
function beginFrames(id){
 let inflight=false,lastSourceTime=-1,lastDispatch=-Infinity;
 usingVideoFrame=typeof video.requestVideoFrameCallback==='function';
 function again(){
  if(id!==token||!active)return;
  idFrame=usingVideoFrame?video.requestVideoFrameCallback(step):requestAnimationFrame(step);
 }
 async function step(now){
  if(id!==token||!active)return;
  again();
  if(inflight||now-lastDispatch<25||video.readyState<2||lastSourceTime===video.currentTime)return;
  inflight=true;lastDispatch=now;lastSourceTime=video.currentTime;
  try{
   const r=await tracker.detect(video,performance.now());
   if(!active||id!==token||r===null)return;
   const img=r.landmarks?.[0],hand=r.handedness?.[0]?.[0]?.categoryName||'';
   const fitted=api.tracked(r.worldLandmarks?.[0],img,mirror,hand);
   const t=performance.now();
   if(fitted){
    const stable=steady.update(fitted,t);
    if(stable)rig.set(stable);
    if(t-lastOverlay>=27){
      const overlayPoints=overlaySteady.update(img.map(p=>({x:p.x,y:p.y,z:0})),t);
      lastOverlay=t;if(overlayPoints)draw(overlayPoints);
    }
    lastGood=t;
    if(!seen){seen=true;Q('data').textContent='21 / 21 KEYPOINTS';mode('Following your hand','Move slowly at first. Keep your whole hand in frame.',true);}
   }else if(seen&&t-lastGood>430){
    seen=false;draw(null);steady.reset();overlaySteady.reset();rig.set(api.preset(pose),true);Q('data').textContent='SEARCHING';
    mode('Hand out of frame','Bring your wrist and fingertips back into view.');
   }
  }catch(e){
   if(id===token&&active){reset();mode('Tracking interrupted','Enable the camera again, or try another browser.');}
  }finally{inflight=false;}
 }
 again();
}
async function start(){
 if(!rig)return;
 if(!navigator.mediaDevices?.getUserMedia){mode('Camera unavailable','Open this page directly over HTTPS, or try the presets.');return;}
 active=true;const id=++token;controller=new AbortController();setBtn('Stop camera');Q('hintLabel').textContent='LIVE CAPTURE';
 mode('Camera permission','Allow camera access in your browser. No microphone is requested.');moves.forEach(b=>b.disabled=true);
 try{
   const captured=await navigator.mediaDevices.getUserMedia({audio:false,video:{
    facingMode:{ideal:'user'},width:{ideal:1280},height:{ideal:720},resizeMode:{ideal:'none'},frameRate:{ideal:30,max:30}
   }});
   if(id!==token){captured.getTracks().forEach(t=>t.stop());return;}
   stream=captured;video.srcObject=stream;feed.hidden=false;await video.play();if(id!==token)return;
   captured.getVideoTracks().forEach(t=>t.addEventListener('ended',()=>{if(id===token){reset();mode('Camera disconnected','Reconnect your camera, then enable it again.');}}));
   mode('Loading hand tracking','The runtime and model are downloaded once, then run locally.');
   const {createTracker}=await import('./tracker.mjs');
   if(id!==token)return;
   const created=await createTracker({mode:'hand',signal:controller.signal});
   if(id!==token){created.close();return;}
   tracker=created;
   mode('Show one hand','Hold your hand in good light with your wrist and fingertips visible.');Q('data').textContent='SEARCHING';
   beginFrames(id);
 }catch(e){
   if(id!==token)return;reset();
   const denied=e.name==='NotAllowedError'||e.name==='SecurityError';
   mode(denied?'Camera blocked':e.name==='NotFoundError'?'No camera found':'Could not start tracking',
     denied?'Allow camera access in browser settings and try again.':e.name==='NotFoundError'?'Connect a camera or use the pose presets.':'Check your connection to load the tracking model, or try a different browser.');
 }
}
button.disabled=true;
import('./rig.mjs').then(mod=>{
 api=mod;rig=api.mountRig(Q('render'), {reduced,onLost(){reset();button.disabled=true;Q('fallback').hidden=false;mode('3D interrupted','The graphics context is reconnecting.');},onRestore(){button.disabled=false;Q('fallback').hidden=true;mode('Demonstration','Preview an articulation study below.');}});
 button.disabled=false;
}).catch(()=>{Q('fallback').hidden=false;mode('3D unavailable','Open in a browser with WebGL enabled.');moves.forEach(b=>b.disabled=true);});
button.addEventListener('click',()=>{if(active){reset();mode('Demonstration','Camera off. Preview an articulation study below.');}else start();});
moves.forEach(b=>b.addEventListener('click',()=>{if(!active&&rig){pose=b.dataset.pose;moves.forEach(o=>o.setAttribute('aria-pressed',String(o===b)));rig.set(api.preset(pose),true);}}));
function setMirror(){Q('mirror').setAttribute('aria-pressed',String(mirror));video.classList.toggle('mirror',mirror);steady.reset();overlaySteady.reset();draw(null);}
Q('mirror').addEventListener('click',()=>{mirror=!mirror;setMirror();});setMirror();
function sleepCamera(){if(active){reset();mode('Camera off','Camera stops when you leave this tab. Enable it to continue.');}}
document.addEventListener('visibilitychange',()=>{if(document.hidden)sleepCamera();});window.addEventListener('pagehide',sleepCamera);
