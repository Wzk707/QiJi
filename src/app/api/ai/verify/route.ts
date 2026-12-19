import { generateQuestions, verificationFeedback } from "@/lib/ai/verify";
import { readDatabase } from "@/lib/db/store";
import { answersMatch, isPublicVerificationAnswer, verificationDetails } from "@/lib/db/verification";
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
    const { items } = await readDatabase();
    const { secretHint, contactInfo, item } = findVerifiableItem(items, itemId);
    if (action === "generate") {
      return json(await generateQuestions(secretHint));
    }

    const answers = readAnswers(body.answers);
    const publicOnly = answers.every((answer) => isPublicVerificationAnswer(item, answer));
    const passed = !publicOnly && answersMatch(secretHint, answers);
    const complete = answers.length === verificationDetails(secretHint).length;
    const feedback = await verificationFeedback(passed, complete, publicOnly);
    return json<VerifyCheckResult>({
      passed,
      ...feedback,
      ...(passed ? { contactInfo, itemStatus: item.status } : {}),
    });
  });
}
