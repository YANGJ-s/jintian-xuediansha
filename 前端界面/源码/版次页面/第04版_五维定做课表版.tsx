import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  BrandLogoKey,
  BroadsheetRouteState,
  BudgetTag,
  CitationItem,
  EditionCode,
  HotTopicItem,
  LearnerLevelKey,
  OrientMode,
  PresetTopicKey,
  RecentTopicRecord,
  SessionDurationKey,
  TargetGoalTag,
  TopicWorkspace
} from "../数据类型/专刊契约";
import {
  BoltActionIcon,
  CinnabarSealIcon
} from "../样式与资源/内联矢量印章与图标";
import type { FiveDimCustomizationState } from "../状态管理/本地定制与计量引擎";
import {
  applyLocalCustomization,
  conciseClause,
  stripExampleTag
} from "../状态管理/本地定制与计量引擎";
import { getCategoryUiCopy, resolveTopicCategory } from "../状态管理/课题分类文案字典";
import {
  activateOnKey,
  BatchSwitchBtn,
  CitationBadges,
  DualPlateSpread,
  HatchedProgressBar,
  InlineZhihuPostCard,
  pickCitationBatch,
  pickDistinctCitations,
  SectionOrderStamp
} from "./双页对开印版骨架";

function useViewportHeightFlags(): { isShortDesktop: boolean; isTallDesktop: boolean } {
  const readFlags = () => {
    if (typeof window === "undefined") {
      return { isShortDesktop: false, isTallDesktop: false };
    }
    return {
      isShortDesktop: window.innerHeight <= 855,
      isTallDesktop: window.innerHeight >= 980
    };
  };
  const [flags, setFlags] = useState(readFlags);

  useEffect(() => {
    const onResize = () => setFlags(readFlags());
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return flags;
}

export interface Edition04SyllabusPageProps {
  workspace: TopicWorkspace;
  route: BroadsheetRouteState;
  orient: OrientMode;
  topicKey: PresetTopicKey;
  coldQuery: string;
  isSearching?: boolean;
  workspaceReady?: boolean;
  recentTopics?: RecentTopicRecord[];
  hotTopics?: HotTopicItem[];
  onCancelSearch?: () => void;
  hasHistory: boolean;
  brandLogo?: BrandLogoKey;
  onOpenLogoPicker?: () => void;
  fiveDim: FiveDimCustomizationState;
  checkedNodeIds: Set<string>;
  onUpdateFiveDim: (partial: Partial<FiveDimCustomizationState>) => void;
  onToggleNodeCheckin: (nodeId: string) => void;
  onResetTopicCheckins: () => void;
  onCopyScheduleMd?: () => void;
  onExportClippingCard?: () => void;
  isExportingClipping?: boolean;
  onOpenAiAsk?: () => void;
  onOpenCourseNode: (nodeId: string) => void;
  onDrillEdition: (ed: EditionCode) => void;
  onOpenCitation: (cid: string) => void;
  onJumpHome: () => void;
  onGoBack: () => void;
  onSetPortraitHalf: (half: "left" | "right") => void;
  onSetSubTab05: (tab: "A" | "B") => void;
  onSubmitSearchQuery: (q: string) => void;
  onSelectPresetTopic: (key: PresetTopicKey, customQuery?: string) => void;
  onOpenNewsstand: () => void;
}

export const Edition04SyllabusPage: React.FC<Edition04SyllabusPageProps> = ({
  workspace,
  route,
  orient,
  topicKey,
  coldQuery,
  isSearching = false,
  workspaceReady = true,
  recentTopics = [],
  hotTopics = [],
  onCancelSearch,
  hasHistory,
  brandLogo,
  onOpenLogoPicker,
  fiveDim,
  checkedNodeIds,
  onUpdateFiveDim,
  onToggleNodeCheckin,
  onResetTopicCheckins,
  onCopyScheduleMd,
  onExportClippingCard,
  isExportingClipping = false,
  onOpenAiAsk,
  onOpenCourseNode,
  onDrillEdition,
  onOpenCitation,
  onJumpHome,
  onGoBack,
  onSetPortraitHalf,
  onSetSubTab05,
  onSubmitSearchQuery,
  onSelectPresetTopic,
  onOpenNewsstand
}) => {
  const category = resolveTopicCategory(workspace);
  const copy = getCategoryUiCopy(category, workspace.meta.query);

  const isPortrait = orient === "portrait";
  const rawHeightFlags = useViewportHeightFlags();
  const isShortDesktop = !isPortrait && rawHeightFlags.isShortDesktop;

  const [leftBatchIdx, setLeftBatchIdx] = useState<number>(0);
  const [rightBatchIdx, setRightBatchIdx] = useState<number>(0);
  const [recalcTick, setRecalcTick] = useState<number>(0);
  const [justStamped, setJustStamped] = useState<{ id: string; seq: number } | null>(null);
  const didMountFiveDimRef = useRef<boolean>(false);
  const stampTimerRef = useRef<number>(0);

  const metaTopicId = (workspace.meta as { topicId?: string }).topicId ?? "";
  useEffect(() => {
    setLeftBatchIdx(0);
    setRightBatchIdx(0);
  }, [topicKey, metaTopicId, workspace.meta.query]);

  useEffect(() => {
    if (!didMountFiveDimRef.current) {
      didMountFiveDimRef.current = true;
      return;
    }
    setRecalcTick((t) => t + 1);
  }, [
    fiveDim.level,
    fiveDim.goal,
    fiveDim.weeklyHours,
    fiveDim.sessionSlice,
    fiveDim.budget
  ]);

  useEffect(() => {
    return () => {
      if (stampTimerRef.current) window.clearTimeout(stampTimerRef.current);
    };
  }, []);

  const cd = workspace.understand.feedbackPanel.costAndDuration;
  const nodes = workspace.enter.knowledgeNodes || [];
  const citationsMap = workspace.citations || {};
  const totalCitationCount = Object.keys(citationsMap).length;

  const schedule = useMemo(
    () => applyLocalCustomization(cd, nodes, fiveDim),
    [cd, nodes, fiveDim]
  );

  // 左页 № 03：优先抽取练习时长、作息坚持、入门周期相关的知乎过来人真帖并支持换批轮换
  const leftBatchSize = isPortrait ? 2 : isShortDesktop ? 2 : 4;
  const leftFeedbackBatch = useMemo(() => {
    if (totalCitationCount === 0) {
      return { items: [] as CitationItem[], safeBatchIdx: 0, totalBatches: 1, totalPool: 0 };
    }
    const routineRegex = /周|月|天|小时|分钟|每天|下班|周末|碎片|坚持|周期|多久|作息|打卡|习惯|入门|练习/;
    const keywordIds = Object.values(citationsMap)
      .filter((c) => routineRegex.test(`${c.title || ""} ${c.excerpt || ""}`))
      .sort((a, b) => (b.upvotes || 0) - (a.upvotes || 0))
      .map((c) => c.id);

    const preferredIds: Array<string | undefined | null> = [
      ...(cd.citationIds || []),
      ...keywordIds
    ];
    return pickCitationBatch(citationsMap, preferredIds, leftBatchIdx, leftBatchSize);
  }, [citationsMap, totalCitationCount, cd.citationIds, leftBatchIdx, leftBatchSize]);

  // 右页四步路线：桌面/矮屏“一步双证”（每步2篇去重真帖，共8篇），竖版清爽收束（点步骤进子页看原帖）
  const perStepCount = isPortrait ? 0 : 2;
  const rightStepBatch = useMemo(() => {
    const emptyMap: Record<string, CitationItem[]> = {};
    if (perStepCount === 0 || totalCitationCount === 0 || schedule.matchedNodes.length === 0) {
      return { map: emptyMap, safeBatchIdx: 0, totalBatches: 1 };
    }

    const totalNeeded = schedule.matchedNodes.length * perStepCount;
    const leftShownIds = leftFeedbackBatch.items.map((c) => c.id);
    const canExcludeLeft = totalCitationCount >= leftShownIds.length + totalNeeded;
    const baseExcludes = canExcludeLeft ? [...leftShownIds] : [];

    // 首组严格优先匹配每个步骤自身的 citationIds，保证第 1 组精确贴合每步动作且全局去重
    const seedIds: string[] = [];
    const seedItems: CitationItem[] = [];
    for (const n of schedule.matchedNodes) {
      const picked = pickDistinctCitations(
        citationsMap,
        n.citationIds || [],
        perStepCount,
        [...baseExcludes, ...seedIds]
      );
      for (const item of picked) {
        seedIds.push(item.id);
        seedItems.push(item);
      }
    }

    const allNodePrefIds = schedule.matchedNodes.flatMap((n) => n.citationIds || []);
    const restItems = pickDistinctCitations(
      citationsMap,
      allNodePrefIds,
      Math.max(0, totalCitationCount - seedIds.length),
      [...baseExcludes, ...seedIds]
    );
    const orderedPool = [...seedItems, ...restItems];
    if (orderedPool.length === 0) {
      return { map: emptyMap, safeBatchIdx: 0, totalBatches: 1 };
    }

    const totalBatches = Math.max(1, Math.ceil(orderedPool.length / totalNeeded));
    const safeBatchIdx = ((rightBatchIdx % totalBatches) + totalBatches) % totalBatches;
    const start = safeBatchIdx * totalNeeded;
    const batchSlice = orderedPool.slice(start, start + totalNeeded);

    if (batchSlice.length < totalNeeded && orderedPool.length >= totalNeeded) {
      const existing = new Set(batchSlice.map((x) => x.id));
      for (const cand of orderedPool) {
        if (batchSlice.length >= totalNeeded) break;
        if (!existing.has(cand.id)) {
          batchSlice.push(cand);
          existing.add(cand.id);
        }
      }
    }

    const stepMap: Record<string, CitationItem[]> = {};
    schedule.matchedNodes.forEach((n, idx) => {
      stepMap[n.id] = batchSlice.slice(idx * perStepCount, (idx + 1) * perStepCount);
    });

    return { map: stepMap, safeBatchIdx, totalBatches };
  }, [
    totalCitationCount,
    schedule.matchedNodes,
    perStepCount,
    leftFeedbackBatch.items,
    citationsMap,
    rightBatchIdx
  ]);

  const stampedCount = nodes.filter((n) => checkedNodeIds.has(n.id)).length;
  const progressPct = nodes.length ? Math.round((stampedCount / nodes.length) * 100) : 0;

  const slotTitleMap: Record<SessionDurationKey, string> = {
    "10min": "今天抽 10 分钟先干",
    "30min": "下班抽 30 分钟练",
    "60min_plus": "周末留 1 小时集中练"
  };

  const minW = schedule.estimatedWeeksMin || 1;
  const maxW = schedule.estimatedWeeksMax || minW;
  const w1 = Math.max(1, Math.round(minW * 0.3));
  const w2 = Math.max(w1 + 1, Math.round((minW + maxW) * 0.35));

  const hasLeftFeedback = leftFeedbackBatch.items.length > 0;
  const quizRowPadStyle: React.CSSProperties = {
    padding: isPortrait ? "8px 0" : isShortDesktop ? "1px 0" : "2px 0"
  };

  const leftPlate = (
    <>
      <div
        className="mod-card"
        style={
          hasLeftFeedback
            ? {
                flexShrink: 0,
                gap: isPortrait ? undefined : isShortDesktop ? "3px" : "5px"
              }
            : {
                flex: 1,
                justifyContent: "space-between",
                gap: isPortrait ? undefined : "6px"
              }
        }
        data-cc-zone="ed04-quiz"
      >
        <div className="mod-head">
          <div className="mod-head-left">
            <SectionOrderStamp num="01" tone="red" size="inner" />
            <h2 className="mod-title">勾一下你的情况（点选立马重排计划）</h2>
          </div>
          <span className="mod-sub-note">同步更新 05 提问草稿</span>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: hasLeftFeedback ? "flex-start" : "space-between",
            gap: isPortrait ? "2px" : isShortDesktop ? "2px" : "4px",
            flex: hasLeftFeedback ? undefined : 1,
            minHeight: 0
          }}
        >
          <div className="quiz-row" style={quizRowPadStyle}>
            <span className="quiz-label">1 · 现在水平</span>
            <div className="quiz-opts">
              {(
                [
                  { val: "beginner", label: "纯小白零基础" },
                  { val: "some_base", label: "以前摸过一点" },
                  { val: "advanced", label: "卡在瓶颈想进阶" }
                ] as Array<{ val: LearnerLevelKey; label: string }>
              ).map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={`opt-pill-btn${fiveDim.level === opt.val ? " is-selected" : ""}`}
                  data-dial-k="level"
                  data-dial-v={opt.val}
                  onClick={() => onUpdateFiveDim({ level: opt.val })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="quiz-row" style={quizRowPadStyle}>
            <span className="quiz-label">2 · 想达成啥</span>
            <div className="quiz-opts">
              {(["hobby", "side_hustle", "career"] as TargetGoalTag[]).map((goalVal) => (
                <button
                  key={goalVal}
                  type="button"
                  className={`opt-pill-btn${fiveDim.goal === goalVal ? " is-selected" : ""}`}
                  data-dial-k="goal"
                  data-dial-v={goalVal}
                  onClick={() => onUpdateFiveDim({ goal: goalVal })}
                >
                  {copy.ed04.goalLabels[goalVal]}
                </button>
              ))}
            </div>
          </div>

          <div className="quiz-row" style={quizRowPadStyle}>
            <span className="quiz-label">3 · 每周空余</span>
            <div className="quiz-opts">
              {([3, 6, 12, 20] as const).map((wh) => (
                <button
                  key={wh}
                  type="button"
                  className={`opt-pill-btn${fiveDim.weeklyHours === wh ? " is-selected" : ""}`}
                  data-dial-k="weeklyHours"
                  data-dial-v={String(wh)}
                  onClick={() => onUpdateFiveDim({ weeklyHours: wh })}
                >
                  每周 {wh} 小时
                </button>
              ))}
            </div>
          </div>

          <div className="quiz-row" style={quizRowPadStyle}>
            <span className="quiz-label">4 · 每次能腾出</span>
            <div className="quiz-opts">
              {(
                [
                  { val: "10min", label: "10 分钟碎片" },
                  { val: "30min", label: "30 分钟下班练" },
                  { val: "60min_plus", label: "1 小时整块时间" }
                ] as Array<{ val: SessionDurationKey; label: string }>
              ).map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={`opt-pill-btn${fiveDim.sessionSlice === opt.val ? " is-selected" : ""}`}
                  data-dial-k="sessionSlice"
                  data-dial-v={opt.val}
                  onClick={() => onUpdateFiveDim({ sessionSlice: opt.val })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="quiz-row" style={quizRowPadStyle}>
            <span className="quiz-label">5 · 打算花多少</span>
            <div className="quiz-opts">
              {(["zero", "paid"] as BudgetTag[]).map((bVal) => (
                <button
                  key={bVal}
                  type="button"
                  className={`opt-pill-btn${fiveDim.budget === bVal ? " is-selected" : ""}`}
                  data-dial-k="budget"
                  data-dial-v={bVal}
                  onClick={() => onUpdateFiveDim({ budget: bVal })}
                >
                  {copy.ed04.budgetLabels[bVal]}
                </button>
              ))}
            </div>
          </div>

          <div
            style={{
              paddingTop: isPortrait ? "8px" : isShortDesktop ? "3px" : "4px",
              borderTop: "1px solid var(--rule-soft)",
              fontSize: isPortrait ? "12.5px" : isShortDesktop ? "11px" : "11.4px",
              lineHeight: isPortrait ? 1.54 : 1.32,
              color: "var(--ink-muted)"
            }}
          >
            <strong style={{ color: "var(--ink)" }}>实时联动：</strong>
            点选任意条件，右侧四步动作、下方预计周数与 05 版提问草稿同步重算。
          </div>
        </div>
      </div>

      <div
        className="mod-card is-hero"
        style={{
          flexShrink: 0,
          gap: isPortrait ? undefined : isShortDesktop ? "3px" : "5px"
        }}
        data-cc-zone="ed04-cycle"
      >
        <div className="mod-head">
          <div className="mod-head-left" style={{ minWidth: 0 }}>
            <SectionOrderStamp num="02" tone="ink" size="inner" />
            <h3 className="mod-title">{copy.ed04.cycleTitle}</h3>
          </div>
          <div className="ed04-head-actions">
            {onCopyScheduleMd && (
              <button
                type="button"
                className="action-btn is-ghost ed04-mini-btn"
                id="btnCopyScheduleMd"
                title="一键复制含五维画像与知乎出处的 Markdown 课表"
                onClick={onCopyScheduleMd}
              >
                复制课表
              </button>
            )}
            {onExportClippingCard && (
              <button
                type="button"
                className="action-btn is-ghost ed04-mini-btn"
                id="btnExportClippingPng"
                disabled={isExportingClipping}
                title="生成复古亚麻竖版学习剪报卡 PNG 下载"
                onClick={onExportClippingCard}
              >
                {isExportingClipping ? "制卡中…" : "存剪报卡"}
              </button>
            )}
            {onOpenAiAsk && (
              <button
                type="button"
                className="action-btn is-ghost ed04-mini-btn is-ai-accent"
                id="btnEd04AiAsk"
                title="带入当前五维条件向总编室知乎直答 AI 追问"
                onClick={onOpenAiAsk}
              >
                问总编
              </button>
            )}
            <button
              type="button"
              className="action-btn is-ghost ed04-mini-btn"
              id="btnResetStamps"
              onClick={onResetTopicCheckins}
            >
              清空打卡
            </button>
          </div>
        </div>

        {schedule.isDurationAvailable ? (
          <>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                gap: "8px",
                flexWrap: "wrap"
              }}
            >
              <div style={{ display: "flex", alignItems: "baseline", gap: "8px" }}>
                <span style={{ fontSize: "12px", fontWeight: 700, color: "var(--ink-muted)" }}>
                  预计总周期
                </span>
                <span
                  key={recalcTick}
                  className={`num-tab${recalcTick > 0 ? " metric-recalc-pop" : ""}`}
                  style={{
                    fontSize: isShortDesktop ? "20px" : "23px",
                    fontWeight: 900,
                    color: "var(--seal-red)",
                    lineHeight: 1.05
                  }}
                >
                  {minW} – {maxW} 周
                </span>
              </div>
              <span
                key={`hrs-${recalcTick}`}
                className={`num-tab${recalcTick > 0 ? " metric-recalc-pop" : ""}`}
                style={{ fontSize: "11.5px", color: "var(--ink-muted)" }}
              >
                约 {schedule.adjustedHoursMin}–{schedule.adjustedHoursMax}h ÷ 每周{" "}
                {fiveDim.weeklyHours}h{" "}
                <CitationBadges ids={cd.citationIds} onOpenCitation={onOpenCitation} />
              </span>
            </div>

            {/* 无框三格阶段刻度（仅靠 1px 细竖线分隔） */}
            <div
              className="bare-kpi-strip"
              style={{ padding: isPortrait ? "8px 0" : isShortDesktop ? "2px 0" : "3px 0" }}
            >
              <div className="bare-kpi-cell">
                <span className="bare-kpi-label" style={{ color: "var(--steel-blue)" }}>
                  阶段一 · 第1–{w1}周
                </span>
                <strong style={{ fontSize: "12px", color: "var(--ink)" }}>
                  {copy.ed04.phaseLabels[0]}
                </strong>
              </div>
              <div className="bare-kpi-cell">
                <span className="bare-kpi-label" style={{ color: "var(--amber-gold)" }}>
                  阶段二 · 第{w1 + 1}–{Math.max(w1 + 1, w2)}周
                </span>
                <strong style={{ fontSize: "12px", color: "var(--ink)" }}>
                  {copy.ed04.phaseLabels[1]}
                </strong>
              </div>
              <div className="bare-kpi-cell">
                <span className="bare-kpi-label" style={{ color: "var(--sage-green)" }}>
                  阶段三 · 第{Math.min(maxW, w2 + 1)}–{maxW}周
                </span>
                <strong style={{ fontSize: "12px", color: "var(--ink)" }}>
                  {copy.ed04.phaseLabels[2]}
                </strong>
              </div>
            </div>
          </>
        ) : (
          <div style={{ fontSize: "11.6px", lineHeight: 1.36, color: "var(--seal-red)", fontWeight: 700 }}>
            样本暂缺 · 当前话题缺少统一总时长数字（不硬编周数），右边已按每周 {fiveDim.weeklyHours}{" "}
            小时替你排好四步动作。
          </div>
        )}

        <div style={{ paddingTop: "2px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "3px",
              fontSize: "11.5px",
              fontWeight: 700,
              color: "var(--ink-body)"
            }}
          >
            <span className="num-tab">
              打卡进度：已完成 {stampedCount} / {nodes.length} 步 ({progressPct}%)
            </span>
            <button
              type="button"
              className="action-btn is-ghost"
              style={{ fontSize: "11.5px" }}
              onClick={() => onDrillEdition("05")}
            >
              去 {copy.editionFullNames["05"]} ▸
            </button>
          </div>
          <HatchedProgressBar percent={progressPct} tone="green" />
        </div>
      </div>

      {hasLeftFeedback && (
        <div
          className="mod-card"
          style={
            !isShortDesktop && !isPortrait
              ? {
                  flex: 1,
                  minHeight: 0,
                  justifyContent: "space-between",
                  gap: "6px"
                }
              : {
                  flexShrink: 0,
                  gap: isPortrait ? undefined : "4px"
                }
          }
          data-cc-zone="ed04-feedback"
        >
          <div className="mod-head">
            <div className="mod-head-left">
              <SectionOrderStamp num="03" tone="green" size="inner" />
              <h3 className="mod-title">知乎过来人真实作息与坚持反馈</h3>
            </div>
            <BatchSwitchBtn
              batchIdx={leftFeedbackBatch.safeBatchIdx}
              totalBatches={leftFeedbackBatch.totalBatches}
              shortLabel
              onSwitch={() => setLeftBatchIdx((v) => v + 1)}
            />
          </div>

          {!isShortDesktop && !isPortrait ? (
            <>
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gridTemplateRows: "repeat(2, minmax(0, 1fr))",
                  overflow: "hidden"
                }}
              >
                {leftFeedbackBatch.items.slice(0, 4).map((cite, idx) => {
                  const isRightCol = idx % 2 === 1;
                  const isTopRow = idx < 2;
                  return (
                    <div
                      key={cite.id}
                      style={{
                        padding: `${isTopRow ? "2px" : "6px"} ${isRightCol ? "0" : "10px"} ${isTopRow ? "6px" : "2px"} ${isRightCol ? "10px" : "0"}`,
                        borderLeft: isRightCol ? "1px solid var(--rule-soft)" : "none",
                        borderBottom: isTopRow ? "1px dashed var(--rule-mid)" : "none",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "center",
                        minHeight: 0,
                        overflow: "hidden"
                      }}
                    >
                      <InlineZhihuPostCard
                        citation={cite}
                        tone={idx % 2 === 0 ? "sage" : "default"}
                        linkLabel="原帖"
                        compact
                        hideTitle
                        maxLines={2}
                        staggerIdx={idx}
                        batchSeq={leftBatchIdx}
                      />
                    </div>
                  );
                })}
              </div>
              <div
                style={{
                  paddingTop: "4px",
                  borderTop: "1px solid var(--rule-soft)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "11px",
                  color: "var(--ink-muted)",
                  flexShrink: 0
                }}
              >
                <span>对照过来人真实下班/碎片排期，预期更稳不焦虑</span>
                <span className="num-tab">样本池共 {leftFeedbackBatch.totalPool} 篇可轮换</span>
              </div>
            </>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isPortrait ? "1fr" : "repeat(2, minmax(0, 1fr))",
                gap: isPortrait ? "13px" : "10px",
                overflow: isPortrait ? "visible" : "hidden"
              }}
            >
              {leftFeedbackBatch.items.map((cite, idx) => (
                <InlineZhihuPostCard
                  key={cite.id}
                  citation={cite}
                  tone={idx % 2 === 0 ? "sage" : "default"}
                  linkLabel="原帖"
                  compact={!isPortrait}
                  hideTitle
                  maxLines={isPortrait ? 2 : 1}
                  staggerIdx={idx}
                  batchSeq={leftBatchIdx}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );

  const rightPlate = (
    <div
      className="mod-card"
      style={{
        flex: 1,
        justifyContent: "space-between",
        gap: isPortrait ? undefined : isShortDesktop ? "4px" : "6px"
      }}
      data-cc-zone="ed04-steps"
    >
      <div className="mod-head">
        <div className="mod-head-left">
          <SectionOrderStamp num={hasLeftFeedback ? "04" : "03"} tone="ink" size="inner" />
          <h3 className="mod-title">{copy.ed04.stepsTitle}</h3>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
          <span className="tag-pill is-green num-tab">
            {isPortrait ? "点步骤看原帖" : "一步双证"}
          </span>
          <BatchSwitchBtn
            batchIdx={rightStepBatch.safeBatchIdx}
            totalBatches={rightStepBatch.totalBatches}
            shortLabel
            onSwitch={() => setRightBatchIdx((v) => v + 1)}
          />
        </div>
      </div>

      <div
        className="stepper-list"
        style={
          isShortDesktop || isPortrait
            ? { gap: isShortDesktop ? "3px" : "4px" }
            : undefined
        }
      >
        {schedule.matchedNodes.map((n, idx) => {
          const isCore = n.priority === "core_80";
          const stamped = checkedNodeIds.has(n.id);
          const stepCites = rightStepBatch.map[n.id] || [];
          const isJustStamped = Boolean(justStamped && justStamped.id === n.id && stamped);
          const stampAnimCls = isJustStamped ? ` is-just-stamped-${justStamped!.seq % 2}` : "";

          return (
            <div
              key={n.id}
              className={`stepper-item${stamped ? " is-done" : ""}${
                isJustStamped ? " is-just-stamped-row" : ""
              }`}
              style={
                isShortDesktop
                  ? {
                      padding: "3px 0",
                      gap: "2px"
                    }
                  : isPortrait
                    ? {
                        padding: "12px 0",
                        gap: "7px"
                      }
                    : undefined
              }
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  gap: "8px"
                }}
              >
                <div
                  className="click-row stepper-drill-head"
                  role="button"
                  tabIndex={0}
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: "7px",
                    minWidth: 0,
                    flex: 1
                  }}
                  onClick={() => onOpenCourseNode(n.id)}
                  onKeyDown={activateOnKey(() => onOpenCourseNode(n.id))}
                >
                  <span className={`editorial-step-num${stamped ? " is-done" : ""}`}>
                    {idx + 1}.
                  </span>
                  <strong
                    style={{
                      fontSize: isPortrait ? "14.5px" : isShortDesktop ? "12.5px" : "13px",
                      color: "var(--ink)",
                      whiteSpace: isPortrait ? "normal" : "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis"
                    }}
                  >
                    {conciseClause(n.title, isPortrait ? 30 : 24)}
                  </strong>
                  <span className={`tag-pill ${isCore ? "is-red" : ""}`}>
                    · {isCore ? "必练" : "选练"}
                  </span>
                  <span className="drill-cue-tag">详练 ▸</span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                  <button
                    type="button"
                    className={`action-btn cinnabar-stamp-btn${stamped ? " is-primary is-stamped" : ""}${stampAnimCls}`}
                    style={{
                      padding: isPortrait ? "4px 10px" : "2px 8px",
                      fontSize: isPortrait ? "12.2px" : "11.5px"
                    }}
                    data-toggle-stamp={n.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!stamped) {
                        if (stampTimerRef.current) window.clearTimeout(stampTimerRef.current);
                        setJustStamped((prev) => ({
                          id: n.id,
                          seq: (prev?.seq || 0) + 1
                        }));
                        stampTimerRef.current = window.setTimeout(() => {
                          setJustStamped(null);
                        }, 560);
                      } else {
                        setJustStamped(null);
                      }
                      onToggleNodeCheckin(n.id);
                    }}
                  >
                    <CinnabarSealIcon size={isPortrait ? 12 : 11} />
                    <span>{stamped ? "已盖章打卡" : "盖章打卡"}</span>
                  </button>
                </div>
              </div>

              <div
                className="stepper-action-box click-row"
                role="button"
                tabIndex={0}
                style={{
                  paddingLeft: isPortrait ? "24px" : "28px",
                  fontSize: isPortrait ? "13.5px" : undefined,
                  lineHeight: isPortrait ? 1.62 : undefined,
                  display: "-webkit-box",
                  WebkitLineClamp: isPortrait ? 2 : isShortDesktop ? 1 : 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden"
                }}
                onClick={() => onOpenCourseNode(n.id)}
                onKeyDown={activateOnKey(() => onOpenCourseNode(n.id))}
              >
                <BoltActionIcon />{" "}
                <strong style={{ color: "var(--seal-red)" }}>
                  {slotTitleMap[fiveDim.sessionSlice]}：
                </strong>
                {stripExampleTag(n.activeMicroAction)}
              </div>

              {stepCites.length > 0 && (
                <div
                  style={{
                    paddingLeft: isPortrait ? "24px" : "28px",
                    paddingTop: "1px",
                    display: "grid",
                    gridTemplateColumns: isPortrait ? "1fr" : "repeat(2, minmax(0, 1fr))",
                    gap: isPortrait ? "6px" : "10px",
                    minWidth: 0
                  }}
                >
                  {stepCites.map((cite, cIdx) => (
                    <InlineZhihuPostCard
                      key={cite.id}
                      citation={cite}
                      tone={stamped ? "sage" : cIdx === 0 ? "default" : "sage"}
                      linkLabel="原帖"
                      compact={!isPortrait}
                      hideTitle={!isPortrait}
                      maxLines={isPortrait ? 2 : 1}
                      staggerIdx={idx + cIdx}
                      batchSeq={rightBatchIdx}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <DualPlateSpread
      workspace={workspace}
      route={route}
      orient={orient}
      topicKey={topicKey}
      coldQuery={coldQuery}
      isSearching={isSearching}
      workspaceReady={workspaceReady}
      recentTopics={recentTopics}
      hotTopics={hotTopics}
      onCancelSearch={onCancelSearch}
      hasHistory={hasHistory}
      brandLogo={brandLogo}
      onOpenLogoPicker={onOpenLogoPicker}
      halfLeftLabel="① 上半页 · 选你的情况与周期"
      halfRightLabel="② 下半页 · 四步路线与实操原帖"
      leftPlate={leftPlate}
      rightPlate={rightPlate}
      onJumpHome={onJumpHome}
      onClearSubPage={onJumpHome}
      onGoBack={onGoBack}
      onSetPortraitHalf={onSetPortraitHalf}
      onSetSubTab05={onSetSubTab05}
      onSubmitSearchQuery={onSubmitSearchQuery}
      onSelectPresetTopic={onSelectPresetTopic}
      onOpenNewsstand={onOpenNewsstand}
    />
  );
};
