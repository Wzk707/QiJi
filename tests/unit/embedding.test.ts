import { describe, expect, it } from "vitest";
import { calibratedScore, cosine, hasEmbedding, itemEmbeddingFingerprint, itemEmbeddingText } from "@/lib/ai/embedding";

describe("embedding helpers", () => {
  it("校验 768 维非全零数值向量", () => {
    const valid = Array.from({ length: 768 }, (_, index) => (index === 0 ? 1 : 0));
    expect(hasEmbedding(valid)).toBe(true);
    expect(hasEmbedding(Array(768).fill(0))).toBe(false);
    expect(hasEmbedding(Array(767).fill(1))).toBe(false);
    expect(hasEmbedding([1, Number.NaN])).toBe(false);
    expect(hasEmbedding("not-an-array")).toBe(false);
  });

  it("按校准公式映射同模态与跨模态余弦分数", () => {
    expect(calibratedScore(0.5, "same")).toBe(15);
    expect(calibratedScore(0.7, "same")).toBe(57);
    expect(calibratedScore(0.9, "same")).toBe(98);
    expect(calibratedScore(0.2, "same")).toBe(15);
    expect(calibratedScore(0.05, "cross")).toBe(35);
    expect(calibratedScore(0.2, "cross")).toBe(80);
    expect(calibratedScore(0.26, "cross")).toBe(98);
    expect(calibratedScore(0, "cross")).toBe(20);
  });

  it("计算向量余弦相似度", () => {
    expect(cosine([1, 0], [1, 0])).toBe(1);
    expect(cosine([1, 0], [0, 1])).toBe(0);
    expect(cosine([1, 1], [2, 2])).toBeCloseTo(1);
  });

  it("生成检索文本并计算稳定的内容指纹", () => {
    const item = { title: "白色捷安特山地车", color: "白色", tags: ["捷安特", "山地车"], description: "停在中11楼食堂门口", imageUrl: "https://example.com/bike.jpg" };
    expect(itemEmbeddingText(item)).toBe("白色捷安特山地车 白色 捷安特 山地车 停在中11楼食堂门口");

    const first = itemEmbeddingFingerprint(item);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(itemEmbeddingFingerprint({ ...item })).toBe(first);
    expect(itemEmbeddingFingerprint({ ...item, imageUrl: "https://example.com/other.jpg" })).not.toBe(first);
    expect(itemEmbeddingFingerprint({ ...item, description: "停在西区食堂" })).not.toBe(first);
  });

  it("检索文本超过 1000 字符时截断", () => {
    const item = { title: "标题", color: "黑色", tags: [], description: "描".repeat(1200) };
    expect(itemEmbeddingText(item)).toHaveLength(1000);
  });
});
