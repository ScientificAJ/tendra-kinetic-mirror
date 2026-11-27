# Kinetic Mirror · Infinity Gauntlet

A browser experiment from TENDRA Motion Lab. Move your fingers and wrist, and the articulated Infinity Gauntlet follows in real time. This is an unofficial fan study, not an official Marvel product.

**[Try Kinetic Mirror](https://tendra-kinetic-mirror.vercel.app/)**
**[Play Rock Paper Scissors separately](https://tendra-hand-duel.vercel.app/)**

## Run locally

No build or install is required. Serve the repository with `python3 -m http.server 8080` and open `http://localhost:8080`. Camera access requires browser permission on localhost or HTTPS. Select **Enable camera**, hold one hand in good light, and keep the wrist and fingertips in frame. The Open, Pinch, and Fist presets work without a camera.

## How it works

- MediaPipe Hand Landmarker estimates 21 keypoints in the browser. World coordinates drive the individual finger segments and wrist orientation; image coordinates drive screen position.
- The scheduler processes the newest available frame with no backlog, using background inference where supported. Stabilization rejects small idle landmark fluctuations while allowing deliberate movement.
- The preview asks for a wide camera mode where supported and preserves the full frame supplied by the browser. The physical lens determines the actual field of view.
- Three.js renders the articulated gauntlet. **Mirror view** switches the camera and model between mirrored and unmirrored views.
- The site does not record, save, or upload camera frames or landmarks, and it does not request a microphone. Stop or leave the tab to release the camera. The browser downloads pinned dependencies from jsDelivr and the tracking model from Google before running inference locally.
- One hand is tracked at a time. Low light, motion blur, or fingers hidden behind each other can reduce accuracy.

Run the stabilization checks with `node --test steady.test.mjs`.

## Dependencies

[Three.js](https://github.com/mrdoob/three.js) · [MediaPipe Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web)
