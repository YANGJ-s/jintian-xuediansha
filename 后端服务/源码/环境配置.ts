import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const candidateEnvPaths = [
  path.resolve(currentDir, "../../.env"),
  path.resolve(currentDir, "../.env"),
  path.resolve(process.cwd(), ".env")
];

for (const envPath of candidateEnvPaths) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    break;
  }
}

function detectDefaultZhihuCliBin(): string {
  const configured = (process.env.ZHIHU_CLI_BIN || "").trim();
  if (configured) {
    return configured;
  }
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    const winDefault = path.join(process.env.LOCALAPPDATA, "ZhihuCLI", "current", "zhihu-cli.exe");
    if (fs.existsSync(winDefault)) {
      return winDefault;
    }
  }
  const xdgBase =
    process.env.XDG_DATA_HOME ||
    (process.env.HOME ? path.join(process.env.HOME, ".local", "share") : "");
  if (xdgBase) {
    const unixDefault = path.join(xdgBase, "zhihu-cli", "current", "zhihu-cli");
    if (fs.existsSync(unixDefault)) {
      return unixDefault;
    }
  }
  return "";
}

export interface AppEnvConfig {
  nodeEnv: string;
  port: number;
  frontendOrigin: string;
  zhihuAccessSecret: string;
  zhihuApiBaseUrl: string;
  zhihuOpenApiBaseUrl: string;
  zhihuOAuthAppId: string;
  zhihuOAuthAppKey: string;
  zhihuOAuthRedirectUri: string;
  zhihuCliBin: string;
  kanshanLlmBaseUrl: string;
  kanshanLlmApiKey: string;
  kanshanLlmModel: string;
  sessionSecret: string;
  demoJudgeAccountEnabled: boolean;
  demoJudgeUsername: string;
  demoJudgePassword: string;
  dataCacheDir: string;
}

export function loadEnvConfig(): AppEnvConfig {
  const rawPort = Number.parseInt(process.env.PORT || "3001", 10);
  const rawDataCacheDir = (process.env.DATA_CACHE_DIR || "").trim();
  return {
    nodeEnv: (process.env.NODE_ENV || "development").trim(),
    port: Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 3001,
    frontendOrigin: (process.env.FRONTEND_ORIGIN || "http://localhost:5173").trim(),
    zhihuAccessSecret: (process.env.ZHIHU_ACCESS_SECRET || "").trim(),
    zhihuApiBaseUrl: (process.env.ZHIHU_API_BASE_URL || "https://developer.zhihu.com")
      .trim()
      .replace(/\/+$/, ""),
    zhihuOpenApiBaseUrl: (process.env.ZHIHU_OPENAPI_BASE_URL || "https://openapi.zhihu.com")
      .trim()
      .replace(/\/+$/, ""),
    zhihuOAuthAppId: (process.env.ZHIHU_OAUTH_APP_ID || "").trim(),
    zhihuOAuthAppKey: (process.env.ZHIHU_OAUTH_APP_KEY || "").trim(),
    zhihuOAuthRedirectUri: (
      process.env.ZHIHU_OAUTH_REDIRECT_URI || "http://localhost:3001/api/auth/zhihu/callback"
    ).trim(),
    zhihuCliBin: detectDefaultZhihuCliBin(),
    kanshanLlmBaseUrl: (process.env.KANSHAN_LLM_BASE_URL || "").trim().replace(/\/+$/, ""),
    kanshanLlmApiKey: (process.env.KANSHAN_LLM_API_KEY || "").trim(),
    kanshanLlmModel: (process.env.KANSHAN_LLM_MODEL || "").trim(),
    sessionSecret: (process.env.SESSION_SECRET || "dev-local-session-secret-do-not-use-in-prod").trim(),
    demoJudgeAccountEnabled:
      (process.env.DEMO_JUDGE_ACCOUNT_ENABLED || "true").trim().toLowerCase() !== "false",
    demoJudgeUsername: (process.env.DEMO_JUDGE_USERNAME || "judge_demo").trim(),
    demoJudgePassword: (process.env.DEMO_JUDGE_PASSWORD || "").trim(),
    dataCacheDir: rawDataCacheDir ? path.resolve(rawDataCacheDir) : ""
  };
}

export interface ReadinessSummary {
  nodeVersion: string;
  nodeEnv: string;
  port: number;
  frontendOrigin: string;
  credentials: {
    zhihuAccessSecretConfigured: boolean;
    zhihuOAuthConfigured: boolean;
    zhihuOAuthAppIdConfigured: boolean;
    zhihuOAuthRedirectUri: string;
    kanshanLlmConfigured: boolean;
    customSessionSecretConfigured: boolean;
    demoJudgeAccountEnabled: boolean;
    demoJudgePasswordConfigured: boolean;
    customDataCacheDirConfigured: boolean;
  };
  cliBridge: {
    binaryDetected: boolean;
    binaryFileName: string;
  };
}

export function resolveEffectiveKanshanApiKey(cfg: Partial<AppEnvConfig>): string {
  const explicitKey = (cfg.kanshanLlmApiKey || "").trim();
  if (explicitKey) {
    return explicitKey;
  }
  const baseUrl = (cfg.kanshanLlmBaseUrl || "").trim();
  if (/developer\.zhihu\.com/i.test(baseUrl)) {
    return (cfg.zhihuAccessSecret || "").trim();
  }
  return "";
}

/**
 * 生成脱敏环境就绪快照：严禁包含任何密钥原文、前缀或路径隐私敏感段
 */
export function buildSanitizedReadiness(cfg: AppEnvConfig): ReadinessSummary {
  const cliExists = Boolean(cfg.zhihuCliBin && fs.existsSync(cfg.zhihuCliBin));
  const effectiveLlmKey = resolveEffectiveKanshanApiKey(cfg);
  return {
    nodeVersion: process.version,
    nodeEnv: cfg.nodeEnv,
    port: cfg.port,
    frontendOrigin: cfg.frontendOrigin,
    credentials: {
      zhihuAccessSecretConfigured: cfg.zhihuAccessSecret.length > 0,
      zhihuOAuthConfigured:
        cfg.zhihuOAuthAppId.length > 0 &&
        cfg.zhihuOAuthAppKey.length > 0 &&
        cfg.zhihuOAuthRedirectUri.length > 0,
      zhihuOAuthAppIdConfigured: cfg.zhihuOAuthAppId.length > 0,
      zhihuOAuthRedirectUri: cfg.zhihuOAuthRedirectUri,
      kanshanLlmConfigured:
        cfg.kanshanLlmBaseUrl.length > 0 && effectiveLlmKey.length > 0,
      customSessionSecretConfigured:
        cfg.sessionSecret.length > 0 &&
        cfg.sessionSecret !== "dev-local-session-secret-do-not-use-in-prod",
      demoJudgeAccountEnabled: cfg.demoJudgeAccountEnabled,
      demoJudgePasswordConfigured: cfg.demoJudgePassword.length > 0,
      customDataCacheDirConfigured: cfg.dataCacheDir.length > 0
    },
    cliBridge: {
      binaryDetected: cliExists,
      binaryFileName: cliExists ? path.basename(cfg.zhihuCliBin) : ""
    }
  };
}
