import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import { buildSanitizedReadiness, loadEnvConfig } from "./环境配置.js";
import {
  askGroundedWorkspaceQuestion,
  cleanZhihuContentText,
  type FiveDimAskProfile
} from "./接口接入/看山大模型客户端.js";
import {
  DemoJudgeAuthError,
  OAuthFlowError,
  ZhihuOAuthManager
} from "./接口接入/知乎OAuth认证.js";
import {
  getZhidaCircuitStatus,
  ZhihuOpenPlatformClient,
  ZhihuPlatformError
} from "./接口接入/知乎开放平台客户端.js";
import { sharedRateLimiter } from "./接口接入/限流令牌桶.js";
import {
  buildSafeZhihuSearchUrl,
  computeSampleCountedChart
} from "./管线/确定性防幻觉校验器.js";
import {
  checkCacheDirWritable,
  findIndexedWorkspaceForAsk,
  getPreheatedTopicsCount,
  orchestrateWorkspaceResolve,
  RateLimitRejectedError
} from "./管线/实时检索编排器.js";
import { listCuratedSeeds } from "./管线/馆藏种子加载器.js";
import type { QuotaApiId } from "./数据类型/专刊契约.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * 解析后端服务工程根目录（兼容开发态 后端服务/源码/服务入口.ts 与编译态 后端服务/dist/服务入口.js）
 */
function resolveBackendRootDir(): string {
  const oneUp = path.resolve(__dirname, "..");
  if (fs.existsSync(path.join(oneUp, "package.json"))) {
    return oneUp;
  }
  const twoUp = path.resolve(__dirname, "../..");
  if (fs.existsSync(path.join(twoUp, "package.json"))) {
    return twoUp;
  }
  return oneUp;
}

/**
 * 探测前端构建产物目录 前端界面/dist（校验 index.html 存在后返回绝对路径）
 */
function resolveFrontendDistDir(backendRoot: string): string | null {
  const candidates = [
    path.resolve(backendRoot, "../前端界面/dist"),
    path.resolve(__dirname, "../../前端界面/dist"),
    path.resolve(__dirname, "../../../前端界面/dist"),
    path.resolve(process.cwd(), "前端界面/dist"),
    path.resolve(process.cwd(), "../前端界面/dist")
  ];
  const visited = new Set<string>();
  for (const candidate of candidates) {
    if (visited.has(candidate)) continue;
    visited.add(candidate);
    if (fs.existsSync(path.join(candidate, "index.html"))) {
      return candidate;
    }
  }
  return null;
}

interface UserProgressRecord {
  checkedNodeIds: Record<string, string[]>;
  preferences?: Record<string, string | number>;
  updatedAt: string;
}

const VALID_METRICS_EVENTS = new Set([
  "chart_drill",
  "source_click",
  "batch_rotate",
  "icebreaker_copy",
  "checkin_stamp",
  "ai_ask",
  "clipping_export"
] as const);

type MetricsEventType =
  | "chart_drill"
  | "source_click"
  | "batch_rotate"
  | "icebreaker_copy"
  | "checkin_stamp"
  | "ai_ask"
  | "clipping_export";

const VALID_QUOTA_API_IDS = new Set<QuotaApiId>([
  "global_search",
  "zhihu_search",
  "hot_list",
  "question_discovery",
  "zhida_openai",
  "tools",
  "knowledge",
  "user_data",
  "creator"
]);

const FORBIDDEN_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const ALLOWED_PREFERENCE_KEYS = new Set([
  "level",
  "goal",
  "weeklyHours",
  "sessionSlice",
  "dailyMinutes",
  "budget"
]);

interface MetricsPersistedState {
  startedAt: string;
  updatedAt: string;
  totalEvents: number;
  byEvent: Record<MetricsEventType, number>;
  byTopic: Record<string, number>;
}

const MAX_PROGRESS_SESSIONS = 500;
const MAX_METRICS_TOPICS = 100;
const DISK_DEBOUNCE_MS = 2500;
const GZIP_MIN_BYTES = 1024;
const HOT_TOPICS_CACHE_TTL_MS = 2 * 60 * 60 * 1000;

const envConfig = loadEnvConfig();
const backendRootDir = resolveBackendRootDir();
const frontendDistDir = resolveFrontendDistDir(backendRootDir);
const dataCacheDir = envConfig.dataCacheDir || path.join(backendRootDir, ".cache");
const progressCacheFile = path.join(dataCacheDir, "用户打卡进度.json");
const metricsCacheFile = path.join(dataCacheDir, "交互回流指标.json");

/** 带随机后缀的原子落盘辅助函数（遇到只读文件系统静默降级，绝不抛崩溃异常） */
function atomicWriteJsonFile(targetFile: string, data: unknown, logTag: string): boolean {
  const tempFile = `${targetFile}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  try {
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    const serialized = JSON.stringify(data, null, 2);
    fs.writeFileSync(tempFile, serialized, "utf-8");
    try {
      fs.renameSync(tempFile, targetFile);
    } catch {
      fs.writeFileSync(targetFile, serialized, "utf-8");
      try {
        fs.unlinkSync(tempFile);
      } catch {
        // 忽略清理异常
      }
    }
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
    } catch {
      // 忽略清理异常
    }
    console.warn(
      `[${logTag}] 磁盘写入失败，已降级为内存态:`,
      err instanceof Error ? err.message : err
    );
    return false;
  }
}

function loadUserProgressStore(): Map<string, UserProgressRecord> {
  const store = new Map<string, UserProgressRecord>();
  try {
    if (!fs.existsSync(progressCacheFile)) {
      return store;
    }
    const raw = fs.readFileSync(progressCacheFile, "utf-8").trim();
    if (!raw) return store;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return store;
    }

    const entries: Array<[string, UserProgressRecord]> = [];
    for (const [ownerKey, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!ownerKey || !val || typeof val !== "object" || Array.isArray(val)) {
        continue;
      }
      const item = val as Record<string, unknown>;
      const normalizedChecked: Record<string, string[]> = {};
      if (
        item.checkedNodeIds &&
        typeof item.checkedNodeIds === "object" &&
        !Array.isArray(item.checkedNodeIds)
      ) {
        for (const [topicKey, nodeList] of Object.entries(
          item.checkedNodeIds as Record<string, unknown>
        )) {
          if (FORBIDDEN_OBJECT_KEYS.has(topicKey)) continue;
          if (Array.isArray(nodeList)) {
            normalizedChecked[topicKey] = Array.from(
              new Set(nodeList.filter((x): x is string => typeof x === "string"))
            ).slice(0, 64);
          }
        }
      }
      const preferences = sanitizePreferencesInput(item.preferences);
      const updatedAt =
        typeof item.updatedAt === "string" && item.updatedAt
          ? item.updatedAt
          : new Date(0).toISOString();

      entries.push([
        ownerKey,
        {
          checkedNodeIds: normalizedChecked,
          ...(preferences ? { preferences } : {}),
          updatedAt
        }
      ]);
    }

    entries.sort((a, b) => a[1].updatedAt.localeCompare(b[1].updatedAt));
    const sliced =
      entries.length > MAX_PROGRESS_SESSIONS
        ? entries.slice(entries.length - MAX_PROGRESS_SESSIONS)
        : entries;
    for (const [k, v] of sliced) {
      store.set(k, v);
    }
  } catch (err) {
    console.warn(
      "[今天学点啥·后端网关] 读取用户打卡进度缓存失败，已回退为空对象:",
      err instanceof Error ? err.message : err
    );
  }
  return store;
}

function createEmptyMetricsState(): MetricsPersistedState {
  const nowIso = new Date().toISOString();
  return {
    startedAt: nowIso,
    updatedAt: nowIso,
    totalEvents: 0,
    byEvent: {
      chart_drill: 0,
      source_click: 0,
      batch_rotate: 0,
      icebreaker_copy: 0,
      checkin_stamp: 0,
      ai_ask: 0,
      clipping_export: 0
    },
    byTopic: {}
  };
}

function loadMetricsStore(): MetricsPersistedState {
  const base = createEmptyMetricsState();
  try {
    if (!fs.existsSync(metricsCacheFile)) {
      return base;
    }
    const raw = fs.readFileSync(metricsCacheFile, "utf-8").trim();
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<MetricsPersistedState>;
    if (!parsed || typeof parsed !== "object") return base;
    if (typeof parsed.startedAt === "string") base.startedAt = parsed.startedAt;
    if (typeof parsed.updatedAt === "string") base.updatedAt = parsed.updatedAt;
    if (parsed.byEvent && typeof parsed.byEvent === "object") {
      for (const evt of VALID_METRICS_EVENTS) {
        const val = Number((parsed.byEvent as Record<string, unknown>)[evt]);
        if (Number.isFinite(val) && val >= 0) {
          base.byEvent[evt] = Math.floor(val);
        }
      }
    }
    base.totalEvents = Object.values(base.byEvent).reduce((acc, n) => acc + n, 0);
    if (parsed.byTopic && typeof parsed.byTopic === "object" && !Array.isArray(parsed.byTopic)) {
      for (const [tk, cnt] of Object.entries(parsed.byTopic)) {
        if (FORBIDDEN_OBJECT_KEYS.has(tk) || tk.length > 64) continue;
        const n = Number(cnt);
        if (Number.isFinite(n) && n > 0) {
          base.byTopic[tk] = Math.floor(n);
        }
        if (Object.keys(base.byTopic).length >= MAX_METRICS_TOPICS) break;
      }
    }
  } catch {
    // 损坏时静默回退为空计数
  }
  return base;
}

function sanitizeSafeTopicId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return null;
  if (FORBIDDEN_OBJECT_KEYS.has(trimmed)) return null;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  return trimmed;
}

function sanitizePreferencesInput(raw: unknown): Record<string, string | number> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }
  const clean: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!ALLOWED_PREFERENCE_KEYS.has(k) || FORBIDDEN_OBJECT_KEYS.has(k)) {
      continue;
    }
    if (typeof v === "string") {
      const s = v.trim().slice(0, 64);
      if (s) clean[k] = s;
    } else if (typeof v === "number" && Number.isFinite(v) && k === "weeklyHours") {
      clean[k] = Math.max(1, Math.min(168, Math.round(v)));
    }
  }
  if (Object.keys(clean).length === 0) {
    return undefined;
  }
  if (Buffer.byteLength(JSON.stringify(clean), "utf8") > 2048) {
    return undefined;
  }
  return clean;
}

const zhihuClient = new ZhihuOpenPlatformClient(envConfig);
const oauthManager = new ZhihuOAuthManager(envConfig);
const rateLimiter = sharedRateLimiter;

/** 用户打卡进度与轻量交互回流计数（内存读写 + 防抖原子落盘） */
const userProgressStore = loadUserProgressStore();
const metricsStore = loadMetricsStore();

let progressFlushTimer: ReturnType<typeof setTimeout> | null = null;
let progressDirty = false;
let metricsFlushTimer: ReturnType<typeof setTimeout> | null = null;
let metricsDirty = false;

function flushUserProgressStoreNow(): void {
  if (progressFlushTimer) {
    clearTimeout(progressFlushTimer);
    progressFlushTimer = null;
  }
  if (!progressDirty) return;
  progressDirty = false;

  if (userProgressStore.size > MAX_PROGRESS_SESSIONS) {
    const sorted = Array.from(userProgressStore.entries()).sort((a, b) =>
      a[1].updatedAt.localeCompare(b[1].updatedAt)
    );
    const overflow = sorted.length - MAX_PROGRESS_SESSIONS;
    for (let i = 0; i < overflow; i += 1) {
      userProgressStore.delete(sorted[i][0]);
    }
  }
  atomicWriteJsonFile(
    progressCacheFile,
    Object.fromEntries(userProgressStore),
    "今天学点啥·打卡持久化"
  );
}

function scheduleUserProgressFlush(): void {
  progressDirty = true;
  if (progressFlushTimer) return;
  progressFlushTimer = setTimeout(() => {
    flushUserProgressStoreNow();
  }, DISK_DEBOUNCE_MS);
  progressFlushTimer.unref?.();
}

function flushMetricsStoreNow(): void {
  if (metricsFlushTimer) {
    clearTimeout(metricsFlushTimer);
    metricsFlushTimer = null;
  }
  if (!metricsDirty) return;
  metricsDirty = false;
  atomicWriteJsonFile(metricsCacheFile, metricsStore, "今天学点啥·埋点持久化");
}

function scheduleMetricsFlush(): void {
  metricsDirty = true;
  if (metricsFlushTimer) return;
  metricsFlushTimer = setTimeout(() => {
    flushMetricsStoreNow();
  }, DISK_DEBOUNCE_MS);
  metricsFlushTimer.unref?.();
}

function buildMetricsSummary() {
  return {
    totalEvents: metricsStore.totalEvents,
    byEvent: { ...metricsStore.byEvent },
    trackedTopicsCount: Object.keys(metricsStore.byTopic).length,
    updatedAt: metricsStore.updatedAt
  };
}

/* ============================================================================
 * 零新增依赖原生 node:zlib Gzip 传输压缩中间件（仅对 > 1KB 文本/JSON/JS/SVG 响应压缩）
 * ============================================================================ */

const COMPRESSIBLE_CONTENT_TYPE_RE =
  /^(?:text\/|application\/json\b|application\/javascript\b|text\/javascript\b|image\/svg\+xml\b)/i;

function createNativeGzipMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const acceptEncoding = String(req.headers["accept-encoding"] || "");
    if (req.method === "HEAD" || !/\bgzip\b/i.test(acceptEncoding)) {
      next();
      return;
    }

    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    let decided = false;
    let useGzip = false;
    let gzipStream: zlib.Gzip | null = null;
    const bufferedChunks: Buffer[] = [];
    let bufferedBytes = 0;

    const isEligible = (): boolean => {
      if (res.headersSent) return false;
      if (res.getHeader("Content-Encoding")) return false;
      if (res.statusCode < 200 || res.statusCode === 204 || res.statusCode === 304) return false;
      const contentType = String(res.getHeader("Content-Type") || "");
      return COMPRESSIBLE_CONTENT_TYPE_RE.test(contentType);
    };

    const startGzip = (): boolean => {
      decided = true;
      useGzip = true;
      res.removeHeader("Content-Length");
      res.setHeader("Content-Encoding", "gzip");
      res.vary("Accept-Encoding");

      gzipStream = zlib.createGzip({ level: 6 });
      gzipStream.on("data", (compressed: Buffer) => {
        origWrite(compressed);
      });
      gzipStream.on("drain", () => {
        res.emit("drain");
      });
      gzipStream.on("end", () => {
        origEnd();
      });
      gzipStream.on("error", () => {
        if (!res.writableEnded) {
          origEnd();
        }
      });
      res.on("close", () => {
        if (gzipStream && !gzipStream.destroyed) {
          gzipStream.destroy();
        }
      });

      let canContinue = true;
      for (const chunk of bufferedChunks) {
        canContinue = gzipStream.write(chunk) && canContinue;
      }
      bufferedChunks.length = 0;
      return canContinue;
    };

    const flushPlain = (): boolean => {
      decided = true;
      useGzip = false;
      let canContinue = true;
      for (const chunk of bufferedChunks) {
        canContinue = origWrite(chunk) && canContinue;
      }
      bufferedChunks.length = 0;
      return canContinue;
    };

    const toBuffer = (chunk: unknown, encoding?: BufferEncoding): Buffer | null => {
      if (chunk === undefined || chunk === null) return null;
      if (Buffer.isBuffer(chunk)) return chunk;
      if (chunk instanceof Uint8Array) return Buffer.from(chunk);
      return Buffer.from(String(chunk), encoding || "utf8");
    };

    res.write = ((chunk: unknown, encodingOrCb?: BufferEncoding | (() => void), cb?: () => void) => {
      const encoding = typeof encodingOrCb === "string" ? encodingOrCb : undefined;
      const callback = typeof encodingOrCb === "function" ? encodingOrCb : cb;

      if (decided) {
        if (useGzip && gzipStream) {
          const buf = toBuffer(chunk, encoding);
          if (buf) return gzipStream.write(buf, callback);
          if (callback) callback();
          return true;
        }
        return origWrite(chunk as never, encodingOrCb as never, cb as never);
      }

      const buf = toBuffer(chunk, encoding);
      if (buf && buf.length > 0) {
        bufferedChunks.push(buf);
        bufferedBytes += buf.length;
      }

      let ok = true;
      if (bufferedBytes > GZIP_MIN_BYTES) {
        if (isEligible()) {
          ok = startGzip();
        } else {
          ok = flushPlain();
        }
      }
      if (callback) callback();
      return ok;
    }) as Response["write"];

    res.end = ((chunk?: unknown, encodingOrCb?: BufferEncoding | (() => void), cb?: () => void) => {
      const encoding = typeof encodingOrCb === "string" ? encodingOrCb : undefined;
      const callback = typeof encodingOrCb === "function" ? encodingOrCb : cb;
      const finalBuf = toBuffer(chunk, encoding);

      if (decided) {
        if (useGzip && gzipStream) {
          if (finalBuf && finalBuf.length > 0) {
            gzipStream.end(finalBuf, callback);
          } else {
            gzipStream.end(callback);
          }
          return res;
        }
        return origEnd(chunk as never, encodingOrCb as never, cb as never);
      }

      if (finalBuf && finalBuf.length > 0) {
        bufferedChunks.push(finalBuf);
        bufferedBytes += finalBuf.length;
      }

      if (bufferedBytes > GZIP_MIN_BYTES && isEligible()) {
        startGzip();
        gzipStream!.end(callback);
        return res;
      }

      flushPlain();
      return origEnd(callback as never);
    }) as Response["end"];

    next();
  };
}

/* ============================================================================
 * GET /api/discover/hot-topics：2 小时内存缓存 + 精选可学探索方向降级池
 * ============================================================================ */

interface HotTopicDiscoverItem {
  title: string;
  summary: string;
  url: string;
  searchQuery: string;
  tag: string;
}

interface HotTopicsCacheEntry {
  source: "zhihu_hot_list" | "curated_fallback";
  updatedAt: string;
  expiresAt: number;
  items: HotTopicDiscoverItem[];
}

const CURATED_FALLBACK_HOT_TOPICS: HotTopicDiscoverItem[] = [
  {
    title: "零基础学 Python：普通上班族怎么用它提效而不是背语法？",
    summary: "对照 35 篇知乎实测帖，跳过死背语法书，从办公自动化与数据清洗起步。",
    url: buildSafeZhihuSearchUrl("零基础学Python 避坑 办公自动化"),
    searchQuery: "学Python",
    tag: "职场效率"
  },
  {
    title: "成年人零基础学竹笛：为什么老笛友都劝先买 F/G 调？",
    summary: "汇总 40 篇知乎过来人经验，搞清百元级苦竹笛选购、贴膜与练口风顺序。",
    url: buildSafeZhihuSearchUrl("零基础学竹笛 选调 入门"),
    searchQuery: "竹笛",
    tag: "生活才艺"
  },
  {
    title: "下班用剪映 / DaVinci 做短视频剪辑，接单副业现在还有空间吗？",
    summary: "看看一线剪辑师的真实账单，免费工具起步避开两万元培训班套路。",
    url: buildSafeZhihuSearchUrl("视频剪辑 接单 真实收入 避坑"),
    searchQuery: "学视频剪辑",
    tag: "技能副业"
  },
  {
    title: "手冲咖啡家庭入门：新手第一套器具到底该花多少钱？",
    summary: "避开高价颜值智商税，先摸清磨豆机与滤杯的核心投入产出比。",
    url: buildSafeZhihuSearchUrl("手冲咖啡 零基础 器具 预算"),
    searchQuery: "手冲咖啡",
    tag: "兴趣探索"
  },
  {
    title: "零基础学羽毛球/网球：如何避免乱发力伤手腕和瞎买拍子？",
    summary: "从握拍发力姿势与高性价比入门拍入手，先练稳高远球与步法。",
    url: buildSafeZhihuSearchUrl("零基础学羽毛球 新手 避坑"),
    searchQuery: "学羽毛球",
    tag: "运动健康"
  },
  {
    title: "家庭烘焙零基础入门：烤箱怎么选才不吃灰？",
    summary: "从巴斯克、戚风等低失败率甜点跑通正反馈，拒绝盲目囤模具。",
    url: buildSafeZhihuSearchUrl("家庭烘焙 零基础 入门 避坑"),
    searchQuery: "家庭烘焙",
    tag: "生活技能"
  }
];

let hotTopicsCache: HotTopicsCacheEntry | null = null;
let hotTopicsInFlight: Promise<HotTopicsCacheEntry> | null = null;

function inferHotTopicTag(text: string): string {
  if (/AI|大模型|编程|代码|算法|芯片|新能源|科技|软件|开源/i.test(text)) return "科技趋势";
  if (/职场|面试|转行|副业|创业|薪资|考公|考研|留学|技能/.test(text)) return "职场技能";
  if (/吉他|乐器|咖啡|健身|跑步|摄影|画画|美食|旅行|书|电影/.test(text)) return "生活兴趣";
  return "今日热议";
}

function deriveSearchQueryFromHotTitle(cleanTitle: string): string {
  const stripped = cleanTitle
    .replace(/^(如何看待|怎么看待|为什么|怎样评价|如何评价|有没有|请问)/, "")
    .replace(/[？?！!。，“”""''《》【】()（）]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const short = stripped.slice(0, 18).trim();
  return short || cleanTitle.slice(0, 18).trim() || "职场技能";
}

async function resolveDiscoverHotTopics(): Promise<HotTopicsCacheEntry> {
  const now = Date.now();
  if (hotTopicsCache && now < hotTopicsCache.expiresAt) {
    return hotTopicsCache;
  }
  if (hotTopicsInFlight) {
    return hotTopicsInFlight;
  }

  hotTopicsInFlight = (async (): Promise<HotTopicsCacheEntry> => {
    try {
      if (zhihuClient.isConfigured()) {
        const limitCheck = rateLimiter.tryConsume("hot_list", "global_discover");
        if (limitCheck.allowed) {
          const hotData = await zhihuClient.getHotList(15);
          const mapped: HotTopicDiscoverItem[] = [];
          for (const item of hotData?.Items || []) {
            const title = cleanZhihuContentText(item?.Title || "");
            if (!title) continue;
            const summary =
              cleanZhihuContentText(item?.Summary || "").slice(0, 120) ||
              "来自今日知乎热榜真实讨论，点击可直达知乎原热议或一键发起深度调研";
            const rawUrl = (item?.Url || "").trim();
            const safeUrl = /^https:\/\/([a-z0-9-]+\.)?zhihu\.com\//i.test(rawUrl)
              ? rawUrl
              : buildSafeZhihuSearchUrl(title);
            mapped.push({
              title,
              summary,
              url: safeUrl,
              searchQuery: deriveSearchQueryFromHotTitle(title),
              tag: inferHotTopicTag(`${title} ${summary}`)
            });
          }
          if (mapped.length > 0) {
            const fresh: HotTopicsCacheEntry = {
              source: "zhihu_hot_list",
              updatedAt: new Date().toISOString(),
              expiresAt: Date.now() + HOT_TOPICS_CACHE_TTL_MS,
              items: mapped
            };
            hotTopicsCache = fresh;
            return fresh;
          }
        }
      }
    } catch (err) {
      console.warn(
        "[今天学点啥·热榜探索] 拉取知乎热榜失败，已静默降级为精选探索方向:",
        err instanceof Error ? err.message.slice(0, 120) : "unknown"
      );
    }

    const fallbackEntry: HotTopicsCacheEntry = {
      source: "curated_fallback",
      updatedAt: new Date().toISOString(),
      // 降级池短缓存 15 分钟，避免上游短暂抖动锁死 2 小时
      expiresAt: Date.now() + 15 * 60 * 1000,
      items: CURATED_FALLBACK_HOT_TOPICS
    };
    hotTopicsCache = fallbackEntry;
    return fallbackEntry;
  })();

  try {
    return await hotTopicsInFlight;
  } finally {
    hotTopicsInFlight = null;
  }
}

/* ============================================================================
 * Express 应用装配（安全响应头 / Gzip 压缩 / CORS 防伪造 / trust proxy）
 * ============================================================================ */

const allowedOrigins = new Set<string>(
  [
    envConfig.frontendOrigin,
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    `http://localhost:${envConfig.port}`,
    `http://127.0.0.1:${envConfig.port}`
  ]
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean)
);

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

app.use(createNativeGzipMiddleware());

app.use(
  cors((req: Request, callback) => {
    const requestOrigin = req.header("Origin");
    if (!requestOrigin) {
      callback(null, { origin: true, credentials: true });
      return;
    }
    const normalizedOrigin = requestOrigin.trim().replace(/\/+$/, "");
    let isSameHost = false;
    try {
      const originHost = new URL(normalizedOrigin).host;
      // 严禁盲信客户端可伪造的 x-forwarded-host，仅核验真实 Host 请求头
      const reqHost = (req.headers.host || "").trim();
      if (originHost && reqHost && originHost.toLowerCase() === reqHost.toLowerCase()) {
        isSameHost = true;
      }
    } catch {
      isSameHost = false;
    }

    callback(null, {
      origin: allowedOrigins.has(normalizedOrigin) || isSameHost,
      credentials: true
    });
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser(envConfig.sessionSecret));

/** 直接使用经 trust proxy 规范化后的 req.ip，不再手动信任可伪造的 x-forwarded-for */
function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function isFrontendStaticAvailable(): boolean {
  return Boolean(frontendDistDir && fs.existsSync(path.join(frontendDistDir, "index.html")));
}

/**
 * 解析知乎 OAuth 授权回调后的前端跳转地址：
 * 1. 若显式配置了非默认公网 FRONTEND_ORIGIN，则优先使用配置值；
 * 2. 若已挂载单端口前端静态产物且当前为生产环境或同域后端端口访问，则安全回跳至根相对路径 /?oauth=...；
 * 3. 其余本地前后端分离开发场景回跳至 envConfig.frontendOrigin。
 */
function resolveOAuthFrontendRedirect(req: Request, queryString: string): string {
  const configuredOrigin = (envConfig.frontendOrigin || "").trim().replace(/\/+$/, "");
  const isDefaultLocalDevOrigin =
    !configuredOrigin ||
    configuredOrigin === "http://localhost:5173" ||
    configuredOrigin === "http://127.0.0.1:5173";

  if (!isDefaultLocalDevOrigin) {
    return `${configuredOrigin}/?${queryString}`;
  }

  if (isFrontendStaticAvailable()) {
    const reqHost = (req.headers.host || "").trim();
    const isViteDevHost = reqHost.endsWith(":5173");
    if (process.env.NODE_ENV === "production" || !isViteDevHost) {
      return `/?${queryString}`;
    }
  }

  return `${configuredOrigin || "http://localhost:5173"}/?${queryString}`;
}

/**
 * 1. 深度健康自检与脱敏就绪面板接口：GET /api/health
 */
app.get("/api/health", (_req: Request, res: Response) => {
  const readiness = buildSanitizedReadiness(envConfig);
  let seedsHealthy = 0;
  try {
    seedsHealthy = listCuratedSeeds().length;
  } catch {
    seedsHealthy = 0;
  }
  const preheatedTopicsCount = getPreheatedTopicsCount();
  const cacheWritable = checkCacheDirWritable(envConfig.dataCacheDir);
  const llmCircuitOpen = getZhidaCircuitStatus().open;

  res.json({
    ok: true,
    service: "jintian-xuediansha-backend",
    timestamp: new Date().toISOString(),
    frontendStaticBuilt: isFrontendStaticAvailable(),
    seedsHealthy,
    preheatedTopicsCount,
    cacheWritable,
    llmCircuitOpen,
    metricsSummary: buildMetricsSummary(),
    readiness
  });
});

/**
 * 2. 知乎开放 API 自然日额度查询：GET /api/quota（带限流 + apiIds 白名单校验）
 */
app.get("/api/quota", async (req: Request, res: Response) => {
  const check = rateLimiter.tryConsume("quota_query", getClientIp(req));
  if (!check.allowed) {
    res.status(429).json({
      ok: false,
      code: "RATE_LIMITED",
      message: check.reason,
      retryAfterSeconds: check.retryAfterSeconds
    });
    return;
  }

  try {
    const rawIds = typeof req.query.apiIds === "string" ? req.query.apiIds : "";
    const requestedIds = rawIds
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const invalidIds = requestedIds.filter((id) => !VALID_QUOTA_API_IDS.has(id as QuotaApiId));
    if (invalidIds.length > 0) {
      res.status(400).json({
        ok: false,
        code: "INVALID_API_IDS",
        message: `包含不支持的 apiIds 参数: ${invalidIds.slice(0, 5).join(", ")}`
      });
      return;
    }

    const apiIds = requestedIds as QuotaApiId[];

    if (zhihuClient.isConfigured()) {
      const items = await zhihuClient.getQuota(apiIds.length ? apiIds : undefined);
      res.json({ ok: true, source: "http_api", items });
      return;
    }

    if (zhihuClient.hasCliBinary()) {
      const cliArgs = ["quota"];
      for (const id of apiIds) {
        cliArgs.push("--api-id", id);
      }
      const cliResp = await zhihuClient.runZhihuCliJson(cliArgs);
      res.json({ ok: true, source: "zhihu_cli", raw: cliResp });
      return;
    }

    res.status(503).json({
      ok: false,
      code: "AUTH_REQUIRED",
      message: "尚未配置 ZHIHU_ACCESS_SECRET，请在 https://developer.zhihu.com/profile 申请后填入 .env"
    });
  } catch (err) {
    const status = err instanceof ZhihuPlatformError ? err.httpStatus : 500;
    res.status(status).json({
      ok: false,
      code: err instanceof ZhihuPlatformError ? err.code : "QUOTA_ERROR",
      message: err instanceof Error ? err.message : "查询额度失败"
    });
  }
});

/**
 * 3. 知乎黑客松专属 OAuth 路由组 + 评委隔离体验账号路由
 */
app.get("/api/auth/zhihu/login", (req: Request, res: Response) => {
  if (!oauthManager.isOAuthConfigured()) {
    res.status(503).json({
      ok: false,
      code: "OAUTH_NOT_CONFIGURED",
      message:
        "尚未配置知乎 OAuth 凭证（ZHIHU_OAUTH_APP_ID / ZHIHU_OAUTH_APP_KEY），请先使用评委体验账号或前往赛事页面领取"
    });
    return;
  }
  oauthManager.attachOAuthLoginCsrfCookie(res, req);
  const authorizeUrl = oauthManager.buildAuthorizeUrl();
  res.redirect(authorizeUrl);
});

app.get("/api/auth/zhihu/callback", async (req: Request, res: Response) => {
  try {
    const csrfOk = oauthManager.verifyAndConsumeOAuthCsrfCookie(req, res);
    if (!csrfOk) {
      throw new OAuthFlowError("OAUTH_CSRF_INVALID", "Login CSRF 一次性 Cookie 缺失、过期或签名无效");
    }

    const authCode = oauthManager.extractCallbackCode(req.query as Record<string, unknown>);
    if (!authCode) {
      res.redirect(resolveOAuthFrontendRedirect(req, "oauth=error&reason=OAUTH_CODE_MISSING"));
      return;
    }

    const tokenData = await oauthManager.exchangeAccessToken(authCode);
    const userProfile = await oauthManager.fetchAuthorizedUserProfile(tokenData.access_token);
    const session = oauthManager.createOAuthSession(
      userProfile,
      tokenData.access_token,
      tokenData.expires_in
    );
    oauthManager.attachSessionCookie(res, session, req);
    res.redirect(resolveOAuthFrontendRedirect(req, "oauth=success"));
  } catch (err) {
    const publicCode =
      err instanceof OAuthFlowError ? err.publicCode : "OAUTH_CALLBACK_FAILED";
    console.warn(
      `[今天学点啥·OAuth回调] 授权处理失败 (${publicCode}):`,
      err instanceof Error ? err.message.slice(0, 140) : "unknown"
    );
    res.redirect(
      resolveOAuthFrontendRedirect(req, `oauth=error&reason=${encodeURIComponent(publicCode)}`)
    );
  }
});

app.post("/api/auth/zhihu/demo-login", (req: Request, res: Response) => {
  const check = rateLimiter.tryConsume("auth_attempt", getClientIp(req));
  if (!check.allowed) {
    res.status(429).json({ ok: false, message: check.reason, retryAfter: check.retryAfterSeconds });
    return;
  }

  try {
    const username =
      typeof req.body?.username === "string" && req.body.username.trim()
        ? req.body.username.trim()
        : envConfig.demoJudgeUsername;
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const session = oauthManager.createDemoJudgeSession(username, password);
    oauthManager.attachSessionCookie(res, session, req);
    res.json({
      ok: true,
      ...oauthManager.toPublicUserPayload(session)
    });
  } catch (err) {
    if (err instanceof DemoJudgeAuthError) {
      res.status(err.httpStatus).json({
        ok: false,
        code: err.code,
        message: err.message
      });
      return;
    }
    res.status(401).json({
      ok: false,
      code: "DEMO_LOGIN_FAILED",
      message: err instanceof Error ? err.message : "测试账号登录失败"
    });
  }
});

app.get("/api/auth/zhihu/me", (req: Request, res: Response) => {
  const session = oauthManager.getSessionFromRequest(req);
  res.json({
    ok: true,
    ...oauthManager.toPublicUserPayload(session)
  });
});

app.post("/api/auth/zhihu/logout", (req: Request, res: Response) => {
  oauthManager.destroySession(req, res);
  res.json({ ok: true, authenticated: false });
});

/**
 * 4. 馆藏正刊种子目录路由：GET /api/workspace/seeds
 */
app.get("/api/workspace/seeds", (_req: Request, res: Response) => {
  try {
    const seeds = listCuratedSeeds();
    const totalVerifiedCitations = seeds.reduce((sum, s) => sum + s.sampleSize, 0);
    res.json({
      ok: true,
      totalSeeds: seeds.length,
      totalVerifiedCitations,
      seeds
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      message: err instanceof Error ? err.message : "加载馆藏种子目录失败"
    });
  }
});

/**
 * 5. 专刊检索路由：POST /api/workspace/resolve
 * - 命中馆藏种子、内存 LRU、磁盘缓存或随仓预热基线（0 外部配额消耗）时，不扣减 workspace_resolve 限流桶；
 * - 仅真正穿透触发上游实时检索时扣桶，并经 Singleflight 合并并发同词搜索。
 */
app.post("/api/workspace/resolve", async (req: Request, res: Response) => {
  const rawTopicId = typeof req.body?.topicId === "string" ? req.body.topicId.trim() : "";
  const isColdDemoAlias = rawTopicId === "cold" || rawTopicId === "live-fallback";
  const rawQuery =
    typeof req.body?.query === "string" && req.body.query.trim()
      ? req.body.query.trim()
      : isColdDemoAlias
        ? "水下考古摄影"
        : "";

  if (!rawTopicId && !rawQuery) {
    res.status(400).json({ ok: false, message: "请输入你想了解的课题或手艺名称" });
    return;
  }
  if (rawTopicId.length > 64) {
    res.status(400).json({ ok: false, message: "topicId 长度不能超过 64 字符" });
    return;
  }
  if (rawQuery.length > 80) {
    res.status(400).json({ ok: false, message: "搜索课题长度不能超过 80 字符，请精简关键词" });
    return;
  }

  try {
    const preferLiveSearch =
      typeof req.body?.preferLiveSearch === "boolean" ? req.body.preferLiveSearch : true;
    const clientIp = getClientIp(req);

    const result = await orchestrateWorkspaceResolve(
      {
        topicId: rawTopicId,
        query: rawQuery,
        preferLiveSearch,
        dataCacheDir: envConfig.dataCacheDir,
        clientIp,
        beforeLiveSearch: () => rateLimiter.tryConsume("workspace_resolve", clientIp)
      },
      zhihuClient
    );

    res.json({
      ok: true,
      matchedBy: result.matchedBy,
      seedSummary: result.seedSummary,
      workspace: result.workspace,
      computedCharts: {
        useCases: computeSampleCountedChart(
          result.workspace.understand.useCasesChart,
          result.workspace.citations
        ),
        painPoints: computeSampleCountedChart(
          result.workspace.understand.feedbackPanel.painPointsChart,
          result.workspace.citations
        )
      }
    });
  } catch (err) {
    if (err instanceof RateLimitRejectedError) {
      res.status(429).json({
        ok: false,
        message: err.message,
        retryAfterSeconds: err.retryAfterSeconds
      });
      return;
    }
    res.status(500).json({
      ok: false,
      message: err instanceof Error ? err.message : "课题检索处理异常"
    });
  }
});

/**
 * 6. AI 原帖追问路由：POST /api/workspace/ask
 * 结合用户五维条件 + 本专刊真实 [Ck] 样本池生成大白话决策建议（直答 16s 熔断保护 + 本地多维原帖精准对照无缝降级）
 */
app.post("/api/workspace/ask", async (req: Request, res: Response) => {
  const clientIp = getClientIp(req);
  const limitCheck = rateLimiter.tryConsume("workspace_ask", clientIp);
  if (!limitCheck.allowed) {
    res.status(429).json({
      ok: false,
      code: "RATE_LIMITED",
      message: limitCheck.reason || "追问过于频繁，请稍候再试",
      retryAfterSeconds: limitCheck.retryAfterSeconds
    });
    return;
  }

  const rawQuestion = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  if (rawQuestion.length < 2 || rawQuestion.length > 240) {
    res.status(400).json({
      ok: false,
      code: "INVALID_QUESTION",
      message: "请输入 2–240 字以内的具体追问内容"
    });
    return;
  }

  const rawTopicId = typeof req.body?.topicId === "string" ? req.body.topicId.trim().slice(0, 64) : "";
  const rawTopicTitle =
    typeof req.body?.topicTitle === "string" ? req.body.topicTitle.trim().slice(0, 80) : "";
  const rawQuery = typeof req.body?.query === "string" ? req.body.query.trim().slice(0, 80) : "";

  const rawFiveDim =
    req.body?.fiveDim && typeof req.body.fiveDim === "object" && !Array.isArray(req.body.fiveDim)
      ? (req.body.fiveDim as Record<string, unknown>)
      : undefined;

  const fiveDim: FiveDimAskProfile | undefined = rawFiveDim
    ? {
        level: typeof rawFiveDim.level === "string" ? rawFiveDim.level.trim().slice(0, 40) : undefined,
        weeklyHours:
          typeof rawFiveDim.weeklyHours === "string" || typeof rawFiveDim.weeklyHours === "number"
            ? String(rawFiveDim.weeklyHours).trim().slice(0, 40)
            : undefined,
        dailyMinutes:
          typeof rawFiveDim.dailyMinutes === "string" || typeof rawFiveDim.dailyMinutes === "number"
            ? String(rawFiveDim.dailyMinutes).trim().slice(0, 40)
            : undefined,
        budget:
          typeof rawFiveDim.budget === "string" ? rawFiveDim.budget.trim().slice(0, 40) : undefined,
        goal: typeof rawFiveDim.goal === "string" ? rawFiveDim.goal.trim().slice(0, 40) : undefined
      }
    : undefined;

  try {
    const matchedWorkspace = findIndexedWorkspaceForAsk({
      topicId: rawTopicId,
      topicTitle: rawTopicTitle,
      query: rawQuery,
      dataCacheDir: envConfig.dataCacheDir
    });

    const topicLabel =
      rawTopicTitle ||
      matchedWorkspace?.routing.primaryNode.label ||
      matchedWorkspace?.meta.query ||
      rawQuery ||
      rawTopicId ||
      "当前课题";

    const askResult = await askGroundedWorkspaceQuestion({
      topicLabel,
      question: rawQuestion,
      fiveDim,
      citations: matchedWorkspace?.citations ?? {},
      cfgOverride: envConfig,
      clientIp,
      rateLimiter
    });

    res.json({
      ok: true,
      ...askResult
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      code: "ASK_ERROR",
      message: err instanceof Error ? err.message : "原帖追问处理异常"
    });
  }
});

/**
 * 7. 今日知乎热榜探索灵感：GET /api/discover/hot-topics（2 小时缓存 + 永不 500 静默降级）
 */
app.get("/api/discover/hot-topics", async (_req: Request, res: Response) => {
  try {
    const entry = await resolveDiscoverHotTopics();
    res.json({
      ok: true,
      source: entry.source,
      updatedAt: entry.updatedAt,
      items: entry.items
    });
  } catch {
    res.json({
      ok: true,
      source: "curated_fallback",
      updatedAt: new Date().toISOString(),
      items: CURATED_FALLBACK_HOT_TOPICS
    });
  }
});

/**
 * 8. 轻量回流埋点计数：POST /api/metrics/event
 */
app.post("/api/metrics/event", (req: Request, res: Response) => {
  const limitCheck = rateLimiter.tryConsume("metrics_event", getClientIp(req));
  if (!limitCheck.allowed) {
    res.status(429).json({ ok: false, message: "事件上报过于频繁" });
    return;
  }

  const rawEvent = typeof req.body?.event === "string" ? req.body.event.trim() : "";
  if (!VALID_METRICS_EVENTS.has(rawEvent as MetricsEventType)) {
    res.status(400).json({
      ok: false,
      code: "INVALID_METRICS_EVENT",
      message: "不支持的埋点事件类型"
    });
    return;
  }

  const evt = rawEvent as MetricsEventType;
  metricsStore.byEvent[evt] = (metricsStore.byEvent[evt] || 0) + 1;
  metricsStore.totalEvents += 1;
  metricsStore.updatedAt = new Date().toISOString();

  const safeTopic = sanitizeSafeTopicId(req.body?.topicId);
  if (
    safeTopic &&
    (Object.prototype.hasOwnProperty.call(metricsStore.byTopic, safeTopic) ||
      Object.keys(metricsStore.byTopic).length < MAX_METRICS_TOPICS)
  ) {
    metricsStore.byTopic[safeTopic] = (metricsStore.byTopic[safeTopic] || 0) + 1;
  }

  scheduleMetricsFlush();
  res.json({
    ok: true,
    recorded: evt,
    totalEvents: metricsStore.totalEvents
  });
});

/**
 * 9. 轻量重排占位路由（绝不消耗知乎直答额度）：POST /api/workspace/rebalance
 */
app.post("/api/workspace/rebalance", (req: Request, res: Response) => {
  res.json({
    ok: true,
    zhidaQuotaConsumed: 0,
    note: "五维定制已在前端本地 0ms 完成重算，服务端重排通道就绪",
    receivedFilters: req.body?.filters ?? {}
  });
});

/**
 * 10. 单课「朱砂核讫章」打卡与偏好保存/查询路由：GET & POST /api/progress/checkin
 */
app.get("/api/progress/checkin", (req: Request, res: Response) => {
  const session = oauthManager.getSessionFromRequest(req);
  const ownerKey = session ? `${session.provider}:${session.user.uid}` : `guest:${getClientIp(req)}`;
  const current = userProgressStore.get(ownerKey);
  res.json({
    ok: true,
    ownerScope: session ? session.provider : "guest_ephemeral",
    checkedNodeIdsByTopic: current?.checkedNodeIds ?? {},
    preferences: current?.preferences ?? null,
    updatedAt: current?.updatedAt ?? null
  });
});

app.post("/api/progress/checkin", (req: Request, res: Response) => {
  const rawTopicId = req.body?.topicId ?? "default";
  const topicId = sanitizeSafeTopicId(rawTopicId);
  if (!topicId) {
    res.status(400).json({
      ok: false,
      code: "INVALID_TOPIC_ID",
      message: "topicId 必须为 1–64 字符的合法标识且不能使用保留关键字"
    });
    return;
  }

  if (req.body?.checkedNodeIds !== undefined && !Array.isArray(req.body.checkedNodeIds)) {
    res.status(400).json({
      ok: false,
      code: "INVALID_CHECKED_NODES",
      message: "checkedNodeIds 必须为字符串数组"
    });
    return;
  }

  const rawChecked = Array.isArray(req.body?.checkedNodeIds) ? req.body.checkedNodeIds : [];
  if (rawChecked.length > 64) {
    res.status(400).json({
      ok: false,
      code: "TOO_MANY_CHECKED_NODES",
      message: "checkedNodeIds 最多允许 64 项"
    });
    return;
  }

  const checkedIds: string[] = [];
  for (const item of rawChecked) {
    if (typeof item !== "string") {
      res.status(400).json({
        ok: false,
        code: "INVALID_CHECKED_NODES",
        message: "checkedNodeIds 中每一项都必须为字符串"
      });
      return;
    }
    const cleanId = item.trim();
    if (cleanId && cleanId.length <= 64 && !FORBIDDEN_OBJECT_KEYS.has(cleanId)) {
      checkedIds.push(cleanId);
    }
  }

  let sanitizedPrefs: Record<string, string | number> | undefined;
  if (req.body?.preferences !== undefined && req.body?.preferences !== null) {
    if (typeof req.body.preferences !== "object" || Array.isArray(req.body.preferences)) {
      res.status(400).json({
        ok: false,
        code: "INVALID_PREFERENCES",
        message: "preferences 必须为对象结构"
      });
      return;
    }
    if (Buffer.byteLength(JSON.stringify(req.body.preferences), "utf8") > 2048) {
      res.status(400).json({
        ok: false,
        code: "PREFERENCES_TOO_LARGE",
        message: "preferences 序列化体积不能超过 2KB"
      });
      return;
    }
    sanitizedPrefs = sanitizePreferencesInput(req.body.preferences);
  }

  const session = oauthManager.getSessionFromRequest(req);
  const ownerKey = session ? `${session.provider}:${session.user.uid}` : `guest:${getClientIp(req)}`;

  const current = userProgressStore.get(ownerKey) ?? {
    checkedNodeIds: {},
    updatedAt: new Date().toISOString()
  };
  current.checkedNodeIds[topicId] = Array.from(new Set(checkedIds));
  if (sanitizedPrefs) {
    current.preferences = sanitizedPrefs;
  }
  current.updatedAt = new Date().toISOString();
  userProgressStore.delete(ownerKey);
  userProgressStore.set(ownerKey, current);
  scheduleUserProgressFlush();

  res.json({
    ok: true,
    ownerScope: session ? session.provider : "guest_ephemeral",
    topicId,
    checkedNodeIds: current.checkedNodeIds[topicId],
    updatedAt: current.updatedAt
  });
});

/**
 * 11. 未知 /api/* 路由标准 JSON 404 兜底（严禁落入 SPA 回退返回 HTML）
 */
app.use("/api", (_req: Request, res: Response) => {
  res.status(404).json({ ok: false, message: "API 路由不存在" });
});

/**
 * 12. 生产级单端口前端静态产物托管（分层缓存策略）+ SPA 路由回退
 */
if (frontendDistDir) {
  const assetsDir = path.join(frontendDistDir, "assets");
  if (fs.existsSync(assetsDir)) {
    app.use(
      "/assets",
      express.static(assetsDir, {
        index: false,
        immutable: true,
        maxAge: "365d",
        setHeaders: (res) => {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
      })
    );
  }

  const artDir = path.join(frontendDistDir, "配图");
  if (fs.existsSync(artDir)) {
    app.use(
      ["/配图", encodeURI("/配图")],
      express.static(artDir, {
        index: false,
        maxAge: "7d",
        setHeaders: (res) => {
          res.setHeader("Cache-Control", "public, max-age=604800");
        }
      })
    );
  }

  app.use(express.static(frontendDistDir, { index: false, maxAge: "1h" }));
  app.get("*", (req: Request, res: Response) => {
    if (req.path === "/api" || req.path.startsWith("/api/")) {
      res.status(404).json({ ok: false, message: "API 路由不存在" });
      return;
    }
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.sendFile(path.join(frontendDistDir, "index.html"));
  });
}

/**
 * 13. Express 全局错误处理中间件（畸形 JSON 等异常稳定返回 JSON 400/413/500，严禁返回 HTML 堆栈页）
 */
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const errObj = err as { status?: number; statusCode?: number; type?: string; message?: string };
  if (errObj?.type === "entity.parse.failed" || (err instanceof SyntaxError && errObj?.status === 400)) {
    res.status(400).json({
      ok: false,
      code: "INVALID_JSON",
      message: "请求体不是合法的 JSON 格式"
    });
    return;
  }
  if (errObj?.type === "entity.too.large" || errObj?.status === 413) {
    res.status(413).json({
      ok: false,
      code: "PAYLOAD_TOO_LARGE",
      message: "请求体体积超出限制"
    });
    return;
  }
  const status =
    typeof errObj?.status === "number" && errObj.status >= 400 && errObj.status < 600
      ? errObj.status
      : typeof errObj?.statusCode === "number" && errObj.statusCode >= 400 && errObj.statusCode < 600
        ? errObj.statusCode
        : 500;
  console.warn(
    `[今天学点啥·全局异常] HTTP ${status}:`,
    err instanceof Error ? err.message.slice(0, 160) : "unknown"
  );
  res.status(status).json({
    ok: false,
    code: status >= 500 ? "INTERNAL_SERVER_ERROR" : "BAD_REQUEST",
    message: status >= 500 ? "服务端处理请求时发生内部异常" : "请求参数异常"
  });
});

const server = app.listen(envConfig.port, "0.0.0.0", () => {
  const staticHint = frontendDistDir ? ` | 单端口前端静态托管已就绪 (${frontendDistDir})` : "";
  console.log(
    `[今天学点啥·后端网关] 已启动: http://0.0.0.0:${envConfig.port} (健康检查: /api/health)${staticHint}`
  );
});

let shuttingDown = false;

function gracefulShutdown() {
  if (shuttingDown) return;
  shuttingDown = true;

  flushUserProgressStoreNow();
  flushMetricsStoreNow();

  const forceTimer = setTimeout(() => {
    console.warn("[今天学点啥·后端网关] 优雅停机超过 10 秒，执行强制退出兜底");
    process.exit(1);
  }, 10_000);
  forceTimer.unref?.();

  server.close(() => {
    clearTimeout(forceTimer);
    process.exit(0);
  });
}

process.on("SIGINT", gracefulShutdown);
process.on("SIGTERM", gracefulShutdown);
