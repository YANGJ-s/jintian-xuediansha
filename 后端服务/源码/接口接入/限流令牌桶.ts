/**
 * 全局 Access Secret 令牌桶 + 单客户端 IP 频控保护
 * 目的：保护知乎直答（100次/自然日）与知乎热榜（100次/自然日）紧配额，防止突发并发冲垮额度
 */

export interface BucketConfig {
  capacity: number;
  refillTokensPerMinute: number;
}

interface BucketState {
  tokens: number;
  lastRefillMs: number;
}

export class RateLimitTokenBucket {
  private readonly globalConfigs: Record<string, BucketConfig>;
  private readonly ipConfigs: Record<string, BucketConfig>;
  private readonly globalBuckets = new Map<string, BucketState>();
  private readonly ipBuckets = new Map<string, BucketState>();

  constructor() {
    this.globalConfigs = {
      zhida_agent: { capacity: 6, refillTokensPerMinute: 4 },
      zhihu_search: { capacity: 30, refillTokensPerMinute: 40 },
      global_search: { capacity: 25, refillTokensPerMinute: 30 },
      hot_list: { capacity: 8, refillTokensPerMinute: 6 },
      workspace_resolve: { capacity: 12, refillTokensPerMinute: 15 }
    };

    this.ipConfigs = {
      zhida_agent: { capacity: 3, refillTokensPerMinute: 2 },
      workspace_resolve: { capacity: 6, refillTokensPerMinute: 6 },
      auth_attempt: { capacity: 10, refillTokensPerMinute: 10 }
    };
  }

  public tryConsume(channel: string, clientIp = "unknown"): {
    allowed: boolean;
    reason?: string;
    retryAfterSeconds?: number;
  } {
    const now = Date.now();

    const globalCfg = this.globalConfigs[channel];
    if (globalCfg) {
      const globalResult = this.consumeFromMap(
        this.globalBuckets,
        `global:${channel}`,
        globalCfg,
        now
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
        now
      );
      if (!ipResult.allowed) {
        return {
          allowed: false,
          reason: `当前客户端请求过于频繁，请稍候再试`,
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
    nowMs: number
  ): { allowed: boolean; retryAfterSeconds?: number } {
    const existing = store.get(key) ?? {
      tokens: cfg.capacity,
      lastRefillMs: nowMs
    };

    const elapsedMinutes = Math.max(0, (nowMs - existing.lastRefillMs) / 60000);
    const refilled = Math.min(
      cfg.capacity,
      existing.tokens + elapsedMinutes * cfg.refillTokensPerMinute
    );

    if (refilled < 1) {
      const missing = 1 - refilled;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((missing / cfg.refillTokensPerMinute) * 60)
      );
      store.set(key, { tokens: refilled, lastRefillMs: nowMs });
      return { allowed: false, retryAfterSeconds };
    }

    store.set(key, {
      tokens: refilled - 1,
      lastRefillMs: nowMs
    });
    return { allowed: true };
  }
}
