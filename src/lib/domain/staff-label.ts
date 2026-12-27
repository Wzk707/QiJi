import { createHash } from "node:crypto";
import { isDemoModeEnabled } from "@/app/api/_session";

// Stable pseudonym for one staff session, never a verified school identity.
export function staffLabel(id:string) {
  const key = createHash("sha256").update("staff-display:"+id).digest("hex").slice(0,6).toUpperCase();
  return (isDemoModeEnabled() ? "演示巡查员 " : "巡查员 ") + key;
}
