import jsQR from 'jsqr';

export type VisionStatus = 'good' | 'warning' | 'bad' | 'waiting';
export interface VisionResult {
  cvReady: boolean;
  cardFound: boolean;
  qrText: string | null;
  blurScore: number | null;
  blurStatus: VisionStatus;
  geometryStatus: VisionStatus;
  qualityStatus: VisionStatus;
  message: string;
  cardCanvas?: HTMLCanvasElement;
  goldCanvas?: HTMLCanvasElement;
  corners?: Array<{x:number;y:number}>;
}

const CARD_W = 856; // canonical card width at 10 px/mm
const CARD_H = 540;
const GOLD_SIZE = 254; // 1 inch at approximately 10 px/mm
const GOLD_X = Math.round((CARD_W - GOLD_SIZE) / 2);
const GOLD_Y = Math.round((CARD_H - GOLD_SIZE) / 2);

function orderCorners(points: Array<{x:number;y:number}>) {
  const sums = points.map(p => p.x + p.y);
  const diffs = points.map(p => p.y - p.x);
  return [
    points[sums.indexOf(Math.min(...sums))],
    points[diffs.indexOf(Math.min(...diffs))],
    points[sums.indexOf(Math.max(...sums))],
    points[diffs.indexOf(Math.max(...diffs))],
  ];
}

function canvasFromMat(cv: any, mat: any): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  cv.imshow(canvas, mat);
  return canvas;
}

function calculateBlur(cv: any, canvas: HTMLCanvasElement): number {
  const src = cv.imread(canvas);
  const gray = new cv.Mat();
  const lap = new cv.Mat();
  const mean = new cv.Mat();
  const stddev = new cv.Mat();
  try {
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    cv.Laplacian(gray, lap, cv.CV_64F);
    cv.meanStdDev(lap, mean, stddev);
    const s = stddev.doubleAt(0, 0);
    return s * s;
  } finally {
    src.delete(); gray.delete(); lap.delete(); mean.delete(); stddev.delete();
  }
}

export function analyzeFrame(video: HTMLVideoElement): VisionResult {
  const cv = window.cv;
  if (!cv || !cv.Mat || !cv.imread) {
    return {cvReady:false, cardFound:false, qrText:null, blurScore:null, blurStatus:'waiting', geometryStatus:'waiting', qualityStatus:'waiting', message:'Loading OpenCV.js…'};
  }
  if (video.videoWidth === 0 || video.videoHeight === 0) {
    return {cvReady:true, cardFound:false, qrText:null, blurScore:null, blurStatus:'waiting', geometryStatus:'waiting', qualityStatus:'waiting', message:'Waiting for camera frames…'};
  }

  const frameCanvas = document.createElement('canvas');
  frameCanvas.width = video.videoWidth;
  frameCanvas.height = video.videoHeight;
  const ctx = frameCanvas.getContext('2d', {willReadFrequently:true})!;
  ctx.drawImage(video, 0, 0, frameCanvas.width, frameCanvas.height);

  const src = cv.imread(frameCanvas);
  const gray = new cv.Mat();
  const blurred = new cv.Mat();
  const edges = new cv.Mat();
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  let best: {points:Array<{x:number;y:number}>; area:number; score:number} | null = null;
  try {
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, blurred, new cv.Size(5,5), 0);
    cv.Canny(blurred, edges, 55, 150);
    cv.findContours(edges, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
    const frameArea = video.videoWidth * video.videoHeight;
    for (let i=0; i<contours.size(); i++) {
      const contour = contours.get(i);
      const area = cv.contourArea(contour);
      if (area < frameArea * 0.08) { contour.delete(); continue; }
      const peri = cv.arcLength(contour, true);
      const approx = new cv.Mat();
      cv.approxPolyDP(contour, approx, 0.025 * peri, true);
      if (approx.rows === 4 && cv.isContourConvex(approx)) {
        const pts: Array<{x:number;y:number}> = [];
        for (let j=0; j<4; j++) pts.push({x:approx.intAt(j,0), y:approx.intAt(j,1)});
        const ordered = orderCorners(pts);
        const top = Math.hypot(ordered[1].x-ordered[0].x, ordered[1].y-ordered[0].y);
        const bottom = Math.hypot(ordered[2].x-ordered[3].x, ordered[2].y-ordered[3].y);
        const left = Math.hypot(ordered[3].x-ordered[0].x, ordered[3].y-ordered[0].y);
        const right = Math.hypot(ordered[2].x-ordered[1].x, ordered[2].y-ordered[1].y);
        const ratio = ((top+bottom)/2) / Math.max(1, (left+right)/2);
        const ratioError = Math.abs(Math.log(ratio / (CARD_W/CARD_H)));
        const score = area / (1 + ratioError * 4);
        if (ratio > 1.05 && ratio < 2.2 && (!best || score > best.score)) best = {points:ordered, area, score};
      }
      approx.delete(); contour.delete();
    }

    if (!best) {
      return {cvReady:true, cardFound:false, qrText:null, blurScore:null, blurStatus:'waiting', geometryStatus:'waiting', qualityStatus:'waiting', message:'Place the reference card fully inside the camera frame.'};
    }

    const srcPts = cv.matFromArray(4, 1, cv.CV_32FC2, best.points.flatMap(p=>[p.x,p.y]));
    const dstPts = cv.matFromArray(4, 1, cv.CV_32FC2, [0,0,CARD_W,0,CARD_W,CARD_H,0,CARD_H]);
    const transform = cv.getPerspectiveTransform(srcPts, dstPts);
    const warped = new cv.Mat();
    cv.warpPerspective(src, warped, transform, new cv.Size(CARD_W,CARD_H), cv.INTER_LINEAR, cv.BORDER_REPLICATE);
    const cardCanvas = canvasFromMat(cv, warped);
    const goldCanvas = document.createElement('canvas');
    goldCanvas.width = GOLD_SIZE; goldCanvas.height = GOLD_SIZE;
    goldCanvas.getContext('2d')!.drawImage(cardCanvas, GOLD_X, GOLD_Y, GOLD_SIZE, GOLD_SIZE, 0, 0, GOLD_SIZE, GOLD_SIZE);

    const imageData = ctx.getImageData(0,0,frameCanvas.width,frameCanvas.height);
    const qr = jsQR(imageData.data, imageData.width, imageData.height, {inversionAttempts:'attemptBoth'});
    const blurScore = calculateBlur(cv, cardCanvas);
    // Provisional threshold; must be calibrated against real phones and lighting.
    const blurStatus: VisionStatus = blurScore < 35 ? 'bad' : blurScore < 90 ? 'warning' : 'good';
    const top = Math.hypot(best.points[1].x-best.points[0].x, best.points[1].y-best.points[0].y);
    const bottom = Math.hypot(best.points[2].x-best.points[3].x, best.points[2].y-best.points[3].y);
    const left = Math.hypot(best.points[3].x-best.points[0].x, best.points[3].y-best.points[0].y);
    const right = Math.hypot(best.points[2].x-best.points[1].x, best.points[2].y-best.points[1].y);
    const edgeImbalance = Math.max(Math.abs(top-bottom)/Math.max(top,bottom), Math.abs(left-right)/Math.max(left,right));
    const geometryStatus: VisionStatus = edgeImbalance > 0.30 ? 'warning' : 'good';
    const qualityStatus: VisionStatus = blurStatus === 'bad' ? 'bad' : geometryStatus === 'warning' || blurStatus === 'warning' ? 'warning' : 'good';
    const message = qualityStatus === 'good' ? 'Card detected. Image quality looks acceptable.' : qualityStatus === 'warning' ? 'Card detected. Improve alignment or focus if possible.' : 'Image is too blurry. Hold the phone steady and refocus.';

    srcPts.delete(); dstPts.delete(); transform.delete(); warped.delete();
    return {cvReady:true, cardFound:true, qrText:qr?.data ?? null, blurScore, blurStatus, geometryStatus, qualityStatus, message, cardCanvas, goldCanvas, corners:best.points};
  } catch (e) {
    return {cvReady:true, cardFound:false, qrText:null, blurScore:null, blurStatus:'waiting', geometryStatus:'waiting', qualityStatus:'waiting', message:`Vision processing error: ${e instanceof Error ? e.message : String(e)}`};
  } finally {
    src.delete(); gray.delete(); blurred.delete(); edges.delete(); contours.delete(); hierarchy.delete();
  }
}

export function waitForOpenCV(timeoutMs=20000): Promise<void> {
  return new Promise((resolve,reject)=>{
    const started = Date.now();
    const check = () => {
      if (window.cv?.Mat && window.cv?.onRuntimeInitialized !== undefined) {
        if (window.cv.Mat) { resolve(); return; }
      }
      if (window.cv?.Mat && window.cv?.imread) { resolve(); return; }
      if (Date.now()-started > timeoutMs) { reject(new Error('OpenCV.js did not initialize. Check internet access or CDN availability.')); return; }
      window.setTimeout(check, 150);
    };
    check();
  });
}
