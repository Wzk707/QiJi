import { describe, expect, it } from "vitest";
import { containsPrivateClue, privateClues, publicItem } from "@/lib/db/public-item";
import type { StoredItem } from "@/types/api";

function foundRecord(overrides: Partial<StoredItem> & { description?: string; title?: string } = {}): StoredItem {
  const base: StoredItem = {
    item: {
      id: "demo-bike-1",
      type: "found",
      title: overrides.title ?? "白色捷安特山地车",
      description: overrides.description ?? "停在中11楼食堂门口，后轮有黑色 U 型锁。",
      category: "山地车",
      location: "食堂",
      campusPlaceId: "weizhuang-dining",
      locationDetail: "食堂南侧车棚第二排",
      occurredAt: "2026-12-25T08:00:00.000Z",
      color: "白色",
      tags: ["捷安特", "山地车"],
      imageUrl: "https://example.com/bike.jpg",
      status: "open",
      isDemo: true,
      canVerify: true,
      createdAt: "2026-12-25T08:00:00.000Z",
      updatedAt: "2026-12-25T08:00:00.000Z",
    },
    secretHint: "车架号后四位 7429；车座底部有荧光绿贴纸",
    privatePlace: "食堂南侧车棚第二排",
    privateTime: "昨天 13:15",
    contactInfo: "wx_qiji_keeper01",
  };
  return base;
}

describe("publicItem 字段白名单", () => {
  it("公开无主车辆时剥离私密线索、联系方式和隐藏字段", () => {
    const result = publicItem(foundRecord());

    expect(result).toMatchObject({
      id: "demo-bike-1",
      title: "白色捷安特山地车",
      description: "停在中11楼食堂门口，后轮有黑色 U 型锁。",
      category: "山地车",
      color: "",
      tags: [],
      locationDetail: undefined,
      canVerify: false,
    });
    expect(result).not.toHaveProperty("secretHint");
    expect(result).not.toHaveProperty("privatePlace");
    expect(result).not.toHaveProperty("privateTime");
    expect(result).not.toHaveProperty("contactInfo");
  });

  it("标题或描述泄露私密线索时替换为类别占位", () => {
    const result = publicItem(foundRecord({
      title: "车架号后四位 7429 的白色车",
      description: "停在食堂南侧车棚第二排，钥匙在车筐里。",
    }));

    expect(result.title).toBe("山地车");
    expect(result.description).toBe("山地车");
  });

  it("寻车帖保留展示字段，不包含私密字段", () => {
    const record = foundRecord({ title: "寻找白色捷安特", description: "昨晚停在图书馆东侧。" });
    record.item = { ...record.item, type: "lost", locationDetail: "图书馆东侧" };

    const result = publicItem(record);

    expect(result).toMatchObject({
      type: "lost",
      title: "寻找白色捷安特",
      description: "昨晚停在图书馆东侧。",
      color: "白色",
      tags: ["捷安特", "山地车"],
      locationDetail: "图书馆东侧",
    });
    expect(result).not.toHaveProperty("contactInfo");
  });

  it("检测文本是否包含私密线索", () => {
    const record = foundRecord();
    const clues = privateClues(record);

    expect(clues).toContain("车架号后四位 7429");
    expect(clues).toContain("食堂南侧车棚第二排");
    expect(containsPrivateClue("这里写着车架号后四位 7429", clues)).toBe(true);
    expect(containsPrivateClue("普通的白色山地车", clues)).toBe(false);
  });
});
