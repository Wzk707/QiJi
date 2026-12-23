import { createHash, randomUUID } from "node:crypto";
import { notifyAgentTasks } from "@/lib/ai/agent-tasks";
import { recordFoundMatches } from "@/lib/ai/discovery";
import { embed, itemEmbeddingFingerprint, itemEmbeddingText } from "@/lib/ai/embedding";
import { listItemsPage } from "@/lib/db/item-query";
import { normalizeText } from "@/lib/db/item-text";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { deleteUploadedImage, ImageStorageError, saveImageDataUrl } from "@/lib/image-storage";
import { isPublicVerificationAnswer, privateVerification, verificationDetails } from "@/lib/db/verification";
import { recordAudit } from "@/lib/domain/audit";
import { withIdempotency } from "@/lib/domain/idempotency";
import {
  enqueueEmbeddingBackfill,
  enqueueEmbeddingBackfillLocked,
  ensureJobWorkerStarted,
  scheduleJobDrain,
} from "@/lib/domain/jobs";
import {
  CAMPUS_LOCATIONS, ITEM_CATEGORIES, ITEM_STATUSES, POST_TYPES, campusPlace,
  type Item, type ItemListResponse, type ItemResponse, type ItemsQuery, type StoredItem,
} from "@/types/api";
import { ApiError, json, respond } from "../_http";
import { PUBLISH_RATE_LIMIT, rateLimitExceeded, rateLimitWait } from "../_rate-limit";
import { IMAGE_JSON_LIMIT, choice, invalid, optionalString, publicImage, readObject, requiredString } from "../_validation";
import { actor } from "../_session";

export const runtime = "nodejs";

function filters(params: URLSearchParams): ItemsQuery {
  const type = params.get("type")?.trim();
  const location = params.get("location")?.trim();
  const placeParam = params.get("campusPlaceId")?.trim();
  const category = params.get("category")?.trim();
  const status = params.get("status")?.trim();
  const place = placeParam ? campusPlace(placeParam) : undefined;
  if (placeParam && !place) invalid("校园地标不存在。");
  return {
    type: type ? choice(type, POST_TYPES, "发布类型") : undefined,
    location: location ? choice(location, CAMPUS_LOCATIONS, "地点") : undefined,
    campusPlaceId: place?.id,
    category: category ? choice(category, ITEM_CATEGORIES, "类别") : undefined,
    status: status ? choice(status, ITEM_STATUSES, "状态") : undefined,
    q: optionalString(params.get("q") ?? undefined, "搜索内容", 160),
  };
}

function pageParams(params: URLSearchParams): { limit?: number; cursor?: string } {
  const rawLimit = params.get("limit")?.trim();
  const cursor = optionalString(params.get("cursor") ?? undefined, "分页游标", 512);
  if (!rawLimit) {
    if (cursor) invalid("使用分页游标时必须同时提供每页数量 limit。");
    return {};
  }
  if (!/^\d+$/.test(rawLimit)) invalid("每页数量 limit 须为正整数。");
  const limit = Number(rawLimit);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) invalid("每页数量 limit 须在 1 到 100 之间。");
  return { limit, cursor };
}

export function GET(request: Request): Promise<Response> {
  return respond(async () => {
    const params = new URL(request.url).searchParams;
    const query = filters(params);
    const page = pageParams(params);
    const { items } = await readDatabase();
    let result: ItemListResponse;
    try {
      result = listItemsPage(items, { ...query, ...page });
    } catch (error) {
      if (error instanceof RangeError) invalid("分页游标无效。");
      throw error;
    }
    return json<ItemListResponse>(result);
  }, request);
}

export function POST(request: Request): Promise<Response> {
  return respond(async ({ requestId }) => {
    const viewer = await actor(request);
    const wait = rateLimitWait(request, viewer.session, PUBLISH_RATE_LIMIT);
    if (wait) return rateLimitExceeded(wait, requestId);
    const body = await readObject(request, IMAGE_JSON_LIMIT);
    const type = choice(body.type, POST_TYPES, "发布类型");
    const title = requiredString(body.title, "标题", 90);
    const description = requiredString(body.description, "描述", 1000);
    const location = choice(body.location, CAMPUS_LOCATIONS, "地点");
    const place = campusPlace(body.campusPlaceId);
    if (body.campusPlaceId !== undefined && !place) invalid("校园地标不存在。");
    if (place && place.location !== location) invalid("所选地标与地点类别不一致。");
    const locationDetail = optionalString(body.locationDetail, "具体位置", 100);
    const category = choice(body.category, ITEM_CATEGORIES, "类别");
    const color = optionalString(body.color, "颜色", 30) ?? "";
    const validatedImage = publicImage(body.imageUrl);
    const rawTags = body.tags === undefined ? [] : body.tags;
    if (!Array.isArray(rawTags) || rawTags.length > 8) invalid("标签须为最多 8 项的数组。");
    const tags = [...new Set(rawTags.map((tag) => requiredString(tag, "标签", 30)))];
    const date = optionalString(body.occurredAt, "物品发生时间", 40);
    const timestamp = date ? Date.parse(date) : Date.now();
    if (!Number.isFinite(timestamp)) invalid("物品发生时间格式无效。");
    const secretHint = type === "found" ? optionalString(body.secretHint, "隐藏线索", 400) : undefined;
    const contactInfo = type === "found" ? requiredString(body.contactInfo, "联系方式", 25) : undefined;
    if (contactInfo && !/^(?:1\d{10}|[A-Za-z][A-Za-z0-9_-]{5,19})$/.test(contactInfo)) {
      invalid("请输入 11 位手机号或 6–20 位微信号。");
    }
    const privatePlace = type === "found" ? optionalString(body.privatePlace, "私有地点线索", 100) : undefined;
    const privateTime = type === "found" ? optionalString(body.privateTime, "私有时间线索", 80) : undefined;
    if (secretHint) {
      const details = verificationDetails(secretHint);
      if (details.length === 0 || details.length > 3) invalid("请填写至多三项有效隐藏线索。");
    }

    const digest = (value?: string) => (value ? createHash("sha256").update(value).digest("hex") : null);
    const idempotencyPayload = {
      session: viewer.session,
      type,
      title,
      description,
      location,
      campusPlaceId: place?.id ?? null,
      locationDetail: locationDetail ?? null,
      category,
      color,
      tags,
      imageDigest: digest(validatedImage),
      occurredAt: date ?? null,
      contactDigest: digest(contactInfo),
      secretHintDigest: digest(secretHint),
      privatePlaceDigest: digest(privatePlace),
      privateTimeDigest: digest(privateTime),
    };

    const result = await withIdempotency<ItemResponse>(
      request,
      `items:create:${viewer.session}`,
      idempotencyPayload,
      async (idempotency) => {
        let imageUrl = validatedImage;
        let createdFile: string | undefined;
        if (imageUrl?.startsWith("data:")) {
          try {
            imageUrl = await saveImageDataUrl(imageUrl);
            createdFile = imageUrl;
          } catch (error) {
            if (error instanceof ImageStorageError) throw new ApiError(error.status, error.code, error.message);
            throw error;
          }
        }
        let itemPersisted = false;
        try {
          const now = new Date().toISOString();
          const item: Item = {
            id: randomUUID(), type, title, description, location, campusPlaceId: place?.id, locationDetail,
            category, color, tags, imageUrl,
            occurredAt: new Date(timestamp).toISOString(), createdAt: now, updatedAt: now,
            status: "open", isDemo: false, canVerify: false,
          };
          if (contactInfo && [title, description, color, locationDetail, ...tags].some(value =>
            value && normalizeText(value).includes(normalizeText(contactInfo)))) {
            invalid("请把联系方式只填在私密联系方式栏。");
          }
          if ([privatePlace, privateTime].some(value => value && isPublicVerificationAnswer(item, value))) {
            invalid("私有地点或时间线索需补充公开帖子里没有的细节。");
          }
          const embedding = await embed({ description: itemEmbeddingText(item), image: item.imageUrl });
          const ownerId = viewer.session + (type === "found" ? ":finder" : ":loser");
          const record: StoredItem = { item, ownerId, secretHint, contactInfo, privatePlace, privateTime, embedding, hasReportedTime: Boolean(date) };
          item.canVerify = privateVerification(record).length >= 2;
          const needBackfill = !embedding && Boolean(process.env.DASHSCOPE_API_KEY?.trim());
          const contentFingerprint = needBackfill ? itemEmbeddingFingerprint(item) : "";
          let outboxEnqueuedInTx = false;
          await updateDatabase(database => {
            const { items, agentTasks } = database;
            const hits = recordFoundMatches(record, items);
            for (const { target, score } of hits) {
              if (!target.ownerId || target.ownerId === record.ownerId) continue;
              (database.claimNotices ??= []).push({
                id: randomUUID(),
                recipient: target.ownerId,
                itemId: record.item.id,
                title: record.item.title,
                text: record.item.type === "found"
                  ? `有新招领与你的寻物启事「${target.item.title}」高度匹配（${score}%），点击查看并认领。`
                  : `有新寻物启事与你的招领「${target.item.title}」高度匹配（${score}%），点击查看详情。`,
                createdAt: now,
              });
            }
            notifyAgentTasks(agentTasks, record);
            items.push(record);
          }, {
            afterWriteLocked: (engine) => {
              idempotency.commitInTx(engine, 201, { item });
              // True transactional outbox: enqueue embedding backfill inside the SAME BEGIN IMMEDIATE transaction as item creation.
              if (needBackfill) {
                outboxEnqueuedInTx = enqueueEmbeddingBackfillLocked(engine, item.id, contentFingerprint);
              }
            },
          });
          itemPersisted = true;
          if (needBackfill) {
            if (outboxEnqueuedInTx) {
              ensureJobWorkerStarted();
              scheduleJobDrain(2000);
            } else {
              enqueueEmbeddingBackfill(item.id, contentFingerprint);
            }
          }
          recordAudit({
            requestId,
            actorId: viewer.id,
            actorRole: viewer.role,
            action: "item.create",
            resourceType: "item",
            resourceId: item.id,
            outcome: "success",
            metadata: { type, category, location, hasEmbedding: Boolean(embedding), canVerify: item.canVerify },
          });
          return { status: 201, body: { item } };
        } catch (error) {
          if (createdFile && !itemPersisted) {
            await deleteUploadedImage(createdFile).catch(() => undefined);
          }
          throw error;
        }
      },
    );

    return json<ItemResponse>(
      result.body,
      result.status,
      result.replayed ? { "X-Idempotent-Replay": "true" } : undefined,
    );
  }, request);
}
