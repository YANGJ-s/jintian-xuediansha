#!/usr/bin/env node
/**
 * 《今天学点啥》一键脱敏发布包打包脚本（供知乎 AiWorks / 云容器上传使用）
 * 功能：
 * 1. 严格白名单拷贝干净源码、Dockerfile、.dockerignore、.env.example、LICENSE、馆藏种子与预热实搜基线；
 * 2. 强制拦截任何 .env、.cache、*.key、*.pem、node_modules、dist 残留及疑似真实密钥硬编码泄露；
 * 3. 自动核验 3 大馆藏正刊 + 预热实搜基线共 210 篇真实知乎样本 100% 为合法 zhihu.com 链接；
 * 4. 输出干净目录 release/今天学点啥_发布包 与 UTF-8 压缩包 release/今天学点啥_发布包.zip。
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const sourceRoot = path.resolve(__dirname, "..");
const releaseRoot = path.join(sourceRoot, "release");
const stageDir = path.join(releaseRoot, "今天学点啥_发布包");
const zipFilePath = path.join(releaseRoot, "今天学点啥_发布包.zip");

const FORBIDDEN_NAMES = new Set([
  ".env",
  ".cache",
  ".git",
  "node_modules",
  "dist",
  "build",
  "release",
  "coverage",
  ".DS_Store",
  "Thumbs.db"
]);

const FORBIDDEN_EXTENSIONS = [".pem", ".key", ".secret", ".log", ".tsbuildinfo"];

const SECRET_LEAK_PATTERNS = [
  {
    name: "ZHIHU_ACCESS_SECRET 非空硬编码赋值",
    re: /(?:^|[\r\n])\s*ZHIHU_ACCESS_SECRET[ \t]*=[ \t]*["']?(?!this\.|process\.env\.|env\.|your_|placeholder|<)[A-Za-z0-9._-]{16,}["']?(?=[ \t]*(?:#|\/\/|[\r\n]|$))/
  },
  {
    name: "ZHIHU_OAUTH_APP_KEY 非空硬编码赋值",
    re: /(?:^|[\r\n])\s*ZHIHU_OAUTH_APP_KEY[ \t]*=[ \t]*["']?(?!this\.|process\.env\.|env\.|your_|placeholder|<)[A-Za-z0-9._-]{12,}["']?(?=[ \t]*(?:#|\/\/|[\r\n]|$))/
  },
  {
    name: "KANSHAN_LLM_API_KEY 非空硬编码赋值",
    re: /(?:^|[\r\n])\s*KANSHAN_LLM_API_KEY[ \t]*=[ \t]*["']?(?!this\.|process\.env\.|env\.|your_|placeholder|<)[A-Za-z0-9._-]{16,}["']?(?=[ \t]*(?:#|\/\/|[\r\n]|$))/
  },
  { name: "私钥头部标记", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ }
];

const TEXT_SCAN_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".json",
  ".md",
  ".yml",
  ".yaml",
  ".example",
  ".css",
  ".html"
]);

function isForbiddenPath(relPath, baseName) {
  if (FORBIDDEN_NAMES.has(baseName)) return true;
  if (baseName.startsWith(".env.") && baseName !== ".env.example") return true;
  const lower = baseName.toLowerCase();
  if (FORBIDDEN_EXTENSIONS.some((ext) => lower.endsWith(ext))) return true;
  if (relPath.split(path.sep).some((seg) => FORBIDDEN_NAMES.has(seg))) return true;
  return false;
}

function copyFilteredRecursive(srcPath, destPath, relBase = "") {
  const stat = fs.statSync(srcPath);
  const baseName = path.basename(srcPath);
  const relPath = relBase ? path.join(relBase, baseName) : baseName;

  if (isForbiddenPath(relPath, baseName)) {
    return 0;
  }

  if (stat.isDirectory()) {
    fs.mkdirSync(destPath, { recursive: true });
    let count = 0;
    for (const entry of fs.readdirSync(srcPath)) {
      count += copyFilteredRecursive(
        path.join(srcPath, entry),
        path.join(destPath, entry),
        relPath
      );
    }
    return count;
  }

  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.copyFileSync(srcPath, destPath);
  return 1;
}

function scanStageForLeaks(dir, rootDir) {
  const findings = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(rootDir, full);
    if (isForbiddenPath(rel, entry.name)) {
      findings.push(`禁止文件残留: ${rel}`);
      continue;
    }
    if (entry.isDirectory()) {
      findings.push(...scanStageForLeaks(full, rootDir));
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (!TEXT_SCAN_EXTENSIONS.has(ext) && entry.name !== "Dockerfile") {
      continue;
    }
    const content = fs.readFileSync(full, "utf8");
    for (const rule of SECRET_LEAK_PATTERNS) {
      if (rule.re.test(content)) {
        findings.push(`疑似敏感信息 (${rule.name}): ${rel}`);
      }
    }
  }
  return findings;
}

function verifySeedAndPreheatedIntegrity(rootDir) {
  const seedDir = path.join(rootDir, "后端服务", "源码", "种子数据");
  const requiredSeeds = ["自媒体_种子.json", "剪辑_种子.json", "吉他_种子.json"];
  let totalCitations = 0;

  for (const f of requiredSeeds) {
    const fp = path.join(seedDir, f);
    if (!fs.existsSync(fp)) {
      throw new Error(`缺失馆藏种子文件: ${f}`);
    }
    const ws = JSON.parse(fs.readFileSync(fp, "utf8"));
    const items = Object.values(ws.citations || {});
    for (const c of items) {
      if (!/^https:\/\/([a-z0-9-]+\.)?zhihu\.com\//i.test(String(c.url || ""))) {
        throw new Error(`种子文件 ${f} 存在非 zhihu.com 链接: ${c.id}`);
      }
    }
    totalCitations += items.length;
  }

  const preheatedPath = path.join(seedDir, "预热实搜基线.json");
  if (!fs.existsSync(preheatedPath)) {
    throw new Error("缺失随仓预热实搜基线文件: 预热实搜基线.json");
  }
  const preheated = JSON.parse(fs.readFileSync(preheatedPath, "utf8"));
  const topics = Object.values(preheated.topics || {});
  if (topics.length < 2) {
    throw new Error(`预热实搜基线课题数不足（当前 ${topics.length}，期望 >= 2）`);
  }
  for (const t of topics) {
    const items = Object.values(t?.workspace?.citations || {});
    for (const c of items) {
      if (!/^https:\/\/([a-z0-9-]+\.)?zhihu\.com\//i.test(String(c.url || ""))) {
        throw new Error(`预热实搜基线 ${t.canonicalKey} 存在非 zhihu.com 链接: ${c.id}`);
      }
    }
    totalCitations += items.length;
  }

  return totalCitations;
}

function tryCreateZipArchive(srcDir, targetZip) {
  if (fs.existsSync(targetZip)) {
    fs.unlinkSync(targetZip);
  }

  // 优先尝试 tar -a -c -f（Windows 10/11 与现代 Unix 均原生支持 UTF-8 文件名 zip）
  try {
    execFileSync("tar", ["-a", "-c", "-f", targetZip, "-C", path.dirname(srcDir), path.basename(srcDir)], {
      stdio: "pipe"
    });
    if (fs.existsSync(targetZip) && fs.statSync(targetZip).size > 0) {
      return "tar";
    }
  } catch {
    // 尝试其他平台压缩器
  }

  if (process.platform === "win32") {
    execFileSync(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        `Compress-Archive -Path '${srcDir.replace(/'/g, "''")}' -DestinationPath '${targetZip.replace(/'/g, "''")}' -Force`
      ],
      { stdio: "pipe" }
    );
    return "powershell";
  }

  execFileSync("zip", ["-rq", targetZip, path.basename(srcDir)], {
    cwd: path.dirname(srcDir),
    stdio: "pipe"
  });
  return "zip";
}

function main() {
  console.log("[打包发布包] 开始构建脱敏发布包...");
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(stageDir, { recursive: true });

  const rootItemsToInclude = [
    "package.json",
    "package-lock.json",
    ".env.example",
    ".gitignore",
    "Dockerfile",
    ".dockerignore",
    "LICENSE",
    "README.md",
    "后端服务",
    "前端界面",
    "脚本"
  ];

  let copiedFiles = 0;
  for (const item of rootItemsToInclude) {
    const src = path.join(sourceRoot, item);
    if (!fs.existsSync(src)) {
      console.warn(`[打包发布包] 跳过不存在项: ${item}`);
      continue;
    }
    copiedFiles += copyFilteredRecursive(src, path.join(stageDir, item));
  }

  const leakFindings = scanStageForLeaks(stageDir, stageDir);
  if (leakFindings.length > 0) {
    fs.rmSync(stageDir, { recursive: true, force: true });
    console.error("[打包发布包] 脱敏核验失败，已中止打包：");
    for (const f of leakFindings) {
      console.error(`  - ${f}`);
    }
    process.exit(1);
  }

  const totalCitations = verifySeedAndPreheatedIntegrity(stageDir);
  const archiver = tryCreateZipArchive(stageDir, zipFilePath);
  const zipSizeKb = Math.round(fs.statSync(zipFilePath).size / 1024);

  console.log(
    JSON.stringify(
      {
        ok: true,
        stageDir,
        zipFilePath,
        archiver,
        copiedFiles,
        verifiedZhihuCitations: totalCitations,
        zipSizeKb
      },
      null,
      2
    )
  );
}

main();
