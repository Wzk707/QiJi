import { describe, expect, it } from "vitest";
import { itemColor, itemKind } from "@/lib/ai/features";

describe("ai features", () => {
  it("根据品牌与车型别名识别车辆类型，优先匹配最长别名", () => {
    expect(itemKind("白色捷安特山地车")).toMatchObject({ alias: "捷安特", kind: { name: "山地车", category: "山地车" } });
    expect(itemKind("停在楼下的弯把车")).toMatchObject({ alias: "弯把车", kind: { name: "公路车" } });
    expect(itemKind("停在楼下的弯把公路车")).toMatchObject({ alias: "公路车", kind: { name: "公路车" } });
    expect(itemKind("美团单车")).toMatchObject({ alias: "美团单车", kind: { name: "共享单车" } });
    expect(itemKind("大行折叠自行车")).toMatchObject({ kind: { name: "通勤车" } });
    expect(itemKind("教学楼里的黑色背包")).toBeUndefined();
  });

  it("识别常见车身颜色，取最早出现的颜色词", () => {
    expect(itemColor("这辆浅蓝色崔克公路车")).toBe("蓝色");
    expect(itemColor("酒红色通勤自行车")).toBe("红色");
    expect(itemColor("水泥灰捷安特")).toBe("灰色");
    expect(itemColor("没有明显颜色描述")).toBe("");
  });
});
