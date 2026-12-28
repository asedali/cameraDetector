import { useEffect, useRef, useState } from 'react';
import { analyzeFrame, type VisionResult, type VisionStatus } from './vision';

const initial: VisionResult = {cvReady:false,cardFound:false,qrText:null,blurScore:null,blurStatus:'waiting',geometryStatus:'waiting',qualityStatus:'waiting',message:'Initialize the vision engine to begin.'};

function Status({label,status}:{label:string;status:VisionStatus}) {
  const text = status==='good'?'PASS':status==='warning'?'CHECK':status==='bad'?'FAIL':'WAIT';
  return <div className="status-row"><span>{label}</span><span className={`pill ${status}`}>{text}</span></div>;
}

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream|null>(null);
  const timerRef = useRef<number|undefined>(undefined);
  const [result,setResult] = useState<VisionResult>(initial);
  const [running,setRunning] = useState(false);
  const [error,setError] = useState('');
  const [opencvReady,setOpenCVReady] = useState(false);
  const [captured,setCaptured] = useState<string|null>(null);

  useEffect(()=>()=>{ stopCamera(); },[]);

  function stopCamera() {
    if (timerRef.current) window.clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach(t=>t.stop());
    streamRef.current=null;
    setRunning(false);
  }

  async function startCamera() {
    setError(''); setCaptured(null);
    try {
      if (!window.isSecureContext && location.hostname !== 'localhost') throw new Error('Camera access requires HTTPS.');
      if (!window.cv?.Mat || !window.cv?.imread) throw new Error('OpenCV.js is not ready yet. Wait a few seconds and try again.');
      const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false});
      streamRef.current=stream;
      const video=videoRef.current!;
      video.srcObject=stream;
      await video.play();
      setRunning(true);
      timerRef.current=window.setInterval(()=>{
        if (video.readyState >= 2) setResult(analyzeFrame(video));
      },500);
    } catch(e) { setError(e instanceof Error?e.message:String(e)); }
  }

  function capture() {
    if (!result.goldCanvas || result.qualityStatus==='bad') return;
    setCaptured(result.goldCanvas.toDataURL('image/jpeg',0.95));
  }

  function downloadCrop() {
    if (!result.goldCanvas) return;
    const a=document.createElement('a'); a.href=result.goldCanvas.toDataURL('image/png'); a.download='gold-inspection-crop.png'; a.click();
  }

  useEffect(()=>{
    let alive=true;
    const poll=window.setInterval(()=>{
      if (window.cv?.Mat && window.cv?.imread) { if(alive) setOpenCVReady(true); window.clearInterval(poll); }
    },200);
    return ()=>{alive=false;window.clearInterval(poll);};
  },[]);

  return <main className="app-shell">
    <header className="topbar"><div className="brand-mark">G</div><div><div className="brand-title">GOLD INSPECTION</div><div className="brand-subtitle">BROWSER VISION ENGINE · PROTOTYPE 0.1</div></div><span className={`engine-indicator ${opencvReady?'ready':''}`}>{opencvReady?'ENGINE READY':'LOADING ENGINE'}</span></header>
    <section className="intro"><div className="eyebrow">LOCAL PROCESSING · NO IMAGE UPLOAD</div><h1>Capture with confidence.</h1><p>Detect the reference card, rectify its perspective, inspect the gold region and evaluate image quality directly in your browser.</p></section>
    <div className="workspace">
      <section className="camera-panel panel">
        <div className="panel-heading"><div><span className="step">01</span><h2>Camera inspection</h2></div><span className="live-tag">● LIVE VISION</span></div>
        <div className="camera-stage">
          <video ref={videoRef} playsInline muted className={running?'visible':''}/>
          {!running && <div className="camera-placeholder"><div className="camera-icon">◎</div><strong>Camera preview</strong><span>Use your rear camera and place the full reference card in view.</span></div>}
          <div className="guide-frame"><span/><span/><span/><span/></div>
          <div className="camera-hint">Keep the entire card inside the frame</div>
        </div>
        <div className="camera-actions"><button className="primary" disabled={!opencvReady||running} onClick={startCamera}>Start camera</button><button className="secondary" disabled={!running} onClick={stopCamera}>Stop</button><button className="secondary" disabled={!result.goldCanvas||result.qualityStatus==='bad'} onClick={capture}>Capture gold area</button></div>
        {error&&<div className="error-box">{error}</div>}
        <p className="privacy-note"><span>▣</span> Camera frames are processed locally in this browser. Nothing is uploaded.</p>
      </section>
      <section className="results-column">
        <div className="panel quality-panel"><div className="panel-heading"><div><span className="step">02</span><h2>Vision diagnostics</h2></div></div>
          <div className="status-list"><Status label="Reference card" status={result.cardFound?'good':'waiting'}/><Status label="Image focus" status={result.blurStatus}/><Status label="Card geometry" status={result.geometryStatus}/><Status label="Capture quality" status={result.qualityStatus}/></div>
          <div className="message-box"><span className="message-dot"/>{result.message}</div>
          <div className="metric-grid"><div className="metric"><span>Blur score</span><strong>{result.blurScore===null?'—':result.blurScore.toFixed(1)}</strong><small>Higher generally means sharper</small></div><div className="metric"><span>QR code</span><strong>{result.qrText?'DETECTED':'—'}</strong><small>{result.qrText?'QR data decoded':'Expected near card lower-left'}</small></div></div>
          {result.qrText&&<div className="qr-value"><span>QR payload</span><code>{result.qrText}</code></div>}
        </div>
        <div className="panel crop-panel"><div className="panel-heading"><div><span className="step">03</span><h2>Gold inspection region</h2></div></div>
          <div className="crop-preview">{result.goldCanvas?<img src={result.goldCanvas.toDataURL('image/jpeg',0.85)} alt="Detected gold inspection crop"/>:<div className="crop-empty"><span>▧</span><p>Gold area preview appears after card detection.</p></div>}</div>
          <div className="crop-footer"><span>Target: 1 × 1 inch · rectified crop</span><button className="text-button" disabled={!result.goldCanvas} onClick={downloadCrop}>Download crop ↓</button></div>
        </div>
      </section>
    </div>
    {captured&&<div className="modal-backdrop" onClick={()=>setCaptured(null)}><div className="capture-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setCaptured(null)}>×</button><div className="eyebrow">CAPTURED IMAGE</div><h2>Gold region captured</h2><img src={captured} alt="Captured gold region"/><p>This is an image-acquisition result, not an authenticity verdict.</p><a className="primary download-link" href={captured} download="gold-reference-capture.jpg">Save image</a></div></div>}
    <footer><span>GOLD INSPECTION LAB</span><span>Prototype only · Blur thresholds require device calibration</span></footer>
  </main>;
}
