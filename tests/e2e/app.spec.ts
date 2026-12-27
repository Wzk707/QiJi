import { expect, test, type Page } from "@playwright/test";

async function switchRole(page: Page, next: "学生视角" | "管理员视角") {
  const trigger = page.locator("#demo-role");
  await expect(trigger).toBeVisible();
  await trigger.click();
  await expect(page.locator("#role-switcher-menu")).toBeVisible();
  await page.getByRole("option", { name: new RegExp(next) }).click();
  await expect(trigger).toContainText(next);
  await expect(page.locator("#role-switcher-menu")).toHaveCount(0);
}

test.describe("骑迹核心 UI", () => {
  test("学生首页展示顶部视角切换与核心服务入口", async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveTitle(/骑迹/);
    await expect(page.locator("header.app-header")).toBeVisible();
    await expect(page.locator("#demo-role")).toContainText("学生视角");
    await expect(page.getByRole("heading", { level: 1, name: "骑行服务" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /车辆登记/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "扫码挪车" })).toBeVisible();
    await expect(page.getByRole("link", { name: /违停上报/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /僵尸车上报/ })).toBeVisible();
    await expect(page.locator("main #demo-role")).toHaveCount(0);
  });

  test("顶栏自定义下拉框可切换学生与管理员视角", async ({ page }) => {
    await page.goto("/");

    const trigger = page.locator("#demo-role");
    await trigger.click();
    const options = page.getByRole("option");
    await expect(options).toHaveCount(2);
    await expect(options.nth(0)).toHaveAttribute("aria-selected", "true");
    await expect(options.nth(1)).toContainText("管理员视角");

    await page.getByRole("option", { name: /管理员视角/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "治理工作台" })).toBeVisible();
    await expect(trigger).toContainText("管理员视角");
    await expect(page.locator(".role-toast")).toContainText("管理员");
    await expect(page.getByRole("navigation", { name: "主要导航" }).getByRole("link", { name: "治理" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "主要导航" }).getByRole("link", { name: "管理", exact:true })).toBeVisible();

    await switchRole(page, "学生视角");
    await expect(page.getByRole("heading", { level: 1, name: "骑行服务" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /车辆登记/ })).toBeVisible();
  });

  test("学生可进入上报、迁移公告与小智页面", async ({ page }) => {
    await page.goto("/bikes");
    await expect(page.getByRole("heading", { level: 1, name: "校园上报" })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: /违停上报/ })).toBeVisible();
    await expect(page.getByRole("tab", { name: /僵尸车上报/ })).toBeVisible();
    await expect(page.getByRole("tab", { name: "停放指引" })).toBeVisible();
    await page.getByRole("button", { name: "+ 违停随手拍" }).click();
    await expect(page.getByRole("button", { name: "收起" })).toBeVisible();
    await expect(page.getByRole("button", { name: /提交/ })).toBeVisible();

    await page.goto("/moves");
    await expect(page.getByRole("heading", { level: 1, name: "车辆迁移公告" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "暂无迁移公告" })).toBeVisible();
    await expect(page.getByRole("link", { name: "查看挪车提醒 ›" })).toBeVisible();

    await page.goto("/agent");
    await expect(page.getByRole("heading", { level: 1, name: "小智" })).toBeVisible();
    await expect(page.getByLabel("咨询小智")).toBeVisible();
  });

  test("工作台筛选、治理巡查、车辆详情返回与管理月报", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 720 });
    await page.goto("/");
    await switchRole(page, "管理员视角");
    const nav=page.getByRole("navigation",{name:"底部导航"});
    const active=nav.locator('[aria-current="page"]');
    await page.getByRole("link",{name:/超时未结/}).click();
    await expect(active).toHaveText("治理");
    await expect(page.getByRole("link",{name:"超时",exact:true})).toHaveAttribute("aria-current","page");
    await page.getByRole("link",{name:"巡查任务"}).click();
    await expect(page).toHaveURL(/view=patrol/);
    await expect(active).toHaveText("治理");
    await nav.getByText("档案").click();
    // Both patrol and fleet have a searchbox. Wait for the fleet view to mount.
    await expect(page.getByRole("heading",{name:"全校车辆档案"})).toBeVisible();
    const search=page.getByPlaceholder("搜索车型、车主、学号或登记编号");
    await search.fill("捷安特");
    await page.getByRole("button",{name:/捷安特/}).first().click();
    await expect(page.getByText("最近动态")).toBeVisible();
    await page.goBack();
    await expect(search).toHaveValue("捷安特");
    await page.getByRole("button",{name:/捷安特/}).first().click();
    await page.getByRole("button",{name:/返回车辆档案/}).click();
    await expect(search).toHaveValue("捷安特");
    await nav.getByText("管理",{exact:true}).click();
    await page.getByRole("link",{name:"治理月报"}).click();
    await expect(page.getByRole("button",{name:"导出 PDF"})).toBeVisible();
    await expect(active).toHaveText("管理");
  });

  test("切换身份后车主操作仅保留在学生档案", async ({page})=>{
    await page.goto("/archive");
    const ownerActions=page.getByRole("button",{name:/我已挪走|确认已挪车|登记车辆|二维码贴纸/});
    await expect(page.getByRole("button",{name:"我已挪走"}).first()).toBeVisible();
    await switchRole(page,"管理员视角");
    await expect(page).toHaveURL(/manage[?]view=fleet/);
    await expect(page.getByRole("heading",{name:"全校车辆档案"})).toBeVisible();
    await expect(ownerActions).toHaveCount(0);
    await page.goto("/archive");
    await expect(page).toHaveURL(/manage[?]view=fleet/);
    await expect(ownerActions).toHaveCount(0);
    await switchRole(page,"学生视角");
    await expect(page).toHaveURL(/archive$/);
    await expect(page.getByRole("button",{name:"我已挪走"}).first()).toBeVisible();
  });

  test("小智照片找车在对话内选图、取消和重新查找", async ({page})=>{
    let searches=0;
    page.on("request",r=>{if(r.url().endsWith("/api/relocations/search")) searches++;});
    await page.goto("/agent");
    const services=page.getByRole("group",{name:"常用服务"});
    await expect(services.getByRole("button")).toHaveCount(4);
    await services.getByRole("button",{name:"查找车辆",exact:true}).click();
    const choose=page.getByRole("button",{name:"选择照片",exact:true});
    const open=async()=>{
      const event=page.waitForEvent("filechooser");
      await choose.click();
      return event;
    };
    await (await open()).setFiles([]);
    await expect(page).toHaveURL(/agent$/);
    await expect(choose).toBeVisible();
    expect(searches).toBe(0);
    const buffer=await page.locator("h1").screenshot();
    const response=page.waitForResponse(r=>r.url().endsWith("/api/relocations/search"));
    await (await open()).setFiles({name:"bike.png",mimeType:"image/png",buffer});
    expect((await response).status()).toBe(200);
    await expect(page.getByRole("log").getByRole("button",{name:"重新选择照片"})).toBeVisible();
    await expect(page).toHaveURL(/agent$/);
    expect(searches).toBe(1);
  });

  test("小智重复查车只保留一处挪车操作，登记直达表单",async({page})=>{
    await page.goto("/agent");
    const move=page.getByRole("button",{name:"我已挪走",exact:true});
    await expect(move).toHaveCount(1);
    await page.getByLabel("咨询小智").fill("我的车不见了");
    await page.getByRole("button",{name:"发送",exact:true}).click();
    await expect(page.getByRole("button",{name:"选择照片"})).toBeVisible();
    await expect(move).toHaveCount(1);
    await page.getByRole("button",{name:"我的车辆",exact:true}).click();
    await page.getByRole("link",{name:/登记车辆/}).click();
    await expect(page.locator("form").getByText(/车架号/)).toBeVisible();
  });

  test("小智按管理员任务提供后续操作", async ({page})=>{
    await page.addInitScript(()=>sessionStorage.setItem("campus:demo-role","admin"));
    await page.goto("/agent");
    const services=page.getByRole("group",{name:"常用服务"});
    await expect(services.getByRole("button")).toHaveCount(4);
    await services.getByText("工单跟进").click();
    await page.getByRole("button",{name:/逾期工单/}).click();
    await expect(page.getByText(/满 24 小时未结案/)).toBeVisible();
    await services.getByText("迁移管理").click();
    await expect(page.getByRole("link",{name:/发布公告/})).toBeVisible();
    await services.getByText("治理报告").click();
    await page.getByRole("button",{name:/本周报告/}).click();
    await expect(page.getByText(/本周报告 · 新增/)).toBeVisible();
  });

  test("管理员视角可进入工作台车辆档案与治理月报", async ({ page }) => {
    await page.goto("/");
    await switchRole(page, "管理员视角");

    await page.goto("/manage?view=fleet");
    await expect(page.getByRole("heading", { level: 1, name: "全校车辆档案" })).toBeVisible();
    await expect(page.getByRole("searchbox", { name: "搜索" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /登记车辆/ })).toBeVisible();

    await page.goto("/manage?view=report");
    await expect(page.getByRole("heading", { level: 1, name: "治理月报" })).toBeVisible();

    await page.goto("/bikes");
    await expect(page.getByRole("heading", { level: 1, name: "停放治理" })).toBeVisible();
    await expect(page.getByRole("link", { name: "僵尸车", exact:true })).toBeVisible();

    await page.goto("/moves");
    await expect(page.getByRole("heading", { level: 1, name: "车辆迁移公告" })).toBeVisible();
    await expect(page.getByRole("link", { name: "发布公告" })).toBeVisible();
  });

  test("管理员可上报僵尸车已清理并持久化为已清理", async ({ page }) => {
    await page.goto("/");
    await switchRole(page, "管理员视角");
    await page.goto("/bikes?tab=zombies");

    const reportCleared = page.getByRole("button", { name: "上报已清理" });
    await expect(reportCleared).toBeVisible();
    await reportCleared.click();

    const dialog = page.getByRole("dialog", { name: "上报已清理" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("已清理归档");
    await dialog.getByRole("button", { name: "上报已清理" }).click();

    await expect(page.getByRole("status")).toContainText("已上报清理");
    await expect(reportCleared).toHaveCount(0);

    const zombieItems = page.locator('section[aria-label="僵尸车专项清理"] ul > li');
    await expect(zombieItems).toHaveCount(3);
    await expect(zombieItems.last()).toContainText("已清理归档");
    await expect(zombieItems.last()).toContainText("酒红色折叠单车");

    const stage = await page.evaluate(async () => {
      const response = await fetch("/api/zombies?scope=admin", { headers: { "x-demo-role": "admin" } });
      const data = await response.json() as { zombies: Array<{ id: string; stage: string }> };
      return data.zombies.find((zombie) => zombie.id === "demo-zombie-03")?.stage;
    });
    expect(stage).toBe("cleared");
  });

  test("移动端顶部切换器与底部导航正常工作", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    await expect(page.locator("#demo-role")).toBeVisible();
    const mobileNav = page.locator("nav.app-nav--mobile");
    await expect(mobileNav).toBeVisible();
    await expect(page.locator("nav.app-nav--desktop")).toBeHidden();

    await mobileNav.getByRole("link", { name: "上报" }).click();
    await expect(page).toHaveURL(/\/bikes$/);
    await expect(page.getByRole("heading", { level: 1, name: "校园上报" })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: /违停上报/ })).toBeVisible();
  });

  test("窄屏页面无横向溢出且悬浮岛完整可见", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });

    for (const path of ["/", "/bikes", "/moves", "/agent", "/archive", "/me"]) {
      await page.goto(path);
      const island = page.locator("nav.app-nav--mobile");
      await expect(island, `${path} 应显示底部悬浮岛`).toBeVisible();
      await expect(page.locator("#demo-role"), `${path} 应显示顶部视角切换`).toBeVisible();

      const layout = await page.evaluate(() => {
        const nav = document.querySelector("nav.app-nav--mobile")?.getBoundingClientRect();
        return {
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
          navLeft: nav?.left ?? -1,
          navRight: nav?.right ?? -1,
        };
      });
      expect(layout.scrollWidth, `${path} 不应出现横向滚动`).toBeLessThanOrEqual(layout.clientWidth);
      expect(layout.navLeft, `${path} 悬浮岛左侧不应超出视口`).toBeGreaterThanOrEqual(0);
      expect(layout.navRight, `${path} 悬浮岛右侧不应超出视口`).toBeLessThanOrEqual(layout.clientWidth);
    }
  });
});
