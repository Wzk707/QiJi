import { describe, expect, it } from "vitest";
import { choice, imageDataUrl, optionalString, publicImage, readObject, requiredString } from "@/app/api/_validation";

const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const pngBase64 = pngBytes.toString("base64");

describe("API 请求校验", () => {
  it("校验可选与必填文本并去除首尾空白", () => {
    expect(optionalString(undefined, "品牌", 20)).toBeUndefined();
    expect(optionalString("  捷安特  ", "品牌", 20)).toBe("捷安特");
    expect(optionalString("   ", "品牌", 20)).toBeUndefined();
    expect(requiredString(" 白色 ", "颜色", 10)).toBe("白色");
    expect(() => requiredString("   ", "颜色", 10)).toThrowError(/请填写颜色/);
    expect(() => optionalString("x".repeat(11), "品牌", 10)).toThrowError(/不能超过 10 字符/);
    expect(() => optionalString(123, "品牌", 10)).toThrowError(/必须是文本/);
  });

  it("限制枚举取值", () => {
    expect(choice("堵通道", ["堵通道", "未入线"] as const, "违规情况")).toBe("堵通道");
    expect(() => choice("其他", ["堵通道", "未入线"] as const, "违规情况")).toThrowError(/不在可选范围内/);
  });

  it("解析 JSON 请求体并拒绝超限、数组与非法内容", async () => {
    const ok = new Request("http://localhost/api/test", { method: "POST", body: JSON.stringify({ brand: "捷安特" }) });
    await expect(readObject(ok)).resolves.toEqual({ brand: "捷安特" });

    const tooLarge = new Request("http://localhost/api/test", { method: "POST", body: JSON.stringify({ payload: "x".repeat(20) }) });
    await expect(readObject(tooLarge, 10)).rejects.toMatchObject({ status: 413, code: "payload_too_large" });

    const array = new Request("http://localhost/api/test", { method: "POST", body: "[]" });
    await expect(readObject(array)).rejects.toMatchObject({ status: 400 });

    const malformed = new Request("http://localhost/api/test", { method: "POST", body: "{" });
    await expect(readObject(malformed)).rejects.toMatchObject({ status: 400 });
  });

  it("校验图片 Data URL 编码与格式", () => {
    const dataUrl = `data:image/png;base64,${pngBase64}`;
    expect(imageDataUrl(dataUrl)).toBe(dataUrl);
    expect(imageDataUrl(pngBase64)).toBe(dataUrl);
    expect(() => imageDataUrl("data:image/png;base64,not@@base64")).toThrowError(/Base64/);
    expect(() => imageDataUrl("data:image/jpeg;base64," + pngBase64)).toThrowError(/图片格式/);
    expect(() => imageDataUrl("data:text/plain;base64," + pngBase64)).toThrowError(/Base64/);
  });

  it("接受 HTTPS、站内路径与 Data URL 图片，拒绝危险或相对地址", () => {
    expect(publicImage("https://example.com/a.jpg")).toBe("https://example.com/a.jpg");
    expect(publicImage("/images/demo/found-bottle.webp")).toBe("/images/demo/found-bottle.webp");
    expect(publicImage(`data:image/png;base64,${pngBase64}`)).toBe(`data:image/png;base64,${pngBase64}`);
    expect(() => publicImage("javascript:alert(1)")).toThrowError(/图片地址/);
    expect(() => publicImage("http://example.com/a.jpg")).toThrowError(/图片地址/);
    expect(() => publicImage("//evil.example.com/a.jpg")).toThrowError(/图片地址/);
    expect(() => publicImage("images/a.jpg")).toThrowError(/图片地址/);
  });
});
