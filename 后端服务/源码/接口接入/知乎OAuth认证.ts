import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Request, Response } from "express";
import type { AppEnvConfig } from "../环境配置.js";
import type {
  AppUserSession,
  ZhihuApiEnvelope,
  ZhihuOAuthTokenResponse,
  ZhihuOAuthUser
} from "../数据类型/专刊契约.js";

const SESSION_COOKIE_NAME = "jtxds_sid";
const DEFAULT_SESSION_TTL_SECONDS = 3600 * 6;
const MAX_PERSISTED_SESSIONS = 500;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * 兼容 后端服务/源码/接口接入 与 后端服务/dist/接口接入 两种目录深度定位 后端服务 根目录
 */
function resolveBackendRootDir(): string {
  const candidates = [
    path.resolve(__dirname, "../.."),
    path.resolve(__dirname, ".."),
    path.resolve(__dirname, "../../..")
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "package.json"))) {
      return dir;
    }
  }
  return path.resolve(__dirname, "../..");
}

export type DemoJudgeAuthCode =
  | "JUDGE_ACCOUNT_DISABLED"
  | "JUDGE_USERNAME_MISMATCH"
  | "JUDGE_PASSWORD_REQUIRED"
  | "JUDGE_PASSWORD_INVALID";

export class DemoJudgeAuthError extends Error {
  public readonly code: DemoJudgeAuthCode;
  public readonly httpStatus: number;

  constructor(code: DemoJudgeAuthCode, message: string, httpStatus = 401) {
    super(message);
    this.name = "DemoJudgeAuthError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

/**
 * 在 JSON.parse 之前从原始 JSON 文本中无损提取 int64 `uid` 为字符串，
 * 防止超过 Number.MAX_SAFE_INTEGER (9007199254740991) 时发生 IEEE-754 精度截断
 * （如示例 uid: 969570047710216200 或更大 64 位整数）
 */
export function parseZhihuOAuthUserLossless(rawJsonText: string): ZhihuOAuthUser {
  const uidMatch = rawJsonText.match(/"uid"\s*:\s*"?(\d+)"?/);
  const parsed = JSON.parse(rawJsonText) as Record<string, unknown> & {
    code?: number;
    data?: unknown;
  };

  // 协议核验：历史实测 code: 20000 可代表成功，切勿将所有非零 code 视为失败；
  // 但类似 {"code":404,"data":"User don't exist"} 或无有效用户标识时必须拒绝建会话
  if (
    typeof parsed.code === "number" &&
    parsed.code !== 0 &&
    parsed.code !== 20000 &&
    !parsed.fullname &&
    !uidMatch
  ) {
    throw new Error(
      `知乎用户信息接口返回业务错误（code=${parsed.code}）：${String(parsed.data || "未知错误")}`
    );
  }

  const nestedData =
    parsed.data && typeof parsed.data === "object"
      ? (parsed.data as Record<string, unknown>)
      : parsed;

  const nestedUidMatch =
    !uidMatch && typeof parsed.data === "object"
      ? JSON.stringify(parsed.data).match(/"uid"\s*:\s*"?(\d+)"?/)
      : null;

  const losslessUid =
    uidMatch?.[1] ||
    nestedUidMatch?.[1] ||
    (typeof nestedData.uid === "string" ? nestedData.uid : "");

  const hashId = typeof nestedData.hash_id === "string" ? nestedData.hash_id : "";
  const fullname = typeof nestedData.fullname === "string" ? nestedData.fullname : "";

  if (!losslessUid && !hashId && !fullname) {
    throw new Error("知乎用户信息响应缺少有效用户标识（uid / hash_id / fullname 均为空）");
  }

  return {
    uid: losslessUid || hashId,
    hashId,
    fullname: fullname || "知乎用户",
    gender: typeof nestedData.gender === "string" ? nestedData.gender : "unknown",
    headline: typeof nestedData.headline === "string" ? nestedData.headline : "",
    description: typeof nestedData.description === "string" ? nestedData.description : "",
    avatarPath: typeof nestedData.avatar_path === "string" ? nestedData.avatar_path : "",
    url: typeof nestedData.url === "string" ? nestedData.url : "",
    email: typeof nestedData.email === "string" ? nestedData.email : "",
    phoneNo:
      typeof nestedData.phone_no === "string" && nestedData.phone_no
        ? nestedData.phone_no
        : typeof nestedData.phone === "string"
          ? nestedData.phone
          : ""
  };
}

/**
 * 知乎黑客松专属 OAuth 认证与评委隔离测试会话管理器
 * 严格遵循 references/hackathon-oauth.md、oauth.md、hackathon-user-profile-api.md、user-api.md：
 * 1. 授权跳转：GET https://openapi.zhihu.com/authorize?redirect_uri=...&app_id=...&response_type=code
 * 2. 回调兼容：优先读取实测主路径 `authorization_code`，兼容 `code`，提交至 `/access_token` 时统一映射为表单参数 `code`
 *    （注：线上实测回调不回传 `state`，故通过严格核对 redirect_uri 与后端 HttpOnly Cookie 会话保障安全）
 * 3. Token 交换：POST https://openapi.zhihu.com/access_token (application/x-www-form-urlencoded)，兼容 `code: 20000`
 * 4. 基础信息：GET https://openapi.zhihu.com/user (Authorization: Bearer <oauth_access_token>)，无损提取 64 位 uid
 * 5. 用户数据列表双凭证支持：Authorization: Bearer <Access Secret> + X-OAuth-Token: <oauth_access_token> + X-Request-Timestamp
 * 6. 评委测试账号与真实知乎用户会话严格物理隔离，绝不回退或暴露 Access Secret 本人数据
 */
export class ZhihuOAuthManager {
  private readonly cfg: AppEnvConfig;
  private readonly sessionCacheDir: string;
  private readonly sessionCacheFile: string;
  private readonly sessionTempFile: string;
  private readonly sessions = new Map<string, AppUserSession>();

  constructor(cfg: AppEnvConfig) {
    this.cfg = cfg;
    this.sessionCacheDir = cfg.dataCacheDir || path.join(resolveBackendRootDir(), ".cache");
    this.sessionCacheFile = path.join(this.sessionCacheDir, "用户会话状态.json");
    this.sessionTempFile = path.join(this.sessionCacheDir, "用户会话状态_写入中.json");
    this.loadSessionsFromDisk();
  }

  public isOAuthConfigured(): boolean {
    return Boolean(
      this.cfg.zhihuOAuthAppId &&
        this.cfg.zhihuOAuthAppKey &&
        this.cfg.zhihuOAuthRedirectUri
    );
  }

  public buildAuthorizeUrl(): string {
    if (!this.isOAuthConfigured()) {
      throw new Error(
        "尚未配置 ZHIHU_OAUTH_APP_ID / ZHIHU_OAUTH_APP_KEY / ZHIHU_OAUTH_REDIRECT_URI"
      );
    }
    const params = new URLSearchParams({
      redirect_uri: this.cfg.zhihuOAuthRedirectUri,
      app_id: this.cfg.zhihuOAuthAppId,
      response_type: "code"
    });
    return `${this.cfg.zhihuOpenApiBaseUrl}/authorize?${params.toString()}`;
  }

  /**
   * 从回调 Query 中提取授权码：实测主路径为 `authorization_code`，兼容 `code`
   */
  public extractCallbackCode(query: Record<string, unknown>): string {
    const authCode =
      typeof query.authorization_code === "string"
        ? query.authorization_code.trim()
        : typeof query.code === "string"
          ? query.code.trim()
          : "";
    return authCode;
  }

  public async exchangeAccessToken(authorizationCode: string): Promise<ZhihuOAuthTokenResponse> {
    if (!this.isOAuthConfigured()) {
      throw new Error("知乎 OAuth 凭证未配置，无法换取 access_token");
    }
    const formBody = new URLSearchParams({
      app_id: this.cfg.zhihuOAuthAppId,
      app_key: this.cfg.zhihuOAuthAppKey,
      grant_type: "authorization_code",
      redirect_uri: this.cfg.zhihuOAuthRedirectUri,
      code: authorizationCode
    });

    const resp = await fetch(`${this.cfg.zhihuOpenApiBaseUrl}/access_token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: formBody.toString()
    });

    const rawText = await resp.text();
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      throw new Error(`知乎 OAuth Token 接口返回非 JSON 响应（HTTP ${resp.status}）`);
    }

    const nested =
      parsed.data && typeof parsed.data === "object"
        ? (parsed.data as Record<string, unknown>)
        : parsed;

    const accessToken =
      typeof nested.access_token === "string" ? nested.access_token.trim() : "";

    // 优先检查 access_token 是否存在，兼容业务字段 code: 20000 表示成功
    if (!resp.ok || !accessToken) {
      const codeInfo = parsed.code !== undefined ? ` (code=${String(parsed.code)})` : "";
      throw new Error(`换取知乎 OAuth access_token 失败（HTTP ${resp.status}${codeInfo}）`);
    }

    const expiresIn =
      typeof nested.expires_in === "number" && nested.expires_in > 0
        ? nested.expires_in
        : DEFAULT_SESSION_TTL_SECONDS;

    return {
      access_token: accessToken,
      token_type: typeof nested.token_type === "string" ? nested.token_type : "Bearer",
      expires_in: expiresIn,
      code: typeof parsed.code === "number" ? parsed.code : undefined
    };
  }

  public async fetchAuthorizedUserProfile(oauthAccessToken: string): Promise<ZhihuOAuthUser> {
    const resp = await fetch(`${this.cfg.zhihuOpenApiBaseUrl}/user`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${oauthAccessToken}`
      }
    });
    const rawText = await resp.text();
    if (!resp.ok) {
      throw new Error(`获取知乎授权用户基础信息失败（HTTP ${resp.status}）`);
    }
    return parseZhihuOAuthUserLossless(rawText);
  }

  /**
   * 双凭证调用授权用户公开范围列表接口（创作列表、关注列表、收藏夹与近期收藏）
   * 注意：仅当已持有真实知乎用户的 oauthAccessToken 时调用；若 Token 失效则立即终止，严禁静默回退到 Access Secret 本人账号
   */
  public async fetchAuthorizedUserDataList<T>(
    oauthAccessToken: string,
    endpointPath:
      | "/api/v1/user/contents"
      | "/api/v1/user/followees"
      | "/api/v1/user/favlists"
      | "/api/v1/user/favlist_contents"
      | "/api/v1/user/collections",
    queryParams: Record<string, string | undefined> = {}
  ): Promise<T> {
    if (!oauthAccessToken) {
      throw new Error("缺少用户 OAuth access_token，已阻断访问以防回退至平台本人身份");
    }
    if (!this.cfg.zhihuAccessSecret) {
      throw new Error("读取授权用户列表数据需要同时在服务端配置 ZHIHU_ACCESS_SECRET");
    }

    const url = new URL(endpointPath, `${this.cfg.zhihuApiBaseUrl}/`);
    for (const [k, v] of Object.entries(queryParams)) {
      if (v !== undefined && v !== "") {
        url.searchParams.set(k, v);
      }
    }

    const resp = await fetch(url.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${this.cfg.zhihuAccessSecret}`,
        "X-OAuth-Token": oauthAccessToken,
        "X-Request-Timestamp": Math.floor(Date.now() / 1000).toString(),
        "Content-Type": "application/json"
      }
    });

    const parsed = (await resp.json()) as ZhihuApiEnvelope<T>;
    if (!resp.ok || parsed.Code !== 0) {
      throw new Error(parsed.Message || `用户数据接口返回错误（Code=${parsed.Code}）`);
    }
    return parsed.Data;
  }

  public createOAuthSession(
    profile: ZhihuOAuthUser,
    oauthAccessToken: string,
    expiresInSeconds: number
  ): AppUserSession {
    this.pruneExpiredSessions();
    const now = Date.now();
    const sessionId = crypto.randomBytes(24).toString("hex");
    const session: AppUserSession = {
      sessionId,
      provider: "zhihu_oauth",
      createdAt: now,
      expiresAt: now + expiresInSeconds * 1000,
      oauthAccessToken,
      user: {
        uid: profile.uid,
        displayName: profile.fullname,
        headline: profile.headline,
        avatarUrl: profile.avatarPath,
        isDemoJudge: false
      }
    };
    this.sessions.set(sessionId, session);
    this.persistSessionsToDisk();
    return session;
  }

  /**
   * 评委测试账号一键登录：与真实知乎用户和平台 Access Secret 完全隔离，不暴露任何真实用户数据
   * - 默认态（DEMO_JUDGE_PASSWORD 为空）：一键免密直通创建隔离 demo_judge 会话；
   * - 口令保护态（DEMO_JUDGE_PASSWORD 非空）：无口令返回 JUDGE_PASSWORD_REQUIRED，口令不匹配返回 JUDGE_PASSWORD_INVALID。
   */
  public createDemoJudgeSession(username: string, password?: string): AppUserSession {
    if (!this.cfg.demoJudgeAccountEnabled) {
      throw new DemoJudgeAuthError(
        "JUDGE_ACCOUNT_DISABLED",
        "当前环境已关闭评委测试账号登录入口",
        401
      );
    }
    if (username.trim() !== this.cfg.demoJudgeUsername) {
      throw new DemoJudgeAuthError("JUDGE_USERNAME_MISMATCH", "测试账号用户名不匹配", 401);
    }
    if (this.cfg.demoJudgePassword) {
      const normalizedPassword = typeof password === "string" ? password : "";
      if (!normalizedPassword) {
        throw new DemoJudgeAuthError(
          "JUDGE_PASSWORD_REQUIRED",
          "当前环境已启用评委专席口令保护，请输入提报表单中的核验口令",
          401
        );
      }
      if (normalizedPassword !== this.cfg.demoJudgePassword) {
        throw new DemoJudgeAuthError(
          "JUDGE_PASSWORD_INVALID",
          "口令核验未通过，请核对提报表单说明",
          401
        );
      }
    }

    this.pruneExpiredSessions();
    const now = Date.now();
    const sessionId = crypto.randomBytes(24).toString("hex");
    const session: AppUserSession = {
      sessionId,
      provider: "demo_judge",
      createdAt: now,
      expiresAt: now + DEFAULT_SESSION_TTL_SECONDS * 1000,
      user: {
        uid: `demo_judge_${crypto.randomBytes(4).toString("hex")}`,
        displayName: "黑客松评委体验专席",
        headline: "隔离沙箱会话 · 不读取任何真实知乎私人数据",
        avatarUrl: "",
        isDemoJudge: true
      }
    };
    this.sessions.set(sessionId, session);
    this.persistSessionsToDisk();
    return session;
  }

  public getSessionFromRequest(req: Request): AppUserSession | null {
    const pruned = this.pruneExpiredSessions();
    if (pruned > 0) {
      this.persistSessionsToDisk();
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof sid !== "string" || !sid) {
      return null;
    }
    const session = this.sessions.get(sid);
    if (!session) {
      return null;
    }
    if (Date.now() >= session.expiresAt) {
      this.sessions.delete(sid);
      this.persistSessionsToDisk();
      return null;
    }
    return session;
  }

  public attachSessionCookie(res: Response, session: AppUserSession): void {
    const maxAgeMs = Math.max(1000, session.expiresAt - Date.now());
    res.cookie(SESSION_COOKIE_NAME, session.sessionId, {
      httpOnly: true,
      secure: this.cfg.nodeEnv === "production",
      sameSite: "lax",
      maxAge: maxAgeMs,
      path: "/"
    });
  }

  public destroySession(req: Request, res: Response): void {
    const sid = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof sid === "string" && sid) {
      const removed = this.sessions.delete(sid);
      if (removed) {
        this.persistSessionsToDisk();
      }
    }
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      secure: this.cfg.nodeEnv === "production",
      sameSite: "lax",
      path: "/"
    });
  }

  /**
   * 返回给前端的安全脱敏用户信息（绝不包含 oauthAccessToken 或内部 sessionId）
   */
  public toPublicUserPayload(session: AppUserSession | null) {
    if (!session) {
      return {
        authenticated: false,
        provider: null,
        user: null
      };
    }
    return {
      authenticated: true,
      provider: session.provider,
      expiresAt: new Date(session.expiresAt).toISOString(),
      user: session.user
    };
  }

  private pruneExpiredSessions(): number {
    const now = Date.now();
    let removed = 0;
    for (const [sid, sess] of this.sessions.entries()) {
      if (now >= sess.expiresAt) {
        this.sessions.delete(sid);
        removed += 1;
      }
    }
    return removed;
  }

  /**
   * 启动时从持久化目录（默认 后端服务/.cache/用户会话状态.json，或 DATA_CACHE_DIR）恢复未过期的脱敏会话
   */
  private loadSessionsFromDisk(): void {
    try {
      fs.mkdirSync(this.sessionCacheDir, { recursive: true });
      if (!fs.existsSync(this.sessionCacheFile)) {
        return;
      }
      const raw = fs.readFileSync(this.sessionCacheFile, "utf-8").trim();
      if (!raw) {
        return;
      }
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return;
      }

      const now = Date.now();
      const validSessions: AppUserSession[] = [];
      for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
        if (!key || !val || typeof val !== "object" || Array.isArray(val)) {
          continue;
        }
        const item = val as Record<string, unknown>;
        const sessionId =
          typeof item.sessionId === "string" && item.sessionId ? item.sessionId : key;
        const provider =
          item.provider === "zhihu_oauth" || item.provider === "demo_judge"
            ? item.provider
            : null;
        const createdAt = typeof item.createdAt === "number" ? item.createdAt : 0;
        const expiresAt = typeof item.expiresAt === "number" ? item.expiresAt : 0;
        const rawUser =
          item.user && typeof item.user === "object" && !Array.isArray(item.user)
            ? (item.user as Record<string, unknown>)
            : null;

        if (!provider || !rawUser || expiresAt <= now || typeof rawUser.uid !== "string" || !rawUser.uid) {
          continue;
        }

        validSessions.push({
          sessionId,
          provider,
          createdAt,
          expiresAt,
          user: {
            uid: rawUser.uid,
            displayName: typeof rawUser.displayName === "string" ? rawUser.displayName : "知乎用户",
            headline: typeof rawUser.headline === "string" ? rawUser.headline : "",
            avatarUrl: typeof rawUser.avatarUrl === "string" ? rawUser.avatarUrl : "",
            isDemoJudge: Boolean(rawUser.isDemoJudge)
          }
        });
      }

      validSessions.sort((a, b) => a.createdAt - b.createdAt);
      const sliced =
        validSessions.length > MAX_PERSISTED_SESSIONS
          ? validSessions.slice(validSessions.length - MAX_PERSISTED_SESSIONS)
          : validSessions;
      for (const sess of sliced) {
        this.sessions.set(sess.sessionId, sess);
      }
    } catch (err) {
      console.warn(
        "[今天学点啥·OAuth会话] 读取用户会话状态缓存失败，已回退为空会话表:",
        err instanceof Error ? err.message : err
      );
    }
  }

  /**
   * 原子落盘未过期会话至 后端服务/.cache/用户会话状态.json（严格剥离 oauthAccessToken 不写盘，最多保留最近 500 条）
   */
  private persistSessionsToDisk(): void {
    try {
      this.pruneExpiredSessions();
      if (this.sessions.size > MAX_PERSISTED_SESSIONS) {
        const sorted = Array.from(this.sessions.values()).sort(
          (a, b) => a.createdAt - b.createdAt
        );
        const overflow = sorted.length - MAX_PERSISTED_SESSIONS;
        for (let i = 0; i < overflow; i += 1) {
          this.sessions.delete(sorted[i].sessionId);
        }
      }

      const sanitizedPayload: Record<
        string,
        Omit<AppUserSession, "oauthAccessToken">
      > = {};
      for (const [sid, sess] of this.sessions.entries()) {
        sanitizedPayload[sid] = {
          sessionId: sess.sessionId,
          provider: sess.provider,
          createdAt: sess.createdAt,
          expiresAt: sess.expiresAt,
          user: {
            uid: sess.user.uid,
            displayName: sess.user.displayName,
            headline: sess.user.headline,
            avatarUrl: sess.user.avatarUrl,
            isDemoJudge: sess.user.isDemoJudge
          }
        };
      }

      fs.mkdirSync(this.sessionCacheDir, { recursive: true });
      const serialized = JSON.stringify(sanitizedPayload, null, 2);
      fs.writeFileSync(this.sessionTempFile, serialized, "utf-8");
      try {
        fs.renameSync(this.sessionTempFile, this.sessionCacheFile);
      } catch {
        fs.writeFileSync(this.sessionCacheFile, serialized, "utf-8");
        try {
          fs.unlinkSync(this.sessionTempFile);
        } catch {
          // 忽略临时文件清理异常
        }
      }
    } catch (err) {
      console.warn(
        "[今天学点啥·OAuth会话] 写入用户会话状态缓存失败:",
        err instanceof Error ? err.message : err
      );
    }
  }
}
