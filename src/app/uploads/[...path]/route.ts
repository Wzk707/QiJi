import { readFile, stat } from "node:fs/promises";
import { resolveUploadedImagePath, uploadContentType } from "@/lib/image-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ path: string[] }> };

export async function GET(_request: Request, context: Context): Promise<Response> {
  const { path } = await context.params;
  const relativePath = path.join("/");
  const file = resolveUploadedImagePath(relativePath);
  if (!file) return new Response("Not Found", { status: 404 });
  try {
    const info = await stat(/*turbopackIgnore: true*/ file);
    if (!info.isFile() || info.size > 2_000_000) return new Response("Not Found", { status: 404 });
    const bytes = await readFile(/*turbopackIgnore: true*/ file);
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": uploadContentType(file),
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not Found", { status: 404 });
  }
}
