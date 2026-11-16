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
 * 2. 内置进程级轻量串行请求节流队列（默认 minIntervalMs = 1600ms），并发请求自动排队间隔发送，根治 Code: 30001
 * 3. zhihu_search 自动截断 Count <= 10；global_search 自动截断 Count <= 20 且拦截 zhihu.com host filter
 * 4. 直答支持 zhida-fast-1p5 / zhida-thinking-1p5 / zhida-agent 非流式 JSON 与流式 SSE（过滤 : keep-alive 并捕获中途 error）
 * 5. 业务层非零 Code（如 10001/20001/30001/30002/90001）即使 HTTP 200 也显式抛错，绝不误判为空结果
 */
export class ZhihuOpenPlatformClient {
  private readonly cfg: AppEnvConfig;
  private readonly minIntervalMs: number;
  private throttleTail: Promise<void> = Promise.resolve();
  private lastDispatchAt = 0;
  private lastFinishAt = 0;

  constructor(cfg: AppEnvConfig, options: ZhihuClientOptions = {}) {
    this.cfg = cfg;
    this.minIntervalMs = Math.max(0, options.minIntervalMs ?? 1600);
  }

  public getMinIntervalMs(): number {
    return this.minIntervalMs;
  }

  /**
   * 进程内串行节流调度器：
   * 保证任意两次开放平台请求严格串行排队，且发包间隔 >= minIntervalMs，
   * 轮到当前请求发包时才刷新秒级时间戳与超时计时器。
   */
  private enqueueThrottled<T>(task: () => Promise<T>): Promise<T> {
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
        "global_search 的 Filter 不支持 host==\"zhihu.com\"，站内检索请调用 searchZhihu",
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
    this.assertConfigured();
    const payload: ZhidaChatRequest = {
      model,
      messages,
      stream: false
    };

    return this.enqueueThrottled(async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const resp = await fetch(`${this.cfg.zhihuApiBaseUrl}/v1/chat/completions`, {
          method: "POST",
          headers: this.buildAuthHeaders(),
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        const rawText = await resp.text();
        const parsed = JSON.parse(rawText) as ZhidaChatResponse & {
          error?: { message?: string; code?: string };
        };
        if (!resp.ok || parsed.error) {
          throw new ZhihuPlatformError(
            parsed.error?.message || `知乎直答请求失败（HTTP ${resp.status}）`,
            parsed.error?.code || resp.status,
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
   * 自动忽略 `: keep-alive` 心跳注释，解析 `data: {...}` 并在出现流内 error 时抛出异常
   */
  public async *streamChatZhida(
    messages: ZhidaChatMessage[],
    model: ZhidaModel = "zhida-fast-1p5",
    timeoutMs = 45000
  ): AsyncGenerator<ZhidaStreamChunk, void, unknown> {
    if (!messages.length) {
      throw new ZhihuPlatformError("直答 messages 不能为空", 10001, 400);
    }
    this.assertConfigured();
    const payload: ZhidaChatRequest = {
      model,
      messages,
      stream: true
    };

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const resp = await this.enqueueThrottled(async () => {
        timer = setTimeout(() => controller.abort(), timeoutMs);
        const handshakeResp = await fetch(`${this.cfg.zhihuApiBaseUrl}/v1/chat/completions`, {
          method: "POST",
          headers: this.buildAuthHeaders({ Accept: "text/event-stream" }),
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        if (!handshakeResp.ok || !handshakeResp.body) {
          const errText = await handshakeResp.text().catch(() => "");
          throw new ZhihuPlatformError(
            `知乎直答流式握手失败（HTTP ${handshakeResp.status}）：${errText.slice(0, 200)}`,
            handshakeResp.status,
            handshakeResp.status
          );
        }
        return handshakeResp;
      });

      const reader = resp.body!.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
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
          if (dataPayload === "[DONE]") {
            return;
          }
          const chunk = JSON.parse(dataPayload) as ZhidaStreamChunk;
          if (chunk.error || chunk.choices?.[0]?.finish_reason === "error") {
            throw new ZhihuPlatformError(
              chunk.error?.message || "知乎直答流式输出中途返回错误",
              chunk.error?.code || "STREAM_ERROR",
              502
            );
          }
          yield chunk;
        }
      }
    } finally {
      if (timer) clearTimeout(timer);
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
