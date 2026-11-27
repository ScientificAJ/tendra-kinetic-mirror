# Kinetic Mirror

A browser experiment from TENDRA Motion Lab. Move your fingers and wrist, and a 3D robot hand follows in real time.

**[Try the live demo](https://tendra-kinetic-mirror.vercel.app/)**

## Run locally

No build or install is required. Serve the repository with `python3 -m http.server 8080` and open `http://localhost:8080`. Camera access requires browser permission on localhost or HTTPS. Select **Enable camera**, hold one hand in good light, and keep the wrist and fingertips in frame. The Open, Pinch, and Fist presets work without a camera.

## How it works

- MediaPipe Hand Landmarker estimates 21 keypoints in the browser. Its world coordinates drive individual finger segments and wrist orientation; image coordinates drive screen position.
- Three.js renders the articulated hand. **Mirror view** switches the camera and model between mirrored and unmirrored views.
- The site does not record, save, or upload camera frames or landmarks, and it does not request a microphone. Stop or leave the tab to release the camera. The browser downloads pinned Three.js and MediaPipe libraries from jsDelivr and the tracking model from Google before running inference locally.
- One hand is tracked at a time. Low light, motion blur, or fingers hidden behind each other can reduce accuracy.

## Dependencies

[Three.js](https://github.com/mrdoob/three.js) · [MediaPipe Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web)
