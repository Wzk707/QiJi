import { readDatabase } from "@/lib/db/store";
import { duplicateReason } from "@/lib/db/duplicate-report";
import { actor } from "../../_session";
import { json, respond } from "../../_http";

export function GET(request: Request) {
  return respond(async () => {
    await actor(request, "admin");
    const pending = ((await readDatabase()).violations ?? []).filter(v => v.status === "pending")
      .sort((a,b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const pairs = [];
    for (let i = 0; i < pending.length && pairs.length < 30; i++) {
      const a = pending[i];
      for (let j = i + 1; j < pending.length; j++) {
        const b = pending[j];
        if (Date.parse(a.createdAt) - Date.parse(b.createdAt) > 600000) break;
        const reason = duplicateReason(a,b);
        if (reason) {
          pairs.push({ primary: b.id, duplicate: a.id, reason });
          break;
        }
      }
    }
    return json({pairs});
  }, request);
}
