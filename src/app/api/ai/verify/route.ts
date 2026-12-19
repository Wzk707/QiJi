import { generateQuestions, verificationFeedback } from "@/lib/ai/verify";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { answersMatch, verificationDetails } from "@/lib/db/verification";
import type { VerifyCheckResult } from "@/types/api";
import { json, respond } from "../../_http";
import { findVerifiableItem } from "../../_items";
import { choice, readAnswers, readObject, requiredString } from "../../_validation";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return respond(async () => {
    const body = await readObject(request);
    const action = choice(body.action, ["generate", "check"], "核验操作");
    const itemId = requiredString(body.itemId, "物品 ID", 80);
    if (action === "generate") {
      const { items } = await readDatabase();
      const { secretHint } = findVerifiableItem(items, itemId);
      return json(await generateQuestions(secretHint));
    }

    const answers = readAnswers(body.answers);
    const outcome = await updateDatabase(({ items }) => {
      const { secretHint, contactInfo, item } = findVerifiableItem(items, itemId);
      const passed = answersMatch(secretHint, answers);
      const complete = answers.length === verificationDetails(secretHint).length;
      if (!passed) return { passed, complete };
      if (item.status === "open") {
        item.status = "verifying";
        item.updatedAt = new Date().toISOString();
      }
      return { passed, complete, contactInfo, itemStatus: item.status };
    });
    const { complete, ...result } = outcome;
    return json<VerifyCheckResult>({ ...result, ...await verificationFeedback(result.passed, complete) });
  });
}
