import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ReactDOM from "react-dom/client";
import "./样式与资源/复古亚麻报面变量.css";
import type {
  AnimDirection,
  AuthMeResponse,
  BrandLogoKey,
  BroadsheetRouteState,
  BroadsheetSubParams,
  CuratedSeedSummary,
  CursorCompanionMode,
  EditionCode,
  HotTopicItem,
  OrientMode,
  PresetTopicKey,
  RecentTopicRecord,
  SubSpreadType,
  TopicWorkspace
} from "./数据类型/专刊契约";
import {
  BRAND_LOGO_SPECS,
  DEFAULT_BRAND_LOGO,
  normalizeBrandLogoKey,
  saveBrandLogo,
  syncBrowserBrandIdentity
} from "./样式与资源/品牌徽标库";
import {
  buildIcebreakerText,
  FiveDimCustomizationState,
  stripExampleTag
} from "./状态管理/本地定制与计量引擎";
import {
  buildRoll3DConfigs,
  buildSafeZhihuSearchUrlClient,
  DemoJudgeLoginError,
  EDITION_ORDER,
  fetchAuthMe,
  fetchCuratedSeeds,
  fetchHotTopics,
  fetchServerProgress,
  loadRecentTopics,
  loginDemoJudge,
  logoutAuth,
  normalizePresetTopicKey,
  persistCheckinToServer,
  recordRecentTopic,
  resolveTopicWorkspace,
  trackMetricEvent,
  WorkspaceRequestAbortedError
} from "./状态管理/专刊数据适配器";
import {
  buildStudyPlanMarkdown,
  exportStudyClippingPng
} from "./状态管理/学习剪报导出器";
import { resolveTopicCategory } from "./状态管理/课题分类文案字典";
import type { Intro3DUnrollHandle } from "./舞台与道具/卷报3D展卷开场";
import { BroadsheetErrorBoundary } from "./舞台与道具/印版异常兜底边界";
import { WalnutDeskStage } from "./舞台与道具/胡桃木书桌舞台";
import { CURSOR_MODE_LABELS } from "./舞台与道具/鼠标四态动画画布";
import { Edition00FrontPage } from "./版次页面/第00版_头版总览";

// ==================== 路由级与重型 3D/AI 组件按需懒加载 ====================
const loadIntro3DModule = () => import("./舞台与道具/卷报3D展卷开场");
const loadEd01Module = () => import("./版次页面/第01版_风向与时机专版");
const loadEd02Module = () => import("./版次页面/第02版_用途与痛点统计版");
const loadEd03Module = () => import("./版次页面/第03版_渠道与老手交锋版");
const loadEd04Module = () => import("./版次页面/第04版_五维定做课表版");
const loadEd05Module = () => import("./版次页面/第05版_副刊百宝箱与破冰版");
const loadSubSpreadsModule = () => import("./版次页面/对开子级核验专页组");
const loadCornerAiAskModule = () => import("./舞台与道具/报角AI追问便签");

const LazyIntro3DUnrollStage = React.lazy(() =>
  loadIntro3DModule().then((m) => ({ default: m.Intro3DUnrollStage }))
);
const LazyEdition01TrendPage = React.lazy(() =>
  loadEd01Module().then((m) => ({ default: m.Edition01TrendPage }))
);
const LazyEdition02StatsPage = React.lazy(() =>
  loadEd02Module().then((m) => ({ default: m.Edition02StatsPage }))
);
const LazyEdition03ChannelDebatePage = React.lazy(() =>
  loadEd03Module().then((m) => ({ default: m.Edition03ChannelDebatePage }))
);
const LazyEdition04SyllabusPage = React.lazy(() =>
  loadEd04Module().then((m) => ({ default: m.Edition04SyllabusPage }))
);
const LazyEdition05SupplementPage = React.lazy(() =>
  loadEd05Module().then((m) => ({ default: m.Edition05SupplementPage }))
);
const LazySubProofSpreads = React.lazy(() =>
  loadSubSpreadsModule().then((m) => ({ default: m.SubProofSpreads }))
);
const LazyCornerAiAskNote = React.lazy(() =>
  loadCornerAiAskModule().then((m) => ({ default: m.CornerAiAskNote }))
);

const STAMPS_STORAGE_KEY = "zhihu_linen_broadsheet_v3_stamps";
const FIVEDIM_STORAGE_KEY = "zhihu_linen_broadsheet_v3_fivedim";

const DEFAULT_FIVE_DIM: FiveDimCustomizationState = {
  level: "beginner",
  goal: "side_hustle",
  weeklyHours: 6,
  sessionSlice: "10min",
  budget: "zero"
};

const VALID_SUB_TYPES: Array<Exclude<SubSpreadType, null>> = [
  "newsstand",
  "stage-proof",
  "chart-bucket",
  "channel-detail",
  "perspective-detail",
  "course-node",
  "tool-proof",
  "dossier-room"
];

function loadLocalStamps(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(STAMPS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (Array.isArray(v)) {
        out[k] = v.filter((x): x is string => typeof x === "string");
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveLocalStamps(map: Record<string, string[]>): void {
  try {
    localStorage.setItem(STAMPS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // 忽略无痕模式限制
  }
}

function sanitizeFiveDimPatch(
  raw: Record<string, unknown> | null | undefined
): Partial<FiveDimCustomizationState> {
  if (!raw || typeof raw !== "object") return {};
  const out: Partial<FiveDimCustomizationState> = {};
  if (raw.level === "beginner" || raw.level === "some_base" || raw.level === "advanced") {
    out.level = raw.level;
  }
  if (raw.goal === "hobby" || raw.goal === "side_hustle" || raw.goal === "career") {
    out.goal = raw.goal;
  }
  const wh = Number(raw.weeklyHours);
  if (wh === 3 || wh === 6 || wh === 12 || wh === 20) {
    out.weeklyHours = wh;
  }
  if (
    raw.sessionSlice === "10min" ||
    raw.sessionSlice === "30min" ||
    raw.sessionSlice === "60min_plus"
  ) {
    out.sessionSlice = raw.sessionSlice;
  }
  if (raw.budget === "zero" || raw.budget === "paid") {
    out.budget = raw.budget;
  }
  return out;
}

function loadLocalFiveDim(): { state: FiveDimCustomizationState; hasSaved: boolean } {
  try {
    const raw = localStorage.getItem(FIVEDIM_STORAGE_KEY);
    if (!raw) return { state: DEFAULT_FIVE_DIM, hasSaved: false };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const patch = sanitizeFiveDimPatch(parsed);
    if (Object.keys(patch).length === 0) {
      return { state: DEFAULT_FIVE_DIM, hasSaved: false };
    }
    return { state: { ...DEFAULT_FIVE_DIM, ...patch }, hasSaved: true };
  } catch {
    return { state: DEFAULT_FIVE_DIM, hasSaved: false };
  }
}

function saveLocalFiveDim(state: FiveDimCustomizationState): void {
  try {
    localStorage.setItem(FIVEDIM_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 忽略无痕模式限制
  }
}

function isTrustedMessageOrigin(origin: string): boolean {
  if (!origin) return false;
  if (origin === window.location.origin) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  if (window.location.protocol === "file:" && origin === "null") return true;
  return false;
}

function formatOAuthErrorReason(reason: string | null): string {
  const r = (reason || "").trim();
  if (!r) return "授权未完成，请重试或使用免密体验专席";
  if (r === "access_denied") return "你取消了知乎账号授权";
  if (r === "state_mismatch" || r === "invalid_state") return "授权校验状态已失效，请重新发起登录";
  if (r === "missing_code") return "知乎授权回调缺少凭证码，请重试";
  if (r === "oauth_not_configured") return "当前部署环境暂未配置知乎 OAuth 密钥，请使用免密体验专席";
  return r.length > 60 ? `${r.slice(0, 60)}…` : r;
}

/**
 * 诚实初始占位态：严禁硬编码假 sampleSize，待后端返回真实知乎样本后渲染具体数字
 */
function createInitialPlaceholderWorkspace(query: string): TopicWorkspace {
  const safeUrl = buildSafeZhihuSearchUrlClient(query);
  return {
    meta: {
      topicId: "loading-seed",
      query,
      dataSourceMode: "seed",
      generatedAt: new Date().toISOString(),
      sampleSize: 0,
      disclaimer: "正在装载知乎过来人真实回答…"
    },
    routing: {
      intentType: "both",
      topicCategory: "monetize_industry",
      activePerspective: "industry",
      primaryNode: { id: "self-media", label: query, type: "industry" },
      relatedNodes: [],
      ambiguityHint: ""
    },
    understand: {
      stageAssessment: {
        stageLabel: "正在读取知乎过来人真话…",
        oneYearTrendSummary: "正在从已核验的知乎高赞问答与专栏中装载内容，请稍候片刻。",
        citationIds: []
      },
      useCasesChart: {
        sampleSize: 0,
        countingMode: "exclusive_primary_use",
        buckets: []
      },
      timeline: {
        lateOrNotSummary: "正在装载阶段变化说明…",
        milestones: [
          {
            period: "装载中",
            title: "正在汇总知乎真帖",
            barrierShift: "稍候片刻",
            citationIds: []
          }
        ]
      },
      domesticChannels: [
        {
          platformName: "常用入门方式对比",
          channelRole: "正在装载对比数据",
          coldStartDifficulty: "中",
          monetizationModes: ["实测对比"],
          rulesAndTips: "正在装载防坑提醒",
          citationIds: []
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
          durationNote: "正在装载花费与周期",
          citationIds: []
        },
        perspectives: {
          dissuade: [],
          succeeded: []
        },
        eraContrast: { earlyBonus: [], recentOneYear: [] }
      },
      entryDecision: {
        suitableFor: ["正在装载适合谁学…"],
        unsuitableFor: ["正在装载防劝退提醒…"],
        bridgePrompt: "正在装载上手建议…"
      }
    },
    enter: {
      knowledgeNodes: [
        {
          id: "k1",
          stage: "foundation",
          stageLabel: "起步阶段",
          title: "正在装载四步上手计划…",
          priority: "core_80",
          targetTags: ["hobby", "side_hustle", "career"],
          budgetTags: ["zero", "paid"],
          estimatedMinutes: 20,
          microActionByTime: {
            "10min": "正在装载 10 分钟第一步…",
            "30min": "正在装载 30 分钟练习…",
            "60min_plus": "正在装载 1 小时练习…"
          },
          citationIds: []
        }
      ],
      customizerRules: {
        icebreakerTemplate:
          "各位前辈好！我现在是{levelLabel}，每周大概能抽出{weeklyHours}小时，预算打算{budgetLabel}，主要想{goalLabel}。最近在看「{topicLabel}」，准备先从「{firstCoreNode}」开始练，想请教新手最容易踩什么坑？"
      },
      domesticTools: [],
      slangAndCases: { slang: [], benchmarks: [] },
      directExits: {
        learn: {
          zhihuPriority: [{ title: "前往知乎查看真实经验", url: safeUrl, citationId: "" }],
          externalToolSupplement: []
        },
        community: {
          zhihuCirclesAndCreators: [
            { type: "知乎讨论", title: query, url: safeUrl, note: "知乎站内安全链接" }
          ]
        },
        applyAndEarn: []
      }
    },
    citations: {}
  };
}

function parseUrlSearchConfig(search: string) {
  const params = new URLSearchParams(search);
  const urlTopic = params.get("topic");
  const urlQuery = params.get("query");
  const urlEdition = params.get("edition");
  const urlSub = params.get("sub");
  const urlView = params.get("view");
  const urlOrient = params.get("orient");
  const urlCursor = params.get("cursor");
  const urlLogo = normalizeBrandLogoKey(params.get("logo"));
  const openLogoPickerInitially = params.get("logoPicker") === "1";
  const skipIntroParam = params.get("skipIntro");
  const skipIntro =
    skipIntroParam === "1" || (openLogoPickerInitially && skipIntroParam !== "0");
  const freezeRaw = params.get("introFreezeMs");
  const freezeMs =
    freezeRaw !== null && freezeRaw !== "" && !Number.isNaN(Number(freezeRaw))
      ? Number(freezeRaw)
      : null;

  const oauthStatus = params.get("oauth");
  const oauthReason = params.get("reason");

  const viewToEd: Record<string, EditionCode> = {
    entry: "00",
    understand: "02",
    enter: "04"
  };

  let edition: EditionCode = "00";
  if (urlEdition && (EDITION_ORDER as string[]).includes(urlEdition)) {
    edition = urlEdition as EditionCode;
  } else if (urlView && viewToEd[urlView]) {
    edition = viewToEd[urlView];
  }

  const subType: SubSpreadType =
    urlSub && (VALID_SUB_TYPES as string[]).includes(urlSub)
      ? (urlSub as Exclude<SubSpreadType, null>)
      : null;

  const manualOrient = urlOrient === "landscape" || urlOrient === "portrait";
  const orient: OrientMode = manualOrient
    ? (urlOrient as OrientMode)
    : window.innerWidth <= 860
      ? "portrait"
      : "landscape";

  const validCursors: CursorCompanionMode[] = ["nib", "seal", "loupe", "typeset", "off"];
  const cursorMode: CursorCompanionMode =
    urlCursor && validCursors.includes(urlCursor as CursorCompanionMode)
      ? (urlCursor as CursorCompanionMode)
      : "nib";

  let topicKey: PresetTopicKey = "self-media";
  let customColdQuery = "水下考古摄影";
  let preferLiveInitially = false;

  if (urlTopic === "cold" || urlTopic === "live-fallback") {
    topicKey = "cold";
    if (urlQuery && urlQuery.trim()) {
      customColdQuery = urlQuery.trim();
      preferLiveInitially = customColdQuery !== "水下考古摄影";
    } else {
      preferLiveInitially = false;
    }
  } else if (urlQuery && !urlTopic) {
    topicKey = "cold";
    customColdQuery = urlQuery.trim();
    preferLiveInitially = customColdQuery !== "水下考古摄影";
  } else if (urlTopic) {
    topicKey = normalizePresetTopicKey(urlTopic);
  }

  // 决定首屏是否挂载 3D 展卷引擎（?skipIntro=1 或移动端首屏 0 下载 three.js）
  const isMobileScreen = typeof window !== "undefined" && window.innerWidth <= 768;
  const prefersReducedMotion =
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const shouldPlayIntroInitially =
    freezeMs !== null ||
    (!skipIntro && !isMobileScreen && orient !== "portrait" && !prefersReducedMotion);

  return {
    topicKey,
    customColdQuery,
    preferLiveInitially,
    edition,
    subType,
    manualOrient,
    orient,
    cursorMode,
    urlLogo,
    openLogoPickerInitially,
    skipIntro,
    freezeMs,
    oauthStatus,
    oauthReason,
    shouldPlayIntroInitially
  };
}

if (typeof document !== "undefined") {
  document.title = "今天学点啥";
}

const LinenBroadsheetApp: React.FC = () => {
  const initCfg = useMemo(() => parseUrlSearchConfig(window.location.search), []);
  const initialFiveDim = useMemo(() => loadLocalFiveDim(), []);

  const [brandLogo, setBrandLogo] = useState<BrandLogoKey>(
    () => initCfg.urlLogo || DEFAULT_BRAND_LOGO
  );
  const [logoPickerOpen, setLogoPickerOpen] = useState<boolean>(initCfg.openLogoPickerInitially);

  const [topicKey, setTopicKey] = useState<PresetTopicKey>(initCfg.topicKey);
  const [coldQuery, setColdQuery] = useState<string>(initCfg.customColdQuery);
  const [seeds, setSeeds] = useState<CuratedSeedSummary[]>([]);
  const [workspace, setWorkspace] = useState<TopicWorkspace>(() =>
    createInitialPlaceholderWorkspace(
      initCfg.topicKey === "cold" ? initCfg.customColdQuery : "我想做自媒体"
    )
  );
  const [workspaceReady, setWorkspaceReady] = useState<boolean>(false);
  const [bootstrapError, setBootstrapError] = useState<string>("");
  const [bootstrapAttempt, setBootstrapAttempt] = useState<number>(0);
  const [isSearchingLive, setIsSearchingLive] = useState<boolean>(false);

  const [recentTopics, setRecentTopics] = useState<RecentTopicRecord[]>(() => loadRecentTopics());
  const [hotTopics, setHotTopics] = useState<HotTopicItem[]>([]);

  const [orient, setOrient] = useState<OrientMode>(initCfg.orient);
  const [manualOrient, setManualOrient] = useState<boolean>(initCfg.manualOrient);
  const [cursorMode, setCursorMode] = useState<CursorCompanionMode>(initCfg.cursorMode);

  const [route, setRoute] = useState<BroadsheetRouteState>({
    edition: initCfg.edition,
    subType: initCfg.subType,
    subParams: initCfg.subType === "dossier-room" ? { page: 1 } : {},
    subTab05: "A",
    portraitHalf: "left"
  });
  const [navStack, setNavStack] = useState<BroadsheetRouteState[]>([]);
  const [animState, setAnimState] = useState<{ dir: AnimDirection; seq: number }>({
    dir: null,
    seq: 0
  });

  const [fiveDim, setFiveDim] = useState<FiveDimCustomizationState>(() => initialFiveDim.state);
  const hasUserCustomizedFiveDimRef = useRef<boolean>(initialFiveDim.hasSaved);

  const [checkedByTopic, setCheckedByTopic] = useState<Record<string, string[]>>(() =>
    loadLocalStamps()
  );
  const [authState, setAuthState] = useState<AuthMeResponse | null>(null);
  const [judgePassModalOpen, setJudgePassModalOpen] = useState<boolean>(false);
  const [judgePassRendered, setJudgePassRendered] = useState<boolean>(false);
  const [judgePassClosing, setJudgePassClosing] = useState<boolean>(false);
  const [judgePassInput, setJudgePassInput] = useState<string>("");
  const [judgePassError, setJudgePassError] = useState<string>("");
  const [judgePassSubmitting, setJudgePassSubmitting] = useState<boolean>(false);

  // 3D 展卷按需挂载与降级状态（?skipIntro=1 / 移动端首屏 0 下载 three.js）
  const [mount3DStage, setMount3DStage] = useState<boolean>(initCfg.shouldPlayIntroInitially);
  const [rollPickerActive, setRollPickerActive] = useState<boolean>(false);
  const [introPlaying, setIntroPlaying] = useState<boolean>(initCfg.shouldPlayIntroInitially);
  const [isHovering3D, setIsHovering3D] = useState<boolean>(false);
  const [isHoveringProp, setIsHoveringProp] = useState<boolean>(false);

  // 报角 AI 追问签 & 04 剪报导出状态
  const [aiAskOpen, setAiAskOpen] = useState<boolean>(false);
  const [aiAskEverOpened, setAiAskEverOpened] = useState<boolean>(false);
  const [isExportingClipping, setIsExportingClipping] = useState<boolean>(false);

  const [toastMessage, setToastMessage] = useState<string>("");

  const deskRef = useRef<HTMLDivElement>(null);
  const scaleSlotRef = useRef<HTMLDivElement>(null);
  const tiltStageRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const intro3DRef = useRef<Intro3DUnrollHandle | null>(null);
  const judgePassInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number>(0);

  // 避免闭包过期与竞态的关键 Refs
  const checkedByTopicRef = useRef(checkedByTopic);
  checkedByTopicRef.current = checkedByTopic;
  const fiveDimRef = useRef(fiveDim);
  fiveDimRef.current = fiveDim;
  const curTopicIdRef = useRef(workspace.meta.topicId);
  curTopicIdRef.current = workspace.meta.topicId;
  const searchAbortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef<number>(0);
  const fiveDimSyncTimerRef = useRef<number>(0);
  const webglStatusRef = useRef<"unknown" | "ready" | "failed">("unknown");
  const pending3DActionRef = useRef<"picker" | "replay" | null>(null);
  const dossierTotalPagesRef = useRef<number>(1);
  const skipNextUrlSyncRef = useRef<boolean>(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage("");
    }, 2600);
  }, []);

  useEffect(() => {
    if (aiAskOpen && !aiAskEverOpened) {
      setAiAskEverOpened(true);
    }
  }, [aiAskOpen, aiAskEverOpened]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (fiveDimSyncTimerRef.current) window.clearTimeout(fiveDimSyncTimerRef.current);
    };
  }, []);

  // 恒定锁定纯五字网页标题「今天学点啥」并实时同步浏览器 Favicon 徽标
  useEffect(() => {
    document.title = "今天学点啥";
    syncBrowserBrandIdentity(brandLogo);
    saveBrandLogo(brandLogo);
  }, [brandLogo]);

  // 首屏消费 OAuth 回调参数 (?oauth=success | ?oauth=error&reason=...) 并清理地址栏
  useEffect(() => {
    if (!initCfg.oauthStatus) return;
    if (initCfg.oauthStatus === "success") {
      showToast("知乎账号授权登录成功，打卡进度与定制偏好已自动同步");
    } else if (initCfg.oauthStatus === "error") {
      showToast(`知乎授权登录未完成：${formatOAuthErrorReason(initCfg.oauthReason)}`);
    }
    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete("oauth");
      nextUrl.searchParams.delete("reason");
      window.history.replaceState(null, "", `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
    } catch {
      // 忽略受限环境
    }
  }, [initCfg.oauthReason, initCfg.oauthStatus, showToast]);

  const handleSelectBrandLogo = useCallback(
    (nextKey: BrandLogoKey) => {
      setBrandLogo(nextKey);
      syncBrowserBrandIdentity(nextKey);
      saveBrandLogo(nextKey);
      const spec = BRAND_LOGO_SPECS[nextKey];
      showToast(`已切换品牌徽标：${spec.key} · ${spec.name}（顶部标签页与报头已同步）`);
    },
    [showToast]
  );

  useEffect(() => {
    if (judgePassModalOpen) {
      setJudgePassClosing(false);
      setJudgePassRendered(true);
      return;
    }
    if (judgePassRendered) {
      setJudgePassClosing(true);
      const t = window.setTimeout(() => {
        setJudgePassRendered(false);
        setJudgePassClosing(false);
      }, 170);
      return () => window.clearTimeout(t);
    }
  }, [judgePassModalOpen, judgePassRendered]);

  const triggerAnim = useCallback((dir: AnimDirection) => {
    setAnimState((prev) => ({ dir, seq: prev.seq + 1 }));
  }, []);

  const syncDefaultGoalForWorkspace = useCallback((ws: TopicWorkspace, force = false) => {
    if (!force && hasUserCustomizedFiveDimRef.current) return;
    const cat = resolveTopicCategory(ws);
    setFiveDim((prev) => {
      const nextGoal = cat === "personal_hobby" ? "hobby" : "side_hustle";
      if (prev.goal === nextGoal) return prev;
      return { ...prev, goal: nextGoal };
    });
  }, []);

  // ==================== 初始全栈数据装载（支持失败自救重试） ====================
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    const bootstrap = async () => {
      setBootstrapError("");
      try {
        const resolveParams =
          initCfg.topicKey === "cold"
            ? initCfg.preferLiveInitially
              ? { query: initCfg.customColdQuery, preferLiveSearch: true, signal: controller.signal }
              : {
                  topicId: "cold",
                  query: initCfg.customColdQuery,
                  preferLiveSearch: false,
                  signal: controller.signal
                }
            : { topicId: initCfg.topicKey, preferLiveSearch: false, signal: controller.signal };

        const [seedsRes, authRes, progRes, wsRes] = await Promise.all([
          fetchCuratedSeeds().catch(() => [] as CuratedSeedSummary[]),
          fetchAuthMe().catch(() => null),
          fetchServerProgress().catch(() => null),
          resolveTopicWorkspace(resolveParams)
        ]);

        if (cancelled) return;
        if (seedsRes.length > 0) setSeeds(seedsRes);
        if (authRes) setAuthState(authRes);

        if (progRes?.checkedNodeIdsByTopic) {
          const merged = { ...checkedByTopicRef.current };
          for (const [tKey, arr] of Object.entries(progRes.checkedNodeIdsByTopic)) {
            merged[tKey] = Array.from(new Set([...(merged[tKey] || []), ...arr]));
          }
          saveLocalStamps(merged);
          setCheckedByTopic(merged);
        }

        const serverPrefPatch = sanitizeFiveDimPatch(progRes?.preferences);
        if (Object.keys(serverPrefPatch).length > 0) {
          const mergedDim = { ...fiveDimRef.current, ...serverPrefPatch };
          hasUserCustomizedFiveDimRef.current = true;
          saveLocalFiveDim(mergedDim);
          setFiveDim(mergedDim);
        } else {
          syncDefaultGoalForWorkspace(wsRes.workspace);
        }

        setTopicKey(wsRes.topicKey);
        if (wsRes.topicKey === "cold") {
          setColdQuery(stripExampleTag(wsRes.workspace.meta.query));
        }
        setWorkspace(wsRes.workspace);
        setWorkspaceReady(true);
        setRecentTopics(
          recordRecentTopic({
            topicId: wsRes.workspace.meta.topicId,
            topicKey: wsRes.topicKey,
            query: wsRes.workspace.meta.query,
            sampleSize: wsRes.workspace.meta.sampleSize
          })
        );
      } catch (err) {
        if (cancelled) return;
        if (err instanceof WorkspaceRequestAbortedError && !err.isTimeout) return;
        const msg =
          err instanceof Error
            ? err.message
            : "连接后端服务异常，请确认 3001 端口服务已启动";
        setBootstrapError(msg);
        showToast(msg);
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    bootstrapAttempt,
    initCfg.customColdQuery,
    initCfg.preferLiveInitially,
    initCfg.topicKey,
    showToast,
    syncDefaultGoalForWorkspace
  ]);

  // 延迟获取今日知乎热议新知（不阻塞首屏）
  useEffect(() => {
    if (!workspaceReady) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void fetchHotTopics().then((res) => {
        if (!cancelled && res?.items?.length) {
          setHotTopics(res.items);
        }
      });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [workspaceReady]);

  // 首屏 00 头版就绪后空闲预加载相邻版次分包，确保翻版丝滑无闪白
  useEffect(() => {
    if (!workspaceReady || introPlaying) return;
    const win = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const prefetchChunks = () => {
      void loadEd01Module();
      void loadEd02Module();
      void loadEd04Module();
      void loadSubSpreadsModule();
      window.setTimeout(() => {
        void loadEd03Module();
        void loadEd05Module();
      }, 600);
    };
    if (typeof win.requestIdleCallback === "function") {
      const id = win.requestIdleCallback(prefetchChunks, { timeout: 2200 });
      return () => win.cancelIdleCallback?.(id);
    }
    const tid = window.setTimeout(prefetchChunks, 900);
    return () => window.clearTimeout(tid);
  }, [workspaceReady, introPlaying]);

  // URL 双向同步（保留 ?skipIntro=1 / ?orient= / ?cursor= / ?logo= 等已有调试参数）
  useEffect(() => {
    if (!workspaceReady) return;
    if (skipNextUrlSyncRef.current) {
      skipNextUrlSyncRef.current = false;
      return;
    }
    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set("topic", topicKey);
      if (topicKey === "cold") {
        const cleanQ = stripExampleTag(workspace.meta.query || coldQuery);
        if (cleanQ) nextUrl.searchParams.set("query", cleanQ);
      } else {
        nextUrl.searchParams.delete("query");
      }
      nextUrl.searchParams.set("edition", route.edition);
      if (route.subType) {
        nextUrl.searchParams.set("sub", route.subType);
      } else {
        nextUrl.searchParams.delete("sub");
      }
      nextUrl.searchParams.delete("view");
      const targetStr = `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;
      const curStr = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (targetStr !== curStr) {
        window.history.replaceState(null, "", targetStr);
      }
    } catch {
      // 忽略受限历史 API
    }
  }, [coldQuery, route.edition, route.subType, topicKey, workspace.meta.query, workspaceReady]);

  // 自动响应窗口宽度切换横竖开本
  useEffect(() => {
    const onResizeOrient = () => {
      if (manualOrient) return;
      const autoNext: OrientMode = window.innerWidth <= 860 ? "portrait" : "landscape";
      setOrient((prev) => (prev !== autoNext ? autoNext : prev));
    };
    window.addEventListener("resize", onResizeOrient);
    return () => window.removeEventListener("resize", onResizeOrient);
  }, [manualOrient]);

  const rollConfigs = useMemo(
    () => buildRoll3DConfigs(seeds, coldQuery),
    [seeds, coldQuery]
  );

  const topicCategory = useMemo(() => resolveTopicCategory(workspace), [workspace]);
  const curTopicId = workspace.meta.topicId;
  const checkedNodeIds = useMemo(
    () => new Set<string>(checkedByTopic[curTopicId] || []),
    [checkedByTopic, curTopicId]
  );

  const icebreakerText = useMemo(() => {
    const topicLabel = workspace.routing.primaryNode.label || workspace.meta.query;
    const nodes = workspace.enter.knowledgeNodes || [];
    const firstCore = nodes.find((n) => n.priority === "core_80") || nodes[0];
    const firstCoreTitle = firstCore ? firstCore.title : topicLabel;
    return buildIcebreakerText(
      workspace.enter.customizerRules?.icebreakerTemplate || "",
      topicLabel,
      firstCoreTitle,
      fiveDim,
      topicCategory
    );
  }, [workspace, fiveDim, topicCategory]);

  // ==================== 话题实时检索与切换（竞态保护 + 超时取消） ====================
  const handleCancelSearch = useCallback(() => {
    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
      searchAbortRef.current = null;
    }
    requestSeqRef.current += 1;
    setIsSearchingLive(false);
    showToast("已取消本次检索");
  }, [showToast]);

  const loadTopicAndSwitch = useCallback(
    async (
      params: { topicId?: string; query?: string; preferLiveSearch?: boolean },
      targetEdition: EditionCode = "00",
      silentToast = false,
      targetSubType: SubSpreadType = null
    ) => {
      searchAbortRef.current?.abort();
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;
      const reqSeq = ++requestSeqRef.current;

      setIsSearchingLive(true);
      setBootstrapError("");
      try {
        const res = await resolveTopicWorkspace({ ...params, signal: ctrl.signal });
        if (reqSeq !== requestSeqRef.current) return;

        setTopicKey(res.topicKey);
        if (res.topicKey === "cold") {
          setColdQuery(stripExampleTag(res.workspace.meta.query));
        }
        setWorkspace(res.workspace);
        syncDefaultGoalForWorkspace(res.workspace, false);
        setWorkspaceReady(true);
        setNavStack([]);
        setRoute({
          edition: targetEdition,
          subType: targetSubType,
          subParams: targetSubType === "dossier-room" ? { page: 1 } : {},
          subTab05: "A",
          portraitHalf: "left"
        });
        triggerAnim("forward");
        setRecentTopics(
          recordRecentTopic({
            topicId: res.workspace.meta.topicId,
            topicKey: res.topicKey,
            query: res.workspace.meta.query,
            sampleSize: res.workspace.meta.sampleSize
          })
        );

        if (!silentToast) {
          const cleanName = stripExampleTag(res.workspace.meta.query);
          if (res.matchedBy === "curated_seed") {
            showToast(`已切换至「${cleanName}」（${res.workspace.meta.sampleSize} 篇知乎真帖）`);
          } else if (res.matchedBy === "live_search" || res.matchedBy === "live_cache") {
            showToast(
              `已为你翻检出「${cleanName}」的 ${res.workspace.meta.sampleSize} 篇知乎真实回答！`
            );
          } else {
            showToast(`已打开「${cleanName}」（暂无统一花费时长共识，已诚实留白）`);
          }
        }
      } catch (err) {
        if (reqSeq !== requestSeqRef.current) return;
        if (err instanceof WorkspaceRequestAbortedError && !err.isTimeout) {
          return;
        }
        showToast(err instanceof Error ? err.message : "检索知乎帖子失败");
      } finally {
        if (reqSeq === requestSeqRef.current) {
          searchAbortRef.current = null;
          setIsSearchingLive(false);
        }
      }
    },
    [showToast, syncDefaultGoalForWorkspace, triggerAnim]
  );

  // 监听浏览器前进/后退 popstate 恢复视图
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseUrlSearchConfig(window.location.search);
      skipNextUrlSyncRef.current = true;
      const topicChanged =
        parsed.topicKey !== topicKey ||
        (parsed.topicKey === "cold" &&
          parsed.customColdQuery !== stripExampleTag(workspace.meta.query));
      if (topicChanged) {
        const reqParams =
          parsed.topicKey === "cold"
            ? parsed.preferLiveInitially
              ? { query: parsed.customColdQuery, preferLiveSearch: true }
              : { topicId: "cold", query: parsed.customColdQuery, preferLiveSearch: false }
            : { topicId: parsed.topicKey, preferLiveSearch: false };
        void loadTopicAndSwitch(reqParams, parsed.edition, true, parsed.subType);
      } else {
        setNavStack([]);
        setRoute((prev) => ({
          ...prev,
          edition: parsed.edition,
          subType: parsed.subType,
          subParams: parsed.subType === "dossier-room" ? { page: 1 } : {},
          portraitHalf: "left"
        }));
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [loadTopicAndSwitch, topicKey, workspace.meta.query]);

  const handleSelectPresetTopic = useCallback(
    (key: PresetTopicKey, customQuery?: string) => {
      if (key === "cold") {
        const q = (customQuery || coldQuery || "水下考古摄影").trim();
        setColdQuery(q);
        const isExplicitColdDemo = q === "水下考古摄影";
        void loadTopicAndSwitch(
          isExplicitColdDemo
            ? { topicId: "cold", query: q, preferLiveSearch: false }
            : { query: q, preferLiveSearch: true },
          "00"
        );
      } else {
        void loadTopicAndSwitch({ topicId: key, preferLiveSearch: false }, "00");
      }
    },
    [coldQuery, loadTopicAndSwitch]
  );

  const handleSubmitSearchQuery = useCallback(
    (rawQ: string) => {
      const q = rawQ.trim();
      if (!q) return;
      void loadTopicAndSwitch({ query: q, preferLiveSearch: true }, "00");
    },
    [loadTopicAndSwitch]
  );

  const handleJumpRelatedTopic = useCallback(
    (nodeId: string, label: string) => {
      if (nodeId === "self-media" || nodeId === "video-editing" || nodeId === "guitar") {
        void loadTopicAndSwitch({ topicId: nodeId, preferLiveSearch: false }, "01");
      } else {
        void loadTopicAndSwitch({ query: label, preferLiveSearch: true }, "01");
      }
    },
    [loadTopicAndSwitch]
  );

  // ==================== 版次与子页路由控制 ====================
  const pushRoute = useCallback(
    (nextPartial: Partial<BroadsheetRouteState>) => {
      if (nextPartial.subType === "chart-bucket") {
        trackMetricEvent("chart_drill", curTopicIdRef.current);
      }
      setNavStack((prev) => [...prev, { ...route, subParams: { ...route.subParams } }]);
      setRoute((prev) => ({
        edition: nextPartial.edition ?? prev.edition,
        subType: nextPartial.subType !== undefined ? nextPartial.subType : null,
        subParams: nextPartial.subParams ?? {},
        subTab05: nextPartial.subTab05 ?? prev.subTab05,
        portraitHalf: nextPartial.portraitHalf ?? "left"
      }));
      triggerAnim("drill-in");
    },
    [route, triggerAnim]
  );

  const jumpEdition = useCallback(
    (edCode: EditionCode, keepHistory = false, subTab05Override?: "A" | "B") => {
      const wasSub = route.subType !== null;
      const curIdx = EDITION_ORDER.indexOf(route.edition);
      const nextIdx = EDITION_ORDER.indexOf(edCode);

      if (keepHistory) {
        setNavStack((prev) => [...prev, { ...route, subParams: { ...route.subParams } }]);
      } else {
        setNavStack([]);
      }
      setRoute((prev) => ({
        edition: edCode,
        subType: null,
        subParams: {},
        subTab05: subTab05Override || prev.subTab05 || "A",
        portraitHalf: "left"
      }));
      if (wasSub && edCode === route.edition) {
        triggerAnim("drill-out");
      } else if (nextIdx < curIdx) {
        triggerAnim("back");
      } else {
        triggerAnim("forward");
      }
    },
    [route, triggerAnim]
  );

  const goBackLevel = useCallback(() => {
    if (navStack.length > 0) {
      const last = navStack[navStack.length - 1];
      const leavingSub = route.subType !== null && last.subType === null;
      setNavStack((prev) => prev.slice(0, -1));
      setRoute(last);
      triggerAnim(leavingSub ? "drill-out" : "back");
      return;
    }
    if (route.subType !== null) {
      setRoute((prev) => ({ ...prev, subType: null, subParams: {}, portraitHalf: "left" }));
      triggerAnim("drill-out");
      return;
    }
    if (route.edition !== "00") {
      setRoute((prev) => ({ ...prev, edition: "00", portraitHalf: "left" }));
      triggerAnim("back");
    }
  }, [navStack, route.edition, route.subType, triggerAnim]);

  const flipPrevNext = useCallback(
    (delta: -1 | 1) => {
      const curIdx = Math.max(0, EDITION_ORDER.indexOf(route.edition));
      const nextIdx = (curIdx + delta + EDITION_ORDER.length) % EDITION_ORDER.length;
      setNavStack([]);
      setRoute((prev) => ({
        edition: EDITION_ORDER[nextIdx],
        subType: null,
        subParams: {},
        subTab05: prev.subTab05,
        portraitHalf: "left"
      }));
      triggerAnim(delta > 0 ? "forward" : "back");
    },
    [route.edition, triggerAnim]
  );

  const openDossierRoom = useCallback(
    (pinnedId = "") => {
      pushRoute({
        edition: route.edition,
        subType: "dossier-room",
        subParams: { page: 1, pinnedId },
        portraitHalf: "left"
      });
    },
    [pushRoute, route.edition]
  );

  const openNewsstand = useCallback(() => {
    pushRoute({
      edition: "00",
      subType: "newsstand",
      subParams: {},
      portraitHalf: "left"
    });
  }, [pushRoute]);

  const updateSubParams = useCallback((partial: Partial<BroadsheetSubParams>) => {
    setRoute((prev) => ({
      ...prev,
      subParams: { ...prev.subParams, ...partial }
    }));
  }, []);

  // ==================== 打卡持久化与五维偏好防抖同步 ====================
  const handleUpdateFiveDim = useCallback((partial: Partial<FiveDimCustomizationState>) => {
    hasUserCustomizedFiveDimRef.current = true;
    const next: FiveDimCustomizationState = { ...fiveDimRef.current, ...partial };
    fiveDimRef.current = next;
    setFiveDim(next);
    saveLocalFiveDim(next);

    if (fiveDimSyncTimerRef.current) {
      window.clearTimeout(fiveDimSyncTimerRef.current);
    }
    fiveDimSyncTimerRef.current = window.setTimeout(() => {
      const tid = curTopicIdRef.current;
      if (!tid || tid === "loading-seed") return;
      void persistCheckinToServer({
        topicId: tid,
        checkedNodeIds: checkedByTopicRef.current[tid] || [],
        preferences: fiveDimRef.current
      });
    }, 400);
  }, []);

  const handleToggleNodeCheckin = useCallback(
    (nodeId: string) => {
      const tid = curTopicIdRef.current;
      const prevMap = checkedByTopicRef.current;
      const curList = prevMap[tid] || [];
      const exists = curList.includes(nodeId);
      const nextList = exists ? curList.filter((id) => id !== nodeId) : [...curList, nodeId];
      const nextMap = { ...prevMap, [tid]: nextList };
      checkedByTopicRef.current = nextMap;
      setCheckedByTopic(nextMap);
      saveLocalStamps(nextMap);

      trackMetricEvent("checkin_stamp", tid);
      void persistCheckinToServer({
        topicId: tid,
        checkedNodeIds: nextList,
        preferences: fiveDimRef.current
      });
      showToast(exists ? "已取消这一步的打卡标记" : "打卡完成！进度已自动保存");
    },
    [showToast]
  );

  const handleResetTopicCheckins = useCallback(() => {
    const tid = curTopicIdRef.current;
    const nextMap = { ...checkedByTopicRef.current, [tid]: [] };
    checkedByTopicRef.current = nextMap;
    setCheckedByTopic(nextMap);
    saveLocalStamps(nextMap);
    void persistCheckinToServer({
      topicId: tid,
      checkedNodeIds: [],
      preferences: fiveDimRef.current
    });
    showToast("已清空当前话题的打卡记录");
  }, [showToast]);

  // ==================== 登录与免密体验账号（修复闭包覆写云端打卡 Bug） ====================
  const closeJudgePassModal = useCallback(() => {
    setJudgePassModalOpen(false);
    setJudgePassInput("");
    setJudgePassError("");
    setJudgePassSubmitting(false);
  }, []);

  const syncAuthenticatedJudgeState = useCallback(
    async (auth: AuthMeResponse) => {
      setAuthState(auth);
      const serverProg = await fetchServerProgress();

      // 1. 先在同步作用域计算合并后的最新打卡集合，杜绝旧闭包覆盖云端记录
      const mergedChecked: Record<string, string[]> = { ...checkedByTopicRef.current };
      if (serverProg?.checkedNodeIdsByTopic) {
        for (const [k, arr] of Object.entries(serverProg.checkedNodeIdsByTopic)) {
          mergedChecked[k] = Array.from(new Set([...(mergedChecked[k] || []), ...arr]));
        }
      }
      checkedByTopicRef.current = mergedChecked;
      saveLocalStamps(mergedChecked);
      setCheckedByTopic(mergedChecked);

      // 2. 回填云端五维偏好（若存在有效项）
      const prefPatch = sanitizeFiveDimPatch(serverProg?.preferences);
      const mergedFiveDim: FiveDimCustomizationState =
        Object.keys(prefPatch).length > 0
          ? { ...fiveDimRef.current, ...prefPatch }
          : fiveDimRef.current;
      if (Object.keys(prefPatch).length > 0) {
        hasUserCustomizedFiveDimRef.current = true;
        fiveDimRef.current = mergedFiveDim;
        saveLocalFiveDim(mergedFiveDim);
        setFiveDim(mergedFiveDim);
      }

      const tid = curTopicIdRef.current;
      if (tid && tid !== "loading-seed") {
        await persistCheckinToServer({
          topicId: tid,
          checkedNodeIds: mergedChecked[tid] || [],
          preferences: mergedFiveDim
        });
      }
      showToast(`已启用评委体验专席：${auth.user?.displayName || "体验号"}`);
    },
    [showToast]
  );

  const handleLoginDemoJudge = useCallback(async () => {
    try {
      const auth = await loginDemoJudge();
      await syncAuthenticatedJudgeState(auth);
    } catch (err) {
      const errCode =
        err instanceof DemoJudgeLoginError
          ? err.code
          : (err as { code?: string } | null)?.code || "";
      if (errCode === "JUDGE_PASSWORD_REQUIRED") {
        setJudgePassInput("");
        setJudgePassError("");
        setJudgePassSubmitting(false);
        setJudgePassModalOpen(true);
        requestAnimationFrame(() => {
          judgePassInputRef.current?.focus();
        });
        return;
      }
      showToast(err instanceof Error ? err.message : "体验账号登录失败");
    }
  }, [showToast, syncAuthenticatedJudgeState]);

  const handleSubmitJudgePassword = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const trimmed = judgePassInput.trim();
      if (!trimmed) {
        setJudgePassError("请输入提报表单说明中的专席口令");
        judgePassInputRef.current?.focus();
        return;
      }
      setJudgePassSubmitting(true);
      setJudgePassError("");
      try {
        const auth = await loginDemoJudge(trimmed);
        closeJudgePassModal();
        await syncAuthenticatedJudgeState(auth);
      } catch (err) {
        const errCode =
          err instanceof DemoJudgeLoginError
            ? err.code
            : (err as { code?: string } | null)?.code || "";
        if (errCode === "JUDGE_PASSWORD_INVALID" || errCode === "JUDGE_PASSWORD_REQUIRED") {
          setJudgePassError("口令核验未通过，请核对提报表单说明");
        } else {
          setJudgePassError(
            err instanceof Error ? err.message : "口令核验未通过，请核对提报表单说明"
          );
        }
        requestAnimationFrame(() => {
          judgePassInputRef.current?.focus();
          judgePassInputRef.current?.select();
        });
      } finally {
        setJudgePassSubmitting(false);
      }
    },
    [closeJudgePassModal, judgePassInput, syncAuthenticatedJudgeState]
  );

  const handleLogout = useCallback(async () => {
    await logoutAuth();
    setAuthState({ ok: true, authenticated: false, provider: null, user: null });
    showToast("已退出登录，恢复访客浏览状态");
  }, [showToast]);

  // ==================== 复制文本、学习课表与剪报卡 PNG 导出 ====================
  const copyPlainText = useCallback(
    (txt: string, successMsg: string, fallbackMsg: string) => {
      const clean = txt.trim();
      if (!clean) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
          .writeText(clean)
          .then(() => showToast(successMsg))
          .catch(() => showToast(fallbackMsg));
      } else {
        const ta = document.createElement("textarea");
        ta.value = clean;
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand("copy");
          showToast(successMsg);
        } catch {
          showToast(fallbackMsg);
        }
        document.body.removeChild(ta);
      }
    },
    [showToast]
  );

  const copyTextToClipboard = useCallback(
    (txt: string) => {
      trackMetricEvent("icebreaker_copy", curTopicIdRef.current);
      copyPlainText(
        txt,
        "提问草稿已复制，可以直接去知乎粘贴发问啦！",
        "已生成提问草稿，可直接选中复制"
      );
    },
    [copyPlainText]
  );

  const handleCopyScheduleMarkdown = useCallback(() => {
    const md = buildStudyPlanMarkdown(workspace, fiveDim, checkedNodeIds);
    trackMetricEvent("clipping_export", workspace.meta.topicId);
    copyPlainText(
      md,
      "个人定制课表（含五维参数与知乎出处）已复制为 Markdown！",
      "当前浏览器限制自动复制，请重试"
    );
  }, [checkedNodeIds, copyPlainText, fiveDim, workspace]);

  const handleExportClippingCard = useCallback(async () => {
    if (isExportingClipping) return;
    setIsExportingClipping(true);
    try {
      trackMetricEvent("clipping_export", workspace.meta.topicId);
      const filename = await exportStudyClippingPng(workspace, fiveDim, checkedNodeIds);
      showToast(`复古学习剪报卡已保存：${filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "剪报卡生成失败，请重试");
    } finally {
      setIsExportingClipping(false);
    }
  }, [checkedNodeIds, fiveDim, isExportingClipping, showToast, workspace]);

  // ==================== 3D 展卷与选卷台按需拉起 + 无 WebGL 优雅降级 ====================
  const handleWebglStatusChange = useCallback(
    (ready: boolean) => {
      webglStatusRef.current = ready ? "ready" : "failed";
      const pending = pending3DActionRef.current;
      pending3DActionRef.current = null;

      if (!ready) {
        if (pending === "picker") {
          showToast("当前设备未启用 3D 硬件加速，已为你展开 2D 全部话题报摊");
          openNewsstand();
        } else if (pending === "replay") {
          showToast("当前设备不支持 WebGL 硬件加速，无法播放 3D 展卷动画");
        }
        return;
      }

      if (pending === "picker") {
        requestAnimationFrame(() => intro3DRef.current?.enterRollPickerMode());
      } else if (pending === "replay") {
        requestAnimationFrame(() =>
          intro3DRef.current?.playIntroAnimation({ fromPickerPose: false })
        );
      }
    },
    [openNewsstand, showToast]
  );

  const handleToggleRollPicker = useCallback(() => {
    if (rollPickerActive) {
      intro3DRef.current?.exitRollPickerMode(false);
      return;
    }
    if (webglStatusRef.current === "failed") {
      showToast("当前设备未启用 3D 硬件加速，已为你展开 2D 全部话题报摊");
      openNewsstand();
      return;
    }
    if (!mount3DStage) {
      pending3DActionRef.current = "picker";
      setMount3DStage(true);
      return;
    }
    if (intro3DRef.current) {
      intro3DRef.current.enterRollPickerMode();
    } else {
      pending3DActionRef.current = "picker";
    }
  }, [mount3DStage, openNewsstand, rollPickerActive, showToast]);

  const handleReplayIntro = useCallback(() => {
    if (webglStatusRef.current === "failed") {
      showToast("当前设备不支持 WebGL 硬件加速，无法播放 3D 展卷动画");
      return;
    }
    const wasPicker = rollPickerActive;
    setNavStack([]);
    setRoute((prev) => ({
      ...prev,
      edition: "00",
      subType: null,
      subParams: {},
      portraitHalf: "left"
    }));
    if (!mount3DStage) {
      pending3DActionRef.current = "replay";
      setMount3DStage(true);
      return;
    }
    if (intro3DRef.current) {
      intro3DRef.current.playIntroAnimation({ fromPickerPose: wasPicker });
    } else {
      pending3DActionRef.current = "replay";
    }
  }, [mount3DStage, rollPickerActive, showToast]);

  // ==================== 键盘导航、分层 Esc 与同源安全 PROTO_CONTROL ====================
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Esc 分层优先级：AI 追问签 → 口令弹窗 → Logo 弹窗 → (书桌菜单/搜索抽屉由各自 capture 处理) → 3D 开场 → 选卷台 → 返回上层
      if (e.key === "Escape") {
        if (aiAskOpen) {
          e.preventDefault();
          setAiAskOpen(false);
          return;
        }
        if (judgePassModalOpen) {
          e.preventDefault();
          closeJudgePassModal();
          return;
        }
        if (logoPickerOpen) {
          e.preventDefault();
          setLogoPickerOpen(false);
          return;
        }
        const targetEl = e.target as HTMLElement | null;
        if (targetEl && (targetEl.tagName === "INPUT" || targetEl.tagName === "TEXTAREA")) {
          targetEl.blur();
          return;
        }
        e.preventDefault();
        if (introPlaying) {
          intro3DRef.current?.finishIntroSeamless(true);
          return;
        }
        if (rollPickerActive) {
          intro3DRef.current?.exitRollPickerMode(false);
          return;
        }
        goBackLevel();
        return;
      }

      if (judgePassModalOpen || logoPickerOpen) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) {
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // `/` 快捷聚焦搜索框（内页 01–05 自动展开搜索抽屉并聚焦）
      if (e.key === "/") {
        if (introPlaying || rollPickerActive) return;
        e.preventDefault();
        const visibleSearch = document.querySelector<HTMLInputElement>(
          ".broadsheet-masthead .clean-search-input, .brand-search-header .clean-search-input"
        );
        if (visibleSearch && visibleSearch.offsetParent !== null) {
          visibleSearch.focus();
          visibleSearch.select();
        } else {
          window.dispatchEvent(new CustomEvent("broadsheet:open-inline-search"));
        }
        return;
      }

      // 数字键 1–6 快速直跳 00–05 版
      if (!introPlaying && !rollPickerActive && !aiAskOpen && /^[1-6]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const targetEd = EDITION_ORDER[idx];
        if (targetEd) {
          e.preventDefault();
          jumpEdition(targetEd, false);
        }
        return;
      }

      // 左右键：开场播放或浮层开启时屏蔽后台翻版；档案室内翻原帖页；其余翻主版次
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (introPlaying || rollPickerActive || aiAskOpen) return;
        e.preventDefault();
        const delta: -1 | 1 = e.key === "ArrowLeft" ? -1 : 1;
        if (route.subType === "dossier-room") {
          const curP = Math.max(1, Number(route.subParams.page) || 1);
          const maxP = Math.max(1, dossierTotalPagesRef.current);
          const nextP = Math.max(1, Math.min(maxP, curP + delta));
          if (nextP !== curP) {
            updateSubParams({ page: nextP });
          }
          return;
        }
        flipPrevNext(delta);
      }
    };

    const onMessage = (e: MessageEvent) => {
      if (!isTrustedMessageOrigin(e.origin)) return;
      const msg = e.data as Record<string, unknown> | null;
      if (!msg || msg.type !== "PROTO_CONTROL") return;
      intro3DRef.current?.finishIntroSeamless(false);
      intro3DRef.current?.exitRollPickerMode(true);

      if (msg.orient === "landscape" || msg.orient === "portrait") {
        setManualOrient(true);
        setOrient(msg.orient);
      }
      if (
        typeof msg.cursor === "string" &&
        ["nib", "seal", "loupe", "typeset", "off"].includes(msg.cursor)
      ) {
        setCursorMode(msg.cursor as CursorCompanionMode);
      }
      if (typeof msg.logo === "string") {
        const lk = normalizeBrandLogoKey(msg.logo);
        if (lk) handleSelectBrandLogo(lk);
      }
      if (typeof msg.logoPicker === "boolean") {
        setLogoPickerOpen(msg.logoPicker);
      }
      const viewMap: Record<string, EditionCode> = {
        entry: "00",
        understand: "02",
        enter: "04"
      };
      const targetEd =
        typeof msg.view === "string" && viewMap[msg.view] ? viewMap[msg.view] : route.edition;

      if (msg.topic === "live-fallback" || msg.topic === "cold") {
        const q = typeof msg.query === "string" && msg.query.trim() ? msg.query.trim() : coldQuery;
        const isColdDemo = q === "水下考古摄影";
        void loadTopicAndSwitch(
          isColdDemo
            ? { topicId: "cold", query: q, preferLiveSearch: false }
            : { query: q, preferLiveSearch: true },
          targetEd,
          true
        );
      } else if (typeof msg.topic === "string") {
        void loadTopicAndSwitch({ topicId: msg.topic, preferLiveSearch: false }, targetEd, true);
      } else if (typeof msg.view === "string" && viewMap[msg.view]) {
        jumpEdition(viewMap[msg.view], false);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("message", onMessage);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("message", onMessage);
    };
  }, [
    aiAskOpen,
    closeJudgePassModal,
    coldQuery,
    flipPrevNext,
    goBackLevel,
    handleSelectBrandLogo,
    introPlaying,
    judgePassModalOpen,
    jumpEdition,
    loadTopicAndSwitch,
    logoPickerOpen,
    rollPickerActive,
    route.edition,
    route.subParams.page,
    route.subType,
    updateSubParams
  ]);

  const renderActiveSpread = () => {
    if (route.subType) {
      return (
        <Suspense fallback={null}>
          <LazySubProofSpreads
            workspace={workspace}
            seeds={seeds}
            route={route}
            orient={orient}
            topicKey={topicKey}
            coldQuery={coldQuery}
            isSearching={isSearchingLive}
            workspaceReady={workspaceReady}
            recentTopics={recentTopics}
            hotTopics={hotTopics}
            onCancelSearch={handleCancelSearch}
            onDossierTotalPagesChange={(tp) => {
              dossierTotalPagesRef.current = tp;
            }}
            hasHistory={navStack.length > 0}
            brandLogo={brandLogo}
            onOpenLogoPicker={() => setLogoPickerOpen(true)}
            fiveDim={fiveDim}
            checkedNodeIds={checkedNodeIds}
            onUpdateSubParams={updateSubParams}
            onUpdateFiveDim={handleUpdateFiveDim}
            onToggleNodeCheckin={handleToggleNodeCheckin}
            onSelectPresetTopic={handleSelectPresetTopic}
            onSubmitSearchQuery={handleSubmitSearchQuery}
            onOpenNewsstand={openNewsstand}
            onJumpHome={() => jumpEdition("00", false)}
            onClearSubPage={() => {
              setRoute((prev) => ({ ...prev, subType: null, subParams: {}, portraitHalf: "left" }));
              triggerAnim("drill-out");
            }}
            onGoBack={goBackLevel}
            onSetPortraitHalf={(half) => setRoute((prev) => ({ ...prev, portraitHalf: half }))}
            onSetSubTab05={(tab) =>
              setRoute((prev) => ({ ...prev, subTab05: tab, portraitHalf: "left" }))
            }
          />
        </Suspense>
      );
    }

    const sharedInnerProps = {
      workspace,
      route,
      orient,
      topicKey,
      coldQuery,
      isSearching: isSearchingLive,
      workspaceReady,
      recentTopics,
      hotTopics,
      onCancelSearch: handleCancelSearch,
      hasHistory: navStack.length > 0,
      brandLogo,
      onOpenLogoPicker: () => setLogoPickerOpen(true),
      onJumpHome: () => jumpEdition("00", false),
      onGoBack: goBackLevel,
      onSetPortraitHalf: (half: "left" | "right") =>
        setRoute((prev) => ({ ...prev, portraitHalf: half })),
      onSetSubTab05: (tab: "A" | "B") =>
        setRoute((prev) => ({ ...prev, subTab05: tab, portraitHalf: "left" })),
      onSubmitSearchQuery: handleSubmitSearchQuery,
      onSelectPresetTopic: handleSelectPresetTopic,
      onOpenNewsstand: openNewsstand
    };

    switch (route.edition) {
      case "01":
        return (
          <Suspense fallback={null}>
            <LazyEdition01TrendPage
              {...sharedInnerProps}
              onJumpRelatedTopic={handleJumpRelatedTopic}
              onOpenStageProof={(focusKey) =>
                pushRoute({
                  edition: "01",
                  subType: "stage-proof",
                  subParams: { focusKey, page: 1 },
                  portraitHalf: "left"
                })
              }
              onDrillEdition={(ed) => jumpEdition(ed, true)}
              onOpenCitation={(cid) => openDossierRoom(cid)}
            />
          </Suspense>
        );

      case "02":
        return (
          <Suspense fallback={null}>
            <LazyEdition02StatsPage
              {...sharedInnerProps}
              onDrillBucket={(kind, bucketId) =>
                pushRoute({
                  edition: "02",
                  subType: "chart-bucket",
                  subParams: { kind, bucketId, page: 1 },
                  portraitHalf: "left"
                })
              }
              onOpenCitation={(cid) => openDossierRoom(cid)}
            />
          </Suspense>
        );

      case "03":
        return (
          <Suspense fallback={null}>
            <LazyEdition03ChannelDebatePage
              {...sharedInnerProps}
              onOpenChannelDetail={(channelIdx) =>
                pushRoute({
                  edition: "03",
                  subType: "channel-detail",
                  subParams: { channelIdx, page: 1 },
                  portraitHalf: "left"
                })
              }
              onOpenPerspectiveDetail={(kind, idx) =>
                pushRoute({
                  edition: "03",
                  subType: "perspective-detail",
                  subParams: { kind, idx },
                  portraitHalf: "left"
                })
              }
              onOpenDossier={(cid) => openDossierRoom(cid || "")}
              onOpenCitation={(cid) => openDossierRoom(cid)}
            />
          </Suspense>
        );

      case "04":
        return (
          <Suspense fallback={null}>
            <LazyEdition04SyllabusPage
              {...sharedInnerProps}
              fiveDim={fiveDim}
              checkedNodeIds={checkedNodeIds}
              onUpdateFiveDim={handleUpdateFiveDim}
              onToggleNodeCheckin={handleToggleNodeCheckin}
              onResetTopicCheckins={handleResetTopicCheckins}
              onCopyScheduleMd={handleCopyScheduleMarkdown}
              onExportClippingCard={() => void handleExportClippingCard()}
              isExportingClipping={isExportingClipping}
              onOpenAiAsk={() => setAiAskOpen(true)}
              onOpenCourseNode={(nodeId) =>
                pushRoute({
                  edition: "04",
                  subType: "course-node",
                  subParams: { nodeId, page: 1 },
                  portraitHalf: "left"
                })
              }
              onDrillEdition={(ed) => jumpEdition(ed, true)}
              onOpenCitation={(cid) => openDossierRoom(cid)}
            />
          </Suspense>
        );

      case "05":
        return (
          <Suspense fallback={null}>
            <LazyEdition05SupplementPage
              {...sharedInnerProps}
              fiveDim={fiveDim}
              icebreakerText={icebreakerText}
              onUpdateFiveDim={handleUpdateFiveDim}
              onCopyText={copyTextToClipboard}
              onOpenToolProof={(toolIdx) =>
                pushRoute({
                  edition: "05",
                  subType: "tool-proof",
                  subParams: { toolIdx, page: 1 },
                  portraitHalf: "left"
                })
              }
              onDrillEdition={(ed) => jumpEdition(ed, true)}
              onOpenCitation={(cid) => openDossierRoom(cid)}
            />
          </Suspense>
        );

      case "00":
      default:
        return (
          <Edition00FrontPage
            workspace={workspace}
            route={route}
            orient={orient}
            topicKey={topicKey}
            coldQuery={coldQuery}
            isSearching={isSearchingLive}
            workspaceReady={workspaceReady}
            recentTopics={recentTopics}
            hotTopics={hotTopics}
            onCancelSearch={handleCancelSearch}
            hasHistory={navStack.length > 0}
            fiveDim={fiveDim}
            icebreakerText={icebreakerText}
            checkedNodeIds={checkedNodeIds}
            authState={authState}
            brandLogo={brandLogo}
            onOpenLogoPicker={
              initCfg.openLogoPickerInitially ? () => setLogoPickerOpen(true) : undefined
            }
            onLoginDemoJudge={handleLoginDemoJudge}
            onSubmitSearchQuery={handleSubmitSearchQuery}
            onSelectPresetTopic={handleSelectPresetTopic}
            onJumpRelatedTopic={handleJumpRelatedTopic}
            onDrillEdition={(ed, sub05) => jumpEdition(ed, true, sub05)}
            onDrillBucket={(kind, bucketId) =>
              pushRoute({
                edition: "02",
                subType: "chart-bucket",
                subParams: { kind, bucketId, page: 1 },
                portraitHalf: "left"
              })
            }
            onOpenCourseNode={(nodeId) =>
              pushRoute({
                edition: "04",
                subType: "course-node",
                subParams: { nodeId, page: 1 },
                portraitHalf: "left"
              })
            }
            onOpenDossier={(cid) => openDossierRoom(cid || "")}
            onOpenNewsstand={openNewsstand}
            onCopyIcebreaker={() => copyTextToClipboard(icebreakerText)}
            onSetPortraitHalf={(half) => setRoute((prev) => ({ ...prev, portraitHalf: half }))}
            onSetSubTab05={(tab) =>
              setRoute((prev) => ({ ...prev, subTab05: tab, portraitHalf: "left" }))
            }
            onGoBack={goBackLevel}
          />
        );
    }
  };

  return (
    <div data-workspace-ready={workspaceReady ? "1" : "0"} style={{ width: "100%", height: "100%" }}>
      <WalnutDeskStage
        orient={orient}
        onToggleOrient={() => {
          intro3DRef.current?.finishIntroSeamless(false);
          intro3DRef.current?.exitRollPickerMode(true);
          setManualOrient(true);
          triggerAnim("drill-out");
          setOrient((prev) => {
            const next = prev === "portrait" ? "landscape" : "portrait";
            showToast(
              next === "portrait"
                ? "已切换为「手机竖版」单页视图"
                : "已切换为「电脑横版」双页大报视图"
            );
            return next;
          });
        }}
        cursorMode={cursorMode}
        onChangeCursorMode={(nextMode) => {
          setCursorMode(nextMode);
          showToast(
            nextMode === "off"
              ? "已恢复系统默认光标"
              : `已切换鼠标样式：「${CURSOR_MODE_LABELS[nextMode]}」`
          );
        }}
        brandLogo={brandLogo}
        logoPickerOpen={logoPickerOpen}
        onOpenLogoPicker={() => setLogoPickerOpen(true)}
        onCloseLogoPicker={() => setLogoPickerOpen(false)}
        onSelectBrandLogo={handleSelectBrandLogo}
        rollPickerActive={rollPickerActive}
        introPlaying={introPlaying}
        onToggleRollPicker={handleToggleRollPicker}
        onReplayIntro={handleReplayIntro}
        isHovering3DInteractive={isHovering3D || isHoveringProp}
        onHoverPropChange={setIsHoveringProp}
        sampleSize={workspace.meta.sampleSize}
        cleanTopicName={stripExampleTag(workspace.meta.query)}
        topicCategory={topicCategory}
        activeEdition={route.edition}
        activeSubType={route.subType}
        hasHistory={navStack.length > 0}
        animDir={animState.dir}
        animSeq={animState.seq}
        authState={authState}
        onLoginDemoJudge={handleLoginDemoJudge}
        onLogout={handleLogout}
        toastMessage={toastMessage}
        onJumpEdition={(ed) => jumpEdition(ed, false)}
        onFlipPrevNext={flipPrevNext}
        onToggleDossierRoom={() => {
          if (route.subType === "dossier-room") {
            goBackLevel();
          } else {
            openDossierRoom("");
          }
        }}
        onGoBack={goBackLevel}
        aiAskOpen={aiAskOpen}
        onToggleAiAsk={() => setAiAskOpen((v) => !v)}
        deskRef={deskRef}
        scaleSlotRef={scaleSlotRef}
        tiltStageRef={tiltStageRef}
        rigRef={rigRef}
        sheetRef={sheetRef}
        desk3DLayer={
          mount3DStage ? (
            <Suspense fallback={null}>
              <LazyIntro3DUnrollStage
                ref={intro3DRef}
                topicKey={topicKey}
                coldQuery={coldQuery}
                orient={orient}
                cursorMode={cursorMode}
                rollConfigs={rollConfigs}
                skipIntroInitially={!initCfg.shouldPlayIntroInitially}
                introFreezeMsInitially={initCfg.freezeMs}
                deskRef={deskRef}
                scaleSlotRef={scaleSlotRef}
                tiltStageRef={tiltStageRef}
                sheetRef={sheetRef}
                onSelectRollToUnfurl={(nextKey) => {
                  if (nextKey === "cold") {
                    const isColdDemo = coldQuery === "水下考古摄影";
                    void loadTopicAndSwitch(
                      isColdDemo
                        ? { topicId: "cold", query: coldQuery, preferLiveSearch: false }
                        : { query: coldQuery, preferLiveSearch: true },
                      "00",
                      true
                    );
                  } else {
                    void loadTopicAndSwitch(
                      { topicId: nextKey, preferLiveSearch: false },
                      "00",
                      true
                    );
                  }
                }}
                onRollPickerStateChange={setRollPickerActive}
                onIntroPlayingChange={setIntroPlaying}
                onHoverInteractive3DChange={setIsHovering3D}
                onWebglStatusChange={handleWebglStatusChange}
                onFallbackToNewsstand={() => {
                  showToast("当前设备未启用 3D 硬件加速，已为你展开 2D 全部话题报摊");
                  openNewsstand();
                }}
              />
            </Suspense>
          ) : null
        }
      >
        {renderActiveSpread()}
      </WalnutDeskStage>

      {/* 启动连接失败自救重试条（fixed 悬浮，0 影响主版面 0px 溢出） */}
      {bootstrapError &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="bootstrap-retry-bar" role="alert">
            <span className="bootstrap-retry-text">
              <strong>连接后端失败：</strong>
              {bootstrapError}
            </span>
            <button
              type="button"
              className="action-btn is-primary"
              style={{ padding: "3px 10px", fontSize: "11.5px", flexShrink: 0 }}
              onClick={() => setBootstrapAttempt((n) => n + 1)}
            >
              重试连接
            </button>
          </div>,
          document.body
        )}

      {/* 报角批注签 · 问总编（知乎直答 AI 追问浮层，按需懒加载） */}
      {(aiAskOpen || aiAskEverOpened) && (
        <Suspense fallback={null}>
          <LazyCornerAiAskNote
            open={aiAskOpen}
            workspace={workspace}
            fiveDim={fiveDim}
            onClose={() => setAiAskOpen(false)}
            onOpenCitation={(cid) => {
              setAiAskOpen(false);
              openDossierRoom(cid);
            }}
          />
        </Suspense>
      )}

      {judgePassRendered &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className={`judge-pass-backdrop${judgePassClosing ? " is-closing" : " is-open"}`}
            id="judgePasswordModal"
            role="dialog"
            aria-modal="true"
            aria-hidden={judgePassClosing}
            aria-labelledby="judgePassDialogTitle"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                closeJudgePassModal();
              }
            }}
          >
            <div className="judge-pass-card" onClick={(e) => e.stopPropagation()}>
              <div className="judge-pass-inner">
                <header className="judge-pass-head">
                  <div className="judge-pass-head-left">
                    <span className="judge-pass-kicker">JUDGE ACCESS</span>
                    <h2 className="judge-pass-title" id="judgePassDialogTitle">
                      评委体验专席 · 口令核验
                    </h2>
                  </div>
                  <button
                    type="button"
                    className="judge-pass-close-btn"
                    onClick={closeJudgePassModal}
                    aria-label="关闭评委口令核验窗口"
                  >
                    取消 [Esc]
                  </button>
                </header>

                <p className="judge-pass-desc">
                  当前部署环境已开启专席口令保护。请输入赛事提报表单所附口令，切入物理隔离的评委沙箱会话（不读取任何真实知乎私人数据）。
                </p>

                <form className="judge-pass-form" onSubmit={handleSubmitJudgePassword}>
                  <label className="judge-pass-label" htmlFor="judgePassFieldInput">
                    <span>核验口令</span>
                    <span className="judge-pass-account-tag">账号标识：judge_demo</span>
                  </label>
                  <input
                    ref={judgePassInputRef}
                    id="judgePassFieldInput"
                    type="password"
                    className="judge-pass-input"
                    value={judgePassInput}
                    autoComplete="off"
                    placeholder="输入提报表单说明中的专席口令后回车"
                    onChange={(e) => {
                      setJudgePassInput(e.target.value);
                      if (judgePassError) setJudgePassError("");
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.preventDefault();
                        e.stopPropagation();
                        closeJudgePassModal();
                      }
                    }}
                  />

                  {judgePassError ? (
                    <div className="judge-pass-error" role="alert">
                      {judgePassError}
                    </div>
                  ) : null}

                  <div className="judge-pass-actions">
                    <button
                      type="button"
                      className="judge-pass-btn-cancel"
                      onClick={closeJudgePassModal}
                    >
                      返回浏览
                    </button>
                    <button
                      type="submit"
                      className="judge-pass-btn-submit"
                      disabled={judgePassSubmitting}
                    >
                      {judgePassSubmitting ? "正在核验…" : "核验并启用专席"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

const rootEl = document.getElementById("root");
if (rootEl) {
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <BroadsheetErrorBoundary>
        <LinenBroadsheetApp />
      </BroadsheetErrorBoundary>
    </React.StrictMode>
  );
}
