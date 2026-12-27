"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Detector = { detect(source: HTMLCanvasElement): Promise<{rawValue:string}[]> };

function nativeScanner():Detector | undefined {
  const DetectorClass = (window as Window & {
    BarcodeDetector?: new (options:{formats:string[]}) => Detector
  }).BarcodeDetector;
  try {
    if (DetectorClass) return new DetectorClass({formats:["qr_code"]});
  } catch { /* Fall back to local decoding. */ }
}

function scannerWorker(signal:AbortSignal) {
  try {
    const worker=new Worker(new URL("./qr-decoder.worker.ts",import.meta.url));
    let failed=false;
    let finish:((value:string|null)=>void)|undefined;
    const stop=()=>{failed=true;worker.terminate();finish?.(null);};
    signal.addEventListener("abort",stop,{once:true});
    worker.onerror=stop;
    worker.onmessage=event=>{finish?.(event.data);finish=undefined;};
    return (pixels:ImageData)=>new Promise<string|null>(resolve=>{
      if(failed) return resolve(null);
      finish=resolve;
      worker.postMessage(pixels,[pixels.data.buffer]);
    });
  } catch { return undefined; }
}

function bikePath(raw:string) {
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin || url.username || url.password) return;
    const match = /^\/bikes\/([a-zA-Z0-9_-]{1,100})\/?$/.exec(url.pathname);
    if (match) return "/bikes/"+match[1];
  } catch { /* Unrelated QR content. */ }
}

export function BikeScanner() {
  const router=useRouter();
  const dialog=useRef<HTMLDialogElement>(null);
  const video=useRef<HTMLVideoElement>(null);
  const file=useRef<HTMLInputElement>(null);
  const current=useRef<AbortController | null>(null);
  const [message,setMessage]=useState("");
  const [live,setLive]=useState(false);

  useEffect(()=>{
    const stop=()=>{current.current?.abort();dialog.current?.close();};
    const hide=()=>{if(document.hidden && current.current?.signal.aborted===false) stop();};
    window.addEventListener("pagehide",stop);
    document.addEventListener("visibilitychange",hide);
    return ()=>{
      current.current?.abort();
      window.removeEventListener("pagehide",stop);
      document.removeEventListener("visibilitychange",hide);
    };
  },[]);

  function reset() {
    current.current?.abort();
    setLive(false);
    const controller=new AbortController();
    current.current=controller;
    return controller.signal;
  }

  async function scan(photo?:File) {
    const signal=reset();
    const preview=video.current!;
    setMessage(photo?"正在识别图片…":"正在打开相机…");
    try {
      let native=photo?undefined:nativeScanner();
      let background=native?undefined:scannerWorker(signal);
      let source:HTMLImageElement|HTMLVideoElement;
      if(photo) {
        const image=new Image();
        const url=URL.createObjectURL(photo);
        signal.addEventListener("abort",()=>URL.revokeObjectURL(url),{once:true});
        image.src=url;
        await image.decode();
        source=image;
      } else {
        if(!navigator.mediaDevices?.getUserMedia) throw Error();
        const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:960},height:{ideal:720},frameRate:{ideal:24,max:30}},audio:false});
        const stop=()=>stream.getTracks().forEach(t=>t.stop());
        if(signal.aborted){stop();return;}
        signal.addEventListener("abort",()=>{
          stop();
          preview.srcObject=null;
        },{once:true});
        preview.srcObject=stream;
        await preview.play();
        source=preview;
      }
      if(signal.aborted) return;
      if(!photo){setLive(true);setMessage("将车身二维码放入框内");}
      const canvas=document.createElement("canvas");
      const ctx=canvas.getContext("2d",{willReadFrequently:true});
      if(!ctx) throw Error();
      const end=Date.now()+45000;
      let frame=0;
      let lastTime=-1;
      while(!signal.aborted){
        const started=performance.now();
        const camera=source instanceof HTMLVideoElement ? source : undefined;
        let raw="";
        if(!camera || camera.currentTime!==lastTime){
          lastTime=camera?.currentTime??-1;
          frame++;
          // Keep a small, stable buffer while the camera renders at its own frame rate.
          const w=source instanceof HTMLVideoElement?source.videoWidth:source.naturalWidth;
          const h=source instanceof HTMLVideoElement?source.videoHeight:source.naturalHeight;
          if(!w||!h) throw Error();
          const side=Math.min(w,h)*0.9;
          const sw=camera?side:w;
          const sh=camera?side:h;
          const scale=Math.min(1,(photo?1800:352)/Math.max(sw,sh));
          const width=Math.max(1,Math.round(sw*scale)),height=Math.max(1,Math.round(sh*scale));
          if(canvas.width!==width) canvas.width=width;
          if(canvas.height!==height) canvas.height=height;
          ctx.drawImage(source,(w-sw)/2,(h-sh)/2,sw,sh,0,0,width,height);
          if(native && camera){
            try {
              const codes=await native.detect(canvas);
              raw=codes.find(c=>bikePath(c.rawValue))?.rawValue ?? codes[0]?.rawValue ?? "";
            } catch { native=undefined; }
          }
          if(!signal.aborted && !raw && (!native || frame%8===0)){
            background??=scannerWorker(signal);
            const draw=()=>ctx.getImageData(0,0,width,height);
            const result=background ? await background(draw()) : null;
            if(result===null && !signal.aborted){
              const {default:decode}=await import("jsqr");
              if(signal.aborted) return;
              raw=decode(draw().data,width,height,{inversionAttempts:"dontInvert"})?.data??"";
            } else raw=result??"";
          }
        }
        if(signal.aborted) return;
        if(raw){
          const path=bikePath(raw);
          if(path){
            current.current?.abort();
            dialog.current?.close();
            router.push(path);
            return;
          }
          setMessage("请使用本站的车辆二维码");
          if(photo) break;
        }
        if(photo || Date.now()>end){
          setMessage("未识别到二维码，请重试或选择清晰的照片");
          break;
        }
        // Leave time for preview and input even when decoding is slow.
        const cost=performance.now()-started;
        const rest=Math.max(145-cost,Math.min(240,cost*2));
        await new Promise(resolve=>window.setTimeout(resolve,rest));
      }
    } catch {
      if(!signal.aborted) setMessage(photo?"图片无法识别，请换一张照片":"相机不可用，请检查相机权限或从相册选择");
    } finally {
      if(!signal.aborted){current.current?.abort();setLive(false);}
    }
  }

  return <>
    <button type="button" aria-haspopup="dialog" className="flex min-w-0 flex-col items-center gap-1.5 px-1 py-3.5 text-center hover:bg-campus-bg lg:flex-row lg:justify-center lg:gap-2.5 lg:px-4 lg:py-4 lg:text-left"
      onClick={()=>{dialog.current?.showModal();void scan();}}>
      <svg className="shrink-0 text-campus-brand" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 8V4a1 1 0 0 1 1-1h4m8 0h4a1 1 0 0 1 1 1v4M3 16v4a1 1 0 0 0 1 1h4m8 0h4a1 1 0 0 0 1-1v-4M3 12h18"/>
      </svg>
      <span className="min-w-0"><strong className="block text-xs font-bold text-campus-ink sm:text-sm">扫码挪车</strong>
        <span className="hidden text-xs text-campus-muted lg:block">相机或相册</span>
      </span>
    </button>
    <dialog ref={dialog} aria-label="扫码挪车" onClose={()=>current.current?.abort()}
      className="bike-viewfinder">
      <video ref={video} muted playsInline autoPlay className={live?"":"invisible"} />
      <header>
        <button type="button" aria-label="关闭" onClick={()=>dialog.current?.close()}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
        <h2>扫码挪车</h2>
      </header>
      <div className="bike-target" aria-hidden="true"><i/><i/><i/><i/></div>
      <p role="status">{message}</p>
      <input hidden ref={file} type="file" accept="image/*" onChange={e=>{
        const photo=e.target.files?.[0];
        e.target.value="";
        if(photo) void scan(photo);
      }}/>
      <div className="bike-scan-actions">
        {!live && <button type="button"  onClick={()=>void scan()}>重试相机</button>}
        <button type="button"  onClick={()=>{
          current.current?.abort();setLive(false);setMessage("请选择车辆二维码图片");file.current?.click();
        }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m4 18 5-5 3 3 4-5 5 6"/>
          </svg>从相册选择</button>
      </div>
    </dialog>
  </>;
}
