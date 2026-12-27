import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" });
}

function aiKeys(text) {
  const assignments = /^[ \t]*(?:export[ \t]+)?(?:ZHIPU_API_KEY|DASHSCOPE_API_KEY|AMAP_SECURITY_CODE|CAMPUS_ADMIN_TOKEN|CAMPUS_RESET_TOKEN)[ \t]*=[ \t]*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^#\r\n]*))/gm;
  return [...text.matchAll(assignments)].map((match) => (match[1] ?? match[2] ?? match[3]).trim()).filter(Boolean);
}

function packageSource() {
  const commit = git("rev-parse", "HEAD").trim();
  const files = git("ls-tree", "-r", "-z", "--name-only", commit).split("\0").filter(Boolean);
  const blocked = files.some((file) => {
    const name = basename(file).toLowerCase();
    return (name.startsWith(".env") && name !== ".env.example")
      || /^(?:data|node_modules|\.next)\//i.test(file);
  });
  if (blocked) throw new Error("已提交的文件中有本地环境配置或运行数据。请处理后重新打包。");

  for (const file of files.filter((name) => basename(name).toLowerCase() === ".env.example")) {
    if (aiKeys(git("show", `${commit}:${file}`)).length) {
      throw new Error("请先将已提交的环境变量模板中的密钥和重置凭据留空。");
    }
  }

  const localEnvFiles = readdirSync(".", { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^\.env(?:\.|$)/i.test(entry.name));
  const keys = new Set(localEnvFiles.flatMap((entry) => aiKeys(readFileSync(entry.name, "utf8"))));
  for (const name of ["ZHIPU_API_KEY", "DASHSCOPE_API_KEY", "AMAP_SECURITY_CODE", "CAMPUS_ADMIN_TOKEN", "CAMPUS_RESET_TOKEN"]) {
    const value = process.env[name]?.trim();
    if (value) keys.add(value);
  }
  if (keys.size) {
    const scan = spawnSync("git", ["grep", "-q", "-F", "-f", "-", commit], {
      input: [...keys].join("\n") + "\n",
      stdio: ["pipe", "ignore", "ignore"],
    });
    if (scan.status === 0) throw new Error("当前提交含有本地配置中的密钥或重置凭据，已停止打包。");
    if (scan.status !== 1) throw new Error("密钥检查失败，已停止打包。");
  }

  if (git("status", "--porcelain").trim()) console.warn("工作区有未提交改动，本次导出当前 Git 提交。");
  const archive = execFileSync("git", ["archive", "--format=zip", "--prefix=qiji-ptu-bike/", commit], {
    maxBuffer: 128 * 1024 * 1024,
  });
  const destination = resolve("..", `软实251-陈梁-骑迹——PTU校园自行车管理平台-${commit.slice(0, 7)}.zip`);
  if (existsSync(destination)) {
    if (!readFileSync(destination).equals(archive)) {
      throw new Error("上一级目录已有不同内容的同名 ZIP，请先移开旧文件。");
    }
  } else {
    writeFileSync(destination, archive, { flag: "wx" });
  }
  console.log(`源码包已就绪：${destination}`);
}

try {
  packageSource();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
