"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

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
        const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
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
      const {default:decode}=await import("jsqr");
      if(signal.aborted) return;
      if(!photo){setLive(true);setMessage("将车身二维码对准镜头");}
      const canvas=document.createElement("canvas");
      const ctx=canvas.getContext("2d",{willReadFrequently:true});
      if(!ctx) throw Error();
      const end=Date.now()+45000;
      while(!signal.aborted){
        const w=source instanceof HTMLVideoElement?source.videoWidth:source.naturalWidth;
        const h=source instanceof HTMLVideoElement?source.videoHeight:source.naturalHeight;
        if(!w||!h) throw Error();
        const scale=Math.min(1,(photo?1800:800)/Math.max(w,h));
        canvas.width=Math.max(1,Math.round(w*scale));
        canvas.height=Math.max(1,Math.round(h*scale));
        ctx.drawImage(source,0,0,canvas.width,canvas.height);
        const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
        const code=decode(pixels.data,pixels.width,pixels.height,{inversionAttempts:"dontInvert"});
        if(code){
          const path=bikePath(code.data);
          if(path){
            current.current?.abort();
            dialog.current?.close();
            router.push(path);
            return;
          }
          setMessage("请使用本站的车辆二维码");
          break;
        }
        if(photo || Date.now()>end){
          setMessage("未识别到二维码，请重试或选择清晰的照片");
          break;
        }
        await new Promise(resolve=>window.setTimeout(resolve,230));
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
      className="m-auto w-[min(92vw,25rem)] rounded-2xl bg-white p-4 text-campus-ink backdrop:bg-black/45">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">扫码挪车</h2>
        <button type="button" className="min-h-11 px-2 text-sm font-semibold text-campus-brand" onClick={()=>dialog.current?.close()}>关闭</button>
      </div>
      <video ref={video} muted playsInline autoPlay className={live?"max-h-[52dvh] w-full rounded-xl bg-black":"absolute size-px opacity-0"} />
      <p role="status" className="py-4 text-center text-sm text-campus-muted">{message}</p>
      <input hidden ref={file} type="file" accept="image/*" onChange={e=>{
        const photo=e.target.files?.[0];
        e.target.value="";
        if(photo) void scan(photo);
      }}/>
      <div className="flex gap-3">
        {!live && <button type="button" className="campus-button campus-button--secondary flex-1" onClick={()=>void scan()}>重试相机</button>}
        <button type="button" className="campus-button flex-1" onClick={()=>{
          current.current?.abort();setLive(false);setMessage("请选择车辆二维码图片");file.current?.click();
        }}>从相册选择</button>
      </div>
    </dialog>
  </>;
}
