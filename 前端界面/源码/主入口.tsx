import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  OrientMode,
  PresetTopicKey,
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
  fetchServerProgress,
  loginDemoJudge,
  logoutAuth,
  normalizePresetTopicKey,
  persistCheckinToServer,
  resolveTopicWorkspace
} from "./状态管理/专刊数据适配器";
import { resolveTopicCategory } from "./状态管理/课题分类文案字典";
import {
  Intro3DUnrollHandle,
  Intro3DUnrollStage
} from "./舞台与道具/卷报3D展卷开场";
import { WalnutDeskStage } from "./舞台与道具/胡桃木书桌舞台";
import { CURSOR_MODE_LABELS } from "./舞台与道具/鼠标四态动画画布";
import { Edition00FrontPage } from "./版次页面/第00版_头版总览";
import { Edition01TrendPage } from "./版次页面/第01版_风向与时机专版";
import { Edition02StatsPage } from "./版次页面/第02版_用途与痛点统计版";
import { Edition03ChannelDebatePage } from "./版次页面/第03版_渠道与老手交锋版";
import { Edition04SyllabusPage } from "./版次页面/第04版_五维定做课表版";
import { Edition05SupplementPage } from "./版次页面/第05版_副刊百宝箱与破冰版";
import { SubProofSpreads } from "./版次页面/对开子级核验专页组";

const STAMPS_STORAGE_KEY = "zhihu_linen_broadsheet_v3_stamps";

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

function createInitialPlaceholderWorkspace(query: string): TopicWorkspace {
  const safeUrl = buildSafeZhihuSearchUrlClient(query);
  return {
    meta: {
      topicId: "loading-seed",
      query,
      dataSourceMode: "seed",
      generatedAt: new Date().toISOString(),
      sampleSize: 15,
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
        oneYearTrendSummary: "正在从已核验的知乎高赞问答与专栏中装载内容。",
        citationIds: ["C1"]
      },
      useCasesChart: {
        sampleSize: 15,
        countingMode: "exclusive_primary_use",
        buckets: [
          {
            id: "loading_use",
            label: "正在统计大家学它主要图啥",
            summary: "按知乎原帖实时统计",
            citationIds: ["C1"]
          }
        ]
      },
      timeline: {
        lateOrNotSummary: "正在装载阶段变化说明…",
        milestones: [
          {
            period: "当前阶段",
            title: "装载知乎真帖中",
            barrierShift: "稍候片刻",
            citationIds: ["C1"]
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
          citationIds: ["C1"]
        }
      ],
      feedbackPanel: {
        painPointsChart: {
          sampleSize: 15,
          countingMode: "multi_mention_per_sample",
          buckets: [
            {
              id: "loading_pain",
              label: "正在统计新手最常栽的坑",
              citationIds: ["C1"]
            }
          ]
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
          dissuade: [
            {
              stanceTag: "防坑提醒",
              authorRole: "知乎过来人",
              point: "正在装载过来人踩坑原话…",
              citationId: "C1"
            }
          ],
          succeeded: [
            {
              stanceTag: "过来人经验",
              authorRole: "知乎答主",
              point: "正在装载过来人经验原话…",
              citationId: "C1"
            }
          ]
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
          citationIds: ["C1"]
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
          zhihuPriority: [{ title: "前往知乎查看真实经验", url: safeUrl, citationId: "C1" }],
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
    citations: {
      C1: {
        id: "C1",
        title: `${query} - 知乎真实问答装载中`,
        url: safeUrl,
        authorName: "知乎答主",
        authorBadge: "",
        updatedAt: "2026-11-16",
        upvotes: 0,
        comments: 0,
        authorityLabel: "知乎回答",
        excerpt: "正在加载真实知乎回答数据…"
      }
    }
  };
}

function parseInitialUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const urlTopic = params.get("topic");
  const urlQuery = params.get("query");
  const urlEdition = params.get("edition");
  const urlView = params.get("view");
  const urlOrient = params.get("orient");
  const urlCursor = params.get("cursor");
  const urlLogo = normalizeBrandLogoKey(params.get("logo"));
  const openLogoPickerInitially = params.get("logoPicker") === "1";
  const skipIntro =
    params.get("skipIntro") === "1" ||
    (openLogoPickerInitially && params.get("skipIntro") !== "0");
  const freezeRaw = params.get("introFreezeMs");
  const freezeMs =
    freezeRaw !== null && freezeRaw !== "" && !Number.isNaN(Number(freezeRaw))
      ? Number(freezeRaw)
      : null;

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
    if (urlQuery && urlQuery.trim()) customColdQuery = urlQuery.trim();
    preferLiveInitially = false;
  } else if (urlQuery && !urlTopic) {
    topicKey = "cold";
    customColdQuery = urlQuery.trim();
    preferLiveInitially = true;
  } else if (urlTopic) {
    topicKey = normalizePresetTopicKey(urlTopic);
  }

  return {
    topicKey,
    customColdQuery,
    preferLiveInitially,
    edition,
    manualOrient,
    orient,
    cursorMode,
    urlLogo,
    openLogoPickerInitially,
    skipIntro,
    freezeMs
  };
}

if (typeof document !== "undefined") {
  document.title = "今天学点啥";
}

const LinenBroadsheetApp: React.FC = () => {
  const initCfg = useMemo(() => parseInitialUrlParams(), []);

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
  const [isSearchingLive, setIsSearchingLive] = useState<boolean>(false);

  const [orient, setOrient] = useState<OrientMode>(initCfg.orient);
  const [manualOrient, setManualOrient] = useState<boolean>(initCfg.manualOrient);
  const [cursorMode, setCursorMode] = useState<CursorCompanionMode>(initCfg.cursorMode);

  const [route, setRoute] = useState<BroadsheetRouteState>({
    edition: initCfg.edition,
    subType: null,
    subParams: {},
    subTab05: "A",
    portraitHalf: "left"
  });
  const [navStack, setNavStack] = useState<BroadsheetRouteState[]>([]);
  const [animState, setAnimState] = useState<{ dir: AnimDirection; seq: number }>({
    dir: null,
    seq: 0
  });

  const [fiveDim, setFiveDim] = useState<FiveDimCustomizationState>({
    level: "beginner",
    goal: "side_hustle",
    weeklyHours: 6,
    sessionSlice: "10min",
    budget: "zero"
  });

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

  const [rollPickerActive, setRollPickerActive] = useState<boolean>(false);
  const [introPlaying, setIntroPlaying] = useState<boolean>(!initCfg.skipIntro);
  const [isHovering3D, setIsHovering3D] = useState<boolean>(false);
  const [isHoveringProp, setIsHoveringProp] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string>("");

  const deskRef = useRef<HTMLDivElement>(null);
  const scaleSlotRef = useRef<HTMLDivElement>(null);
  const tiltStageRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const intro3DRef = useRef<Intro3DUnrollHandle | null>(null);
  const judgePassInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number>(0);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage("");
    }, 2300);
  }, []);

  // 恒定锁定纯五字网页标题「今天学点啥」并实时同步浏览器 Favicon 徽标
  useEffect(() => {
    document.title = "今天学点啥";
    syncBrowserBrandIdentity(brandLogo);
    saveBrandLogo(brandLogo);
  }, [brandLogo]);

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

  const syncDefaultGoalForWorkspace = useCallback((ws: TopicWorkspace) => {
    const cat = resolveTopicCategory(ws);
    setFiveDim((prev) => ({
      ...prev,
      goal: cat === "personal_hobby" ? "hobby" : "side_hustle"
    }));
  }, []);

  // 初始全栈数据装载
  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      try {
        const resolveParams =
          initCfg.topicKey === "cold"
            ? initCfg.preferLiveInitially
              ? { query: initCfg.customColdQuery, preferLiveSearch: true }
              : { topicId: "cold", query: initCfg.customColdQuery, preferLiveSearch: false }
            : { topicId: initCfg.topicKey, preferLiveSearch: false };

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
          setCheckedByTopic((prev) => {
            const merged = { ...prev };
            for (const [tKey, arr] of Object.entries(progRes.checkedNodeIdsByTopic)) {
              const union = Array.from(new Set([...(merged[tKey] || []), ...arr]));
              merged[tKey] = union;
            }
            saveLocalStamps(merged);
            return merged;
          });
        }

        setTopicKey(wsRes.topicKey);
        if (wsRes.topicKey === "cold") {
          setColdQuery(stripExampleTag(wsRes.workspace.meta.query));
        }
        setWorkspace(wsRes.workspace);
        syncDefaultGoalForWorkspace(wsRes.workspace);
        setWorkspaceReady(true);
      } catch (err) {
        if (!cancelled) {
          setWorkspaceReady(true);
          showToast(
            err instanceof Error ? err.message : "连接后端服务异常，请确认 3001 端口已启动"
          );
        }
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [
    initCfg.customColdQuery,
    initCfg.preferLiveInitially,
    initCfg.topicKey,
    showToast,
    syncDefaultGoalForWorkspace
  ]);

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

  // ==================== 话题实时检索与切换 ====================
  const loadTopicAndSwitch = useCallback(
    async (
      params: { topicId?: string; query?: string; preferLiveSearch?: boolean },
      targetEdition: EditionCode = "00",
      silentToast = false
    ) => {
      setIsSearchingLive(true);
      try {
        const res = await resolveTopicWorkspace(params);
        setTopicKey(res.topicKey);
        if (res.topicKey === "cold") {
          setColdQuery(stripExampleTag(res.workspace.meta.query));
        }
        setWorkspace(res.workspace);
        syncDefaultGoalForWorkspace(res.workspace);
        setWorkspaceReady(true);
        setNavStack([]);
        setRoute({
          edition: targetEdition,
          subType: null,
          subParams: {},
          subTab05: "A",
          portraitHalf: "left"
        });
        triggerAnim("forward");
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
        showToast(err instanceof Error ? err.message : "检索知乎帖子失败");
      } finally {
        setIsSearchingLive(false);
      }
    },
    [showToast, syncDefaultGoalForWorkspace, triggerAnim]
  );

  const handleSelectPresetTopic = useCallback(
    (key: PresetTopicKey, customQuery?: string) => {
      if (key === "cold") {
        const q = (customQuery || coldQuery || "水下考古摄影").trim();
        setColdQuery(q);
        // 显式点击“水下考古摄影”作为诚实留白红章演示词；其他词走实时检索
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
      // 用户在搜索框提交任意新词，优先走知乎实时搜索（与本地缓存）！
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

  // ==================== 打卡持久化与定制条件 ====================
  const handleUpdateFiveDim = useCallback(
    (partial: Partial<FiveDimCustomizationState>) => {
      setFiveDim((prev) => {
        const next = { ...prev, ...partial };
        void persistCheckinToServer({
          topicId: curTopicId,
          checkedNodeIds: checkedByTopic[curTopicId] || [],
          preferences: next
        });
        return next;
      });
    },
    [checkedByTopic, curTopicId]
  );

  const handleToggleNodeCheckin = useCallback(
    (nodeId: string) => {
      setCheckedByTopic((prev) => {
        const curList = prev[curTopicId] || [];
        const exists = curList.includes(nodeId);
        const nextList = exists ? curList.filter((id) => id !== nodeId) : [...curList, nodeId];
        const nextMap = { ...prev, [curTopicId]: nextList };
        saveLocalStamps(nextMap);
        void persistCheckinToServer({
          topicId: curTopicId,
          checkedNodeIds: nextList,
          preferences: fiveDim
        });
        showToast(exists ? "已取消这一步的打卡标记" : "打卡完成！进度已自动保存");
        return nextMap;
      });
    },
    [curTopicId, fiveDim, showToast]
  );

  const handleResetTopicCheckins = useCallback(() => {
    setCheckedByTopic((prev) => {
      const nextMap = { ...prev, [curTopicId]: [] };
      saveLocalStamps(nextMap);
      void persistCheckinToServer({
        topicId: curTopicId,
        checkedNodeIds: [],
        preferences: fiveDim
      });
      return nextMap;
    });
    showToast("已清空当前话题的打卡记录");
  }, [curTopicId, fiveDim, showToast]);

  // ==================== 登录与免密体验账号（支持免密直通 + 可选口令核验双模自适应） ====================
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
      if (serverProg?.checkedNodeIdsByTopic) {
        setCheckedByTopic((prev) => {
          const merged = { ...prev };
          for (const [k, arr] of Object.entries(serverProg.checkedNodeIdsByTopic)) {
            merged[k] = Array.from(new Set([...(merged[k] || []), ...arr]));
          }
          saveLocalStamps(merged);
          return merged;
        });
      }
      await persistCheckinToServer({
        topicId: curTopicId,
        checkedNodeIds: checkedByTopic[curTopicId] || [],
        preferences: fiveDim
      });
      showToast(`已启用评委体验专席：${auth.user?.displayName || "体验号"}`);
    },
    [checkedByTopic, curTopicId, fiveDim, showToast]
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

  // ==================== 复制提问草稿 ====================
  const copyTextToClipboard = useCallback(
    (txt: string) => {
      const clean = txt.trim();
      if (!clean) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
          .writeText(clean)
          .then(() => {
            showToast("提问草稿已复制，可以直接去知乎粘贴发问啦！");
          })
          .catch(() => {
            showToast("已生成提问草稿，可直接选中复制");
          });
      } else {
        const ta = document.createElement("textarea");
        ta.value = clean;
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand("copy");
          showToast("提问草稿已复制，可以直接去知乎粘贴发问啦！");
        } catch {
          showToast("请选中虚线框里的文字复制");
        }
        document.body.removeChild(ta);
      }
    },
    [showToast]
  );

  // 键盘快捷键与跨窗口 PROTO_CONTROL 协议
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (judgePassModalOpen) {
        if (e.key === "Escape") {
          e.preventDefault();
          closeJudgePassModal();
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || "";
      if (tag === "INPUT" || tag === "TEXTAREA") {
        if (e.key === "Escape") target?.blur();
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        if (rollPickerActive) {
          intro3DRef.current?.exitRollPickerMode(false);
        } else {
          goBackLevel();
        }
        return;
      }
      if (e.key === "ArrowLeft" && !rollPickerActive) {
        e.preventDefault();
        flipPrevNext(-1);
        return;
      }
      if (e.key === "ArrowRight" && !rollPickerActive) {
        e.preventDefault();
        flipPrevNext(1);
      }
    };

    const onMessage = (e: MessageEvent) => {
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
    closeJudgePassModal,
    coldQuery,
    flipPrevNext,
    goBackLevel,
    handleSelectBrandLogo,
    judgePassModalOpen,
    jumpEdition,
    loadTopicAndSwitch,
    rollPickerActive,
    route.edition
  ]);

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

  const renderActiveSpread = () => {
    if (route.subType) {
      return (
        <SubProofSpreads
          workspace={workspace}
          seeds={seeds}
          route={route}
          orient={orient}
          topicKey={topicKey}
          coldQuery={coldQuery}
          isSearching={isSearchingLive}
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
      );
    }

    const sharedInnerProps = {
      workspace,
      route,
      orient,
      topicKey,
      coldQuery,
      isSearching: isSearchingLive,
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
          <Edition01TrendPage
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
        );

      case "02":
        return (
          <Edition02StatsPage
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
        );

      case "03":
        return (
          <Edition03ChannelDebatePage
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
        );

      case "04":
        return (
          <Edition04SyllabusPage
            {...sharedInnerProps}
            fiveDim={fiveDim}
            checkedNodeIds={checkedNodeIds}
            onUpdateFiveDim={handleUpdateFiveDim}
            onToggleNodeCheckin={handleToggleNodeCheckin}
            onResetTopicCheckins={handleResetTopicCheckins}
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
        );

      case "05":
        return (
          <Edition05SupplementPage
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
        onToggleRollPicker={() => {
          if (rollPickerActive) {
            intro3DRef.current?.exitRollPickerMode(false);
          } else {
            intro3DRef.current?.enterRollPickerMode();
          }
        }}
        onReplayIntro={() => {
          const wasPicker = rollPickerActive;
          setNavStack([]);
          setRoute((prev) => ({
            ...prev,
            edition: "00",
            subType: null,
            subParams: {},
            portraitHalf: "left"
          }));
          intro3DRef.current?.playIntroAnimation({ fromPickerPose: wasPicker });
        }}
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
        deskRef={deskRef}
        scaleSlotRef={scaleSlotRef}
        tiltStageRef={tiltStageRef}
        rigRef={rigRef}
        sheetRef={sheetRef}
        desk3DLayer={
          <Intro3DUnrollStage
            ref={intro3DRef}
            topicKey={topicKey}
            coldQuery={coldQuery}
            orient={orient}
            cursorMode={cursorMode}
            rollConfigs={rollConfigs}
            skipIntroInitially={initCfg.skipIntro}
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
                void loadTopicAndSwitch({ topicId: nextKey, preferLiveSearch: false }, "00", true);
              }
            }}
            onRollPickerStateChange={setRollPickerActive}
            onIntroPlayingChange={setIntroPlaying}
            onHoverInteractive3DChange={setIsHovering3D}
          />
        }
      >
        {renderActiveSpread()}
      </WalnutDeskStage>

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
      <LinenBroadsheetApp />
    </React.StrictMode>
  );
}
