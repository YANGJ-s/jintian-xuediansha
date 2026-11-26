/**
 * 全局 Access Secret 令牌桶 + 单客户端 IP 频控保护
 * 目的：保护知乎直答（100次/自然日）与知乎热榜（100次/自然日）紧配额，防止突发并发冲垮额度，
 * 并通过惰性过期清理 + 容量上限防止长期运行出现 IP 桶内存泄漏。
 */

export interface BucketConfig {
  capacity: number;
  refillTokensPerMinute: number;
}

interface BucketState {
  tokens: number;
  lastRefillMs: number;
  lastTouchedMs: number;
}

export interface RateLimiterOptions {
  /** 单 IP 令牌桶最大常驻容量，默认 5000，防止长期运行内存泄漏 */
  maxIpBuckets?: number;
  /** 单 IP 桶空闲过期阈值（毫秒），默认 15 分钟 */
  ipIdleExpiryMs?: number;
}

export class RateLimitTokenBucket {
  private readonly globalConfigs: Record<string, BucketConfig>;
  private readonly ipConfigs: Record<string, BucketConfig>;
  private readonly globalBuckets = new Map<string, BucketState>();
  private readonly ipBuckets = new Map<string, BucketState>();
  private readonly maxIpBuckets: number;
  private readonly ipIdleExpiryMs: number;
  private consumeOpsCount = 0;

  constructor(options: RateLimiterOptions = {}) {
    this.maxIpBuckets = Math.max(10, Math.floor(options.maxIpBuckets ?? 5000));
    this.ipIdleExpiryMs = Math.max(1000, Math.floor(options.ipIdleExpiryMs ?? 15 * 60 * 1000));

    this.globalConfigs = {
      zhida_agent: { capacity: 6, refillTokensPerMinute: 4 },
      zhihu_search: { capacity: 30, refillTokensPerMinute: 40 },
      global_search: { capacity: 25, refillTokensPerMinute: 30 },
      hot_list: { capacity: 8, refillTokensPerMinute: 6 },
      workspace_resolve: { capacity: 12, refillTokensPerMinute: 15 },
      workspace_ask: { capacity: 24, refillTokensPerMinute: 20 }
    };

    this.ipConfigs = {
      zhida_agent: { capacity: 3, refillTokensPerMinute: 2 },
      workspace_resolve: { capacity: 6, refillTokensPerMinute: 6 },
      workspace_ask: { capacity: 8, refillTokensPerMinute: 6 },
      auth_attempt: { capacity: 10, refillTokensPerMinute: 10 },
      quota_query: { capacity: 20, refillTokensPerMinute: 20 },
      metrics_event: { capacity: 60, refillTokensPerMinute: 60 }
    };
  }

  public getIpBucketCount(): number {
    return this.ipBuckets.size;
  }

  public getMaxIpBuckets(): number {
    return this.maxIpBuckets;
  }

  /**
   * 惰性清理已空闲过期的 IP 令牌桶，并在超容量上限时按最久未访问（LRU）顺序淘汰
   */
  public pruneIpBuckets(nowMs = Date.now()): number {
    let removed = 0;
    for (const [key, state] of this.ipBuckets.entries()) {
      if (nowMs - state.lastTouchedMs >= this.ipIdleExpiryMs) {
        this.ipBuckets.delete(key);
        removed += 1;
      }
    }

    if (this.ipBuckets.size > this.maxIpBuckets) {
      const overflow = this.ipBuckets.size - this.maxIpBuckets;
      let evicted = 0;
      for (const key of this.ipBuckets.keys()) {
        this.ipBuckets.delete(key);
        evicted += 1;
        removed += 1;
        if (evicted >= overflow) {
          break;
        }
      }
    }
    return removed;
  }

  public tryConsume(
    channel: string,
    clientIp = "unknown",
    nowMs = Date.now()
  ): {
    allowed: boolean;
    reason?: string;
    retryAfterSeconds?: number;
  } {
    this.consumeOpsCount += 1;
    if (this.ipBuckets.size >= this.maxIpBuckets || this.consumeOpsCount % 256 === 0) {
      this.pruneIpBuckets(nowMs);
    }

    const globalCfg = this.globalConfigs[channel];
    if (globalCfg) {
      const globalResult = this.consumeFromMap(
        this.globalBuckets,
        `global:${channel}`,
        globalCfg,
        nowMs,
        false
      );
      if (!globalResult.allowed) {
        return {
          allowed: false,
          reason: `全局通道 [${channel}] 触发配额保护频控`,
          retryAfterSeconds: globalResult.retryAfterSeconds
        };
      }
    }

    const ipCfg = this.ipConfigs[channel];
    if (ipCfg) {
      const ipResult = this.consumeFromMap(
        this.ipBuckets,
        `ip:${channel}:${clientIp}`,
        ipCfg,
        nowMs,
        true
      );
      if (this.ipBuckets.size > this.maxIpBuckets) {
        this.pruneIpBuckets(nowMs);
      }
      if (!ipResult.allowed) {
        return {
          allowed: false,
          reason: "当前客户端请求过于频繁，请稍候再试",
          retryAfterSeconds: ipResult.retryAfterSeconds
        };
      }
    }

    return { allowed: true };
  }

  private consumeFromMap(
    store: Map<string, BucketState>,
    key: string,
    cfg: BucketConfig,
    nowMs: number,
    maintainLruOrder: boolean
  ): { allowed: boolean; retryAfterSeconds?: number } {
    const existing = store.get(key) ?? {
      tokens: cfg.capacity,
      lastRefillMs: nowMs,
      lastTouchedMs: nowMs
    };

    const elapsedMinutes = Math.max(0, (nowMs - existing.lastRefillMs) / 60000);
    const refilled = Math.min(
      cfg.capacity,
      existing.tokens + elapsedMinutes * cfg.refillTokensPerMinute
    );

    if (maintainLruOrder && store.has(key)) {
      store.delete(key);
    }

    if (refilled < 1) {
      const missing = 1 - refilled;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((missing / cfg.refillTokensPerMinute) * 60)
      );
      store.set(key, { tokens: refilled, lastRefillMs: nowMs, lastTouchedMs: nowMs });
      return { allowed: false, retryAfterSeconds };
    }

    store.set(key, {
      tokens: refilled - 1,
      lastRefillMs: nowMs,
      lastTouchedMs: nowMs
    });
    return { allowed: true };
  }
}

/** 进程级共享令牌桶实例，供服务入口与直答精炼管线共用，防止多通道绕过配额保护 */
export const sharedRateLimiter = new RateLimitTokenBucket();
