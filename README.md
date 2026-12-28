# Gold Inspection — Browser Vision Engine (prototype 0.1)

Frontend-only React + TypeScript prototype for local browser camera processing.

## Included in this prototype
- Browser camera access (`getUserMedia`, rear camera preferred)
- OpenCV.js loading from the official OpenCV documentation CDN
- Candidate reference-card detection using Canny + contours + quadrilateral approximation
- Perspective rectification to an 856 × 540 px canonical card
- Central 1 × 1 inch crop (assumes the inspection square is geometrically centered on the card)
- QR decoding using jsQR
- Laplacian-variance blur proxy
- Preliminary geometry imbalance indicator
- Local capture and crop download

## Run

Requirements: Node.js 18+ and npm.

```bash
npm install
npm run dev
```

Open the printed URL. For a phone on the same Wi-Fi, camera access normally requires HTTPS; use a secure tunnel or deploy the static frontend to an HTTPS host. `localhost` is allowed for local development.

Build:

```bash
npm run build
npm run preview
```

## Important prototype limitations

1. The detector is a first-pass contour detector. It can fail with cluttered backgrounds, glare, weak card/background contrast, partial occlusion, or severe perspective.
2. The gold inspection square is assumed to be centered on the ID-1 card. If the physical card artwork uses another offset, update `GOLD_X` and `GOLD_Y` in `src/vision.ts` after measuring the real card design.
3. The QR reader currently searches the full camera frame. It does not yet verify that the QR lies inside the card's lower-left zone.
4. Blur thresholds (35 and 90) are provisional and must be calibrated with real devices, lighting, focus distances, and printed cards.
5. The geometry indicator is only a rough image-space warning. It does not estimate a calibrated 2.5° physical camera tilt. Accurate pose estimation requires camera calibration and a validated planar pose method.
6. The capture button means image acquisition passed preliminary checks. It does not establish gold purity or authenticity.
7. OpenCV.js is loaded from a CDN in this prototype, so the first load needs internet. Bundle and cache the WASM/runtime locally in a later offline-PWA step.

## Suggested next engineering steps
1. Test the actual reference card and tune contour detection.
2. Confirm exact physical location and size of the gold square and QR code.
3. Restrict QR search to the rectified lower-left card region.
4. Add manual corner correction and a diagnostic overlay.
5. Calibrate sharpness thresholds per phone model and validate with a focus test chart.
6. Add robust card pose estimation and a measured angle jig before displaying degrees.
