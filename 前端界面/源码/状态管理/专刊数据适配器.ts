import type {
  AuthMeResponse,
  CuratedSeedSummary,
  EditionCode,
  HotTopicItem,
  HotTopicsResponse,
  MetricEventName,
  PresetTopicKey,
  ProgressCheckinGetResponse,
  RecentTopicRecord,
  ResolveWorkspaceResponse,
  SeedsListResponse,
  TopicWorkspace,
  WorkspaceAskRequest,
  WorkspaceAskResponse
} from "../数据类型/专刊契约";
import type { FiveDimCustomizationState } from "./本地定制与计量引擎";
import { stripExampleTag } from "./本地定制与计量引擎";

export const EDITION_ORDER: EditionCode[] = ["00", "01", "02", "03", "04", "05"];

export const EDITION_NAMES: Record<EditionCode, string> = {
  "00": "00 总览",
  "01": "01 还能做吗",
  "02": "02 怎么赚",
  "03": "03 选平台",
  "04": "04 起步表",
  "05": "05 工具圈子"
};

export const EDITION_TAB_NAMES: Record<EditionCode, string> = {
  "00": "00 总览",
  "01": "01 还能做吗",
  "02": "02 怎么赚",
  "03": "03 选平台",
  "04": "04 起步表",
  "05": "05 工具圈子"
};

/**
 * 将所有本地 /配图/*.jpg / *.png 路径自动映射为高压缩率 .webp，防止种子/接口返回旧后缀导致 404
 */
export function normalizeLocalImageSrc(src: string): string {
  if (!src) return src;
  if (/^\/配图\/.+\.(jpe?g|png)(\?.*)?$/i.test(src)) {
    return src.replace(/\.(jpe?g|png)(\?.*)?$/i, ".webp$2");
  }
  return src;
}

export interface CopperplateArtInfo {
  src: string;
  alt: string;
  caption: string;
  pos: string;
}

export const COPPERPLATE_ART_MAP: Record<PresetTopicKey, CopperplateArtInfo> = {
  "self-media": {
    src: "/配图/报刊铜版画_内容创作与打字机.webp",
    alt: "内容创作桌面插画：台灯、打字机、麦克风与沙漏",
    caption: "内容创作：选准真实细分痛点比盲目日更更重要",
    pos: "center 48%"
  },
  "video-editing": {
    src: "/配图/报刊铜版画_胶片剪辑台.webp",
    alt: "视频剪辑插画：剪接台、胶片卷与节拍器",
    caption: "视频剪辑：软件操作很容易，核心在于叙事节奏",
    pos: "center 50%"
  },
  guitar: {
    src: "/配图/报刊铜版画_手工木吉他与节拍器.webp",
    alt: "木吉他练习插画：原声木吉他、谱架与节拍器",
    caption: "吉他入门：选对好按的琴，每天 15 分钟慢练就能弹唱",
    pos: "center 46%"
  },
  cold: {
    src: "/配图/报刊铜版画_头版探路观测台.webp",
    alt: "行业调研插画：望远镜、指南针与调研笔记",
    caption: "知乎讨论汇总：先听过来人真话，再决定投入多少精力",
    pos: "center 50%"
  }
};

export function getTopicArt(topicKey: PresetTopicKey, query = ""): CopperplateArtInfo {
  if (topicKey === "cold" && /笛|箫|琴|音乐|歌|鼓|筝|胡/.test(query)) {
    return {
      src: "/配图/报刊铜版画_手工木吉他与节拍器.webp",
      alt: "器乐练习铜版插画：原声乐器、谱架与节拍器",
      caption: "器乐入门：选对顺手器材，每天 20 分钟慢练就能吹弹出曲",
      pos: "center 46%"
    };
  }
  const picked = COPPERPLATE_ART_MAP[topicKey] || COPPERPLATE_ART_MAP.cold;
  return { ...picked, src: normalizeLocalImageSrc(picked.src) };
}

export function normalizePresetTopicKey(raw?: string | null): PresetTopicKey {
  const s = (raw || "").trim().toLowerCase();
  if (s === "self-media" || s === "self_media" || s === "自媒体") return "self-media";
  if (s === "video-editing" || s === "video_editing" || s === "剪辑" || s === "视频剪辑") {
    return "video-editing";
  }
  if (s === "guitar" || s === "吉他") return "guitar";
  if (s === "cold" || s === "live-fallback" || s === "fallback") return "cold";
  return "self-media";
}

export interface Roll3DConfigItem {
  key: PresetTopicKey;
  serial: string;
  sample: string;
  title: string;
  sub: string;
  badge: string;
  hoverTitle: string;
  hoverDesc: string;
  obiBg: string;
  obiInk: string;
  obiAccent: string;
  obiBorder: string;
  deskX: number;
  deskZ: number;
  deskYaw: number;
  deskSpin: number;
}

export function buildRoll3DConfigs(
  seeds: CuratedSeedSummary[],
  coldQuery: string
): Roll3DConfigItem[] {
  const findCount = (id: string, fallback: number) =>
    seeds.find((s) => s.topicId === id)?.sampleSize ?? fallback;

  const smCount = findCount("self-media", 15);
  const veCount = findCount("video-editing", 15);
  const gtCount = findCount("guitar", 15);
  const cleanCold = stripExampleTag(coldQuery || "水下考古摄影") || "水下考古摄影";
  const shortCold = cleanCold.length > 6 ? cleanCold.slice(0, 6) : cleanCold;

  return [
    {
      key: "self-media",
      serial: "ROLL 01",
      sample: `${smCount} 篇知乎真帖`,
      title: "做自媒体",
      sub: `ROLL 01  ·  ${smCount} 篇真帖  ·  实证`,
      badge: "知乎精编 · 01",
      hoverTitle: "做自媒体：现在进场还能赚到钱吗？",
      hoverDesc: `${smCount} 篇知乎过来人真帖汇总 · 看清各平台分成门槛与写稿门道`,
      obiBg: "#E6DAC2",
      obiInk: "#171411",
      obiAccent: "#941E17",
      obiBorder: "#231F1B",
      deskX: -2.44,
      deskZ: -1.32,
      deskYaw: 0.11,
      deskSpin: 3.98
    },
    {
      key: "video-editing",
      serial: "ROLL 02",
      sample: `${veCount} 篇知乎真帖`,
      title: "学视频剪辑",
      sub: `ROLL 02  ·  ${veCount} 篇真帖  ·  手艺`,
      badge: "知乎精编 · 02",
      hoverTitle: "学视频剪辑：现在学这门手艺还吃香吗？",
      hoverDesc: `${veCount} 篇真实剪辑师实话 · 免费软件上手与避开两万培训费路线`,
      obiBg: "#9E2A1C",
      obiInk: "#F4EBDC",
      obiAccent: "#E7CFA4",
      obiBorder: "#141311",
      deskX: 2.48,
      deskZ: -1.08,
      deskYaw: -0.13,
      deskSpin: 3.94
    },
    {
      key: "guitar",
      serial: "ROLL 03",
      sample: `${gtCount} 篇知乎真帖`,
      title: "零基础学吉他",
      sub: `ROLL 03  ·  ${gtCount} 篇真帖  ·  兴趣`,
      badge: "知乎精编 · 03",
      hoverTitle: "零基础学吉他：好上手吗？多久能弹唱？",
      hoverDesc: `${gtCount} 篇高赞琴友记录 · 挑对低弦距好琴与每天 20 分钟练法`,
      obiBg: "#1C3A2B",
      obiInk: "#E6CA8E",
      obiAccent: "#F1E6D0",
      obiBorder: "#C5A566",
      deskX: -2.32,
      deskZ: 1.12,
      deskYaw: -0.09,
      deskSpin: 4.02
    },
    {
      key: "cold",
      serial: "ROLL 04",
      sample: "诚实留白示例",
      title: shortCold,
      sub: "ROLL 04  ·  防幻觉号外  ·  零编造",
      badge: "实搜号外 · 04",
      hoverTitle: `${cleanCold}（冷门诚实留白示例）`,
      hoverDesc: "无可靠统计共识时自动加盖双圈朱砂「样本暂缺 · 拒绝编造」红章",
      obiBg: "#1E1B18",
      obiInk: "#EDE6D8",
      obiAccent: "#C84B37",
      obiBorder: "#BCA06E",
      deskX: 2.42,
      deskZ: 1.34,
      deskYaw: 0.15,
      deskSpin: 3.96
    }
  ];
}

export function buildSafeZhihuSearchUrlClient(keyword: string): string {
  const clean = stripExampleTag(keyword) || "行业入门经验";
  return `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(clean)}`;
}

/**
 * 1. 获取馆藏 3 大真实知乎种子目录（0 API 配额消耗）
 */
export async function fetchCuratedSeeds(): Promise<CuratedSeedSummary[]> {
  const resp = await fetch("/api/workspace/seeds");
  if (!resp.ok) {
    throw new Error(`加载馆藏种子目录失败 (HTTP ${resp.status})`);
  }
  const data = (await resp.json()) as SeedsListResponse;
  return data.seeds || [];
}

function sanitizeWorkspaceValue<T>(val: T): T {
  if (typeof val === "string") {
    if (val.startsWith("http://") || val.startsWith("https://")) {
      return val;
    }
    if (val.startsWith("/配图/")) {
      return normalizeLocalImageSrc(val) as unknown as T;
    }
    return stripExampleTag(val) as unknown as T;
  }
  if (Array.isArray(val)) {
    return val.map((item) => sanitizeWorkspaceValue(item)) as unknown as T;
  }
  if (val && typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = sanitizeWorkspaceValue(v);
    }
    return out as T;
  }
  return val;
}

export class WorkspaceRequestAbortedError extends Error {
  public readonly isTimeout: boolean;

  constructor(message: string, isTimeout = false) {
    super(message);
    this.name = "WorkspaceRequestAbortedError";
    this.isTimeout = isTimeout;
  }
}

/**
 * 2. 检索专刊（支持外部 AbortSignal 取消与 25s 超时防挂死）：
 * - 馆藏预设与冷门留白演示传 preferLiveSearch: false（0ms 秒回，0 额度损耗）
 * - 搜索框用户输入新词默认传 preferLiveSearch: true（先查本地磁盘缓存，未命中再拉知乎真帖）
 */
export async function resolveTopicWorkspace(params: {
  topicId?: string;
  query?: string;
  preferLiveSearch?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<{ matchedBy: string; workspace: TopicWorkspace; topicKey: PresetTopicKey }> {
  const isPresetOrColdId = Boolean(params.topicId);
  const preferLive =
    typeof params.preferLiveSearch === "boolean"
      ? params.preferLiveSearch
      : !isPresetOrColdId && Boolean(params.query && params.query.trim());

  const controller = new AbortController();
  let timedOut = false;
  const timeoutMs = params.timeoutMs ?? 25000;
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort();
  };
  if (params.signal) {
    if (params.signal.aborted) {
      window.clearTimeout(timeoutId);
      throw new WorkspaceRequestAbortedError("已取消本次检索", false);
    }
    params.signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  let resp: Response;
  try {
    resp = await fetch("/api/workspace/resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        topicId: params.topicId || "",
        query: params.query || "",
        preferLiveSearch: preferLive
      })
    });
  } catch (err) {
    if (controller.signal.aborted) {
      if (timedOut) {
        throw new WorkspaceRequestAbortedError(
          "翻检知乎原帖耗时超过 25 秒，已自动中断，请稍后重试或切换其他话题",
          true
        );
      }
      throw new WorkspaceRequestAbortedError("已取消本次检索", false);
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
    if (params.signal) {
      params.signal.removeEventListener("abort", onExternalAbort);
    }
  }

  if (!resp.ok) {
    throw new Error(`专刊立案请求失败 (HTTP ${resp.status})`);
  }

  const data = (await resp.json()) as ResolveWorkspaceResponse;
  if (!data.ok || !data.workspace) {
    throw new Error("未返回有效的 TopicWorkspace 结构");
  }

  const sanitizedWorkspace = sanitizeWorkspaceValue(data.workspace);
  const wsId = sanitizedWorkspace.meta.topicId;
  let topicKey: PresetTopicKey = "cold";
  if (wsId === "self-media") topicKey = "self-media";
  else if (wsId === "video-editing") topicKey = "video-editing";
  else if (wsId === "guitar") topicKey = "guitar";

  return {
    matchedBy: data.matchedBy,
    workspace: sanitizedWorkspace,
    topicKey
  };
}

/**
 * 3. 登录与会话查询（知乎 OAuth + 评委隔离测试专席）
 */
export async function fetchAuthMe(): Promise<AuthMeResponse> {
  const resp = await fetch("/api/auth/zhihu/me", { credentials: "include" });
  if (!resp.ok) {
    return { ok: false, authenticated: false, provider: null, user: null };
  }
  return (await resp.json()) as AuthMeResponse;
}

export class DemoJudgeLoginError extends Error {
  public readonly code: string;
  public readonly status: number;

  constructor(message: string, code = "DEMO_LOGIN_FAILED", status = 401) {
    super(message);
    this.name = "DemoJudgeLoginError";
    this.code = code;
    this.status = status;
  }
}

export async function loginDemoJudge(password?: string): Promise<AuthMeResponse> {
  const payload: { username: string; password?: string } = { username: "judge_demo" };
  if (typeof password === "string" && password.length > 0) {
    payload.password = password;
  }
  const resp = await fetch("/api/auth/zhihu/demo-login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload)
  });
  if (!resp.ok) {
    let errCode = "DEMO_LOGIN_FAILED";
    let errMsg = `评委测试专席登录失败 (HTTP ${resp.status})`;
    try {
      const errBody = (await resp.json()) as { code?: string; message?: string };
      if (typeof errBody?.code === "string" && errBody.code) {
        errCode = errBody.code;
      }
      if (typeof errBody?.message === "string" && errBody.message) {
        errMsg = errBody.message;
      }
    } catch {
      // 非 JSON 响应体时保留 HTTP 状态提示
    }
    throw new DemoJudgeLoginError(errMsg, errCode, resp.status);
  }
  return (await resp.json()) as AuthMeResponse;
}

export async function logoutAuth(): Promise<void> {
  await fetch("/api/auth/zhihu/logout", {
    method: "POST",
    credentials: "include"
  });
}

/**
 * 4. 打卡进度与五维偏好持久化同步（GET / POST /api/progress/checkin）
 */
export async function fetchServerProgress(): Promise<ProgressCheckinGetResponse | null> {
  try {
    const resp = await fetch("/api/progress/checkin", { credentials: "include" });
    if (!resp.ok) return null;
    return (await resp.json()) as ProgressCheckinGetResponse;
  } catch {
    return null;
  }
}

export async function persistCheckinToServer(params: {
  topicId: string;
  checkedNodeIds: string[];
  preferences: FiveDimCustomizationState;
}): Promise<void> {
  try {
    await fetch("/api/progress/checkin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(params)
    });
  } catch {
    // 网络短暂离线时保留本地 localStorage 状态，不阻塞用户阅读
  }
}

/**
 * 5. 报角批注签 · 问总编（知乎直答 AI 追问 POST /api/workspace/ask）
 */
export async function askWorkspaceQuestion(
  payload: WorkspaceAskRequest,
  signal?: AbortSignal
): Promise<WorkspaceAskResponse> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 28000);

  const onExtAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      window.clearTimeout(timer);
      throw new WorkspaceRequestAbortedError("已取消追问", false);
    }
    signal.addEventListener("abort", onExtAbort, { once: true });
  }

  try {
    const resp = await fetch("/api/workspace/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      signal: controller.signal,
      body: JSON.stringify(payload)
    });
    if (!resp.ok) {
      let msg = `总编室追问请求失败 (HTTP ${resp.status})`;
      try {
        const body = (await resp.json()) as { message?: string; error?: string };
        if (body?.message) msg = body.message;
        else if (body?.error) msg = body.error;
      } catch {
        // 保留默认提示
      }
      throw new Error(msg);
    }
    const data = (await resp.json()) as WorkspaceAskResponse;
    if (!data?.ok || typeof data.answer !== "string") {
      throw new Error("未收到有效的回答内容");
    }
    return data;
  } catch (err) {
    if (controller.signal.aborted) {
      if (timedOut) {
        throw new WorkspaceRequestAbortedError("追问响应超时（28 秒），请精简问题后重试", true);
      }
      throw new WorkspaceRequestAbortedError("已取消本次追问", false);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onExtAbort);
  }
}

/**
 * 6. 今日知乎热议新知（GET /api/discover/hot-topics，带 5 分钟内存缓存）
 */
let hotTopicsCache: { fetchedAt: number; data: HotTopicsResponse } | null = null;

export async function fetchHotTopics(force = false): Promise<HotTopicsResponse | null> {
  const now = Date.now();
  if (!force && hotTopicsCache && now - hotTopicsCache.fetchedAt < 5 * 60 * 1000) {
    return hotTopicsCache.data;
  }
  try {
    const resp = await fetch("/api/discover/hot-topics");
    if (!resp.ok) return hotTopicsCache?.data || null;
    const data = (await resp.json()) as HotTopicsResponse;
    if (data?.ok && Array.isArray(data.items)) {
      const cleaned: HotTopicsResponse = {
        ...data,
        items: data.items
          .filter((it): it is HotTopicItem => Boolean(it && it.searchQuery))
          .map((it) => ({
            ...it,
            title: stripExampleTag(it.title),
            summary: stripExampleTag(it.summary),
            searchQuery: stripExampleTag(it.searchQuery),
            tag: stripExampleTag(it.tag)
          }))
      };
      hotTopicsCache = { fetchedAt: now, data: cleaned };
      return cleaned;
    }
    return null;
  } catch {
    return hotTopicsCache?.data || null;
  }
}

/**
 * 7. 静默上报评委/用户高价值交互事件（POST /api/metrics/event）
 */
export function trackMetricEvent(event: MetricEventName, topicId?: string): void {
  try {
    void fetch("/api/metrics/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      keepalive: true,
      body: JSON.stringify({ event, topicId: topicId || undefined })
    }).catch(() => undefined);
  } catch {
    // 静默容错，绝不影响主流程
  }
}

/**
 * 8. 本地最近翻阅的 6 个课题持久化
 */
const RECENT_TOPICS_KEY = "zhihu_linen_broadsheet_v3_recent_topics";

export function loadRecentTopics(): RecentTopicRecord[] {
  try {
    const raw = localStorage.getItem(RECENT_TOPICS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentTopicRecord =>
          Boolean(
            item &&
              typeof item === "object" &&
              typeof (item as RecentTopicRecord).query === "string" &&
              (item as RecentTopicRecord).query.trim().length > 0
          )
      )
      .slice(0, 6);
  } catch {
    return [];
  }
}

export function recordRecentTopic(entry: Omit<RecentTopicRecord, "visitedAt">): RecentTopicRecord[] {
  const cleanQ = stripExampleTag(entry.query);
  if (!cleanQ || entry.topicId === "loading-seed") {
    return loadRecentTopics();
  }
  const existing = loadRecentTopics();
  const nextItem: RecentTopicRecord = {
    topicId: entry.topicId,
    topicKey: entry.topicKey,
    query: cleanQ,
    sampleSize: entry.sampleSize,
    visitedAt: Date.now()
  };
  const deduped = [
    nextItem,
    ...existing.filter(
      (x) =>
        x.query.toLowerCase() !== cleanQ.toLowerCase() &&
        !(entry.topicKey !== "cold" && x.topicId === entry.topicId)
    )
  ].slice(0, 6);
  try {
    localStorage.setItem(RECENT_TOPICS_KEY, JSON.stringify(deduped));
  } catch {
    // 忽略无痕模式
  }
  return deduped;
}

/**
 * 9. 显性 AI 精炼模式微标解析（真实披露当前专刊的 AI/校勘链路）
 */
export function getAiRefinementBadge(meta: TopicWorkspace["meta"]): {
  label: string;
  tone: "green" | "blue" | "red" | "ink";
  title: string;
} {
  const ref = meta.aiRefinement;
  if (ref) {
    const latencyNote = typeof ref.latencyMs === "number" ? ` · ${ref.latencyMs}ms` : "";
    if (ref.mode === "zhida_refined") {
      return {
        label: "知乎直答精炼",
        tone: "green",
        title: `由 ${ref.model || "知乎直答"} 基于真实知乎回答实时精炼${latencyNote}`
      };
    }
    if (ref.mode === "preheated_live") {
      return {
        label: "预热实搜",
        tone: "blue",
        title: `知乎实搜预热档案（${ref.model || "已校勘"}）${latencyNote}`
      };
    }
    if (ref.mode === "curated_seed") {
      return {
        label: "馆藏校勘",
        tone: "ink",
        title: "馆藏精编真实知乎高赞回答（零配额秒开）"
      };
    }
    return {
      label: "原帖规则校勘",
      tone: "ink",
      title: ref.fallbackReason
        ? `本地原帖结构化校勘（${ref.fallbackReason}）`
        : "基于真实知乎原帖确定性规则校勘"
    };
  }
  if (meta.dataSourceMode === "live") {
    return {
      label: "实搜精炼",
      tone: "blue",
      title: "知乎开放平台实时检索并结构化精炼"
    };
  }
  if (meta.dataSourceMode === "search_fallback") {
    return {
      label: "诚实留白",
      tone: "red",
      title: "缺乏统一共识样本，已诚实留白绝不编造"
    };
  }
  return {
    label: "馆藏校勘",
    tone: "ink",
    title: "馆藏精编真实知乎高赞回答"
  };
}
