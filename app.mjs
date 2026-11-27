const Q=id=>document.getElementById(id);
const video=Q('feed'),canvas=Q('overlay'),ctx=canvas.getContext('2d'),button=Q('camera'),feed=Q('scope');
const moves=[...document.querySelectorAll('[data-pose]')],reduced=matchMedia('(prefers-reduced-motion: reduce)');
const base='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304';
const model='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
let rig,api,loadModel=null,stream=null,active=false,mirror=true,token=0,raf=0,lastTime=-1,lastStep=-1000,lastHand=0,pose='open',seen=false,side='';
function mode(s,h,live=false){
 Q('state').textContent=s;Q('hint').textContent=h;Q('lamp').classList.toggle('live',live);
}
function setBtn(label){button.replaceChildren(Object.assign(document.createElement('span'),{textContent:'◉'}),document.createTextNode(label));button.firstChild.setAttribute('aria-hidden','true');}
function reset(){
 active=false;token++;cancelAnimationFrame(raf);stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;feed.hidden=true;
 ctx?.clearRect(0,0,canvas.width,canvas.height); seen=false;side=''; lastHand=0;lastStep=-1000;lastTime=-1;
 moves.forEach(b=>b.disabled=false);setBtn('Enable camera');Q('hintLabel').textContent='WITHOUT A CAMERA';Q('data').textContent='21 KEYPOINTS';
 if(rig&&api)rig.set(api.preset(pose),true);
}
async function createTracker(){
 const {FilesetResolver,HandLandmarker}=await import(base+'/vision_bundle.mjs');
 const wasm=await FilesetResolver.forVisionTasks(base+'/wasm');
 const settings=delegate=>({baseOptions:{modelAssetPath:model,delegate},runningMode:'VIDEO',numHands:1,minHandDetectionConfidence:.57,minHandPresenceConfidence:.57,minTrackingConfidence:.55});
 try{return await HandLandmarker.createFromOptions(wasm,settings('GPU'))}catch{return HandLandmarker.createFromOptions(wasm,settings('CPU'))}
}
function draw(points){
 if(!ctx)return;
 const w=video.videoWidth,h=video.videoHeight;if(!w||!h)return;
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
 ctx.clearRect(0,0,w,h);if(!points)return;
 const x=i=>(mirror?1-points[i].x:points[i].x)*w,y=i=>points[i].y*h;
 ctx.strokeStyle='#d6f989e0';ctx.lineWidth=Math.max(2,w/280);ctx.beginPath();
 for(const [a,b] of api.EDGES){ctx.moveTo(x(a),y(a));ctx.lineTo(x(b),y(b));}ctx.stroke();
 ctx.fillStyle='#f2ffc7';
 for(let i=0;i<points.length;i++){ctx.beginPath();ctx.arc(x(i),y(i),Math.max(3,w/135),0,Math.PI*2);ctx.fill()}
}
function track(tracker,t,id){
 if(!active||id!==token)return;
 if(t-lastStep>=32&&video.readyState>=2&&lastTime!==video.currentTime){
   lastStep=t;lastTime=video.currentTime;
   try{
     const out=tracker.detectForVideo(video,performance.now());
     const landmarks=out.landmarks?.[0],hand=out.handedness?.[0]?.[0]?.categoryName||out.handednesses?.[0]?.[0]?.categoryName||'';
     const result=api.tracked(out.worldLandmarks?.[0],landmarks,mirror,hand);
     if(result){rig.set(result);draw(landmarks);lastHand=t;
       if(!seen||side!==hand){side=hand; seen=true;Q('data').textContent='21 / 21 KEYPOINTS';mode('Following your hand','Open, curl, pinch or roll your wrist.',true);}
     } else {
       draw(null);
       if(seen&&t-lastHand>380){seen=false;rig.set(api.preset(pose),true);Q('data').textContent='SEARCHING';mode('Hand out of frame','Bring your wrist and all five fingertips back into view.');}
     }
   }catch{reset();loadModel=null;mode('Tracking interrupted','Restart the camera. If this persists, try a current Chrome, Edge or Safari browser.');return;}
 }
 raf=requestAnimationFrame(next=>track(tracker,next,id));
}
async function start(){
 if(!rig)return;
 if(!navigator.mediaDevices?.getUserMedia){mode('Camera unavailable','Open this page directly in a browser over HTTPS, or try the presets.');return;}
 active=true;const id=++token;setBtn('Stop camera');Q('hintLabel').textContent='LIVE CAPTURE';
 mode('Camera permission','Allow camera access in your browser. No microphone is requested.');moves.forEach(b=>b.disabled=true);
 try{
   const captured=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:640},height:{ideal:480},frameRate:{ideal:30,max:30}}});
   if(id!==token){captured.getTracks().forEach(t=>t.stop());return;}
   stream=captured;video.srcObject=stream;feed.hidden=false;await video.play();if(id!==token)return;
   captured.getVideoTracks().forEach(t=>t.addEventListener('ended',()=>{if(id===token){reset();mode('Camera disconnected','Reconnect your camera, then enable it again.');}}));
   mode('Loading hand tracking','The first start downloads the on-device hand model.');
   loadModel ??= createTracker().catch(e=>{loadModel=null;throw e;});
   const mdl=await loadModel;if(id!==token)return;
   mode('Show one hand','Hold your hand in good light with your wrist and fingertips visible.');Q('data').textContent='SEARCHING';
   raf=requestAnimationFrame(t=>track(mdl,t,id));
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
function setMirror(){Q('mirror').setAttribute('aria-pressed',String(mirror));video.classList.toggle('mirror',mirror);draw(null);}
Q('mirror').addEventListener('click',()=>{mirror=!mirror;setMirror();});setMirror();
function sleepCamera(){if(active){reset();mode('Camera off','Camera stops when you leave this tab. Enable it to continue.');}}
document.addEventListener('visibilitychange',()=>{if(document.hidden)sleepCamera();});window.addEventListener('pagehide',sleepCamera);
