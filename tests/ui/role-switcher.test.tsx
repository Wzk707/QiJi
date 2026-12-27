// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RoleSwitcher } from "@/components/demo-shell";
import type { DemoRole } from "@/types/api";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode } & Record<string, unknown>) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

afterEach(cleanup);

function RoleSwitcherHarness() {
  const [role, setRole] = useState<DemoRole>("loser");
  return <RoleSwitcher role={role} onSwitch={setRole} />;
}

describe("RoleSwitcher 顶部视角切换菜单", () => {
  it("点击展开菜单并显示当前选中项", async () => {
    const user = userEvent.setup();
    const onSwitch = vi.fn();
    render(<RoleSwitcher role="loser" onSwitch={onSwitch} />);

    const trigger = screen.getByRole("button", { name: /学生视角/ });
    expect(trigger).toHaveAttribute("aria-haspopup", "listbox");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    await user.click(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    expect(options[0]).toHaveTextContent("学生视角");
    expect(options[0]).toHaveTextContent("登记 · 上报 · 找车");
    expect(options[1]).toHaveAttribute("aria-selected", "false");
    expect(options[1]).toHaveTextContent("管理员视角");
    expect(options[1]).toHaveTextContent("治理 · 巡查 · 月报");
    expect(options[0]).toHaveFocus();
  });

  it("选择管理员视角后触发回调并在受控状态下更新按钮文案", async () => {
    const user = userEvent.setup();
    render(<RoleSwitcherHarness />);

    await user.click(screen.getByRole("button", { name: /学生视角/ }));
    await user.click(screen.getByRole("option", { name: /管理员视角/ }));

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    const trigger = screen.getByRole("button", { name: /管理员视角/ });
    expect(trigger).toHaveTextContent("管理员视角");
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    expect(screen.getByRole("option", { name: /管理员视角/ })).toHaveAttribute("aria-selected", "true");
  });

  it("支持方向键切换选项、Enter 确认以及 Esc 关闭并归还焦点", async () => {
    const user = userEvent.setup();
    render(<RoleSwitcherHarness />);

    const trigger = screen.getByRole("button", { name: /学生视角/ });
    trigger.focus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /学生视角/ })).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("option", { name: /管理员视角/ })).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /管理员视角/ })).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /管理员视角/ })).toHaveFocus();
  });

  it("点击菜单外部时关闭下拉菜单", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <RoleSwitcher role="loser" onSwitch={() => undefined} />
        <button type="button">外部按钮</button>
      </div>,
    );

    await user.click(screen.getByRole("button", { name: /学生视角/ }));
    expect(screen.getByRole("listbox")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "外部按钮" }));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
