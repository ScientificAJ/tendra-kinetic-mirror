// Camera pixels stay in this browser. Only the runtime and fixed model weights are downloaded.
// No camera data is encoded, recorded, logged, persisted, or uploaded by this module.
const runtime = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304';
const assets = {
  gesture: 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
  hand: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
};
const titles = { gesture: 'Gesture Recognizer', hand: 'Full Hand Landmarker' };
const abortError = () => new DOMException('Tracking stopped', 'AbortError');
const assertOpen = signal => { if (signal?.aborted) throw abortError(); };

// The gesture bundle returns all 21 joints as well as a *trained* pose classification.
// Use the hand-only bundle in the mirror; do not download a classifier it will never use.
async function openEngine(mode, signal, worker, preferred = 'CPU') {
  const mp = await import(runtime + '/vision_bundle.mjs');
  assertOpen(signal);
  const wasm = await mp.FilesetResolver.forVisionTasks(runtime + '/wasm');
  const modes = mode === 'gesture' ? ['gesture','hand'] : ['hand'];
  let lastError;
  for (const kind of modes) {
    let bytes;
    try {
      // Request contains no user input. Reuse these model weights if the delegate falls back.
      const response = await fetch(assets[kind], {signal, credentials:'omit', referrerPolicy:'no-referrer'});
      if (!response.ok) throw new Error('Model download: ' + response.status);
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch (err) { assertOpen(signal); lastError = err; continue; }
    for (const delegate of [preferred, preferred === 'CPU' ? 'GPU' : 'CPU']) {
      assertOpen(signal);
      const options = {
        baseOptions: { modelAssetBuffer: bytes, delegate },
        runningMode: 'VIDEO', numHands: 1,
        minHandDetectionConfidence: .5, minHandPresenceConfidence: .5, minTrackingConfidence: .5,
      };
      let task;
      try {
        const factory = kind === 'gesture' ? mp.GestureRecognizer : mp.HandLandmarker;
        task = await factory.createFromOptions(wasm, options);
      } catch (err) { assertOpen(signal); lastError = err; continue; }
      if (signal?.aborted) { task.close(); throw abortError(); }
      const backend = (worker ? 'Worker' : 'Main thread') + ' · ' + delegate, model = titles[kind];
      return {
        model, backend,
        detect(frame, ts) {
          const begin = performance.now();
          const r = kind === 'gesture' ? task.recognizeForVideo(frame, ts) : task.detectForVideo(frame, ts);
          return { landmarks:r.landmarks || [], worldLandmarks:r.worldLandmarks || [],
            handedness:r.handedness || r.handednesses || [], gestures:r.gestures || [],
            inferenceMs:performance.now() - begin, backend, model };
        },
        close() { task.close(); }
      };
    }
  }
  throw lastError || new Error('On-device tracker unavailable');
}

// A classic worker is intentional: the pinned MediaPipe WASM loader uses importScripts.
// Loading this same module in it avoids a second, divergent copy of the model logic.
export function attachTrackerWorker() {
  let engine;
  self.onmessage = async ({data}) => {
    if (data.type === 'init') {
      try {
        engine = await openEngine(data.mode, null, true);
        self.postMessage({type:'ready', model:engine.model, backend:engine.backend});
      } catch (err) { self.postMessage({type:'error', message:err?.message || String(err)}); }
    } else if (data.type === 'frame') {
      let result, error;
      try { result = engine.detect(data.frame, data.time); }
      catch (err) { error = err?.message || String(err); }
      finally { data.frame.close(); }
      self.postMessage(error ? {type:'error',message:error} : {type:'result',result});
    }
  };
  self.postMessage({type:'boot'});
}

function workerClient(mode, signal) {
  let worker, url, closed = false, waiter, rejectInit, timer, frameTimer;
  const close = () => {
    if (closed) return;
    closed = true; signal.removeEventListener('abort', close);
    clearTimeout(timer); clearTimeout(frameTimer); worker?.terminate();
    if (url) { URL.revokeObjectURL(url); url = null; }
    rejectInit?.(abortError()); waiter?.reject(abortError()); waiter = null;
  };
  const ready = new Promise((resolve, reject) => {
    rejectInit = reject;
    const fail = err => {
      if (closed) return;
      reject(err); waiter?.reject(err); close();
    };
    try {
      assertOpen(signal);
      if (typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function' ||
          (typeof VideoFrame !== 'function' && typeof createImageBitmap !== 'function')) {
        throw new Error('Frame transfer is not supported');
      }
      const boot = 'import(' + JSON.stringify(import.meta.url) + ').then(m=>m.attachTrackerWorker()).catch(e=>self.postMessage({type:"error",message:String(e)}));';
      url = URL.createObjectURL(new Blob([boot], {type:'text/javascript'}));
      worker = new Worker(url, {name:'kinetic-hand-inference'});
      // A non-loading/blocked worker should not hold the camera start forever.
      timer = setTimeout(() => fail(new Error('Worker initialization timed out')), 60000);
      signal.addEventListener('abort', close, {once:true});
      worker.onerror = event => { event.preventDefault(); fail(new Error(event.message || 'Worker unavailable')); };
      worker.onmessageerror = () => fail(new Error('Worker frame transfer failed'));
      worker.onmessage = ({data}) => {
        if (closed) return;
        switch(data.type) {
          case 'boot':
            URL.revokeObjectURL(url); url = null; worker.postMessage({type:'init',mode}); break;
          case 'ready':
            clearTimeout(timer); rejectInit = null;
            resolve({
              model:data.model, backend:data.backend, close,
              async detect(frameSource, time) {
                assertOpen(signal);
                if (closed) throw new Error('Worker no longer available');
                if (waiter) return null;
                let frame, transferred = false;
                try {
                  // VideoFrame shares the decoded media buffer where the browser permits.
                  // ImageBitmap covers Safari/older browsers and unsupported source types.
                  if (typeof VideoFrame === 'function') {
                    try { frame = new VideoFrame(frameSource,{timestamp:Math.round(time*1000)}); } catch {}
                  }
                  if (!frame) frame = await createImageBitmap(frameSource);
                  assertOpen(signal);
                  return await new Promise((fulfill,rejectFrame) => {
                    waiter = {resolve:fulfill,reject:rejectFrame};
                    try {
                      worker.postMessage({type:'frame',frame,time},[frame]); transferred = true;
                      frameTimer = setTimeout(() => fail(new Error('Worker stopped responding')), 5000);
                    } catch (err) { waiter = null; rejectFrame(err); }
                  });
                } finally { if (!transferred) frame?.close(); }
              }
            }); break;
          case 'result':
            clearTimeout(frameTimer); { const w = waiter; waiter = null; w?.resolve(data.result); } break;
          case 'error': fail(new Error(data.message)); break;
        }
      };
    } catch (err) { reject(err); close(); }
  });
  return {ready,close};
}

export async function createTracker({mode='gesture', signal, onStatus, execution='auto'}={}) {
  if (!Object.hasOwn(assets,mode)) throw new RangeError('Unknown tracking mode');
  assertOpen(signal);
  const ctl = new AbortController();
  let engine, client, busy = false, last = -Infinity;
  function close() {
    if (ctl.signal.aborted) return;
    ctl.abort(); signal?.removeEventListener('abort',close);
    if (client) client.close();
    if (engine) engine.close();
    client = null; engine = null;
  }
  signal?.addEventListener('abort',close,{once:true});
  // If a worker cannot be started (CSP, no WebGL in workers, or missing APIs), keep the
  // camera useful via direct inference. This branch may briefly block presentation.
  async function switchToMain() {
    client?.close(); client = null;
    assertOpen(ctl.signal);
    onStatus?.('Loading compatible on-device tracker');
    const next = await openEngine(mode,ctl.signal,false);
    if (ctl.signal.aborted) { next.close(); throw abortError(); }
    engine = next;
  }
  try {
    if (execution !== 'main') {
      client = workerClient(mode,ctl.signal);
      try { engine = await client.ready; } catch { assertOpen(ctl.signal); await switchToMain(); }
    } else await switchToMain();
    assertOpen(ctl.signal);
  } catch (err) { close(); throw err; }
  return {
    get backend() { return engine?.backend || ''; },
    get model() { return engine?.model || ''; },
    async detect(source, timestampMs=performance.now()) {
      if (ctl.signal.aborted || busy || !Number.isFinite(timestampMs) || timestampMs <= last) return null;
      busy = true; last = timestampMs;
      const start = performance.now();
      try {
        let result;
        try { result = await engine.detect(source,timestampMs); }
        catch (err) {
          if (ctl.signal.aborted) return null;
          if (!client) throw err;
          await switchToMain();
          // A queued snapshot would replay stale motion after model initialization.
          // Start again with a fresh frame on the app's next video-frame callback.
          return null;
        }
        if (ctl.signal.aborted || !result) return null;
        result.roundTripMs = performance.now() - start;
        return result;
      } catch (err) { if (ctl.signal.aborted) return null; throw err; }
      finally { busy = false; }
    },
    close
  };
}
