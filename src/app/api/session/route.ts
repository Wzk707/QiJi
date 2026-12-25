import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { json, respond } from "../_http";
import { DEMO_SESSION, demoSession } from "../_session";

export const runtime = "nodejs";

export function POST(request: Request) {
  return respond(async () => {
    const existing = await demoSession();
    if (!existing) {
      const session = randomBytes(32).toString("hex");
      const secure = new URL(request.url).protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
      (await cookies()).set(DEMO_SESSION, session, {
        httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 90,
      });
    }
    return json({ ready: true });
  });
}
