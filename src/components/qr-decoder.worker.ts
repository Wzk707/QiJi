import jsQR from "jsqr";

let context: OffscreenCanvasRenderingContext2D | null = null;

function crop(frame: VideoFrame) {
  const w = frame.displayWidth, h = frame.displayHeight;
  const side = Math.min(w,h)*0.9;
  context ??= new OffscreenCanvas(352,352).getContext("2d",{willReadFrequently:true});
  if(!context) throw Error();
  context.drawImage(frame,(w-side)/2,(h-side)/2,side,side,0,0,352,352);
  return context.getImageData(0,0,352,352);
}

self.onmessage = ({data}:MessageEvent<ImageData | VideoFrame>)=>{
  let pixels: ImageData;
  try {
    pixels = data instanceof ImageData ? data : crop(data);
  } catch {
    self.postMessage(null);
    return;
  } finally {
    if(!(data instanceof ImageData)) data.close();
  }
  const result=jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:"dontInvert"});
  self.postMessage(result?.data ?? "");
};
