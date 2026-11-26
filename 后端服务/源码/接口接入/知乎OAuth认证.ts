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
const OAUTH_CSRF_COOKIE_NAME = "jtxds_oauth_csrf";
const OAUTH_CSRF_TTL_MS = 10 * 60 * 1000;
const OAUTH_FETCH_TIMEOUT_MS = 10_000;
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

/**
 * 恒定时间字符串比对（先做 SHA-256 归一化为定长 32 字节摘要，再执行 timingSafeEqual 防时序侧信道）
 */
function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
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

export type OAuthCallbackErrorCode =
  | "OAUTH_CSRF_INVALID"
  | "OAUTH_CODE_MISSING"
  | "OAUTH_TOKEN_FAILED"
  | "OAUTH_PROFILE_FAILED"
  | "OAUTH_CALLBACK_FAILED";

export class OAuthFlowError extends Error {
  public readonly publicCode: OAuthCallbackErrorCode;

  constructor(publicCode: OAuthCallbackErrorCode, internalMessage: string) {
    super(internalMessage);
    this.name = "OAuthFlowError";
    this.publicCode = publicCode;
  }
}

/**
 * 在 JSON.parse 之前从原始 JSON 文本中无损提取 int64 `uid` 为字符串，
 * 防止超过 Number.MAX_SAFE_INTEGER (9007199254740991) 时发生 IEEE-754 精度截断
 * （如示例 uid: 969570047710216200 或更大 64 位整数）
 */
export function parseZhihuOAuthUserLossless(rawJsonText: string): ZhihuOAuthUser {
  const uidMatch = rawJsonText.match(/"uid"\s*:\s*"?(\d+)"?/);
  let parsed: Record<string, unknown> & { code?: number; data?: unknown };
  try {
    parsed = JSON.parse(rawJsonText) as Record<string, unknown> & {
      code?: number;
      data?: unknown;
    };
  } catch {
    throw new OAuthFlowError("OAUTH_PROFILE_FAILED", "知乎用户信息接口返回非 JSON 响应");
  }

  // 协议核验：历史实测 code: 20000 可代表成功，切勿将所有非零 code 视为失败；
  // 但类似 {"code":404,"data":"User don't exist"} 或无有效用户标识时必须拒绝建会话
  if (
    typeof parsed.code === "number" &&
    parsed.code !== 0 &&
    parsed.code !== 20000 &&
    !parsed.fullname &&
    !uidMatch
  ) {
    throw new OAuthFlowError(
      "OAUTH_PROFILE_FAILED",
      `知乎用户信息接口返回业务错误（code=${parsed.code}）：${String(parsed.data || "未知错误")}`
    );
  }

  const nestedData =
    parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)
      ? (parsed.data as Record<string, unknown>)
      : parsed;

  const losslessUid =
    uidMatch?.[1] || (typeof nestedData.uid === "string" ? nestedData.uid.trim() : "");

  const hashId = typeof nestedData.hash_id === "string" ? nestedData.hash_id : "";
  const fullname = typeof nestedData.fullname === "string" ? nestedData.fullname : "";

  if (!losslessUid && !hashId && !fullname) {
    throw new OAuthFlowError(
      "OAUTH_PROFILE_FAILED",
      "知乎用户信息响应缺少有效用户标识（uid / hash_id / fullname 均为空）"
    );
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
 * 2. Login CSRF 防护：发起授权时下发短时 HttpOnly SameSite=Lax 一次性签名 Cookie，回调时校验并销毁（同时兼容官方不回传 state）
 * 3. 会话 Cookie 使用 SESSION_SECRET 做 HMAC-SHA256 签名校验（兼容平滑回退旧格式），并动态判断 secure 属性
 * 4. Token / User / UserData 全部配备 10s AbortSignal.timeout 与非 JSON 容错；64 位 uid 正则无损提取
 * 5. 评委口令比对使用 timingSafeEqual，会话与真实知乎用户严格隔离
 */
export class ZhihuOAuthManager {
  private readonly cfg: AppEnvConfig;
  private readonly sessionCacheDir: string;
  private readonly sessionCacheFile: string;
  private readonly sessions = new Map<string, AppUserSession>();

  constructor(cfg: AppEnvConfig) {
    this.cfg = cfg;
    this.sessionCacheDir = cfg.dataCacheDir || path.join(resolveBackendRootDir(), ".cache");
    this.sessionCacheFile = path.join(this.sessionCacheDir, "用户会话状态.json");
    this.loadSessionsFromDisk();
  }

  public isOAuthConfigured(): boolean {
    return Boolean(
      this.cfg.zhihuOAuthAppId &&
        this.cfg.zhihuOAuthAppKey &&
        this.cfg.zhihuOAuthRedirectUri
    );
  }

  private signValue(payload: string): string {
    return crypto
      .createHmac("sha256", this.cfg.sessionSecret)
      .update(payload, "utf8")
      .digest("hex")
      .slice(0, 32);
  }

  private formatSignedSessionCookie(sessionId: string): string {
    return `${sessionId}.${this.signValue(`sid:${sessionId}`)}`;
  }

  private verifyAndExtractSessionId(rawCookieValue: unknown): string | null {
    if (typeof rawCookieValue !== "string") return null;
    const trimmed = rawCookieValue.trim();
    if (!trimmed) return null;

    const dotIdx = trimmed.indexOf(".");
    if (dotIdx > 0) {
      const sid = trimmed.slice(0, dotIdx);
      const sig = trimmed.slice(dotIdx + 1);
      if (!sid || !sig) return null;
      const expected = this.signValue(`sid:${sid}`);
      if (!timingSafeStringEqual(sig, expected)) {
        return null;
      }
      return sid;
    }

    // 兼容平滑过渡历史未签名 Cookie（仅放行 48 位十六进制格式且已存在于服务端会话表）
    if (/^[a-f0-9]{48}$/i.test(trimmed) && this.sessions.has(trimmed)) {
      return trimmed;
    }
    return null;
  }

  /**
   * 动态计算 Cookie secure 标记：
   * 1. 若显式配置 COOKIE_SECURE=true/false，优先遵循环境变量；
   * 2. 否则按 req.secure 或反向代理 x-forwarded-proto === "https" 判断（避免本地 HTTP 生产验包丢 Cookie）。
   */
  public resolveCookieSecure(req?: Request): boolean {
    const override = (process.env.COOKIE_SECURE || "").trim().toLowerCase();
    if (override === "true" || override === "1") return true;
    if (override === "false" || override === "0") return false;
    if (req) {
      const forwardedProto = String(req.headers["x-forwarded-proto"] || "")
        .split(",")[0]
        .trim()
        .toLowerCase();
      return Boolean(req.secure || forwardedProto === "https");
    }
    return this.cfg.nodeEnv === "production";
  }

  /**
   * 发起 OAuth 登录前下发短时（10 分钟）HttpOnly SameSite=Lax 一次性防 Login CSRF Cookie
   */
  public attachOAuthLoginCsrfCookie(res: Response, req?: Request): string {
    const nonce = crypto.randomBytes(16).toString("hex");
    const issuedAt = String(Date.now());
    const body = `${nonce}:${issuedAt}`;
    const sig = this.signValue(`oauth_csrf:${body}`);
    const token = `${body}.${sig}`;

    res.cookie(OAUTH_CSRF_COOKIE_NAME, token, {
      httpOnly: true,
      secure: this.resolveCookieSecure(req),
      sameSite: "lax",
      maxAge: OAUTH_CSRF_TTL_MS,
      path: "/"
    });
    return nonce;
  }

  /**
   * 回调时核验并立即销毁一次性 Login CSRF Cookie（保留对知乎官方不回传 state 参数的兼容）
   */
  public verifyAndConsumeOAuthCsrfCookie(req: Request, res: Response): boolean {
    const rawToken = req.cookies?.[OAUTH_CSRF_COOKIE_NAME];
    res.clearCookie(OAUTH_CSRF_COOKIE_NAME, {
      httpOnly: true,
      secure: this.resolveCookieSecure(req),
      sameSite: "lax",
      path: "/"
    });

    if (typeof rawToken !== "string" || !rawToken.includes(".")) {
      return false;
    }
    const dotIdx = rawToken.lastIndexOf(".");
    const body = rawToken.slice(0, dotIdx);
    const sig = rawToken.slice(dotIdx + 1);
    if (!body || !sig) {
      return false;
    }

    const expected = this.signValue(`oauth_csrf:${body}`);
    if (!timingSafeStringEqual(sig, expected)) {
      return false;
    }

    const parts = body.split(":");
    if (parts.length !== 2) return false;
    const issuedAt = Number.parseInt(parts[1], 10);
    if (!Number.isFinite(issuedAt)) return false;
    const ageMs = Date.now() - issuedAt;
    return ageMs >= 0 && ageMs <= OAUTH_CSRF_TTL_MS;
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
      throw new OAuthFlowError("OAUTH_TOKEN_FAILED", "知乎 OAuth 凭证未配置，无法换取 access_token");
    }
    const formBody = new URLSearchParams({
      app_id: this.cfg.zhihuOAuthAppId,
      app_key: this.cfg.zhihuOAuthAppKey,
      grant_type: "authorization_code",
      redirect_uri: this.cfg.zhihuOAuthRedirectUri,
      code: authorizationCode
    });

    let resp: globalThis.Response;
    try {
      resp = await fetch(`${this.cfg.zhihuOpenApiBaseUrl}/access_token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: formBody.toString(),
        signal: AbortSignal.timeout(OAUTH_FETCH_TIMEOUT_MS)
      });
    } catch (err) {
      throw new OAuthFlowError(
        "OAUTH_TOKEN_FAILED",
        `换取知乎 OAuth access_token 网络/超时异常: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    const rawText = await resp.text();
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      throw new OAuthFlowError(
        "OAUTH_TOKEN_FAILED",
        `知乎 OAuth Token 接口返回非 JSON 响应（HTTP ${resp.status}）`
      );
    }

    const nested =
      parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)
        ? (parsed.data as Record<string, unknown>)
        : parsed;

    const accessToken =
      typeof nested.access_token === "string" ? nested.access_token.trim() : "";

    // 优先检查 access_token 是否存在，兼容业务字段 code: 20000 表示成功
    if (!resp.ok || !accessToken) {
      const codeInfo = parsed.code !== undefined ? ` (code=${String(parsed.code)})` : "";
      throw new OAuthFlowError(
        "OAUTH_TOKEN_FAILED",
        `换取知乎 OAuth access_token 失败（HTTP ${resp.status}${codeInfo}）`
      );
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
    let resp: globalThis.Response;
    try {
      resp = await fetch(`${this.cfg.zhihuOpenApiBaseUrl}/user`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${oauthAccessToken}`
        },
        signal: AbortSignal.timeout(OAUTH_FETCH_TIMEOUT_MS)
      });
    } catch (err) {
      throw new OAuthFlowError(
        "OAUTH_PROFILE_FAILED",
        `获取知乎授权用户基础信息网络/超时异常: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    const rawText = await resp.text();
    if (!resp.ok) {
      throw new OAuthFlowError(
        "OAUTH_PROFILE_FAILED",
        `获取知乎授权用户基础信息失败（HTTP ${resp.status}）`
      );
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
      },
      signal: AbortSignal.timeout(OAUTH_FETCH_TIMEOUT_MS)
    });

    const rawText = await resp.text();
    let parsed: ZhihuApiEnvelope<T>;
    try {
      parsed = JSON.parse(rawText) as ZhihuApiEnvelope<T>;
    } catch {
      throw new Error(`用户数据接口返回非 JSON 响应（HTTP ${resp.status}）`);
    }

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
   * - 口令保护态（DEMO_JUDGE_PASSWORD 非空）：使用 timingSafeEqual 校验，无口令返回 JUDGE_PASSWORD_REQUIRED，口令不匹配返回 JUDGE_PASSWORD_INVALID。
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
      if (!timingSafeStringEqual(normalizedPassword, this.cfg.demoJudgePassword)) {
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
    const sid = this.verifyAndExtractSessionId(req.cookies?.[SESSION_COOKIE_NAME]);
    if (!sid) {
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

  public attachSessionCookie(res: Response, session: AppUserSession, req?: Request): void {
    const maxAgeMs = Math.max(1000, session.expiresAt - Date.now());
    res.cookie(SESSION_COOKIE_NAME, this.formatSignedSessionCookie(session.sessionId), {
      httpOnly: true,
      secure: this.resolveCookieSecure(req),
      sameSite: "lax",
      maxAge: maxAgeMs,
      path: "/"
    });
  }

  public destroySession(req: Request, res: Response): void {
    const sid = this.verifyAndExtractSessionId(req.cookies?.[SESSION_COOKIE_NAME]);
    if (sid) {
      const removed = this.sessions.delete(sid);
      if (removed) {
        this.persistSessionsToDisk();
      }
    }
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      secure: this.resolveCookieSecure(req),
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
   * 带随机后缀原子落盘未过期会话（严格剥离 oauthAccessToken 不写盘，只读文件系统自动降级为纯内存会话）
   */
  private persistSessionsToDisk(): void {
    const tempFile = path.join(
      this.sessionCacheDir,
      `用户会话状态.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`
    );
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
      fs.writeFileSync(tempFile, serialized, "utf-8");
      try {
        fs.renameSync(tempFile, this.sessionCacheFile);
      } catch {
        fs.writeFileSync(this.sessionCacheFile, serialized, "utf-8");
        try {
          fs.unlinkSync(tempFile);
        } catch {
          // 忽略临时文件清理异常
        }
      }
    } catch (err) {
      try {
        if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
      } catch {
        // 忽略清理异常
      }
      console.warn(
        "[今天学点啥·OAuth会话] 写入用户会话状态缓存失败，已降级为内存会话:",
        err instanceof Error ? err.message : err
      );
    }
  }
}
