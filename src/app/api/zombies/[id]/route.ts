import { publicZombie } from "@/lib/db/public-governance";
import { updateDatabase } from "@/lib/db/store";
import { seedZombies } from "@/lib/db/seed";
import { ZOMBIE_STAGES, type ZombieStage } from "@/types/bike";
import { ApiError, json, respond } from "../../_http";
import { actor } from "../../_session";
import { choice, readObject } from "../../_validation";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

const NEXT_STAGE: Partial<Record<ZombieStage, ZombieStage>> = {
  reported: "public_notice",
  public_notice: "impounded",
  impounded: "cleared",
};

export function PATCH(request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    await actor(request, "admin");
    const { id } = await context.params;
    const body = await readObject(request);
    const requestedStage: ZombieStage = choice(body.stage, ZOMBIE_STAGES, "清理阶段");

    const updated = await updateDatabase((db) => {
      const list = (db.zombies ??= seedZombies());
      const target = list.find((z) => z.id === id);
      if (!target) throw new ApiError(404, "zombie_not_found", "找不到这条僵尸车记录。");
      const allowedNext = NEXT_STAGE[target.stage];
      if (!allowedNext || requestedStage !== allowedNext) {
        throw new ApiError(
          409,
          "zombie_invalid_transition",
          allowedNext
            ? `僵尸车状态必须按顺序推进，当前下一步应为「${allowedNext}」，不允许跳级或回退。`
            : "该僵尸车已清理归档，不可变更状态。",
        );
      }
      const now = new Date();
      target.stage = requestedStage;
      target.updatedAt = now.toISOString();
      if (requestedStage === "public_notice" && !target.noticeUntil) {
        target.noticeUntil = new Date(now.getTime() + 7 * 86_400_000).toISOString();
      }
      return target;
    });

    return json({ zombie: publicZombie(updated) });
  }, request);
}
