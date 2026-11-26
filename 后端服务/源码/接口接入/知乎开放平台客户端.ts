import { execFile } from "node:child_process";
import fs from "node:fs";
import { promisify } from "node:util";
import type { AppEnvConfig } from "../环境配置.js";
import type {
  GlobalSearchDb,
  GlobalSearchResponseData,
  HotListResponseData,
  QuestionAnswersData,
  QuestionRecommendationsData,
  QuotaApiId,
  QuotaItem,
  ZhidaChatMessage,
  ZhidaChatRequest,
  ZhidaChatResponse,
  ZhidaModel,
  ZhidaStreamChunk,
  ZhihuApiEnvelope,
  ZhihuSearchResponseData
} from "../数据类型/专刊契约.js";

const execFileAsync = promisify(execFile);

export const DEFAULT_ZHIHU_MIN_INTERVAL_MS = 1600;
export const ZHIDA_CIRCUIT_COOLDOWN_MS = 10 * 60 * 1000;

/**
 * 进程内串行请求节流队列：
 * 保证任意两次对 developer.zhihu.com 的开放平台请求严格串行排队且间隔 >= minIntervalMs，
 * 避免知乎搜索与知乎直答并发抢跑触发 Code: 30001 秒级频控。
 */
export class ProcessThrottleQueue {
  private readonly minIntervalMs: number;
  private throttleTail: Promise<void> = Promise.resolve();
  private lastDispatchAt = 0;
  private lastFinishAt = 0;

  constructor(minIntervalMs = DEFAULT_ZHIHU_MIN_INTERVAL_MS) {
    this.minIntervalMs = Math.max(0, Math.floor(minIntervalMs));
  }

  public getMinIntervalMs(): number {
    return this.minIntervalMs;
  }

  public enqueue<T>(task: () => Promise<T>): Promise<T> {
    if (this.minIntervalMs <= 0) {
      return task();
    }

    const run = this.throttleTail.then(async () => {
      const now = Date.now();
      const nextAllowedByStart =
        this.lastDispatchAt > 0 ? this.lastDispatchAt + this.minIntervalMs : now;
      const minGapAfterFinish = Math.min(600, this.minIntervalMs);
      const nextAllowedByFinish =
        this.lastFinishAt > 0 ? this.lastFinishAt + minGapAfterFinish : now;
      const targetTime = Math.max(now, nextAllowedByStart, nextAllowedByFinish);

      if (targetTime > now) {
        await new Promise<void>((resolve) => setTimeout(resolve, targetTime - now));
      }

      this.lastDispatchAt = Date.now();
      try {
        return await task();
      } finally {
        this.lastFinishAt = Date.now();
      }
    });

    this.throttleTail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }
}

/** 进程级共享 1600ms 串行节流器：由 ZhihuOpenPlatformClient 与 看山大模型客户端 共同使用 */
export const sharedZhihuThrottleQueue = new ProcessThrottleQueue(DEFAULT_ZHIHU_MIN_INTERVAL_MS);

export function enqueueZhihuPlatformTask<T>(task: () => Promise<T>): Promise<T> {
  return sharedZhihuThrottleQueue.enqueue(task);
}

/* ============================================================================
 * 知乎直答 10 分钟熔断冷却器（针对 HTTP 429 / Code: 30002 当日配额耗尽或强限流）
 * ============================================================================ */

interface ZhidaCircuitState {
  openUntilMs: number;
  reason: string | null;
}

const zhidaCircuitState: ZhidaCircuitState = {
  openUntilMs: 0,
  reason: null
};

export function isZhidaCircuitOpen(nowMs = Date.now()): boolean {
  if (zhidaCircuitState.openUntilMs <= nowMs) {
    if (zhidaCircuitState.openUntilMs !== 0) {
      zhidaCircuitState.openUntilMs = 0;
      zhidaCircuitState.reason = null;
    }
    return false;
  }
  return true;
}

export function getZhidaCircuitStatus(nowMs = Date.now()): {
  open: boolean;
  openUntil: string | null;
  reason: string | null;
} {
  const open = isZhidaCircuitOpen(nowMs);
  return {
    open,
    openUntil: open ? new Date(zhidaCircuitState.openUntilMs).toISOString() : null,
    reason: open ? zhidaCircuitState.reason : null
  };
}

export function tripZhidaCircuit(
  reason: string,
  cooldownMs = ZHIDA_CIRCUIT_COOLDOWN_MS,
  nowMs = Date.now()
): void {
  const safeCooldown = Math.max(1000, Math.floor(cooldownMs));
  zhidaCircuitState.openUntilMs = nowMs + safeCooldown;
  zhidaCircuitState.reason = reason.slice(0, 120);
  console.warn(
    `[今天学点啥·直答熔断] 已触发 ${Math.round(safeCooldown / 60000)} 分钟冷却保护（原因: ${zhidaCircuitState.reason}），期间秒级回退本地确定性引擎`
  );
}

export function resetZhidaCircuit(): void {
  zhidaCircuitState.openUntilMs = 0;
  zhidaCircuitState.reason = null;
}

export function shouldTripZhidaCircuit(httpStatus?: number, errorCode?: unknown): boolean {
  if (httpStatus === 429) return true;
  const codeStr = String(errorCode ?? "").trim();
  return codeStr === "30002" || codeStr === "429" || /30002|quota|rate_limit/i.test(codeStr);
}

export class ZhihuPlatformError extends Error {
  public readonly code: number | string;
  public readonly httpStatus: number;
  public readonly isRateLimited: boolean;

  constructor(message: string, code: number | string, httpStatus = 500) {
    super(message);
    this.name = "ZhihuPlatformError";
    this.code = code;
    this.httpStatus = httpStatus;
    this.isRateLimited =
      httpStatus === 429 || code === 30001 || code === 30002 || code === "RATE_LIMITED";
  }
}

export interface SearchGlobalOptions {
  count?: number;
  filter?: string;
  searchDb?: GlobalSearchDb;
}

export interface QuestionAnswersOptions {
  offset?: number | string;
  limit?: number;
}

export interface ZhihuClientOptions {
  /** 进程内串行请求最小间隔毫秒数（默认 1600ms，防并发触发 Code: 30001 秒级频控） */
  minIntervalMs?: number;
}

/**
 * 知乎数据开放平台真实 HTTP 客户端 + 官方 zhihu-cli 子进程兜底桥接器
 * 严格遵循 references/http-api.md 与 references/cli.md 协议规范：
 * 1. 自动注入 Authorization: Bearer <ZHIHU_ACCESS_SECRET> 与秒级 X-Request-Timestamp
 * 2. 默认共享进程级 1600ms 串行请求节流队列，与直答精炼管线共用防并发触发 Code: 30001
 * 3. zhihu_search 自动截断 Count <= 10；global_search 自动截断 Count <= 20 且拦截 zhihu.com host filter
 * 4. 直答支持非流式 JSON 与流式 SSE（带 JSON.parse 容错、读空闲超时、finally reader.cancel() 与 10 分钟熔断冷却）
 * 5. 业务层非零 Code（如 10001/20001/30001/30002/90001）即使 HTTP 200 也显式抛错，绝不误判为空结果
 */
export class ZhihuOpenPlatformClient {
  private readonly cfg: AppEnvConfig;
  private readonly throttleQueue: ProcessThrottleQueue;

  constructor(cfg: AppEnvConfig, options: ZhihuClientOptions = {}) {
    this.cfg = cfg;
    if (
      options.minIntervalMs === undefined ||
      options.minIntervalMs === DEFAULT_ZHIHU_MIN_INTERVAL_MS
    ) {
      this.throttleQueue = sharedZhihuThrottleQueue;
    } else {
      this.throttleQueue = new ProcessThrottleQueue(options.minIntervalMs);
    }
  }

  public getMinIntervalMs(): number {
    return this.throttleQueue.getMinIntervalMs();
  }

  private enqueueThrottled<T>(task: () => Promise<T>): Promise<T> {
    return this.throttleQueue.enqueue(task);
  }

  public isConfigured(): boolean {
    return this.cfg.zhihuAccessSecret.length > 0;
  }

  public hasCliBinary(): boolean {
    return Boolean(this.cfg.zhihuCliBin && fs.existsSync(this.cfg.zhihuCliBin));
  }

  private assertConfigured(): void {
    if (!this.cfg.zhihuAccessSecret) {
      throw new ZhihuPlatformError(
        "尚未配置 ZHIHU_ACCESS_SECRET，请在 https://developer.zhihu.com/profile 申请并写入 .env",
        "AUTH_REQUIRED",
        401
      );
    }
  }

  private buildAuthHeaders(extraHeaders?: Record<string, string>): Record<string, string> {
    this.assertConfigured();
    const unixSeconds = Math.floor(Date.now() / 1000).toString();
    return {
      Authorization: `Bearer ${this.cfg.zhihuAccessSecret}`,
      "X-Request-Timestamp": unixSeconds,
      "Content-Type": "application/json",
      ...extraHeaders
    };
  }

  private async requestEnvelope<T>(
    pathname: string,
    queryParams?: Record<string, string | undefined>,
    extraHeaders?: Record<string, string>,
    timeoutMs = 12000
  ): Promise<T> {
    this.assertConfigured();
    const url = new URL(pathname, `${this.cfg.zhihuApiBaseUrl}/`);
    if (queryParams) {
      for (const [k, v] of Object.entries(queryParams)) {
        if (v !== undefined && v !== "") {
          url.searchParams.set(k, v);
        }
      }
    }

    return this.enqueueThrottled(async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      timer.unref?.();

      try {
        const resp = await fetch(url.toString(), {
          method: "GET",
          headers: this.buildAuthHeaders(extraHeaders),
          signal: controller.signal
        });
        const rawText = await resp.text();
        let parsed: ZhihuApiEnvelope<T>;
        try {
          parsed = JSON.parse(rawText) as ZhihuApiEnvelope<T>;
        } catch {
          throw new ZhihuPlatformError(
            `开放平台返回非 JSON 响应（HTTP ${resp.status}）`,
            "INVALID_JSON",
            resp.status
          );
        }

        if (!resp.ok || parsed.Code !== 0) {
          throw new ZhihuPlatformError(
            parsed.Message || `知乎开放平台请求失败（Code=${parsed.Code}, HTTP=${resp.status}）`,
            parsed.Code ?? resp.status,
            resp.status
          );
        }
        return parsed.Data;
      } catch (err) {
        if (err instanceof ZhihuPlatformError) {
          throw err;
        }
        if (err instanceof Error && err.name === "AbortError") {
          throw new ZhihuPlatformError("知乎开放平台接口请求超时", "TIMEOUT", 504);
        }
        throw new ZhihuPlatformError(
          err instanceof Error ? err.message : "知乎开放平台网络请求异常",
          "NETWORK_ERROR",
          502
        );
      } finally {
        clearTimeout(timer);
      }
    });
  }

  /**
   * 知乎站内搜索：GET /api/v1/content/zhihu_search
   * 协议约束：Query 必填非空；Count 默认 10，最大 10（>10 自动截断为 10）
   */
  public async searchZhihu(query: string, count = 10): Promise<ZhihuSearchResponseData> {
    const cleanQuery = query.trim();
    if (!cleanQuery) {
      throw new ZhihuPlatformError("知乎搜索 Query 不能为空", 10001, 400);
    }
    const clampedCount = count <= 0 ? 10 : Math.min(Math.floor(count), 10);
    return this.requestEnvelope<ZhihuSearchResponseData>("/api/v1/content/zhihu_search", {
      Query: cleanQuery,
      Count: String(clampedCount)
    });
  }

  /**
   * 全网内容搜索：GET /api/v1/content/global_search
   * 协议约束：Count 默认 10，最大 20；Filter 不支持 host=="zhihu.com" 及其子域名
   */
  public async searchGlobal(
    query: string,
    options: SearchGlobalOptions = {}
  ): Promise<GlobalSearchResponseData> {
    const cleanQuery = query.trim();
    if (!cleanQuery) {
      throw new ZhihuPlatformError("全网搜索 Query 不能为空", 10001, 400);
    }
    if (options.filter && /host\s*==\s*"([^"]*\.)?zhihu\.com"/i.test(options.filter)) {
      throw new ZhihuPlatformError(
        'global_search 的 Filter 不支持 host=="zhihu.com"，站内检索请调用 searchZhihu',
        10001,
        400
      );
    }
    const rawCount = options.count ?? 10;
    const clampedCount = rawCount <= 0 ? 10 : Math.min(Math.floor(rawCount), 20);
    const searchDb: GlobalSearchDb = options.searchDb ?? "all";

    return this.requestEnvelope<GlobalSearchResponseData>("/api/v1/content/global_search", {
      Query: cleanQuery,
      Count: String(clampedCount),
      Filter: options.filter?.trim() || undefined,
      SearchDB: searchDb
    });
  }

  /**
   * 知乎热榜：GET /api/v1/content/hot_list
   * 协议约束：Limit 默认 30，范围 1-30
   */
  public async getHotList(limit = 30): Promise<HotListResponseData> {
    const clampedLimit = limit <= 0 || limit > 30 ? 30 : Math.floor(limit);
    return this.requestEnvelope<HotListResponseData>("/api/v1/content/hot_list", {
      Limit: String(clampedLimit)
    });
  }

  /**
   * 知乎直答（非流式）：POST /v1/chat/completions
   * 协议约束：仅传递官方保证语义的 model / messages / stream 三个字段；POST 失败不自动重试以防误扣 100 次/天紧配额
   */
  public async chatZhida(
    messages: ZhidaChatMessage[],
    model: ZhidaModel = "zhida-fast-1p5",
    timeoutMs = 25000
  ): Promise<ZhidaChatResponse> {
    if (!messages.length) {
      throw new ZhihuPlatformError("直答 messages 不能为空", 10001, 400);
    }
    if (isZhidaCircuitOpen()) {
      throw new ZhihuPlatformError(
        "知乎直答处于 10 分钟熔断冷却期，请稍后再试或使用本地回退结果",
        "CIRCUIT_OPEN",
        429
      );
    }
    this.assertConfigured();
    const payload: ZhidaChatRequest = {
      model,
      messages,
      stream: false
    };

    return this.enqueueThrottled(async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      timer.unref?.();
      try {
        const resp = await fetch(`${this.cfg.zhihuApiBaseUrl}/v1/chat/completions`, {
          method: "POST",
          headers: this.buildAuthHeaders(),
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        const rawText = await resp.text();
        let parsed: ZhidaChatResponse & {
          Code?: number;
          Message?: string;
          error?: { message?: string; code?: string | number };
        };
        try {
          parsed = JSON.parse(rawText) as typeof parsed;
        } catch {
          if (shouldTripZhidaCircuit(resp.status)) {
            tripZhidaCircuit(`HTTP_${resp.status}`);
          }
          throw new ZhihuPlatformError(
            `知乎直答返回非 JSON 响应（HTTP ${resp.status}）`,
            "INVALID_JSON",
            resp.status
          );
        }

        const errCode = parsed.error?.code ?? parsed.Code;
        if (!resp.ok || parsed.error || (typeof parsed.Code === "number" && parsed.Code !== 0)) {
          if (shouldTripZhidaCircuit(resp.status, errCode)) {
            tripZhidaCircuit(`HTTP_${resp.status}_CODE_${String(errCode ?? "unknown")}`);
          }
          throw new ZhihuPlatformError(
            parsed.error?.message || parsed.Message || `知乎直答请求失败（HTTP ${resp.status}）`,
            errCode ?? resp.status,
            resp.status
          );
        }
        return parsed;
      } catch (err) {
        if (err instanceof ZhihuPlatformError) {
          throw err;
        }
        if (err instanceof Error && err.name === "AbortError") {
          throw new ZhihuPlatformError("知乎直答响应超时，建议降级为知乎搜索直抽", "TIMEOUT", 504);
        }
        throw new ZhihuPlatformError(
          err instanceof Error ? err.message : "知乎直答请求异常",
          "NETWORK_ERROR",
          502
        );
      } finally {
        clearTimeout(timer);
      }
    });
  }

  /**
   * 知乎直答（流式 SSE 生成器）：POST /v1/chat/completions (stream=true)
   * 加固策略：
   * - JSON.parse(dataPayload) 独立 try/catch 防止脏帧崩溃流；
   * - 读空闲超时（idleTimeoutMs）在每次收到分片时刷新，避免假死挂起；
   * - finally 中必定执行 reader.cancel() 并清理计时器，防止连接句柄泄漏。
   */
  public async *streamChatZhida(
    messages: ZhidaChatMessage[],
    model: ZhidaModel = "zhida-fast-1p5",
    idleTimeoutMs = 20000
  ): AsyncGenerator<ZhidaStreamChunk, void, unknown> {
    if (!messages.length) {
      throw new ZhihuPlatformError("直答 messages 不能为空", 10001, 400);
    }
    if (isZhidaCircuitOpen()) {
      throw new ZhihuPlatformError(
        "知乎直答处于 10 分钟熔断冷却期，请稍后再试",
        "CIRCUIT_OPEN",
        429
      );
    }
    this.assertConfigured();
    const payload: ZhidaChatRequest = {
      model,
      messages,
      stream: true
    };

    const controller = new AbortController();
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        controller.abort();
      }, idleTimeoutMs);
      idleTimer.unref?.();
    };

    try {
      const resp = await this.enqueueThrottled(async () => {
        resetIdleTimer();
        const handshakeResp = await fetch(`${this.cfg.zhihuApiBaseUrl}/v1/chat/completions`, {
          method: "POST",
          headers: this.buildAuthHeaders({ Accept: "text/event-stream" }),
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        if (!handshakeResp.ok || !handshakeResp.body) {
          const errText = await handshakeResp.text().catch(() => "");
          if (shouldTripZhidaCircuit(handshakeResp.status, errText)) {
            tripZhidaCircuit(`STREAM_HTTP_${handshakeResp.status}`);
          }
          throw new ZhihuPlatformError(
            `知乎直答流式握手失败（HTTP ${handshakeResp.status}）：${errText.slice(0, 200)}`,
            handshakeResp.status,
            handshakeResp.status
          );
        }
        return handshakeResp;
      });

      reader = resp.body!.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        resetIdleTimer();
        const { done, value } = await reader.read();
        if (done) break;
        resetIdleTimer();
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || line.startsWith(":")) {
            continue; // 忽略空行与 `: keep-alive`
          }
          if (!line.startsWith("data:")) {
            continue;
          }
          const dataPayload = line.slice(5).trim();
          if (!dataPayload || dataPayload === "[DONE]") {
            if (dataPayload === "[DONE]") {
              return;
            }
            continue;
          }

          let chunk: ZhidaStreamChunk;
          try {
            chunk = JSON.parse(dataPayload) as ZhidaStreamChunk;
          } catch {
            // 忽略损坏或非 JSON 心跳数据帧，避免中断整体流式消费
            continue;
          }

          if (chunk.error || chunk.choices?.[0]?.finish_reason === "error") {
            const errCode = chunk.error?.code || "STREAM_ERROR";
            if (shouldTripZhidaCircuit(undefined, errCode)) {
              tripZhidaCircuit(`STREAM_CODE_${String(errCode)}`);
            }
            throw new ZhihuPlatformError(
              chunk.error?.message || "知乎直答流式输出中途返回错误",
              errCode,
              502
            );
          }
          yield chunk;
        }
      }
    } catch (err) {
      if (err instanceof ZhihuPlatformError) {
        throw err;
      }
      if (err instanceof Error && err.name === "AbortError") {
        throw new ZhihuPlatformError("知乎直答流式读取空闲超时", "STREAM_IDLE_TIMEOUT", 504);
      }
      throw new ZhihuPlatformError(
        err instanceof Error ? err.message : "知乎直答流式请求异常",
        "STREAM_NETWORK_ERROR",
        502
      );
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
      if (reader) {
        await reader.cancel().catch(() => undefined);
      }
    }
  }

  /**
   * 问题推荐：GET /api/v1/user/question_recommendations
   * 协议约束：不传 query 时走画像推荐；传入 query 时严禁为空字符串或纯空白（否则报 10001）；Count 1-20
   */
  public async getQuestionRecommendations(
    query?: string,
    count = 5
  ): Promise<QuestionRecommendationsData> {
    const clampedCount = Math.min(Math.max(Math.floor(count), 1), 20);
    const params: Record<string, string | undefined> = {
      Count: String(clampedCount)
    };
    if (query !== undefined) {
      const trimmed = query.trim();
      if (!trimmed) {
        throw new ZhihuPlatformError(
          "question_recommendations 传入 Query 时不能为空字符串或纯空白",
          10001,
          400
        );
      }
      params.Query = trimmed;
    }
    return this.requestEnvelope<QuestionRecommendationsData>(
      "/api/v1/user/question_recommendations",
      params
    );
  }

  /**
   * 问题下的回答摘要：GET /api/v1/content/question_answers
   * 协议约束：QuestionUrl 必填完整知乎问题 URL；Limit 1-50；翻页以 Paging.IsEnd 与 NextOffset 为准
   */
  public async getQuestionAnswers(
    questionUrl: string,
    options: QuestionAnswersOptions = {}
  ): Promise<QuestionAnswersData> {
    const cleanUrl = questionUrl.trim();
    if (!/^https:\/\/www\.zhihu\.com\/question\/\d+/i.test(cleanUrl)) {
      throw new ZhihuPlatformError("QuestionUrl 必须为完整的知乎问题 HTTPS 链接", 10001, 400);
    }
    const clampedLimit = Math.min(Math.max(Math.floor(options.limit ?? 20), 1), 50);
    const offsetStr = options.offset !== undefined ? String(options.offset) : "0";
    return this.requestEnvelope<QuestionAnswersData>("/api/v1/content/question_answers", {
      QuestionUrl: cleanUrl,
      Offset: offsetStr,
      Limit: String(clampedLimit)
    });
  }

  /**
   * 开放 API 自然日统一额度查询：GET /api/v1/quota（查询本身不消耗业务额度）
   */
  public async getQuota(apiIds?: QuotaApiId[]): Promise<QuotaItem[]> {
    const joined = apiIds && apiIds.length > 0 ? Array.from(new Set(apiIds)).join(",") : undefined;
    return this.requestEnvelope<QuotaItem[]>("/api/v1/quota", {
      APIIDs: joined
    });
  }

  /**
   * 可选子进程兜底桥接：当本机已通过官方 zhihu-cli 密钥链完成登录（即使未在 .env 重复填写 ZHIHU_ACCESS_SECRET）时，
   * 可直接通过二进制绝对路径调用只读命令并无损读取原始 JSON
   */
  public async runZhihuCliJson<T = unknown>(args: string[], timeoutMs = 15000): Promise<T> {
    if (!this.hasCliBinary()) {
      throw new ZhihuPlatformError("未检测到本机 zhihu-cli 可执行文件", "CLI_NOT_FOUND", 500);
    }
    const envCopy = { ...process.env };
    if (this.cfg.zhihuAccessSecret) {
      envCopy.ZHIHU_ACCESS_SECRET = this.cfg.zhihuAccessSecret;
    }

    return this.enqueueThrottled(async () => {
      try {
        const { stdout } = await execFileAsync(this.cfg.zhihuCliBin, args, {
          timeout: timeoutMs,
          maxBuffer: 8 * 1024 * 1024,
          env: envCopy
        });
        return JSON.parse(stdout.trim()) as T;
      } catch (err) {
        const anyErr = err as { stdout?: string; message?: string };
        if (anyErr.stdout) {
          try {
            const cliErr = JSON.parse(anyErr.stdout.trim()) as {
              error?: { code?: string; message?: string };
            };
            if (cliErr.error) {
              throw new ZhihuPlatformError(
                cliErr.error.message || "zhihu-cli 调用失败",
                cliErr.error.code || "CLI_ERROR",
                400
              );
            }
          } catch (inner) {
            if (inner instanceof ZhihuPlatformError) throw inner;
          }
        }
        throw new ZhihuPlatformError(
          anyErr.message || "zhihu-cli 子进程执行失败",
          "CLI_EXEC_FAILED",
          500
        );
      }
    });
  }
}
