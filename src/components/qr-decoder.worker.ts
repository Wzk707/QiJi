import jsQR from "jsqr";

self.onmessage = ({data}:MessageEvent<ImageData>)=>{
  const result=jsQR(data.data,data.width,data.height,{inversionAttempts:"dontInvert"});
  self.postMessage(result?.data ?? "");
};
