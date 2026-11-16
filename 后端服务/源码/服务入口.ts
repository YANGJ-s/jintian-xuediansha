import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import type { Request, Response } from "express";
import { buildSanitizedReadiness, loadEnvConfig } from "./环境配置.js";
import { ZhihuOAuthManager } from "./接口接入/知乎OAuth认证.js";
import { ZhihuOpenPlatformClient, ZhihuPlatformError } from "./接口接入/知乎开放平台客户端.js";
import { RateLimitTokenBucket } from "./接口接入/限流令牌桶.js";
import {
  computeSampleCountedChart
} from "./管线/确定性防幻觉校验器.js";
import { orchestrateWorkspaceResolve } from "./管线/实时检索编排器.js";
import { listCuratedSeeds } from "./管线/馆藏种子加载器.js";
import type { QuotaApiId } from "./数据类型/专刊契约.js";

const envConfig = loadEnvConfig();
const zhihuClient = new ZhihuOpenPlatformClient(envConfig);
const oauthManager = new ZhihuOAuthManager(envConfig);
const rateLimiter = new RateLimitTokenBucket();

/** 用户打卡进度与五维定制偏好内存隔离存储（按 session user.uid 隔离） */
const userProgressStore = new Map<
  string,
  {
    checkedNodeIds: Record<string, string[]>;
    preferences?: Record<string, unknown>;
    updatedAt: string;
  }
>();

const app = express();

app.use(
  cors({
    origin: envConfig.frontendOrigin,
    credentials: true
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser(envConfig.sessionSecret));

function getClientIp(req: Request): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim();
  }
  return req.socket.remoteAddress || "unknown";
}

/**
 * 1. 健康自检与脱敏就绪面板接口：GET /api/health
 */
app.get("/api/health", (_req: Request, res: Response) => {
  const readiness = buildSanitizedReadiness(envConfig);
  res.json({
    ok: true,
    service: "jintian-xuediansha-backend",
    timestamp: new Date().toISOString(),
    readiness
  });
});

/**
 * 2. 知乎开放 API 自然日额度查询：GET /api/quota
 * 查询本身不消耗业务额度
 */
app.get("/api/quota", async (req: Request, res: Response) => {
  try {
    const rawIds = typeof req.query.apiIds === "string" ? req.query.apiIds : "";
    const apiIds = rawIds
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean) as QuotaApiId[];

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
app.get("/api/auth/zhihu/login", (_req: Request, res: Response) => {
  if (!oauthManager.isOAuthConfigured()) {
    res.status(503).json({
      ok: false,
      code: "OAUTH_NOT_CONFIGURED",
      message:
        "尚未配置知乎 OAuth 凭证（ZHIHU_OAUTH_APP_ID / ZHIHU_OAUTH_APP_KEY），请先使用评委体验账号或前往赛事页面领取"
    });
    return;
  }
  const authorizeUrl = oauthManager.buildAuthorizeUrl();
  res.redirect(authorizeUrl);
});

app.get("/api/auth/zhihu/callback", async (req: Request, res: Response) => {
  try {
    const authCode = oauthManager.extractCallbackCode(req.query as Record<string, unknown>);
    if (!authCode) {
      res.status(400).json({
        ok: false,
        code: "MISSING_AUTHORIZATION_CODE",
        message: "知乎授权回调未携带 authorization_code 或 code 参数"
      });
      return;
    }

    const tokenData = await oauthManager.exchangeAccessToken(authCode);
    const userProfile = await oauthManager.fetchAuthorizedUserProfile(tokenData.access_token);
    const session = oauthManager.createOAuthSession(
      userProfile,
      tokenData.access_token,
      tokenData.expires_in
    );
    oauthManager.attachSessionCookie(res, session);
    res.redirect(`${envConfig.frontendOrigin}/?oauth=success`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "知乎 OAuth 回调处理失败";
    res.redirect(`${envConfig.frontendOrigin}/?oauth=error&reason=${encodeURIComponent(message)}`);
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
    oauthManager.attachSessionCookie(res, session);
    res.json({
      ok: true,
      ...oauthManager.toPublicUserPayload(session)
    });
  } catch (err) {
    res.status(401).json({
      ok: false,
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
 * 返回 3 份 100% 真实知乎出处馆藏正刊列表与真实样本篇数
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
 * - 优先级 1：命中 3 份馆藏种子 → 0ms 秒回（0 配额消耗）；
 * - 优先级 2：显式空态演示词（水下考古摄影 / cold）→ 返回防幻觉留白示例（0 配额消耗）；
 * - 优先级 3：命中本地磁盘缓存（后端服务/.cache/实时检索缓存.json）→ 0ms 秒回（0 配额消耗）；
 * - 优先级 4：调用知乎开放平台真实搜索（Count=10）构建 TopicWorkspace 并写入本地磁盘缓存。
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

  try {
    const preferLiveSearch =
      typeof req.body?.preferLiveSearch === "boolean" ? req.body.preferLiveSearch : true;

    // 仅当可能需要发起外部实时检索时才检查频控桶
    if (preferLiveSearch && !isColdDemoAlias) {
      const bucketCheck = rateLimiter.tryConsume("workspace_resolve", getClientIp(req));
      if (!bucketCheck.allowed) {
        res.status(429).json({
          ok: false,
          message: bucketCheck.reason,
          retryAfterSeconds: bucketCheck.retryAfterSeconds
        });
        return;
      }
    }

    const result = await orchestrateWorkspaceResolve(
      {
        topicId: rawTopicId,
        query: rawQuery,
        preferLiveSearch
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
    res.status(500).json({
      ok: false,
      message: err instanceof Error ? err.message : "课题检索处理异常"
    });
  }
});

/**
 * 5. 轻量重排占位路由（绝不消耗知乎直答额度）：POST /api/workspace/rebalance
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
 * 6. 单课「朱砂核讫章」打卡与偏好保存/查询路由：GET & POST /api/progress/checkin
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
  const session = oauthManager.getSessionFromRequest(req);
  const ownerKey = session ? `${session.provider}:${session.user.uid}` : `guest:${getClientIp(req)}`;
  const topicId = typeof req.body?.topicId === "string" ? req.body.topicId.trim() : "default";
  const checkedIds = Array.isArray(req.body?.checkedNodeIds)
    ? req.body.checkedNodeIds.filter((x: unknown): x is string => typeof x === "string")
    : [];

  const current = userProgressStore.get(ownerKey) ?? {
    checkedNodeIds: {},
    updatedAt: new Date().toISOString()
  };
  current.checkedNodeIds[topicId] = Array.from(new Set(checkedIds));
  if (req.body?.preferences && typeof req.body.preferences === "object") {
    current.preferences = req.body.preferences as Record<string, unknown>;
  }
  current.updatedAt = new Date().toISOString();
  userProgressStore.set(ownerKey, current);

  res.json({
    ok: true,
    ownerScope: session ? session.provider : "guest_ephemeral",
    topicId,
    checkedNodeIds: current.checkedNodeIds[topicId],
    updatedAt: current.updatedAt
  });
});

const server = app.listen(envConfig.port, () => {
  console.log(
    `[今天学点啥·后端网关] 已启动: http://localhost:${envConfig.port} (健康检查: /api/health)`
  );
});

function gracefulShutdown() {
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", gracefulShutdown);
process.on("SIGTERM", gracefulShutdown);
