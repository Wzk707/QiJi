import type { StoredItem } from "@/types/api";
import { answersMatch, clearVerificationAnswer, privateVerification, simplifyAnswer } from "@/lib/db/verification";
import { aiObject, requestAiJson } from "./provider";

export interface ClaimQuestion {
  kind?: "feature" | "place" | "time";
  prompt: string;
  options?: string[];
  answers: string[];
}

const openFeatureTemplatesBySlot = [
  [
    ["除了公开外观外，这件「{title}」上还有什么只有失主记得的隐蔽细节（如内侧图案、配件或使用痕迹）？", "请说说这件「{title}」上一处能证明归属的专属细节。"],
    ["换个角度回忆：这件「{title}」内侧、配件或表面有没有不起眼的小特征？", "如果要让拾主一眼确认归属，你会先提到「{title}」哪一处独特细节？"],
    ["再仔细回想一下：这件「{title}」有什么只有长期使用者才记得的特征？", "请说说「{title}」上一处不容易被外人注意到的细节（如位置或形状）。"],
  ],
  [
    ["除此之外，这件「{title}」还有其他可以佐证归属的隐蔽特征吗？", "还能再补充一处别人单看公开信息猜不到的细节吗？"],
    ["继续核对细节：「{title}」的另一处小特征或附带配件是什么样的？", "除了刚才提到的，这件「{title}」上还有哪处特别好认的地方？"],
    ["如果拾主再问你一个细节确认身份，你还能想到什么特征？", "请再描述另一处能区分同款「{title}」的专属特点。"],
  ],
  [
    ["最后再确认一处细节：「{title}」上还有哪处只有你知道的小特点？", "能否再说一个可以证明这件「{title}」属于你的具体细节？"],
    ["最后核对一项：回忆一下「{title}」内里、边缘或挂饰有没有特别之处？", "还有哪一处细微痕迹或配件特征，可以帮拾主进一步确认？"],
    ["再补最后一个特征吧：这件「{title}」还有什么容易辨认的专属之处？", "请用一句话补充最后一项能核验归属的物品细节。"],
  ],
] as const;

const contextTemplates = {
  place: [
    ["这件「{title}」大概落在哪个具体位置？", "能说说「{title}」最后出现的具体位置吗？"],
    ["回忆一下离开时，「{title}」大概停留在哪一层或哪一处？", "你最后一次看到「{title}」是在哪个具体位置？"],
    ["想想丢失前的场景，「{title}」当时放在哪一处标志点旁？", "你印象中，「{title}」遗失在哪个具体位置？"],
  ],
  time: [
    ["你大概在什么时间段发现「{title}」不见了？", "还记得「{title}」遗失的大概时段吗？"],
    ["回忆一下当天的课表或行程，大概是哪个时段遗失的？", "你最后见到「{title}」大概是什么时候？"],
    ["请确认一下遗失时间：「{title}」大概是哪天哪个时段丢的？", "物品遗失前后，大概是哪个时间段？"],
  ],
} as const;

export async function makeClaimQuestions(record: StoredItem, attempts: number): Promise<ClaimQuestion[]> {
  const refs = privateVerification(record).slice(0, 3);
  const rawQuestions: Array<{ kind: "feature" | "place" | "time"; answers: string[] }> = [...refs];
  for (const kind of ["place", "time"] as const) {
    if (rawQuestions.length >= 3) break;
    if (!rawQuestions.some(ref => ref.kind === kind)) rawQuestions.push({ kind, answers: [] });
  }

  const hasContext = rawQuestions.some(question => question.kind !== "feature" && question.answers.length > 0);
  const ordered = hasContext
    ? [...rawQuestions].sort((a, b) => Number(a.kind === "feature") - Number(b.kind === "feature"))
    : rawQuestions;

  const roundIndex = Math.min(attempts, 2);
  let featureSlot = 0;
  const fallbackVariants = ordered.map(({ kind }) => {
    if (kind === "feature") {
      const pair = openFeatureTemplatesBySlot[Math.min(featureSlot, 2)][roundIndex];
      featureSlot++;
      return pair.map((tpl) => tpl.replaceAll("{title}", record.item.title));
    }
    return contextTemplates[kind][roundIndex].map((tpl) => tpl.replaceAll("{title}", record.item.title));
  });

  const photo = /^data:image\/(?:jpeg|png|webp|gif);base64,/i.test(record.item.imageUrl ?? "") ? record.item.imageUrl : undefined;
  const result = aiObject(await requestAiJson({
    instruction: "为每题从既有题干中选择自然的问法。只返回 indices（每项 0 或 1）和 visible（照片上可以直接看到完整答案的题目索引）。",
    text: JSON.stringify({ variants: fallbackVariants, references: photo ? ordered : undefined }),
    image: photo,
    onFailure: reason => console.warn("[claim] 生成核验题降级", reason),
  }));

  const indices: unknown[] = Array.isArray(result?.indices) ? result.indices : [];
  const visible = photo && Array.isArray(result?.visible) ? result.visible : [];

  return ordered.map(({ kind, answers }, index) => ({
    kind,
    prompt: fallbackVariants[index][indices[index] === 1 ? 1 : 0],
    answers: visible.includes(index) ? [] : answers,
  }));
}

function maxDistinctMatches(edges: boolean[][]): number {
  const rows = edges.length;
  const cols = edges[0]?.length ?? 0;
  let best = 0;
  function search(row: number, usedCols: number, count: number) {
    if (count > best) best = count;
    if (row >= rows || count + (rows - row) <= best) return;
    // Option 1: leave this answer unmatched.
    search(row + 1, usedCols, count);
    // Option 2: assign this answer to an unused matching clue.
    for (let col = 0; col < cols; col++) {
      if (!edges[row][col] || (usedCols & (1 << col))) continue;
      search(row + 1, usedCols | (1 << col), count + 1);
    }
  }
  search(0, 0, 0);
  return best;
}

export function gradeClaim(record: StoredItem, questions: ClaimQuestion[], answers: string[]) {
  const seenFeatures = new Set<string>();
  const checkable = questions.map((question, index) => {
    const answer = answers[index];
    if (!question.answers.length || !clearVerificationAnswer(record.item, answer)) return false;
    if (question.kind === "place" || question.kind === "time") return true;
    const normalized = simplifyAnswer(answer);
    if (!normalized || seenFeatures.has(normalized)) return false;
    seenFeatures.add(normalized);
    return true;
  });
  const featureIndices: number[] = [];
  const contextIndices: number[] = [];
  questions.forEach((question, index) => {
    if (question.kind === "place" || question.kind === "time") contextIndices.push(index);
    else featureIndices.push(index);
  });

  // Feature questions allow the owner to describe hidden details in any order,
  // while deduplicating so repeating the same detail across multiple prompts only counts once.
  const featureClues = featureIndices.filter(index => questions[index].answers.length > 0);
  const featureEdges = featureIndices.map(ansIndex => featureClues.map(clueIndex =>
    checkable[ansIndex] && answersMatch(questions[clueIndex].answers.join("|"), [answers[ansIndex]])));
  const contextExact = contextIndices.map(index =>
    checkable[index] && answersMatch(questions[index].answers.join("|"), [answers[index]]));
  return maxDistinctMatches(featureEdges) + contextExact.filter(Boolean).length;
}
