import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AppEnvConfig } from "../环境配置.js";
import { refineWorkspaceWithKanshanLlm } from "../接口接入/看山大模型客户端.js";
import {
  ZhihuOpenPlatformClient,
  ZhihuPlatformError
} from "../接口接入/知乎开放平台客户端.js";
import type {
  ChartBucket,
  CitationItem,
  CostAndDurationInfo,
  DomesticChannelItem,
  DomesticToolItem,
  KnowledgeNodeItem,
  QuestionAnswerSummaryItem,
  QuestionRecommendationItem,
  SlangItem,
  StancePerspectiveItem,
  TimelineMilestone,
  TopicCategory,
  TopicWorkspace,
  ZhihuSearchItem
} from "../数据类型/专刊契约.js";
import {
  buildSafeZhihuSearchUrl,
  detectPromotionalSoftAd,
  sanitizeTopicWorkspace
} from "./确定性防幻觉校验器.js";
import {
  type CuratedSeedSummary,
  demotePromotionalCitationsInWorkspace,
  resolveCuratedSeed
} from "./馆藏种子加载器.js";

export interface CachedLiveRecord {
  normalizedKey: string;
  rawQuery: string;
  cachedAt: string;
  workspace: TopicWorkspace;
}

interface LiveCacheFilePayload {
  version: number;
  updatedAt: string;
  entries: Record<string, CachedLiveRecord>;
}

interface PreheatedBaselineTopicEntry {
  canonicalKey: string;
  aliases: string[];
  rawQuery: string;
  cachedAt: string;
  workspace: TopicWorkspace;
}

interface PreheatedBaselinePayload {
  version: number;
  updatedAt: string;
  topics: Record<string, PreheatedBaselineTopicEntry>;
}

export class RateLimitRejectedError extends Error {
  public readonly retryAfterSeconds: number;

  constructor(message: string, retryAfterSeconds = 10) {
    super(message);
    this.name = "RateLimitRejectedError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface ResolveOrchestratorInput {
  topicId?: string;
  query?: string;
  preferLiveSearch?: boolean;
  llmConfigOverride?: Partial<AppEnvConfig>;
  dataCacheDir?: string;
  clientIp?: string;
  /** 仅在真正穿透触发上游知乎实时检索前执行的限流核验回调 */
  beforeLiveSearch?: () => {
    allowed: boolean;
    reason?: string;
    retryAfterSeconds?: number;
  };
}

export interface ResolveOrchestratorResult {
  matchedBy: "curated_seed" | "live_cache" | "live_search" | "honest_cold_fallback";
  seedSummary?: CuratedSeedSummary;
  workspace: TopicWorkspace;
}

const COLD_DEMO_QUERIES = new Set(["水下考古摄影"]);
const MEMORY_LRU_MAX_ENTRIES = 100;
const MEMORY_LRU_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * 动态获取东八区（Asia/Shanghai）当天日期（YYYY-MM-DD）
 */
export function getShanghaiTodayDate(now = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(now);
  } catch {
    const shanghaiMs = now.getTime() + 8 * 60 * 60 * 1000;
    return new Date(shanghaiMs).toISOString().slice(0, 10);
  }
}

function formatUnixSecondsToShanghaiDate(unixSeconds?: number): string {
  if (!unixSeconds || !Number.isFinite(unixSeconds) || unixSeconds <= 0) {
    return "";
  }
  const ms = unixSeconds > 1e12 ? unixSeconds : unixSeconds * 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) {
    return "";
  }
  return getShanghaiTodayDate(d);
}

function resolveCacheDirPath(customCacheDir?: string): string {
  const configuredDir = (customCacheDir ?? process.env.DATA_CACHE_DIR ?? "").trim();
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const backendRoot = path.resolve(currentDir, "../..");
  return configuredDir ? path.resolve(configuredDir) : path.join(backendRoot, ".cache");
}

function resolveCacheFilePath(customCacheDir?: string): string {
  return path.join(resolveCacheDirPath(customCacheDir), "实时检索缓存.json");
}

function resolvePreheatedBaselineFilePath(): string | null {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, "../种子数据/预热实搜基线.json"),
    path.resolve(currentDir, "../../源码/种子数据/预热实搜基线.json")
  ];
  for (const fp of candidates) {
    if (fs.existsSync(fp)) {
      return fp;
    }
  }
  return null;
}

export function normalizeLiveQueryKey(rawQuery: string): string {
  const base = rawQuery
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[？?！!。，,、""''「」【】()（）]/g, "");
  const stripped = base.replace(
    /^(我想学|我想做|想学|想做|零基础学|零基础自学|零基础入门|零基础|新手学|新手入门|自学|学习|怎么学|如何学|学吹|学弹)/,
    ""
  );
  return stripped || base;
}

function collectSynonymKeys(rawQuery: string): string[] {
  const keys = new Set<string>();
  const exactKey = rawQuery.trim().toLowerCase().replace(/\s+/g, "");
  const normKey = normalizeLiveQueryKey(rawQuery);
  if (normKey) keys.add(normKey);
  if (exactKey) keys.add(exactKey);

  if (normKey === "笛子" || normKey === "竹笛") {
    keys.add("笛子");
    keys.add("竹笛");
  }
  const latinSkillAlias = normKey.replace(/^学(?=[a-z0-9+#]{2,})/i, "");
  if (latinSkillAlias && latinSkillAlias !== normKey) {
    keys.add(latinSkillAlias);
  } else if (/^[a-z0-9+#]{2,}$/i.test(normKey)) {
    keys.add(`学${normKey}`);
  }
  return Array.from(keys);
}

/* ============================================================================
 * 进程级写透内存 LRU 缓存（上限 100 条 + 24h TTL + 同义词指针映射）
 * + 磁盘缓存快照（mtime 守卫免重复阻塞读盘）
 * + 随仓「预热实搜基线.json」懒加载
 * + Singleflight 并发同词请求合并
 * ============================================================================ */

interface MemoryLruSlot {
  canonicalKey: string;
  record: CachedLiveRecord;
  expiresAt: number;
  aliases: string[];
}

class MemoryWorkspaceLruCache {
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private readonly store = new Map<string, MemoryLruSlot>();
  private readonly aliasPointer = new Map<string, string>();

  constructor(maxEntries = MEMORY_LRU_MAX_ENTRIES, ttlMs = MEMORY_LRU_TTL_MS) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
  }

  public get(scopeKey: string, queryAliases: string[], nowMs = Date.now()): CachedLiveRecord | null {
    for (const alias of queryAliases) {
      const pointerKey = `${scopeKey}::${alias}`;
      const canonical = this.aliasPointer.get(pointerKey);
      if (!canonical) continue;
      const slot = this.store.get(canonical);
      if (!slot) {
        this.aliasPointer.delete(pointerKey);
        continue;
      }
      if (nowMs >= slot.expiresAt) {
        this.deleteSlot(canonical);
        continue;
      }
      // LRU 命中提权至队尾
      this.store.delete(canonical);
      this.store.set(canonical, slot);
      return slot.record;
    }
    return null;
  }

  public set(
    scopeKey: string,
    canonicalNormKey: string,
    aliases: string[],
    record: CachedLiveRecord,
    nowMs = Date.now()
  ): void {
    const canonical = `${scopeKey}::${canonicalNormKey}`;
    if (this.store.has(canonical)) {
      this.deleteSlot(canonical);
    }

    const fullAliases = Array.from(new Set([canonicalNormKey, ...aliases].filter(Boolean)));
    const slot: MemoryLruSlot = {
      canonicalKey: canonical,
      record,
      expiresAt: nowMs + this.ttlMs,
      aliases: fullAliases
    };
    this.store.set(canonical, slot);
    for (const alias of fullAliases) {
      this.aliasPointer.set(`${scopeKey}::${alias}`, canonical);
    }

    while (this.store.size > this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (!oldestKey) break;
      this.deleteSlot(oldestKey);
    }
  }

  private deleteSlot(canonical: string): void {
    const existing = this.store.get(canonical);
    if (!existing) return;
    this.store.delete(canonical);
    const scopePrefix = canonical.slice(0, canonical.indexOf("::"));
    for (const alias of existing.aliases) {
      const pk = `${scopePrefix}::${alias}`;
      if (this.aliasPointer.get(pk) === canonical) {
        this.aliasPointer.delete(pk);
      }
    }
  }

  public clear(): void {
    this.store.clear();
    this.aliasPointer.clear();
  }
}

const memoryWorkspaceCache = new MemoryWorkspaceLruCache();
const inFlightResolveMap = new Map<string, Promise<ResolveOrchestratorResult>>();

interface DiskCacheMemo {
  signature: string;
  payload: LiveCacheFilePayload;
}
const diskCacheMemoByFile = new Map<string, DiskCacheMemo>();
let lastKnownCacheWritable: boolean | null = null;

interface PreheatedLoadedCache {
  signature: string;
  topicsCount: number;
  byAlias: Map<string, PreheatedBaselineTopicEntry>;
}
let preheatedMemo: PreheatedLoadedCache | null = null;

export function clearMemoryWorkspaceCache(): void {
  memoryWorkspaceCache.clear();
  diskCacheMemoByFile.clear();
  preheatedMemo = null;
}

/**
 * 探测缓存目录是否可写（用于 /api/health 深度自检；不会残留临时文件）
 */
export function checkCacheDirWritable(customCacheDir?: string): boolean {
  const dir = resolveCacheDirPath(customCacheDir);
  const probeFile = path.join(
    dir,
    `.writable-probe.${process.pid}.${crypto.randomBytes(4).toString("hex")}`
  );
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(probeFile, "1", "utf8");
    fs.unlinkSync(probeFile);
    lastKnownCacheWritable = true;
    return true;
  } catch {
    try {
      if (fs.existsSync(probeFile)) fs.unlinkSync(probeFile);
    } catch {
      // 忽略清理异常
    }
    lastKnownCacheWritable = false;
    return false;
  }
}

export function getLastKnownCacheWritable(customCacheDir?: string): boolean {
  if (lastKnownCacheWritable === null) {
    return checkCacheDirWritable(customCacheDir);
  }
  return lastKnownCacheWritable;
}

function loadPreheatedBaseline(): PreheatedLoadedCache {
  const fp = resolvePreheatedBaselineFilePath();
  if (!fp) {
    return { signature: "none", topicsCount: 0, byAlias: new Map() };
  }
  try {
    const stat = fs.statSync(fp);
    const sig = `${fp}:${stat.mtimeMs}:${stat.size}`;
    if (preheatedMemo && preheatedMemo.signature === sig) {
      return preheatedMemo;
    }
    const raw = fs.readFileSync(fp, "utf8");
    const parsed = JSON.parse(raw) as PreheatedBaselinePayload;
    const byAlias = new Map<string, PreheatedBaselineTopicEntry>();
    let topicsCount = 0;

    if (parsed && typeof parsed === "object" && parsed.topics && typeof parsed.topics === "object") {
      for (const [topicKey, entry] of Object.entries(parsed.topics)) {
        if (!entry || !entry.workspace) continue;
        topicsCount += 1;
        const aliases = Array.from(
          new Set([
            topicKey,
            entry.canonicalKey,
            ...(entry.aliases || []),
            ...collectSynonymKeys(entry.rawQuery || topicKey)
          ])
        )
          .map((a) => a.trim().toLowerCase())
          .filter(Boolean);
        for (const alias of aliases) {
          byAlias.set(alias, entry);
        }
      }
    }

    preheatedMemo = { signature: sig, topicsCount, byAlias };
    return preheatedMemo;
  } catch (err) {
    console.warn(
      "[今天学点啥·预热基线] 读取 预热实搜基线.json 失败:",
      err instanceof Error ? err.message : err
    );
    return { signature: "error", topicsCount: 0, byAlias: new Map() };
  }
}

export function getPreheatedTopicsCount(): number {
  return loadPreheatedBaseline().topicsCount;
}

function readDiskLiveCacheMap(customCacheDir?: string): LiveCacheFilePayload {
  const filePath = resolveCacheFilePath(customCacheDir);
  try {
    if (!fs.existsSync(filePath)) {
      return { version: 1, updatedAt: new Date().toISOString(), entries: {} };
    }
    const stat = fs.statSync(filePath);
    const sig = `${stat.mtimeMs}:${stat.size}`;
    const memo = diskCacheMemoByFile.get(filePath);
    if (memo && memo.signature === sig) {
      return memo.payload;
    }
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw) as LiveCacheFilePayload;
    if (parsed && typeof parsed === "object" && parsed.entries) {
      diskCacheMemoByFile.set(filePath, { signature: sig, payload: parsed });
      return parsed;
    }
  } catch {
    // 损坏或无权限读时安全重置为空缓存对象
  }
  return { version: 1, updatedAt: new Date().toISOString(), entries: {} };
}

/**
 * 写透内存 LRU 缓存 + 带随机后缀的原子落盘；
 * 遇到只读文件系统（如 AiWorks EROFS）自动降级为纯内存缓存并打 warn，绝不丢弃实时拉取结果！
 */
function writeLiveCacheEntry(
  rawQuery: string,
  workspace: TopicWorkspace,
  customCacheDir?: string
): void {
  const scopeKey = resolveCacheDirPath(customCacheDir);
  const normKey = normalizeLiveQueryKey(rawQuery);
  const synonymKeys = collectSynonymKeys(rawQuery);

  const record: CachedLiveRecord = {
    normalizedKey: normKey,
    rawQuery: rawQuery.trim(),
    cachedAt: new Date().toISOString(),
    workspace: structuredClone(workspace)
  };

  // 先写透内存 LRU，确保即便磁盘只读也能秒回命中
  memoryWorkspaceCache.set(scopeKey, normKey, synonymKeys, record);

  const filePath = resolveCacheFilePath(customCacheDir);
  const tempFile = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  try {
    const cacheDir = path.dirname(filePath);
    fs.mkdirSync(cacheDir, { recursive: true });
    const payload = readDiskLiveCacheMap(customCacheDir);
    const nextEntries: Record<string, CachedLiveRecord> = { ...payload.entries };
    for (const k of synonymKeys) {
      nextEntries[k] = record;
    }
    const nextPayload: LiveCacheFilePayload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      entries: nextEntries
    };
    const serialized = JSON.stringify(nextPayload, null, 2);
    fs.writeFileSync(tempFile, serialized, "utf8");
    try {
      fs.renameSync(tempFile, filePath);
    } catch {
      fs.writeFileSync(filePath, serialized, "utf8");
      try {
        fs.unlinkSync(tempFile);
      } catch {
        // 忽略临时文件清理异常
      }
    }
    const stat = fs.statSync(filePath);
    diskCacheMemoByFile.set(filePath, {
      signature: `${stat.mtimeMs}:${stat.size}`,
      payload: nextPayload
    });
    lastKnownCacheWritable = true;
  } catch (err) {
    lastKnownCacheWritable = false;
    try {
      if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
    } catch {
      // 忽略清理异常
    }
    console.warn(
      "[今天学点啥·实时缓存] 磁盘缓存不可写（可能为只读文件系统 EROFS），已自动降级为内存 LRU 缓存:",
      err instanceof Error ? err.message : err
    );
  }
}

function hydrateCachedWorkspace(rawQuery: string, sourceWorkspace: TopicWorkspace): TopicWorkspace {
  const cloned = structuredClone(sourceWorkspace);
  if (rawQuery.trim()) {
    cloned.meta.query = rawQuery.trim();
  }
  return demotePromotionalCitationsInWorkspace(sanitizeTopicWorkspace(cloned));
}

function findWorkspaceFromCacheOrPreheated(
  rawQuery: string,
  customCacheDir?: string
): { workspace: TopicWorkspace; layer: "memory_lru" | "disk_cache" | "preheated_baseline" } | null {
  const scopeKey = resolveCacheDirPath(customCacheDir);
  const aliases = collectSynonymKeys(rawQuery);
  if (aliases.length === 0) return null;

  // ② 进程内存 LRU 缓存
  const memHit = memoryWorkspaceCache.get(scopeKey, aliases);
  if (memHit?.workspace) {
    return {
      workspace: hydrateCachedWorkspace(rawQuery, memHit.workspace),
      layer: "memory_lru"
    };
  }

  // ③ 磁盘 .cache / DATA_CACHE_DIR 缓存（命中后回填内存 LRU）
  const diskPayload = readDiskLiveCacheMap(customCacheDir);
  for (const key of aliases) {
    const diskHit = diskPayload.entries[key];
    if (diskHit?.workspace) {
      memoryWorkspaceCache.set(scopeKey, diskHit.normalizedKey || aliases[0], aliases, diskHit);
      return {
        workspace: hydrateCachedWorkspace(rawQuery, diskHit.workspace),
        layer: "disk_cache"
      };
    }
  }

  // ④ 随仓 预热实搜基线.json（标记 aiRefinement.mode = "preheated_live" 并回填内存 LRU）
  const preheated = loadPreheatedBaseline();
  for (const key of aliases) {
    const preHit = preheated.byAlias.get(key.toLowerCase());
    if (preHit?.workspace) {
      const tagged = structuredClone(preHit.workspace);
      tagged.meta.aiRefinement = {
        usedLlm: false,
        model: "preheated-live-baseline",
        mode: "preheated_live"
      };
      const record: CachedLiveRecord = {
        normalizedKey: preHit.canonicalKey,
        rawQuery: preHit.rawQuery,
        cachedAt: preHit.cachedAt,
        workspace: tagged
      };
      memoryWorkspaceCache.set(
        scopeKey,
        preHit.canonicalKey,
        Array.from(new Set([...preHit.aliases, ...aliases])),
        record
      );
      return {
        workspace: hydrateCachedWorkspace(rawQuery, tagged),
        layer: "preheated_baseline"
      };
    }
  }

  return null;
}

/**
 * 供 POST /api/workspace/ask 查找已有专刊样本池（依次查馆藏种子 / 内存 LRU / 磁盘缓存 / 预热基线，不触发外部搜索）
 */
export function findIndexedWorkspaceForAsk(input: {
  topicId?: string;
  topicTitle?: string;
  query?: string;
  dataCacheDir?: string;
}): TopicWorkspace | null {
  const rawTopicId = (input.topicId || "").trim();
  const rawQuery = (input.query || input.topicTitle || "").trim();

  const seed = resolveCuratedSeed({ topicId: rawTopicId, query: rawQuery });
  if (seed) {
    return seed.workspace;
  }

  const candidateQueries = Array.from(
    new Set(
      [
        rawQuery,
        input.topicTitle?.trim() || "",
        rawTopicId.replace(/^live-/i, "").trim()
      ].filter(Boolean)
    )
  );

  for (const q of candidateQueries) {
    const hit = findWorkspaceFromCacheOrPreheated(q, input.dataCacheDir);
    if (hit) {
      return hit.workspace;
    }
  }

  return null;
}

/**
 * 清理 HTML 高亮标签、Emoji 字符与末尾营销引流尾巴
 */
export function cleanZhihuContentText(raw: string): string {
  return String(raw || "")
    .replace(/^\uFEFF/, "")
    .replace(/<\/?em>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\[(?:图片|视频|音频|想法|卡片|表情)(?:[:：][^\]]*)?\]/g, " ")
    .replace(/\[文章[:：][^\]]*\]/g, " ")
    .replace(/★+/g, (m) => `${m.length}星`)
    .replace(
      /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\p{Extended_Pictographic}\uFE0F]/gu,
      ""
    )
    .replace(
      /(?:欢迎关注我的公众号|关注公众号|公众号同名|私信我领|私信回复|评论区扣|点击下方卡片|加微|V信|威信|vx[:：])[^。！？\n]*$/gi,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();
}

function cleanZhihuTitle(raw: string): string {
  return cleanZhihuContentText(raw).replace(/\s*-\s*知乎\s*$/i, "").trim();
}

/**
 * 自动识别课题三维性质：生活才艺兴趣 / 职场技能手艺 / 搞钱副业赛道
 */
export function detectTopicCategory(
  query: string,
  items: Array<{ title: string; text: string }>
): TopicCategory {
  const q = query.toLowerCase();
  const corpus = items.map((i) => `${i.title} ${i.text}`).join(" ").toLowerCase();

  const hobbyStrongRe =
    /笛|竹笛|洞箫|箫|葫芦丝|口琴|吉他|尤克里里|钢琴|电钢|古筝|古琴|二胡|小提琴|大提琴|萨克斯|架子鼓|声乐|唱歌|乐器|吹响|画画|素描|水彩|油画|速写|书法|练字|网球|羽毛球|乒乓|游泳|潜水|滑雪|滑板|跑步|骑行|健身|瑜伽|舞蹈|烘焙|做饭|厨艺|手冲咖啡|花艺|编织|钩针|木工|皮具|陶艺|钓鱼|露营|围棋|象棋|魔方/;
  const monetizeStrongRe =
    /自媒体|公众号|流量主|致知计划|副业|搞钱|变现|带货|跨境电商|无货源|闲鱼卖货|摆摊|开店|选品|小说推文|短剧推广|淘客|分销/;
  const careerStrongRe =
    /剪辑|后期|编程|python|java|前端|后端|数据分析|sql|excel|ppt|ui设计|平面设计|blender|c4d|cad|会计|法考|考公|雅思|托福|产品经理|转行|求职|面试|接单/;

  if (hobbyStrongRe.test(q)) return "personal_hobby";
  if (monetizeStrongRe.test(q)) return "monetize_industry";
  if (careerStrongRe.test(q)) return "career_skill";

  const countMatches = (text: string, re: RegExp) => (text.match(re) || []).length;
  const hobbyScore =
    countMatches(
      corpus,
      /爱好|兴趣|自娱|解压|好听|曲子|音准|手型|气息|练习|器材|装备|新手入门|零基础自学/g
    ) + (hobbyStrongRe.test(corpus) ? 6 : 0);
  const monetizeScore =
    countMatches(corpus, /变现|收益|赚钱|流量|涨粉|带货|分成|提现|月入|赛道|起号/g) +
    (monetizeStrongRe.test(corpus) ? 6 : 0);
  const careerScore =
    countMatches(corpus, /接单|求职|薪资|甲方|作品集|岗位|转行|职场|办公|软件操作/g) +
    (careerStrongRe.test(corpus) ? 6 : 0);

  if (hobbyScore >= monetizeScore && hobbyScore >= careerScore) {
    return "personal_hobby";
  }
  if (monetizeScore > careerScore) {
    return "monetize_industry";
  }
  return "career_skill";
}

function splitCleanSentences(text: string): string[] {
  const parts = text
    .split(/(?<=[。！？；!?])|\s{2,}/)
    .map((s) =>
      s
        .replace(/^(?:[一二三四五六七八九十]+[、.．]\s*[^。：:]{2,14}\s*)+/, "")
        .replace(/^[，、：:.\d\s·•・()-]+/, "")
        .trim()
    )
    .filter((s) => s.length >= 16 && s.length <= 140);

  return parts.filter(
    (s) =>
      !/^(谢邀|泻药|人在|利益相关|以上|希望能帮到|点个赞|觉得有用|先说结论[:：]?$)/.test(s) &&
      !/目录如下|第一部分[:：]|[一二三四五]、.*(?:[一二三四五]、)/.test(s) &&
      !/关注公众号|私信|加微|点击链接/.test(s)
  );
}

function pickBestDryQuote(
  text: string,
  preferPattern?: RegExp,
  maxChars = 88
): string {
  const sents = splitCleanSentences(text);
  if (sents.length === 0) {
    return text.slice(0, maxChars);
  }

  let best = sents[0];
  let bestScore = -1;
  for (const s of sents) {
    let score = 0;
    if (/\d/.test(s)) score += 3;
    if (/建议|千万别|不要|先|每天|分钟|新手|入门|最容易|关键|其实|核心|选|挑|练/.test(s)) {
      score += 3;
    }
    if (preferPattern && preferPattern.test(s)) {
      score += 5;
    }
    if (s.length >= 24 && s.length <= 82) {
      score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }

  if (best.length > maxChars) {
    return `${best.slice(0, maxChars - 1).replace(/[，、；：:\s]+$/, "")}…`;
  }
  return best;
}

interface BucketRule {
  id: string;
  label: string;
  summary: string;
  pattern: RegExp;
}

function buildCategoryBucketRules(
  query: string,
  category: TopicCategory,
  corpus: string
): { useRules: BucketRule[]; painRules: BucketRule[]; isWindInstrument: boolean } {
  const isWindInstrument = /笛|竹笛|箫|洞箫|葫芦丝|口琴|萨克斯|单簧管/.test(query + corpus);

  if (category === "personal_hobby") {
    if (isWindInstrument) {
      return {
        isWindInstrument: true,
        useRules: [
          {
            id: "play_songs_relax",
            label: "业余吹出喜欢的古风或流行曲子，自娱解压",
            summary: "下班或周末每天吹二三十分钟，1–3 个月吹响熟悉的小曲放松心情",
            pattern: /曲|歌|好听|喜欢|古风|流行|自娱|爱好|解压|独奏|入门曲|吹出|旋律/
          },
          {
            id: "breath_finger_base",
            label: "练稳气息口风与按孔指法，打好吹奏基本功",
            summary: "把风门、口风、腹式呼吸与长音练扎实，告别头晕气短和杂音",
            pattern: /气息|口风|风门|长音|指法|基本功|吐音|腹式|呼吸|音准|音阶|筒音/
          },
          {
            id: "pick_first_flute",
            label: "挑对第一支趁手入门笛（选准调式与材质防闲置）",
            summary: "搞清新手该选 F 调还是 G 调、苦竹与紫竹差别，一步买对少走弯路",
            pattern: /选|买|挑|什么调|F调|G调|C调|D调|E调|苦竹|紫竹|价格|百元|牌子|品牌|笛膜/i
          }
        ],
        painRules: [
          {
            id: "mouth_breath_dizzy",
            label: "口风没找准吹不响、漏气严重，猛吹几分钟头晕脑胀",
            summary: "嘴唇风门太大或太紧、用胸口死憋气硬吹，高音破音低音虚",
            pattern: /吹不响|头晕|缺氧|气短|漏气|口风|风门|高音上不去|破音|杂音|费气|累/
          },
          {
            id: "cheap_bad_flute",
            label: "贪便宜买几十块劣质玩具笛（音孔不准/开裂），几天就吃灰",
            summary: "低价劣质竹笛音准乱飘、内膛粗糙极难吹响，让新手误以为自己没天赋",
            pattern: /便宜|几十|劣质|音不准|玩具|坑|智商税|开裂|漏风|垃圾|千万别买|百元以下/
          },
          {
            id: "wrong_key_or_membrane",
            label: "起步选错调（如手小硬选大 C/D 调按不到孔）或笛膜贴太紧",
            summary: "大调笛管身太长手指跨不开按不严孔，或笛膜没贴出细褶导致声音发木发劈",
            pattern: /调|手小|按不到|按不严|大笛|C调|D调|笛膜|贴膜|阿胶|白芨|不响/i
          },
          {
            id: "skip_long_tone",
            label: "嫌练长音枯燥，一上来硬吹高难度名曲导致节奏乱套",
            summary: "手指和气息还没配合稳就跳级吹快曲，音色发飘、越吹越挫败",
            pattern: /急于求成|难曲|大曲|长音|枯燥|基本功|节拍|节奏|放弃|三分钟热度/
          }
        ]
      };
    }

    return {
      isWindInstrument: false,
      useRules: [
        {
          id: "daily_fun_relax",
          label: `下班周末玩转「${query}」，做出第一件像样作品自娱解压`,
          summary: "不背功利包袱，每天抽半小时练习，在两三个月内拿到看得见的正反馈",
          pattern: /喜欢|兴趣|爱好|自娱|解压|下班|周末|业余|作品|好玩|开心|成就感/
        },
        {
          id: "solid_basic_form",
          label: "把基础动作、发力姿势与核心技巧练扎实",
          summary: "跟着过来人总结的科学顺序打底子，避免野路子伤身或卡在瓶颈",
          pattern: /基本功|基础|姿势|动作|发力|手型|节奏|技巧|方法|入门步骤|练习/
        },
        {
          id: "smart_gear_choice",
          label: "挑对高性价比入门装备与靠谱跟练渠道",
          summary: "搞清百元到千元内哪些装备值得买、哪些纯属新手智商税",
          pattern: /买|选|挑|装备|器材|工具|预算|价格|性价比|推荐|牌子|报班|老师/
        }
      ],
      painRules: [
        {
          id: "bad_gear_waste",
          label: "装备乱买两极化：要么贪便宜买劣质货劝退，要么跟风买顶配吃灰",
          summary: "没摸清门道前乱花冤枉钱，器材不顺手直接导致两周放弃",
          pattern: /便宜|劣质|吃灰|闲置|坑|智商税|别买|贵|顶配|器材|装备|浪费/
        },
        {
          id: "wrong_posture_order",
          label: "起步姿势发力不对，或跳过基础直接硬啃高难度动作",
          summary: "顺序搞反越练越累，甚至养成错误肌肉记忆很难改",
          pattern: /姿势|错误|顺序|急于求成|难|枯燥|手疼|受伤|累|发力|卡住/
        },
        {
          id: "collect_no_practice",
          label: "收藏夹囤了几十篇教程却不动手，三天打鱼两天晒网",
          summary: "看的比练的多，没有固定每天 15–30 分钟微习惯导致半途而废",
          pattern: /收藏|坚持|放弃|三天打鱼|三分钟热度|没时间|自律|断断续续/
        }
      ]
    };
  }

  if (category === "monetize_industry") {
    return {
      isWindInstrument: false,
      useRules: [
        {
          id: "part_time_income",
          label: "利用下班业余时间低成本试水，赚取平台分成或副业零花",
          summary: "不辞职不重金压货，先用最小投入跑通第一笔真实进账",
          pattern: /副业|下班|兼职|零花|补贴|分成|收益|阅读|播放|普通人/
        },
        {
          id: "vertical_long_term",
          label: "深耕单一细分领域，积累精准客户与长期复利渠道",
          summary: "靠解决具体痛点建立信任，慢慢延伸到带货、咨询或稳定商单",
          pattern: /垂直|细分|长期|私域|客户|商单|带货|转化|复盘|矩阵/
        },
        {
          id: "career_explore",
          label: "摸清平台规则与真实投入产出比，评估能否全职化",
          summary: "先拿真实数据算清账，看自己适不适合吃这碗饭",
          pattern: /全职|创业|开店|赛道|门槛|规则|转型|机会/
        }
      ],
      painRules: [
        {
          id: "income_expectation_gap",
          label: "前期收益极低甚至零进账，与网上“轻松月入过万”落差巨大",
          summary: "冷启动期没流量没单子很正常，急功近利最容易心态崩盘",
          pattern: /不赚钱|几毛|几块|没流量|冷启动|月入过万|落差|焦虑|亏/
        },
        {
          id: "paid_course_scam",
          label: "轻信高价“割韭菜陪跑课 / 保底回收”骗局，还没赚钱先亏学费",
          summary: "过来人反复提醒：凡是吹嘘包赚钱收几千上万学费的直接绕道",
          pattern: /割韭菜|学费|培训|骗|智商税|陪跑|收徒|报名|套路/
        },
        {
          id: "rule_violation_dropoff",
          label: "定位杂乱跟风搬运，不看平台违规红线导致限流或断更",
          summary: "内容同质化严重或违规扣分，发了几次没水花就停更放弃",
          pattern: /违规|限流|搬运|抄袭|同质化|断更|放弃|定位|封号/
        }
      ]
    };
  }

  return {
    isWindInstrument: false,
    useRules: [
      {
        id: "side_orders_skill",
        label: "掌握实用手艺，业余接单赚外快或给自己项目提效",
        summary: "用免费或主流工具做出可交付作品，解决实际业务需求",
        pattern: /接单|副业|外快|赚钱|兼职|客户|项目|交付|效率/
      },
      {
        id: "job_portfolio",
        label: "打磨成套实战作品集，用于求职应聘、转行或职场加薪",
        summary: "瞄准招聘岗位真实要求准备代表作，提高面试通过率",
        pattern: /求职|转行|面试|简历|作品集|工作|岗位|薪资|入行|全职/
      },
      {
        id: "self_empower",
        label: "零基础系统掌握软件与工作流，补齐个人硬技能短板",
        summary: "从核心高频功能练起，边做小案例边查漏补缺",
        pattern: /零基础|自学|软件|工具|入门|教程|逻辑|基础|提升/
      }
    ],
    painRules: [
      {
        id: "watch_only_no_project",
        label: "光看教程背操作按钮，一遇到真实复杂需求就无从下手",
        summary: "停留在跟着点鼠标阶段，缺乏独立拆解问题与完整成片/成品训练",
        pattern: /教程|不会用|上手|实战|作品|眼高手低|碎片|逻辑|懵/
      },
      {
        id: "expensive_bootcamp",
        label: "盲目花上万元报线下速成班，或轻信“学完包派单包就业”",
        summary: "基础技能网上免费系统课足够学，高价速成班性价比极低",
        pattern: /培训班|报班|学费|万|机构|包就业|包接单|骗|坑|智商税/
      },
      {
        id: "low_price_competition",
        label: "初级套模板活内卷压价严重，一上来死磕太难软件易被劝退",
        summary: "低端重复劳动单价低，需选对趁手入门工具并结合业务痛点做出差异",
        pattern: /内卷|低价|压价|AI|淘汰|难|放弃|劝退|复杂/i
      }
    ]
  };
}

const DURATION_OR_NON_MONEY_SUFFIX_RE =
  /^\s*(?:分钟|分|小时|个小时|天|日|周|星期|个月|月|年|岁|次|帧|fps|hz|kbps|mb|gb|%|篇|首|期|节|课|人|个|万|w|k)\b/i;

const NON_COST_CONTEXT_RE =
  /月入|月薪|年薪|赚了|收入|播放|点赞|粉丝|赞同|排名|型号|分辨率|码率|像素|割韭菜|骗局|上万/;

function isLikelyYearPair(a: number, b: number): boolean {
  return a >= 1990 && a <= 2039 && b >= 1990 && b <= 2039;
}

/**
 * 从真实知乎回答正文中确定性提取预算花销与入门周期共识（严格防幻觉版）：
 * 1. 价格匹配必须强制带有货币单位（元/块/¥/￥）或明确价格语境（预算/花费/报名费/学费/买），
 *    明确排除年份区间（如 2020-2025）和时长区间（分钟/小时/天/周/月/年）；
 * 2. 若语料中 0 次有效金额提及且无 0 元/免费明确提及，严禁硬塞兜底价格 100–300 元 / 150–350 元；
 *    仅有周期实测时明确提示“当前样本未见明确费用数字，拒绝编造”；两者皆无时 isAvailable: false。
 */
export function extractCostAndDurationFromCorpus(
  _query: string,
  category: TopicCategory,
  isWindInstrument: boolean,
  entries: Array<{ cid: string; text: string; title: string }>
): CostAndDurationInfo {
  const moneyMentions: Array<{ min: number; max: number; cid: string }> = [];
  let zeroCostHits = 0;
  const zeroCostCids: string[] = [];

  for (const e of entries) {
    const combined = `${e.title} ${e.text}`;
    if (/0\s*元|零成本|免费软件|不用花钱|一分钱不花|免费(?:教程|课程|工具|开源|自学)/.test(combined)) {
      zeroCostHits++;
      zeroCostCids.push(e.cid);
    }

    const pushIfValidMoneyRange = (
      a: number,
      b: number,
      matchIdx: number,
      matchLen: number,
      hasExplicitCurrency: boolean
    ) => {
      const afterSlice = combined.slice(matchIdx + matchLen, matchIdx + matchLen + 10);
      if (DURATION_OR_NON_MONEY_SUFFIX_RE.test(afterSlice)) {
        return;
      }
      if (isLikelyYearPair(a, b)) {
        return;
      }
      const ctxStart = Math.max(0, matchIdx - 14);
      const ctxEnd = Math.min(combined.length, matchIdx + matchLen + 14);
      const ctx = combined.slice(ctxStart, ctxEnd);
      if (NON_COST_CONTEXT_RE.test(ctx)) {
        return;
      }
      if (!hasExplicitCurrency && !/预算|花费|报名费|学费|买|价格|价位|费用|成本/.test(ctx)) {
        return;
      }
      if (a >= 20 && b >= a && b <= 6000) {
        moneyMentions.push({ min: a, max: b, cid: e.cid });
      }
    };

    // 模式 A：显式货币后缀区间（如 100-300元、150~400块）
    const explicitSuffixRangeRe =
      /(?<![\d.])(\d{2,4})\s*[-~–—至到]\s*(\d{2,4})\s*(?:多)?(?:元|块|块钱|人民币|rmb)/gi;
    let m: RegExpExecArray | null;
    while ((m = explicitSuffixRangeRe.exec(combined)) !== null) {
      pushIfValidMoneyRange(Number(m[1]), Number(m[2]), m.index, m[0].length, true);
    }

    // 模式 B：显式货币符号前缀区间（如 ¥200-400、￥150~300）
    const explicitPrefixSymbolRangeRe =
      /[¥￥]\s*(\d{2,4})\s*[-~–—至到]\s*[¥￥]?\s*(\d{2,4})/g;
    while ((m = explicitPrefixSymbolRangeRe.exec(combined)) !== null) {
      pushIfValidMoneyRange(Number(m[1]), Number(m[2]), m.index, m[0].length, true);
    }

    // 模式 C：明确价格语境引导的数字区间（如 预算 200-500、花费 150~300、报名费 300-600、买 200-350 左右）
    const contextGuidedRangeRe =
      /(?:预算|花费|报名费|学费|价格|价位|费用|成本|买(?:了|支|把|个|套|台)?)\s*(?:大概|大约|约|在|只要|需要|也就|大概在)?\s*(\d{2,4})\s*[-~–—至到]\s*(\d{2,4})(?:\s*(?:多|左右))?/gi;
    while ((m = contextGuidedRangeRe.exec(combined)) !== null) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      const matchEnd = m.index + m[0].length;
      const tail = combined.slice(matchEnd, matchEnd + 8);
      if (/^(?:元|块)/.test(tail.trim())) {
        // 已由模式 A 覆盖，避免重复计权
        continue;
      }
      pushIfValidMoneyRange(a, b, m.index, m[0].length, false);
    }

    // 模式 D：单值显式货币提及（如 价位大致在150元左右，甚至200元之内 / ¥299）
    const singleValues: number[] = [];
    const singleCurrencyRe =
      /(?:[¥￥]\s*(\d{2,4})|(?<![\d.\-~–—至到])(\d{2,4})\s*(?:元|块|块钱))(?!\s*[-~–—至到]\s*\d)/g;
    while ((m = singleCurrencyRe.exec(combined)) !== null) {
      const rawVal = Number(m[1] || m[2]);
      if (!Number.isFinite(rawVal) || rawVal < 20 || rawVal > 6000) continue;
      const ctxStart = Math.max(0, m.index - 12);
      const ctxEnd = Math.min(combined.length, m.index + m[0].length + 12);
      const ctx = combined.slice(ctxStart, ctxEnd);
      if (NON_COST_CONTEXT_RE.test(ctx)) continue;
      if (rawVal >= 1990 && rawVal <= 2039 && !/[¥￥]|元|块/.test(m[0])) continue;
      singleValues.push(rawVal);
    }
    if (singleValues.length >= 2) {
      const lo = Math.min(...singleValues);
      const hi = Math.max(...singleValues);
      if (hi >= lo) {
        moneyMentions.push({ min: lo, max: hi, cid: e.cid });
      }
    } else if (singleValues.length === 1) {
      const v = singleValues[0];
      moneyMentions.push({ min: v, max: v, cid: e.cid });
    }

    // 模式 E：中文口语明确货币表达（须含元/块或紧跟买/预算/价位语境，严禁误抓时长）
    if (/(?:一两百|百来|一百多|两三百|二三百)(?:元|块)|(?:买|预算|花费|价位|价格).{0,6}(?:一两百|两三百|二三百|两百左右|二百左右|百元级)/.test(combined)) {
      moneyMentions.push({ min: 150, max: 300, cid: e.cid });
    } else if (/(?:三五百|三四百|四五百)(?:元|块)|(?:买|预算|花费|价位|价格).{0,6}(?:三五百|三四百|四五百)/.test(combined)) {
      moneyMentions.push({ min: 300, max: 500, cid: e.cid });
    }
  }

  const timeCids: string[] = [];
  let dailyMinsSum = 0;
  let dailyMinsCount = 0;
  for (const e of entries) {
    const combined = `${e.title} ${e.text}`;
    if (
      /(\d+|一|两|二|三|半)\s*(?:个)?(?:月|周|星期)|每天\s*\d+\s*分钟|\d+\s*[-~–—至到]?\s*\d*\s*(?:分钟|小时)/.test(
        combined
      )
    ) {
      timeCids.push(e.cid);
    }
    const dm = combined.match(/每天[^\d。；]{0,6}(\d{1,3})\s*(?:[-~–—至到]\s*(\d{1,3})\s*)?分钟/);
    if (dm) {
      const firstMin = Number(dm[1]);
      const secondMin = dm[2] ? Number(dm[2]) : firstMin;
      const avg = Math.round((firstMin + secondMin) / 2);
      if (avg >= 10 && avg <= 180) {
        dailyMinsSum += avg;
        dailyMinsCount++;
      }
    }
  }

  const moneyCids = Array.from(new Set([...moneyMentions.map((x) => x.cid), ...zeroCostCids]));
  const uniqueTimeCids = Array.from(new Set(timeCids));
  const hasMoneyEvidence = moneyMentions.length > 0 || zeroCostHits > 0;
  const hasDurationEvidence = uniqueTimeCids.length > 0;

  // 两者皆无：强制诚实留白 isAvailable: false
  if (!hasMoneyEvidence && !hasDurationEvidence) {
    return {
      isAvailable: false,
      moneyRangeText: "",
      durationHoursMin: null,
      durationHoursMax: null,
      durationNote: "当前检索到的知乎帖子暂未提及明确花费与练习时长共识，诚实留白不瞎编",
      citationIds: []
    };
  }

  let moneyRangeText = "";
  if (moneyMentions.length > 0 && (category === "personal_hobby" || zeroCostHits < 3)) {
    const sortedMin = moneyMentions.map((x) => x.min).sort((a, b) => a - b);
    const sortedMax = moneyMentions.map((x) => x.max).sort((a, b) => a - b);
    const medMin = sortedMin[Math.floor(sortedMin.length * 0.35)] || sortedMin[0];
    const medMax =
      sortedMax[Math.floor(sortedMax.length * 0.65)] || Math.max(medMin, sortedMax[0]);
    const cleanMin = Math.round(medMin / 10) * 10;
    const cleanMax = Math.max(cleanMin, Math.round(medMax / 10) * 10);
    const rangeLabel = cleanMax > cleanMin ? `${cleanMin}–${cleanMax} 元` : `约 ${cleanMin} 元`;

    if (isWindInstrument) {
      moneyRangeText = `${rangeLabel}可入靠谱苦竹/紫竹入门款（含笛膜与膜胶，手机装免费调音器就行；避开几十块音不准的玩具笛）`;
    } else if (category === "personal_hobby") {
      moneyRangeText = `${rangeLabel}可备齐合规入门装备试水（避开超低价劣质款，先用免费教程练熟基础再决定是否升级）`;
    } else {
      moneyRangeText = `0–${Math.max(cleanMax, cleanMin)} 元低成本起步（优先用免费软件与公开课跑通，切勿一上来交高价培训费）`;
    }
  } else if (zeroCostHits > 0) {
    moneyRangeText =
      "0 元起步（样本明确提及可用免费工具/公开教程入门，过来人提醒千万别一上来花高价报速成班）";
  } else {
    // 严格防幻觉：语料中 0 次有效金额提及，严禁硬塞 100-300 元 / 150-350 元兜底价！
    moneyRangeText = "当前样本未见明确费用数字，拒绝编造";
  }

  let durationHoursMin: number | null = null;
  let durationHoursMax: number | null = null;
  let durationNote = "当前样本未见明确练习时长数字，拒绝编造";

  if (hasDurationEvidence) {
    const avgDailyMins =
      dailyMinsCount > 0 ? Math.round(dailyMinsSum / dailyMinsCount) : 30;
    durationHoursMin =
      category === "personal_hobby"
        ? Math.max(15, Math.round((avgDailyMins * 35) / 60))
        : 18;
    durationHoursMax =
      category === "personal_hobby"
        ? Math.max(durationHoursMin + 20, Math.round((avgDailyMins * 90) / 60))
        : 50;

    durationNote = isWindInstrument
      ? `综合知乎答主实测：每天练 ${avgDailyMins} 分钟左右，1–2 周能找准口风吹响音阶，累计 ${durationHoursMin}–${durationHoursMax} 小时（约 1–3 个月）能完整吹下简单流行或古风小曲`
      : category === "personal_hobby"
        ? `综合知乎过来人记录：每天抽 ${avgDailyMins} 分钟规律练习，累计约 ${durationHoursMin}–${durationHoursMax} 小时（1–3 个月）就能跨过生疏期、做出像样的首个作品`
        : `综合知乎实操帖反馈：先花 ${durationHoursMin} 小时左右摸熟核心工具做出首个样品，累计实战 ${durationHoursMax} 小时左右（约 1–2 个月）可跑通完整流程`;
  }

  const allHitCids = Array.from(new Set([...moneyCids, ...uniqueTimeCids]));

  return {
    isAvailable: true,
    moneyRangeText,
    durationHoursMin,
    durationHoursMax,
    durationNote,
    citationIds: allHitCids.slice(0, 6)
  };
}

export interface ExtraQuestionAnswerInput {
  questionTitle: string;
  questionUrl: string;
  items: QuestionAnswerSummaryItem[];
}

function normalizeAnswerDedupUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    u.searchParams.delete("utm_medium");
    u.searchParams.delete("utm_source");
    return u.toString().replace(/\/+$/, "").toLowerCase();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

function isLowQualityShortSnippet(cleanedText: string): boolean {
  if (!cleanedText || cleanedText.length < 32) return true;
  if (/^(?:建了一个.*群|有兴趣的朋友评论区留言或私信|需要的话可以给你|私信我免费领)/.test(cleanedText)) {
    return true;
  }
  return false;
}

/**
 * 从搜索结果中挑选赞同度 + 相关度最高（且非推广软文）的知乎问题项用于拉取 question_answers，
 * 避免盲取第一个含 /question/ 的结果。
 */
export function pickBestQuestionItem(
  items: ZhihuSearchItem[],
  rawQuery: string
): ZhihuSearchItem | null {
  const questionItems = items.filter((it) =>
    /https:\/\/www\.zhihu\.com\/question\/\d+/i.test(it?.Url || "")
  );
  if (questionItems.length === 0) {
    return null;
  }

  const normQuery = normalizeLiveQueryKey(rawQuery);
  const queryTokens = Array.from(
    new Set(
      [
        rawQuery.trim().toLowerCase(),
        normQuery,
        ...(rawQuery.trim().toLowerCase().match(/[\u4e00-\u9fa5]{2,}|[a-z0-9+#]{2,}/gi) || [])
      ].filter((t) => t.length >= 2)
    )
  );

  let bestItem = questionItems[0];
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const item of questionItems) {
    const title = cleanZhihuTitle(item.Title || "").toLowerCase();
    const text = cleanZhihuContentText(item.ContentText || "").toLowerCase();
    const promo = detectPromotionalSoftAd({
      title: item.Title,
      text: item.ContentText,
      authorName: item.AuthorName,
      authorBadge: item.AuthorBadgeText
    });

    let score = 0;
    if (promo.isPromotional) score -= 120;
    for (const token of queryTokens) {
      if (title.includes(token)) score += 35;
      else if (text.includes(token)) score += 12;
    }
    score += Math.log10((item.VoteUpCount || 0) + 1) * 18;
    score += Math.log10((item.CommentCount || 0) + 1) * 8;
    score += Number.isFinite(item.RankingScore) ? item.RankingScore * 6 : 0;

    if (score > bestScore) {
      bestScore = score;
      bestItem = item;
    }
  }

  return bestItem;
}

function extractCommentPitfallSupplement(item: ZhihuSearchItem): string {
  if (!Array.isArray(item.CommentInfoList) || item.CommentInfoList.length === 0) {
    return "";
  }
  const snippets: string[] = [];
  const seen = new Set<string>();
  for (const c of item.CommentInfoList) {
    const cleaned = cleanZhihuContentText(c?.Content || "");
    if (cleaned.length < 8) continue;
    if (/^(?:赞同|谢谢|感谢分享|收藏了|码住|插眼|蹲一个|太好了)[！!。.]*$/.test(cleaned)) {
      continue;
    }
    if (seen.has(cleaned)) continue;
    seen.add(cleaned);
    snippets.push(cleaned.slice(0, 80));
    if (snippets.length >= 3) break;
  }
  return snippets.join("；").slice(0, 180);
}

/**
 * 基于真实 searchZhihu 返回的 Items、评论区补充文本、可选补充的 question_answers 与 question_recommendations
 * 构建扎实可读的 TopicWorkspace
 */
export function buildLiveWorkspaceFromSearchItems(
  rawQuery: string,
  items: ZhihuSearchItem[],
  extraAnswerGroups: ExtraQuestionAnswerInput[] = [],
  recommendedQuestions: QuestionRecommendationItem[] = []
): TopicWorkspace {
  const cleanQuery = rawQuery.trim();
  const citations: Record<string, CitationItem> = {};
  const seenUrls = new Set<string>();
  const corpusEntries: Array<{
    cid: string;
    title: string;
    text: string;
    author: string;
    upvotes: number;
    url: string;
    isPromotional: boolean;
  }> = [];

  for (const item of items) {
    if (!item || !item.Url) continue;
    const normUrl = normalizeAnswerDedupUrl(item.Url);
    if (seenUrls.has(normUrl)) continue;

    const cleanedTitle = cleanZhihuTitle(item.Title) || `${cleanQuery}相关知乎讨论`;
    const cleanedBody = cleanZhihuContentText(item.ContentText);
    const commentSupplement = extractCommentPitfallSupplement(item);
    const enrichedText = commentSupplement
      ? `${cleanedBody}${cleanedBody ? " 评论区补充：" : ""}${commentSupplement}`
      : cleanedBody;

    if (!enrichedText && !cleanedTitle) continue;

    seenUrls.add(normUrl);
    const cid = `C${corpusEntries.length + 1}`;
    // 若无真实 EditTime 则置空字符串，绝不伪造当天日期
    const updatedDate = formatUnixSecondsToShanghaiDate(item.EditTime);

    const excerptSource =
      cleanedBody.length < 150 && commentSupplement ? enrichedText : cleanedBody || commentSupplement;
    const excerpt =
      excerptSource.length > 228
        ? `${excerptSource.slice(0, 226).replace(/[，、；：:\s]+$/, "")}…`
        : excerptSource;

    const cleanAuthor = cleanZhihuContentText(item.AuthorName || "知乎答主") || "知乎答主";
    const cleanBadge = cleanZhihuContentText(item.AuthorBadgeText || "");
    const promoVerdict = detectPromotionalSoftAd({
      title: cleanedTitle,
      text: enrichedText,
      authorName: cleanAuthor,
      authorBadge: cleanBadge
    });

    citations[cid] = {
      id: cid,
      title: `${cleanedTitle} - 知乎`,
      url: item.Url,
      authorName: cleanAuthor,
      authorBadge: cleanBadge,
      updatedAt: updatedDate,
      upvotes: item.VoteUpCount ?? 0,
      comments: item.CommentCount ?? 0,
      authorityLabel:
        item.ContentType === "Article"
          ? `知乎专栏 · 赞同 ${item.VoteUpCount ?? 0}`
          : `知乎回答 · 赞同 ${item.VoteUpCount ?? 0}`,
      excerpt,
      contentId: item.ContentID,
      contentType: item.ContentType
    };

    corpusEntries.push({
      cid,
      title: cleanedTitle,
      text: enrichedText,
      author: cleanAuthor,
      upvotes: item.VoteUpCount ?? 0,
      url: item.Url,
      isPromotional: promoVerdict.isPromotional
    });
  }

  // 合并补充来自 question_answers 的真实知乎问题实录回答（严禁编造假答主昵称与伪造当天日期）
  for (const group of extraAnswerGroups) {
    const qCleanTitle = cleanZhihuTitle(group.questionTitle) || `${cleanQuery}相关知乎问题`;
    for (const ans of group.items || []) {
      if (corpusEntries.length >= 46) break;
      if (!ans || !ans.Url) continue;
      const normUrl = normalizeAnswerDedupUrl(ans.Url);
      if (seenUrls.has(normUrl)) continue;

      const cleanedSummary = cleanZhihuContentText(ans.Summary || "");
      if (isLowQualityShortSnippet(cleanedSummary)) continue;

      seenUrls.add(normUrl);
      const cid = `C${corpusEntries.length + 1}`;
      const excerpt =
        cleanedSummary.length > 228
          ? `${cleanedSummary.slice(0, 226).replace(/[，、；：:\s]+$/, "")}…`
          : cleanedSummary;

      const honestAuthor = /匿名/.test(cleanedSummary)
        ? "知乎匿名/实录答主"
        : "知乎过来人答主";
      const promoVerdict = detectPromotionalSoftAd({
        title: qCleanTitle,
        text: cleanedSummary,
        authorName: honestAuthor
      });

      citations[cid] = {
        id: cid,
        title: `${qCleanTitle} - 知乎`,
        url: ans.Url.trim(),
        authorName: honestAuthor,
        authorBadge: "问题实录回答",
        updatedAt: "",
        upvotes: 0,
        comments: 0,
        authorityLabel: "知乎问题实录回答",
        excerpt,
        contentId: String(ans.ContentToken || ""),
        contentType: "Answer"
      };

      corpusEntries.push({
        cid,
        title: qCleanTitle,
        text: cleanedSummary,
        author: honestAuthor,
        upvotes: 0,
        url: ans.Url.trim(),
        isPromotional: promoVerdict.isPromotional
      });
    }
  }

  // 排序前排精选位：非推广软文优先，再按赞同数降序（保留全部真实记录与既有 citationId）
  const rankedEntries = [...corpusEntries].sort((a, b) => {
    if (a.isPromotional !== b.isPromotional) {
      return a.isPromotional ? 1 : -1;
    }
    return b.upvotes - a.upvotes;
  });

  const cids = rankedEntries.map((e) => e.cid);
  const fullCorpus = rankedEntries.map((e) => `${e.title} ${e.text}`).join(" ");
  const topicCategory = detectTopicCategory(cleanQuery, rankedEntries);
  const { useRules, painRules, isWindInstrument } = buildCategoryBucketRules(
    cleanQuery,
    topicCategory,
    fullCorpus
  );

  // 1. 单选互斥用途分桶：按每篇与各桶关键词重合度打分，确保真实差异化比例
  const useBucketMap = new Map<string, string[]>();
  useRules.forEach((r) => useBucketMap.set(r.id, []));

  for (const entry of rankedEntries) {
    const combined = `${entry.title} ${entry.text}`;
    let bestRule = useRules[0];
    let bestScore = -1;
    useRules.forEach((rule, rIdx) => {
      const globalRe = new RegExp(rule.pattern.source, "gi");
      const hits = (combined.match(globalRe) || []).length;
      const score = hits * 10 + (hits > 0 ? 3 - rIdx : 0);
      if (score > bestScore) {
        bestScore = score;
        bestRule = rule;
      }
    });
    useBucketMap.get(bestRule.id)?.push(entry.cid);
  }

  const useBuckets: ChartBucket[] = useRules
    .map((r) => ({
      id: r.id,
      label: r.label,
      summary: r.summary,
      citationIds: useBucketMap.get(r.id) || []
    }))
    .filter((b) => b.citationIds.length > 0)
    .sort((a, b) => b.citationIds.length - a.citationIds.length);

  // 2. 多选提及踩坑分桶：真实扫描每篇命中的痛点关键词
  const painBuckets: ChartBucket[] = painRules
    .map((r) => {
      const matched = rankedEntries
        .filter((e) => r.pattern.test(`${e.title} ${e.text}`))
        .map((e) => e.cid);
      return {
        id: r.id,
        label: r.label,
        summary: r.summary,
        citationIds: matched
      };
    })
    .filter((b) => b.citationIds.length > 0)
    .sort((a, b) => b.citationIds.length - a.citationIds.length);

  if (painBuckets.length === 0 && cids.length > 0) {
    painBuckets.push({
      id: "general_pitfall",
      label: `盲目跟风买错「${cleanQuery}」起步装备或跳过基础硬练难项`,
      summary: "多位知乎答主提醒先摸清基础门槛、用最小成本跑通入门动作",
      citationIds: cids.slice(0, Math.min(4, cids.length))
    });
  }

  // 3. 提取真实花费与入门时长（严格防幻觉版）
  const costAndDuration = extractCostAndDurationFromCorpus(
    cleanQuery,
    topicCategory,
    isWindInstrument,
    rankedEntries
  );

  const byUpvotes = rankedEntries;
  const topCids = byUpvotes.slice(0, Math.min(8, byUpvotes.length)).map((e) => e.cid);

  // 4. 挑选踩坑冷水原话 vs 跑通/练成原话（各最多 10 条，非软文优先）
  const pitfallPattern = /坑|别|不要|误区|难|吹不响|头晕|便宜|劣质|后悔|放弃|累|痛|骗|智商税|开裂|跑音/;
  const successPattern = /建议|方法|技巧|入门|先练|每天|坚持|调|选|月|学会|成功|经验|星期|小曲|成就感/;

  const dissuadeCandidates = rankedEntries.filter((e) =>
    pitfallPattern.test(`${e.title} ${e.text}`)
  );
  const disTarget = Math.min(10, Math.max(2, Math.floor(rankedEntries.length / 2)));
  const disPicked = [
    ...dissuadeCandidates,
    ...byUpvotes.filter((e) => !dissuadeCandidates.some((d) => d.cid === e.cid))
  ].slice(0, disTarget);
  const usedPerspectiveCids = new Set(disPicked.map((d) => d.cid));

  const sucCandidates = byUpvotes.filter(
    (e) => !usedPerspectiveCids.has(e.cid) && successPattern.test(`${e.title} ${e.text}`)
  );
  const fallbackSuc = byUpvotes.filter((e) => !usedPerspectiveCids.has(e.cid));
  const sucTarget = Math.min(10, Math.max(2, rankedEntries.length - disPicked.length));
  const sucPicked = [
    ...sucCandidates,
    ...fallbackSuc.filter((e) => !sucCandidates.some((s) => s.cid === e.cid))
  ].slice(0, sucTarget);
  if (sucPicked.length === 0 && byUpvotes[0]) {
    sucPicked.push(byUpvotes[0]);
  }

  const disTags = ["过来人防坑", "新手常栽", "真实冷水", "避坑实录", "前车之鉴"];
  const sucTags = ["上手窍门", "实战经验", "练成反馈", "过来人支招", "科学路径"];

  const dissuadeList: StancePerspectiveItem[] = disPicked.map((e, i) => ({
    stanceTag: disTags[i % disTags.length],
    authorRole: e.upvotes > 0 ? `知乎答主 @${e.author}（${e.upvotes} 赞）` : `知乎实录 @${e.author}`,
    point: pickBestDryQuote(e.text, pitfallPattern, 118),
    citationId: e.cid
  }));

  const succeededList: StancePerspectiveItem[] = sucPicked.map((e, i) => ({
    stanceTag: sucTags[i % sucTags.length],
    authorRole: e.upvotes > 0 ? `知乎答主 @${e.author}（${e.upvotes} 赞）` : `知乎实录 @${e.author}`,
    point: pickBestDryQuote(e.text, successPattern, 118),
    citationId: e.cid
  }));

  const matchCids = (re: RegExp, fallbackSlice: string[], maxCount = 8): string[] => {
    const matched = rankedEntries
      .filter((e) => re.test(`${e.title} ${e.text}`))
      .map((e) => e.cid);
    const merged = Array.from(new Set([...matched, ...fallbackSlice]));
    return merged.slice(0, maxCount);
  };

  // 5. 构建阶段定调、时间轴、选型对比、四步计划与直达出口
  const c1 = cids[0] || "C1";
  const c2 = cids[1] || c1;
  const c3 = cids[2] || c1;
  const c4 = cids[3] || c2;

  const stageLabel = isWindInstrument
    ? "零基础完全能学会 · 选支 F/G 调入门竹笛，每天练 20 分钟一两周能吹响简单旋律"
    : topicCategory === "personal_hobby"
      ? "零基础友好 · 避开劣质入门装备、每天抽 20–30 分钟慢练就能上手"
      : topicCategory === "monetize_industry"
        ? "告别盲目铺量 · 先看清平台规则与冷启动实情，小步试水最稳妥"
        : "免费工具好入门 · 重点在做出真作品，别光囤教程不动手";

  const oneYearTrendSummary = isWindInstrument
    ? `综合 ${cids.length} 篇知乎竹笛老手与自学者实话：新手最推荐从 F 调或 G 调苦竹笛起步（大小适中好按孔、不费气），头几天吹不响或有点头晕非常正常，找准嘴唇“风门”与贴好笛膜后，1–3 个月就能吹出好听的小曲。`
    : `综合本次实时翻检出的 ${cids.length} 篇知乎高赞回答与专栏：${pickBestDryQuote(byUpvotes[0]?.text || "", successPattern, 76)}`;

  const lateOrNotSummary =
    topicCategory === "personal_hobby"
      ? isWindInstrument
        ? "学吹笛子跟年龄一点关系都没有！知乎帖子里大量上班族和学生党零基础自学，只要别买几十块漏气劣质笛、别一上来硬吹大曲子，稳扎稳打都能吹响成曲。"
        : `培养「${cleanQuery}」这门爱好随时都能开始——不拼天赋也不赶红利，关键是挑对趁手入门装备、把每天 20 分钟的小练习养成习惯。`
      : `现在学「${cleanQuery}」靠信息差躺赚肯定没戏了，但只要跳过高价速成班、老老实实做出真实案例，依然有稳定的用武之地。`;

  const milestones: TimelineMilestone[] = isWindInstrument
    ? [
        {
          period: "第 1–2 周：贴笛膜与找口风吹响",
          title: "选好 F/G 调笛，学会贴出细密笛膜纹并吹响筒音",
          barrierShift: "刚开始嘴唇找不准角度容易漏气头晕，对着镜子调准风门位置、每次练 15 分钟歇一歇",
          citationIds: matchCids(/笛膜|吹响|风门|口风|头晕|F调|G调/i, [c1, c2], 6)
        },
        {
          period: "第 3–6 周：筒音作 5 音阶与长音稳气",
          title: "六个指孔按严不漏风，平吹与超吹切换顺畅",
          barrierShift: "手指肚自然盖严音孔，每天先吹 10 分钟长音稳住气息，高音靠缩小风门而不是死命猛吹",
          citationIds: matchCids(/长音|气息|指孔|筒音|音阶|高音/, [c2, c3], 6)
        },
        {
          period: "第 2–3 个月：吹下第一首完整小曲",
          title: "跟慢速伴奏加进单吐与连音，完整吹出《沧海一声笑》等入门曲",
          barrierShift: "从能吹响单音过渡到气息连贯不断句，录一段音频听听音准与节奏",
          citationIds: matchCids(/曲|歌|伴奏|单吐|连音|月|星期/, [c3, c4], 6)
        }
      ]
    : topicCategory === "personal_hobby"
      ? [
          {
            period: "第 1–2 周：摸熟装备与基础姿势",
            title: "配齐高性价比入门装备，把最基础的握持/发声动作做标准",
            barrierShift: "先养成每天固定碰 15–20 分钟的习惯，不贪多求快",
            citationIds: matchCids(/入门|新手|买|选|姿势|第一/, [c1, c2], 6)
          },
          {
            period: "第 3–6 周：核心基本功顺畅衔接",
            title: "攻克新手最容易卡壳的 2–3 个基础动作，建立节奏感",
            barrierShift: "度过最初的生疏酸痛期，做出第一小段能听能看的练习片段",
            citationIds: matchCids(/基本功|练习|动作|节奏|技巧/, [c2, c3], 6)
          },
          {
            period: "第 2–3 个月：完成人生第一件完整作品",
            title: "跟着喜欢的入门曲目/案例从头到尾完整跑通",
            barrierShift: "用作品驱动后续练习，越练越有成就感",
            citationIds: matchCids(/作品|曲|月|坚持|成就感/, [c3, c4], 6)
          }
        ]
      : [
          {
            period: "第 1 阶段：零成本摸清底线",
            title: "看透过来人踩坑账单，装好免费基础工具跑通最小操作",
            barrierShift: "一分冤枉钱不花，先验证自己能不能耐住性子做完第一个成品",
            citationIds: matchCids(/新手|入门|免费|工具|避坑/, [c1, c2], 6)
          },
          {
            period: "第 2 阶段：拆解标杆攒代表作",
            title: "对标高赞真实案例模仿打磨 3 份拿得出手的作品",
            barrierShift: "告别纸上谈兵，用看得见的成品代替空口简历",
            citationIds: matchCids(/案例|作品|拆解|实战|练习/, [c2, c3], 6)
          },
          {
            period: "第 3 阶段：小步试水反馈迭代",
            title: "上真实平台发布或对接一手需求，按数据复盘改进",
            barrierShift: "稳住固定产出节奏，慢慢跑通正向回报",
            citationIds: matchCids(/平台|接单|收益|客户|数据|复盘/, [c3, c4], 6)
          }
        ];

  const channels: DomesticChannelItem[] = isWindInstrument
    ? [
        {
          platformName: "起步调式怎么选：优先 F 调或 G 调苦竹梆笛",
          channelRole: "知乎老笛友公认最适合成年零基础的第一支笛子规格",
          coldStartDifficulty: "低（管身适中好按孔、省气易吹响）",
          monetizationModes: ["日常流行小曲", "古风入门曲", "长音基本功"],
          rulesAndTips:
            "手偏小或女生优先选 G 调，手正常或喜欢温润一点选 F 调；千万别一上来买又粗又长的 C 调/D 调曲笛，手指跨不开很容易劝退。",
          citationIds: matchCids(/F调|G调|什么调|苦竹|紫竹|价位|买/i, [c1, c2, c3], 8)
        },
        {
          platformName: "学法怎么挑：知乎图文指法表 + 免费慢速示范视频",
          channelRole: "前 1–2 个月零学费自检口风、贴膜与筒音作 5 指法",
          coldStartDifficulty: "低至中（对着镜子练风门最直观）",
          monetizationModes: ["零学费试水", "随时跟伴奏慢练"],
          rulesAndTips:
            "先拿笛头或笔帽练“吹凉热汤”的平吹口风，吹响单音再贴笛膜上指法；别同时刷十几个不同流派的视频把自己看晕。",
          citationIds: matchCids(/自学|视频|指法|笛膜|口风|入门/, [c1, c4], 8)
        },
        {
          platformName: "进阶纠偏：找同城民乐老师上几节口风/气息小课",
          channelRole: "卡在高音吹不上去、杂音大时当面点拨最省时间",
          coldStartDifficulty: "中（确认能坚持每天吹再去按节付费）",
          monetizationModes: ["纠正耸肩憋气", "吐音连音进阶"],
          rulesAndTips:
            "不用一上来买几千上万的长期课包，找正经音乐学院出身或口碑老师点拨两三次口风和贴膜手法就很管用。",
          citationIds: matchCids(/老师|气息|高音|专业|基本功|三年/, [c2, c4], 8)
        }
      ]
    : rankedEntries.slice(0, 3).map((e, idx) => ({
        platformName: conciseText(e.title, 22),
        channelRole: `来自知乎答主 @${e.author}${e.upvotes > 0 ? `（${e.upvotes} 赞）` : ""}的一线实操拆解`,
        coldStartDifficulty: idx === 0 ? "低（适合新手切入）" : "中（需持续练习）",
        monetizationModes:
          topicCategory === "personal_hobby"
            ? ["自娱体验", "扎实基本功"]
            : ["低成本试水", "作品积累"],
        rulesAndTips: pickBestDryQuote(e.text, undefined, 68),
        citationIds: Array.from(new Set([e.cid, ...cids.slice(idx * 2, idx * 2 + 4)]))
      }));

  const knowledgeNodes: KnowledgeNodeItem[] = isWindInstrument
    ? [
        {
          id: "live-k1",
          stage: "foundation",
          stageLabel: "第 1 步 · 选笛贴膜",
          title: "挑一支百元级 F/G 调苦竹笛，学会用阿胶贴出细褶笛膜",
          priority: "core_80",
          targetTags: ["hobby", "side_hustle", "career"],
          budgetTags: ["zero", "paid"],
          estimatedMinutes: 25,
          microActionByTime: {
            "10min": "确认手头或准备入手的笛子是 F 调或 G 调（手小选 G 调），避开几十块没调过音准的旅游纪念笛。",
            "30min": "看一遍贴笛膜示范：把笛膜裁成小方块，抹薄薄一层阿胶或白芨，两手往左右轻拉贴出均匀细横纹。",
            "60min_plus": "用手指肚轻轻按揉笛膜边缘让它松紧适中，试吹一下确认声音清脆不发劈、不发闷。"
          },
          citationIds: matchCids(/笛膜|F调|G调|买|选|苦竹/i, [c1, c2], 6)
        },
        {
          id: "live-k2",
          stage: "core_skill",
          stageLabel: "第 2 步 · 找准口风",
          title: "对着镜子练“微笑平吹”风门，轻松吹响干净的第一个音",
          priority: "core_80",
          targetTags: ["hobby", "side_hustle", "career"],
          budgetTags: ["zero", "paid"],
          estimatedMinutes: 30,
          microActionByTime: {
            "10min": "先不按孔，下唇轻贴吹孔边缘盖住约四分之一，像吹凉热茶一样把气聚成细束斜往下吹响空管音。",
            "30min": "对着镜子检查嘴角微收、别鼓腮帮子，吹 5 秒歇 3 秒，防止换气太猛头晕。",
            "60min_plus": "从上往下依次用指肚按严第 6、5、4 孔，练到每按下一孔音高都干净稳定不漏风。"
          },
          citationIds: matchCids(/口风|风门|吹响|吹出|头晕|嘴/, [c1, c3], 6)
        },
        {
          id: "live-k3",
          stage: "workflow",
          stageLabel: "第 3 步 · 音阶长音",
          title: "练熟「筒音作 5」中低音阶，用慢速长音把气息稳住",
          priority: "core_80",
          targetTags: ["hobby", "side_hustle", "career"],
          budgetTags: ["zero", "paid"],
          estimatedMinutes: 35,
          microActionByTime: {
            "10min": "对照「筒音作 5」指法图，把低音 5、6、7 到中音 1、2、3、5 慢速连吹两遍，确保手指不翘太高。",
            "30min": "打开手机免费调音器和节拍器，每个音稳稳吹够 4 拍长音，练出平直不发抖的笛声。",
            "60min_plus": "尝试把风门稍微缩小、气流加快一点点，不靠蛮力优雅切换中音与高音区。"
          },
          citationIds: matchCids(/筒音|音阶|长音|气息|基本功/, [c2, c3], 6)
        },
        {
          id: "live-k4",
          stage: "delivery",
          stageLabel: "第 4 步 · 吹首支曲",
          title: "挑一首慢速入门曲（如《小星星》《沧海一声笑》），录下第一首作品",
          priority: "elective",
          targetTags: ["hobby", "side_hustle", "career"],
          budgetTags: ["zero", "paid"],
          estimatedMinutes: 40,
          microActionByTime: {
            "10min": "选一份标好换气符号「∨」的简谱入门曲，先不拿笛子，打着拍子把简谱唱熟。",
            "30min": "放慢一半速度分句吹奏，把最容易卡壳的换指小节单独拎出来慢练 10 遍。",
            "60min_plus": "跟着慢速伴奏用手机完整录下你的第一首竹笛曲，发给同好或留作满月纪念！"
          },
          citationIds: matchCids(/小星星|曲|歌|成就感|坚持|三年/, [c3, c4], 6)
        }
      ]
    : [
        {
          id: "live-k1",
          stage: "foundation",
          stageLabel: "第 1 步 · 摸清底线",
          title: `花 20 分钟看完知乎高赞防坑帖，备好「${cleanQuery}」最小起步装备`,
          priority: "core_80",
          targetTags: ["hobby", "side_hustle", "career"],
          budgetTags: ["zero", "paid"],
          estimatedMinutes: 25,
          microActionByTime: {
            "10min": "点开本页下方的 2 篇高赞知乎原帖，记下过来人反复提醒千万别买的坑货或弯路。",
            "30min": "按答主推荐的新手性价比档位准备好基础工具/装备，先不买任何昂贵进阶配件。",
            "60min_plus": "整理一份适合你自己的起步清单与每周固定练习时段，彻底关掉贩卖焦虑的营销号。"
          },
          citationIds: [c1, c2]
        },
        {
          id: "live-k2",
          stage: "core_skill",
          stageLabel: "第 2 步 · 首次上手",
          title: "照着最基础的入门示范，完成第一次 15 分钟标准动作体验",
          priority: "core_80",
          targetTags: ["hobby", "side_hustle", "career"],
          budgetTags: ["zero", "paid"],
          estimatedMinutes: 35,
          microActionByTime: {
            "10min": "只盯准第 1 个核心基础动作慢速模仿，不求快，先把姿势和发力找准。",
            "30min": "跟着免费入门示范完整跟练一遍基础流程，拿手机拍下来对照检查动作细节。",
            "60min_plus": "把最生疏的衔接动作拆出来慢练 20 分钟，找到顺畅不别扭的手感。"
          },
          citationIds: [c2, c3]
        },
        {
          id: "live-k3",
          stage: "workflow",
          stageLabel: "第 3 步 · 稳住节奏",
          title: "固定每周 3 次练习小目标，攻克新手最常卡壳的难点",
          priority: "core_80",
          targetTags: ["hobby", "side_hustle", "career"],
          budgetTags: ["zero", "paid"],
          estimatedMinutes: 40,
          microActionByTime: {
            "10min": "把下周准备练的 3 个固定时段写进手机日历提醒，每次只解决一个小问题。",
            "30min": "针对练的时候遇到的杂音/卡壳点，回知乎搜具体关键词对照过来人的解法。",
            "60min_plus": "连续不间断完成一整组连贯基础练习，检验稳定度。"
          },
          citationIds: [c3, c4]
        },
        {
          id: "live-k4",
          stage: "delivery",
          stageLabel: "第 4 步 · 首件作品",
          title: "独立完成你的第一个完整小作品，或带着具体问题请教同好",
          priority: "elective",
          targetTags: ["hobby", "side_hustle", "career"],
          budgetTags: ["zero", "paid"],
          estimatedMinutes: 45,
          microActionByTime: {
            "10min": "挑一个难度最低、自己最喜欢的入门小目标作为你的“首秀作品”。",
            "30min": "从头到尾不中断地跑通一遍，哪怕有点小瑕疵也先完整做出来。",
            "60min_plus": "保存好第一份成果留作纪念，若有拿不准的细节，复制 05 版的提问草稿去知乎请教老手。"
          },
          citationIds: [c1, c4]
        }
      ];

  const safeEquipUrl = buildSafeZhihuSearchUrl(`${cleanQuery} 新手 入门 推荐 避坑`);
  const safePracticeUrl = buildSafeZhihuSearchUrl(`${cleanQuery} 零基础 自学 教程`);
  const safeQuestionUrl = buildSafeZhihuSearchUrl(`${cleanQuery} 初学者 建议`);
  const safeFirstWorkUrl = buildSafeZhihuSearchUrl(`${cleanQuery} 入门 第一首 经验`);

  const domesticTools: DomesticToolItem[] = isWindInstrument
    ? [
        {
          name: "F 调 / G 调苦竹两节入门笛（正规老牌基础款）",
          domesticAccess: "国内民乐老店与线上旗舰店直购，百元级即可到手",
          pricingTier: "paid",
          difficulty: "低（新手首选调式）",
          bestFor: "成年零基础练气息、筒音作 5 音阶与吹奏流行/古风入门曲，避开几十块劣质笛",
          recommendedForBudget: ["zero", "paid"],
          officialUrl: byUpvotes[0]?.url || safeEquipUrl,
          citationIds: [c1, c2]
        },
        {
          name: "免费手机校音器 & 节拍器 App（如调音器极速版）",
          domesticAccess: "国内各大手机应用商店免费安装，开麦即测音准",
          pricingTier: "free",
          difficulty: "极低",
          bestFor: "每天吹长音时盯着指针看气息稳不稳、核对两节铜插口有没有插紧跑音",
          recommendedForBudget: ["zero", "paid"],
          officialUrl: safeEquipUrl,
          citationIds: [c2, c3]
        },
        {
          name: "天然苇膜 + 固体阿胶/白芨贴膜小工具",
          domesticAccess: "买笛通常附赠，备用几块钱一包",
          pricingTier: "free",
          difficulty: "低（练两三次即熟）",
          bestFor: "贴出均匀细密横纹，让竹笛发出清亮悠扬的共鸣音色",
          recommendedForBudget: ["zero", "paid"],
          officialUrl: byUpvotes[1]?.url || safePracticeUrl,
          citationIds: [c1, c3]
        }
      ]
    : [
        {
          name: `知乎答主实测推荐的「${cleanQuery}」高性价比起步装备/工具`,
          domesticAccess: "国内常规渠道直连可用，无需复杂折腾",
          pricingTier: topicCategory === "personal_hobby" ? "freemium" : "free",
          difficulty: "低",
          bestFor: `先用最小预算跑通「${cleanQuery}」前四周基础练习，确认能坚持再按需升级`,
          recommendedForBudget: ["zero", "paid"],
          officialUrl: byUpvotes[0]?.url || safeEquipUrl,
          citationIds: [c1, c2]
        },
        {
          name: `「${cleanQuery}」知乎站内免费图文谱例与避坑合集`,
          domesticAccess: "知乎站内直接翻阅收藏",
          pricingTier: "free",
          difficulty: "极低",
          bestFor: "遇到姿势、规格或流程卡壳时随时对照多位老手的实拍解答",
          recommendedForBudget: ["zero", "paid"],
          officialUrl: safePracticeUrl,
          citationIds: [c3, c4]
        }
      ];

  const slangList: SlangItem[] = isWindInstrument
    ? [
        {
          term: "F 调与 G 调怎么选",
          plainMeaning:
            "竹笛管身越短音越高、指孔间距越密。G 调比 F 调稍短一点点，手偏小的女生或青少年选 G 调最轻松；手正常选 F 调音色更温润醇厚，两者都是公认最佳入门调。",
          contextQuote: pickBestDryQuote(fullCorpus, /F调|G调|什么调/i, 66),
          citationIds: [c1, c2]
        },
        {
          term: "风门与口风",
          plainMeaning:
            "风门指吹笛时上下嘴唇中间留出的透气小孔；口风指气息吹出的力度与角度。不是力气越大越响，把气聚成细束对准吹孔外沿斜劈下去才省气好听。",
          contextQuote: pickBestDryQuote(fullCorpus, /风门|口风|气息/, 66),
          citationIds: [c2, c3]
        },
        {
          term: "筒音作 5",
          plainMeaning:
            "把竹笛六个按音孔全部按严实吹出来的那个音当作低音「5（Sol）」，这是新手最常用、能吹绝大多数流行与古风歌的基础指法。",
          contextQuote: pickBestDryQuote(fullCorpus, /筒音|指法|音阶/, 66),
          citationIds: [c3, c4]
        }
      ]
    : rankedEntries.slice(0, 3).map((e, idx) => ({
        term: idx === 0 ? "新手起步共识" : idx === 1 ? "装备挑选要点" : "坚持下来窍门",
        plainMeaning: pickBestDryQuote(e.text, successPattern, 80),
        contextQuote: conciseText(e.title, 42),
        citationIds: [e.cid]
      }));

  // 05 版交流出口：优先填入实接的知乎推荐待答问题卡 + 高赞原帖对应知乎问题 + 兜底站内搜索
  const communityEntries: Array<{ type: string; title: string; url: string; note: string }> = [];
  const seenCommunityUrls = new Set<string>();

  for (const rec of recommendedQuestions || []) {
    if (!rec?.Url || !rec?.Title) continue;
    const cleanRecUrl = rec.Url.trim();
    if (!/^https:\/\/www\.zhihu\.com\/question\/\d+/i.test(cleanRecUrl)) continue;
    const dedup = normalizeAnswerDedupUrl(cleanRecUrl);
    if (seenCommunityUrls.has(dedup)) continue;
    seenCommunityUrls.add(dedup);
    communityEntries.push({
      type: "知乎推荐待答",
      title: cleanZhihuTitle(rec.Title),
      url: cleanRecUrl,
      note: "来自知乎问题推荐真实热问：可点进围观同好解答，也可直接写下你的入门实测"
    });
    if (communityEntries.length >= 2) break;
  }

  for (const e of rankedEntries) {
    if (communityEntries.length >= 3) break;
    if (!e.url.includes("/question/")) continue;
    const qUrl = e.url.replace(/\/answer\/\d+.*$/, "");
    const dedup = normalizeAnswerDedupUrl(qUrl);
    if (seenCommunityUrls.has(dedup)) continue;
    seenCommunityUrls.add(dedup);
    communityEntries.push({
      type: "知乎真实问答",
      title: e.title,
      url: qUrl,
      note: "点进去看该问题下所有同好与前辈的讨论，也可直接写回答或提问"
    });
  }

  if (communityEntries.length < 4) {
    communityEntries.push({
      type: "知乎同好讨论",
      title: `去知乎搜「${cleanQuery} 初学者建议」参与讨论或提问`,
      url: safeQuestionUrl,
      note: "复制右边的提问草稿，直接去知乎向过来人请教"
    });
  }

  return demotePromotionalCitationsInWorkspace({
    meta: {
      topicId: `live-${normalizeLiveQueryKey(cleanQuery).slice(0, 24)}`,
      query: cleanQuery,
      dataSourceMode: "live",
      generatedAt: new Date().toISOString(),
      sampleSize: cids.length,
      disclaimer: `已从知乎实时翻检 ${cids.length} 篇真实高赞回答与专栏现算生成，点任意原帖卡片可直达知乎原文`
    },
    routing: {
      topicCategory,
      intentType: topicCategory === "monetize_industry" ? "industry" : "skill",
      activePerspective: topicCategory === "monetize_industry" ? "industry" : "skill",
      primaryNode: {
        id: `live-${normalizeLiveQueryKey(cleanQuery)}`,
        label: cleanQuery,
        type: topicCategory === "monetize_industry" ? "industry" : "skill"
      },
      relatedNodes:
        topicCategory === "personal_hobby"
          ? [{ id: "guitar", label: "零基础学吉他", type: "skill" }]
          : [
              { id: "self-media", label: "做自媒体", type: "industry" },
              { id: "video-editing", label: "学视频剪辑", type: "skill" }
            ],
      ambiguityHint: `本页已根据「${cleanQuery}」实时搜出的 ${cids.length} 篇知乎过来人真帖自动整理，下方直接附上答主原话与原帖链接。`
    },
    understand: {
      stageAssessment: {
        stageLabel,
        oneYearTrendSummary,
        citationIds: topCids
      },
      useCasesChart: {
        sampleSize: cids.length,
        countingMode: "exclusive_primary_use",
        buckets: useBuckets
      },
      timeline: {
        lateOrNotSummary,
        milestones
      },
      domesticChannels: channels,
      feedbackPanel: {
        painPointsChart: {
          sampleSize: cids.length,
          countingMode: "multi_mention_per_sample",
          buckets: painBuckets
        },
        costAndDuration,
        perspectives: {
          dissuade: dissuadeList,
          succeeded: succeededList
        },
        eraContrast: {
          earlyBonus: [
            {
              yearLabel:
                topicCategory === "personal_hobby" ? "纯自己瞎琢磨常踩的坑" : "早年粗放做法",
              point:
                dissuadeList[0]?.point ||
                "一上来不看基础规格乱买装备、死磕高难度动作，很容易半途放弃。",
              citationId: dissuadeList[0]?.citationId || c1
            }
          ],
          recentOneYear: [
            {
              yearLabel:
                topicCategory === "personal_hobby" ? "跟着过来人顺序科学练" : "近一年实操共识",
              point:
                succeededList[0]?.point ||
                "挑对顺手入门款，每天 20 分钟从最简单的入门曲目/小目标跑通正反馈。",
              citationId: succeededList[0]?.citationId || c2
            }
          ]
        }
      },
      entryDecision: {
        suitableFor:
          topicCategory === "personal_hobby"
            ? [
                `真心喜欢「${cleanQuery}」的声音或作品，愿意每天抽出 15–30 分钟安静练一小段的人`,
                "听过来人劝：先买百元级合规入门款试水、不贪几十块劣质玩具货的人",
                "能接受头两周动作生疏，愿意跟着慢速节拍一步步来的普通人"
              ]
            : [
                "愿意先用零成本或最小投入动手做出第 1 个成品再谈后续的人",
                "能耐住前期冷启动，每周固定抽出几小时稳定推进的实干派"
              ],
        unsuitableFor:
          topicCategory === "personal_hobby"
            ? [
                "指望买回来当天不练基本功就能吹弹高难度名曲的急性子",
                "贪便宜买几十块音不准劣质器材，或一上来砸几千块买顶配吃灰的人"
              ]
            : [
                "自己还没动手试过，就想掏几千上万报“速成包赚班”的人",
                "只收藏教程从不实操、指望三天速成的人"
              ],
        bridgePrompt:
          topicCategory === "personal_hobby"
            ? "看完过来人实话心里有底了？去 04 版定一份你每天能轻松坚持的练习表"
            : "摸清真实底线后想动手试试？去 04 版生成你的四步起步计划"
      }
    },
    enter: {
      knowledgeNodes,
      customizerRules: {
        icebreakerTemplate:
          topicCategory === "personal_hobby"
            ? "各位同好前辈好！我是{levelLabel}，每周大概能抽出{weeklyHours}小时练习，装备预算打算在{budgetLabel}，学「{topicLabel}」主要是想{goalLabel}。看完知乎上的经验贴后，我准备先从「{firstCoreNode}」开始练，想请教大家新手头一个月最该注意哪个细节？"
            : "各位前辈好！我是{levelLabel}，每周能抽出{weeklyHours}小时，预算在{budgetLabel}，主要是想{goalLabel}。看完知乎关于「{topicLabel}」的讨论后，我打算先做「{firstCoreNode}」，想请教新手起步最容易栽在什么坑里？"
      },
      domesticTools,
      slangAndCases: {
        slang: slangList,
        benchmarks: byUpvotes.slice(0, 2).map((e) => ({
          nameOrWork: `${e.title}（@${e.author} · ${e.upvotes} 赞）`,
          whyLearn: pickBestDryQuote(e.text, successPattern, 58),
          zhihuUrl: e.url,
          citationIds: [e.cid]
        }))
      },
      directExits: {
        learn: {
          zhihuPriority: byUpvotes.slice(0, 3).map((e) => ({
            title: `${e.title}（@${e.author}）`,
            url: e.url,
            citationId: e.cid
          })),
          externalToolSupplement: [
            {
              title: `去知乎搜更多：「${cleanQuery}」零基础入门教程与装备避坑`,
              note: "直达知乎站内搜索结果页对照更多实测帖",
              url: safePracticeUrl
            }
          ]
        },
        community: {
          zhihuCirclesAndCreators: communityEntries.slice(0, 4)
        },
        applyAndEarn: [
          {
            title: byUpvotes[0]
              ? `${byUpvotes[0].title}（@${byUpvotes[0].author}）`
              : `去知乎看「${cleanQuery}」过来人首个作品经验`,
            purpose:
              topicCategory === "personal_hobby"
                ? "对照过来人练出第一首/第一件作品的真实进度与录音自检方法"
                : "核对真实实操门槛与防坑细节",
            entryUrl: byUpvotes[0]?.url || safeFirstWorkUrl,
            ruleCitationId: byUpvotes[0]?.cid || c1
          }
        ]
      }
    },
    citations
  });
}

function conciseText(s: string, maxLen: number): string {
  const clean = s.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

/**
 * 构建诚实留白防幻觉示例（用于「水下考古摄影」空态演示，或配额耗尽/0结果优雅降级）：
 * - 日期动态取东八区（Asia/Shanghai）当天 YYYY-MM-DD；
 * - 诚实留白态 sampleSize: 0，用途与痛点图表 buckets 置空，严禁把 4 张搜索引导卡当成 4 篇真帖算出 75%/25% 假占比！
 */
export function buildHonestFallbackWorkspace(
  query: string,
  reasonKind: "cold_demo" | "quota_exhausted" | "empty_search" = "cold_demo"
): TopicWorkspace {
  const cleanQuery = query.trim() || "水下考古摄影";
  const todayShanghai = getShanghaiTodayDate();
  const safeBaseSearch = buildSafeZhihuSearchUrl(cleanQuery);
  const safePitfallSearch = buildSafeZhihuSearchUrl(`${cleanQuery} 入门 避坑`);
  const safePracticeSearch = buildSafeZhihuSearchUrl(`${cleanQuery} 零基础 怎么学`);
  const safeCommunitySearch = buildSafeZhihuSearchUrl(`${cleanQuery} 真实体验`);

  const category = detectTopicCategory(cleanQuery, []);

  const reasonHeadline =
    reasonKind === "quota_exhausted"
      ? "今日试用搜索次数已用完 · 已为你备好知乎站内直达检索入口"
      : reasonKind === "empty_search"
        ? "知乎暂未检出足够实操帖 · 诚实留白不瞎编数据"
        : "极小众方向样本较少 · 缺乏统一共识的花费与周数诚实留白";

  const reasonDetail =
    reasonKind === "quota_exhausted"
      ? `今日开放接口的实时搜索试用额度已用完，为严守“绝不凭空瞎编知乎答主与百分比”的原则，这里为你生成了「${cleanQuery}」的知乎站内直达搜索卡，点下方链接就能直接去知乎看真帖。`
      : reasonKind === "empty_search"
        ? `当前在知乎暂未搜到足够支撑统计的「${cleanQuery}」实操长帖；宁可诚实留白，也绝不拿大模型编造假报价和假工时忽悠你。`
        : `「${cleanQuery}」属于极小众专业方向，不同场地与资质开销差距极大；本页自动加盖「样本暂缺 · 拒绝编造」红章，并提供知乎站内直达搜索入口。`;

  const citations: Record<string, CitationItem> = {
    C1: {
      id: "C1",
      title: `去知乎搜索：「${cleanQuery}」真实入门经验与现状讨论`,
      url: safeBaseSearch,
      authorName: "知乎站内直达检索",
      authorBadge: "防瞎编安全入口",
      updatedAt: todayShanghai,
      upvotes: 0,
      comments: 0,
      authorityLabel: "站内实搜入口",
      excerpt: reasonDetail
    },
    C2: {
      id: "C2",
      title: `去知乎搜索：「${cleanQuery}」新手常见踩坑与劝退提醒`,
      url: safePitfallSearch,
      authorName: "知乎站内直达检索",
      authorBadge: "防瞎编安全入口",
      updatedAt: todayShanghai,
      upvotes: 0,
      comments: 0,
      authorityLabel: "站内实搜入口",
      excerpt: "买贵重装备或报班前，建议先点此去知乎搜一下过来人最近一年踩过的真坑。"
    },
    C3: {
      id: "C3",
      title: `去知乎搜索：「${cleanQuery}」零基础需要准备什么条件`,
      url: safePracticeSearch,
      authorName: "知乎站内直达检索",
      authorBadge: "防瞎编安全入口",
      updatedAt: todayShanghai,
      upvotes: 0,
      comments: 0,
      authorityLabel: "站内实搜入口",
      excerpt: "先花十来分钟查清硬性准入条件和安全规矩，别盲目囤一堆吃灰器材。"
    },
    C4: {
      id: "C4",
      title: `去知乎搜索：「${cleanQuery}」一线玩家与从业者真实体验`,
      url: safeCommunitySearch,
      authorName: "知乎站内直达检索",
      authorBadge: "防瞎编安全入口",
      updatedAt: todayShanghai,
      upvotes: 0,
      comments: 0,
      authorityLabel: "站内实搜入口",
      excerpt: "小众方向个体差异大，建议复制 05 版的提问草稿直接去知乎问问行家。"
    }
  };

  return {
    meta: {
      topicId: `cold-${encodeURIComponent(cleanQuery).slice(0, 24)}`,
      query: cleanQuery,
      dataSourceMode: "search_fallback",
      generatedAt: new Date().toISOString(),
      sampleSize: 0,
      disclaimer: reasonHeadline,
      aiRefinement: {
        usedLlm: false,
        model: "deterministic-fallback",
        mode: "deterministic_fallback",
        fallbackReason: reasonKind
      }
    },
    routing: {
      topicCategory: category,
      intentType: category === "monetize_industry" ? "industry" : "skill",
      activePerspective: category === "monetize_industry" ? "industry" : "skill",
      primaryNode: { id: "cold-topic", label: cleanQuery, type: "skill" },
      relatedNodes: [
        { id: "self-media", label: "做自媒体", type: "industry" },
        { id: "video-editing", label: "学视频剪辑", type: "skill" },
        { id: "guitar", label: "零基础学吉他", type: "skill" }
      ],
      ambiguityHint: reasonHeadline
    },
    understand: {
      stageAssessment: {
        stageLabel: reasonHeadline,
        oneYearTrendSummary: reasonDetail,
        citationIds: ["C1", "C2"]
      },
      useCasesChart: {
        sampleSize: 0,
        countingMode: "exclusive_primary_use",
        buckets: []
      },
      timeline: {
        lateOrNotSummary:
          "小众方向不讲什么“风口晚不晚”，关键是查清安全底线、合规要求和手头预算够不够支撑。",
        milestones: [
          {
            period: "第一步：先查门槛",
            title: "公开系统教程较少，先在知乎翻看行家经验贴",
            barrierShift: "搞清楚需要什么场地、资质或基础体能/设备条件",
            citationIds: ["C1", "C3"]
          },
          {
            period: "第二步：低成本试水",
            title: "不买昂贵全套装备，先做一次体验或向老手请教",
            barrierShift: "用最小代价试出自己是不是真喜欢",
            citationIds: ["C2", "C4"]
          }
        ]
      },
      domesticChannels: [
        {
          platformName: "知乎问答与行家专栏检索",
          channelRole: "翻看实名玩家的一手避坑记录，避免被营销软文忽悠",
          coldStartDifficulty: "低（直接点右侧链接去搜）",
          monetizationModes: ["查清真实开销", "找同好行家"],
          rulesAndTips: "优先看带实拍图和具体花销明细的回答，别轻信无资质速成班。",
          citationIds: ["C1", "C2"]
        },
        {
          platformName: "正规协会 / 高校公开资料与线下单次体验",
          channelRole: "核实安全规范与准入要求，不急着买重装备",
          coldStartDifficulty: "中（视具体场地条件而定）",
          monetizationModes: ["单次体验试水", "安全规范入门"],
          rulesAndTips: "没上过体验课之前，千万别一上来花大几千买齐顶配器材。",
          citationIds: ["C3", "C4"]
        }
      ],
      feedbackPanel: {
        painPointsChart: {
          sampleSize: 0,
          countingMode: "multi_mention_per_sample",
          buckets: []
        },
        costAndDuration: {
          isAvailable: false,
          moneyRangeText: "",
          durationHoursMin: null,
          durationHoursMax: null,
          durationNote: "当前样本不足以算出靠谱的花费与周数区间，诚实留白不编造",
          citationIds: []
        },
        perspectives: {
          dissuade: [
            {
              stanceTag: "防坑提醒",
              authorRole: "诚实防幻觉保护",
              point: `了解「${cleanQuery}」最忌一上来砸重金买齐装备，先点知乎搜索核实真实安全门槛与日常开销。`,
              citationId: "C2"
            }
          ],
          succeeded: [
            {
              stanceTag: "稳妥做法",
              authorRole: "低成本探路建议",
              point:
                "先花 10 分钟去知乎看 5 篇过来人实录，把具体疑问填进提问草稿礼貌请教行家，试错成本为零。",
              citationId: "C3"
            }
          ]
        },
        eraContrast: {
          earlyBonus: [
            {
              yearLabel: "盲目冲动入坑",
              point: "光看酷炫视频就冲动下单买器材，结果场地或时间条件根本不允许。",
              citationId: "C2"
            }
          ],
          recentOneYear: [
            {
              yearLabel: "先搜真话再动手",
              point: "先在知乎搜清准入条件与过来人后悔点，单次体验合适再慢慢添置装备。",
              citationId: "C3"
            }
          ]
        }
      },
      entryDecision: {
        suitableFor: [
          "愿意先花点时间去知乎翻看一手经验帖、把安全底线摸清的人",
          "坚持先低成本体验一次再决定买不买器材的理性派"
        ],
        unsuitableFor: ["还没搞清基本条件就冲动买高价器材或报无资质班的人"],
        bridgePrompt: "想去知乎搜搜看或直接问行家？去 04 和 05 版拿现成的提问草稿"
      }
    },
    enter: {
      knowledgeNodes: [
        {
          id: "ck1",
          stage: "foundation",
          stageLabel: "第 1 步 · 搜真话",
          title: `去知乎搜「${cleanQuery} 入门 避坑」，先看 3 篇过来人实录`,
          priority: "core_80",
          targetTags: ["hobby", "side_hustle", "career"],
          budgetTags: ["zero", "paid"],
          estimatedMinutes: 15,
          microActionByTime: {
            "10min": "点开本页的知乎搜索直达卡，翻看排在前 3 位的实名答主怎么说。",
            "30min": "把多位答主共同提到的硬性门槛和“千万别买”记在手机备忘录里。",
            "60min_plus": "对比不同答主说的起步花销，划掉明显的广告软文。"
          },
          citationIds: ["C1", "C2"]
        },
        {
          id: "ck2",
          stage: "core_skill",
          stageLabel: "第 2 步 · 零买试水",
          title: "先不买贵器材，看公开科普或找一次线下低成本体验",
          priority: "core_80",
          targetTags: ["hobby", "side_hustle", "career"],
          budgetTags: ["zero", "paid"],
          estimatedMinutes: 30,
          microActionByTime: {
            "10min": "核对自己所在城市、空闲时间和身体/场地条件方不方便练。",
            "30min": "看 1 份详细的入门拆解帖，写下最吸引你和最劝退你的各 1 点。",
            "60min_plus": "如果当地有单次体验课或租借体验，先试一次再决定要不要长期学。"
          },
          citationIds: ["C3"]
        },
        {
          id: "ck3",
          stage: "workflow",
          stageLabel: "第 3 步 · 问过来人",
          title: "复制帮你想好的提问草稿，去知乎话题下请教老手",
          priority: "elective",
          targetTags: ["hobby", "side_hustle", "career"],
          budgetTags: ["zero", "paid"],
          estimatedMinutes: 20,
          microActionByTime: {
            "10min": "去 05 版复制拼装好的提问草稿，补上你所在的城市或具体卡点。",
            "30min": "在知乎相关高赞回答评论区礼貌请教 1 个具体的入门装备问题。",
            "60min_plus": "汇总前辈回复，定下你头一个月的合理预算上限。"
          },
          citationIds: ["C4"]
        }
      ],
      customizerRules: {
        icebreakerTemplate:
          "各位前辈好！我是{levelLabel}，每周大概能抽出{weeklyHours}小时，起步预算想控制在{budgetLabel}，想按{goalLabel}的方向了解「{topicLabel}」。因为网上系统资料不多，想请教过来人新手刚开始最该避开什么器材或培训坑？"
      },
      domesticTools: [],
      slangAndCases: {
        slang: [
          {
            term: "样本暂缺 · 拒绝瞎编",
            plainMeaning:
              "当这个方向没有足够一致的公开花费或时长数据时，我们直接盖章留白并给你知乎搜索直达链接，绝不编假数字骗你。",
            contextQuote: "有真帖就摆真帖，没共识就诚实留白。",
            citationIds: ["C1"]
          }
        ],
        benchmarks: []
      },
      directExits: {
        learn: {
          zhihuPriority: [
            {
              title: `去知乎搜「${cleanQuery}」零基础入门与真实经验`,
              url: safePracticeSearch,
              citationId: "C3"
            },
            {
              title: `去知乎搜「${cleanQuery}」新手常见踩坑与劝退贴`,
              url: safePitfallSearch,
              citationId: "C2"
            }
          ],
          externalToolSupplement: [
            {
              title: `去知乎全站搜：「${cleanQuery}」装备与门槛讨论`,
              note: "知乎站内安全搜索直达",
              url: safeBaseSearch
            }
          ]
        },
        community: {
          zhihuCirclesAndCreators: [
            {
              type: "知乎站内搜索",
              title: `去知乎搜「${cleanQuery}」相关话题与实名玩家`,
              url: safeCommunitySearch,
              note: "直接跳到知乎搜索页看讨论，或粘贴右边的草稿提问"
            }
          ]
        },
        applyAndEarn: []
      }
    },
    citations
  };
}

/**
 * 核心检索编排器（五层查找 + Singleflight 请求合并）：
 * ① 3 份精编馆藏种子（自媒体 / 视频剪辑 / 吉他）→ 0ms 秒回（0 额度、0 限流扣减）
 *   （显式空态演示词「水下考古摄影」/ cold 返回诚实留白示例）
 * ② 进程内存 LRU 缓存（上限 100 条 + 24h TTL + 同义词指针映射）→ 0ms 秒回
 * ③ 磁盘 `.cache` / `DATA_CACHE_DIR` 缓存（命中后回填内存 LRU）→ 0 额度
 * ④ 随仓 `预热实搜基线.json`（标记 aiRefinement.mode = "preheated_live"）→ 云容器冷启动即享 210 篇真帖
 * ⑤ Singleflight (`inFlightResolveMap`) 合并并发同词实时搜索 → 仅真正穿透时触发限流扣减与上游检索
 */
export async function orchestrateWorkspaceResolve(
  input: ResolveOrchestratorInput,
  zhihuClient: ZhihuOpenPlatformClient
): Promise<ResolveOrchestratorResult> {
  const rawTopicId = (input.topicId || "").trim();
  const isExplicitColdDemo =
    rawTopicId === "cold" || rawTopicId === "live-fallback";
  const rawQuery =
    (input.query || "").trim() || (isExplicitColdDemo ? "水下考古摄影" : "");

  // ① 3 份精编馆藏种子
  if (!isExplicitColdDemo) {
    const matchedSeed = resolveCuratedSeed({ topicId: rawTopicId, query: rawQuery });
    if (matchedSeed) {
      return {
        matchedBy: "curated_seed",
        seedSummary: matchedSeed.summary,
        workspace: sanitizeTopicWorkspace(matchedSeed.workspace)
      };
    }
  }

  // 显式演示防幻觉空态专词（仅限「水下考古摄影」或显式 topicId="cold"）
  if (isExplicitColdDemo || COLD_DEMO_QUERIES.has(rawQuery)) {
    return {
      matchedBy: "honest_cold_fallback",
      workspace: sanitizeTopicWorkspace(
        buildHonestFallbackWorkspace(rawQuery || "水下考古摄影", "cold_demo")
      )
    };
  }

  // ② 进程内存 LRU -> ③ 磁盘缓存 -> ④ 随仓预热实搜基线
  const cachedHit = findWorkspaceFromCacheOrPreheated(rawQuery, input.dataCacheDir);
  if (cachedHit) {
    return {
      matchedBy: "live_cache",
      workspace: cachedHit.workspace
    };
  }

  // ⑤ Singleflight 并发同词请求合并 + 上游知乎实时检索
  if (zhihuClient.isConfigured() && input.preferLiveSearch !== false) {
    const scopeKey = resolveCacheDirPath(input.dataCacheDir);
    const normKey = normalizeLiveQueryKey(rawQuery) || rawQuery.toLowerCase();
    const flightKey = `${scopeKey}::${normKey}`;

    const existingFlight = inFlightResolveMap.get(flightKey);
    if (existingFlight) {
      const shared = await existingFlight;
      return {
        ...shared,
        workspace: hydrateCachedWorkspace(rawQuery, shared.workspace)
      };
    }

    // 仅真正穿透发起上游实时检索时才扣减限流桶
    if (input.beforeLiveSearch) {
      const check = input.beforeLiveSearch();
      if (!check.allowed) {
        throw new RateLimitRejectedError(
          check.reason || "当前请求过于频繁，请稍候再试",
          check.retryAfterSeconds ?? 10
        );
      }
    }

    const flightPromise = (async (): Promise<ResolveOrchestratorResult> => {
      try {
        const searchData = await zhihuClient.searchZhihu(rawQuery, 10);
        const validItems = (searchData.Items || []).filter(
          (it) => it && it.Url && (it.Title || it.ContentText)
        );

        if (validItems.length > 0) {
          const extraGroups: ExtraQuestionAnswerInput[] = [];
          const bestQuestionItem = pickBestQuestionItem(validItems, rawQuery);
          if (bestQuestionItem) {
            const qMatch = bestQuestionItem.Url.match(/https:\/\/www\.zhihu\.com\/question\/\d+/i);
            if (qMatch) {
              try {
                const qaData = await zhihuClient.getQuestionAnswers(qMatch[0], { limit: 30 });
                if (qaData?.Items && qaData.Items.length > 0) {
                  extraGroups.push({
                    questionUrl: qMatch[0],
                    questionTitle: cleanZhihuTitle(bestQuestionItem.Title) || rawQuery,
                    items: qaData.Items
                  });
                }
              } catch {
                // 若问题回答补充接口受限，保留已拿到的知乎搜索真帖平稳生成
              }
            }
          }

          // 补调知乎问题推荐接口，为 05 版交流出口注入真实待答问题卡（容错降级不影响主链路）
          let recommendedQuestions: QuestionRecommendationItem[] = [];
          try {
            const recData = await zhihuClient.getQuestionRecommendations(rawQuery, 5);
            if (Array.isArray(recData?.Items) && recData.Items.length > 0) {
              recommendedQuestions = recData.Items;
            }
          } catch {
            recommendedQuestions = [];
          }

          const built = buildLiveWorkspaceFromSearchItems(
            rawQuery,
            validItems,
            extraGroups,
            recommendedQuestions
          );
          const refined = await refineWorkspaceWithKanshanLlm(
            rawQuery,
            built,
            input.llmConfigOverride,
            { clientIp: input.clientIp }
          );
          const extraVerifiedUrls = recommendedQuestions
            .map((r) => (r?.Url || "").trim())
            .filter(Boolean);
          const sanitized = demotePromotionalCitationsInWorkspace(
            sanitizeTopicWorkspace(refined, extraVerifiedUrls)
          );
          writeLiveCacheEntry(rawQuery, sanitized, input.dataCacheDir);
          return {
            matchedBy: "live_search",
            workspace: sanitized
          };
        }

        return {
          matchedBy: "honest_cold_fallback",
          workspace: sanitizeTopicWorkspace(
            buildHonestFallbackWorkspace(rawQuery, "empty_search")
          )
        };
      } catch (err) {
        const isQuotaErr =
          err instanceof ZhihuPlatformError &&
          (err.isRateLimited || err.code === 30001 || err.code === 30002 || err.httpStatus === 429);
        return {
          matchedBy: "honest_cold_fallback",
          workspace: sanitizeTopicWorkspace(
            buildHonestFallbackWorkspace(
              rawQuery,
              isQuotaErr ? "quota_exhausted" : "empty_search"
            )
          )
        };
      }
    })();

    inFlightResolveMap.set(flightKey, flightPromise);
    try {
      const settled = await flightPromise;
      return {
        ...settled,
        workspace: structuredClone(settled.workspace)
      };
    } finally {
      inFlightResolveMap.delete(flightKey);
    }
  }

  return {
    matchedBy: "honest_cold_fallback",
    workspace: sanitizeTopicWorkspace(buildHonestFallbackWorkspace(rawQuery, "empty_search"))
  };
}
