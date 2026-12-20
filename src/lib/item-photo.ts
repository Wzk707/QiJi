export const supportedPhotos = ["image/jpeg", "image/png", "image/bmp", "image/x-ms-bmp", "image/webp", "image/gif"];

export async function preparePhoto(file: File): Promise<string> {
  if (!supportedPhotos.includes(file.type)) throw new Error("请选择 JPG、PNG、BMP、WebP 或 GIF 图片。");
  if (file.size > 20 * 1024 * 1024) throw new Error("图片超过 20 MB，请换一张较小的照片。");

  const url = URL.createObjectURL(file);
  try {
    const photo = new window.Image();
    photo.src = url;
    await photo.decode();
    const scale = Math.min(1, 1600 / Math.max(photo.naturalWidth, photo.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(photo.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(photo.naturalHeight * scale));
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("当前浏览器无法处理这张照片。");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
    let data = canvas.toDataURL("image/jpeg", 0.84);
    if (data.length > 3_000_000) data = canvas.toDataURL("image/jpeg", 0.64);
    if (!data.startsWith("data:image/jpeg;base64,") || data.length > 3_000_000) {
      throw new Error("图片处理失败，请换一张较小的照片。");
    }
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}
