import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  AuthMeResponse,
  BrandLogoKey,
  BroadsheetRouteState,
  CitationItem,
  EditionCode,
  HotTopicItem,
  OrientMode,
  PresetTopicKey,
  RecentTopicRecord,
  TopicWorkspace
} from "../数据类型/专刊契约";
import { BrandLogoSvg, DEFAULT_BRAND_LOGO } from "../样式与资源/品牌徽标库";
import {
  BoltActionIcon,
  CalendarWeekIcon,
  ClockTimeIcon,
  CopyDocIcon,
  ExtLinkIcon,
  HollowCinnabarSealSvg,
  ScissorsFloatingIcon,
  SearchLensIcon,
  WalletCostIcon
} from "../样式与资源/内联矢量印章与图标";
import type { FiveDimCustomizationState } from "../状态管理/本地定制与计量引擎";
import {
  applyLocalCustomization,
  calcChartPercents,
  conciseClause,
  extractMoneyHeadline,
  stripExampleTag
} from "../状态管理/本地定制与计量引擎";
import {
  buildSafeZhihuSearchUrlClient,
  getAiRefinementBadge,
  getTopicArt
} from "../状态管理/专刊数据适配器";
import { getCategoryUiCopy, resolveTopicCategory } from "../状态管理/课题分类文案字典";
import {
  activateOnKey,
  BatchSwitchBtn,
  CaseSearchHeaderBlock,
  CopperplateEngravingFigure,
  DualPlateSpread,
  HatchedProgressBar,
  InlineZhihuPostCard,
  pickCitationBatch,
  pickDistinctCitations,
  SectionOrderStamp
} from "./双页对开印版骨架";

export interface Edition00FrontPageProps {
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
  fiveDim: FiveDimCustomizationState;
  icebreakerText: string;
  checkedNodeIds: Set<string>;
  authState: AuthMeResponse | null;
  brandLogo?: BrandLogoKey;
  onOpenLogoPicker?: () => void;
  onLoginDemoJudge: () => void;
  onSubmitSearchQuery: (q: string) => void;
  onSelectPresetTopic: (key: PresetTopicKey, customQuery?: string) => void;
  onJumpRelatedTopic: (nodeId: string, label: string) => void;
  onDrillEdition: (ed: EditionCode, subTab05?: "A" | "B") => void;
  onDrillBucket: (kind: "use" | "pain", bucketId: string) => void;
  onOpenCourseNode: (nodeId: string) => void;
  onOpenDossier: (pinnedId?: string) => void;
  onOpenNewsstand: () => void;
  onCopyIcebreaker: () => void;
  onSetPortraitHalf: (half: "left" | "right") => void;
  onSetSubTab05: (tab: "A" | "B") => void;
  onGoBack: () => void;
}

export const Edition00FrontPage: React.FC<Edition00FrontPageProps> = ({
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
  fiveDim,
  icebreakerText,
  checkedNodeIds,
  authState,
  brandLogo = DEFAULT_BRAND_LOGO,
  onOpenLogoPicker,
  onLoginDemoJudge,
  onSubmitSearchQuery,
  onSelectPresetTopic,
  onDrillEdition,
  onDrillBucket,
  onOpenCourseNode,
  onOpenDossier,
  onOpenNewsstand,
  onCopyIcebreaker,
  onSetPortraitHalf,
  onSetSubTab05,
  onGoBack
}) => {
  const [searchInput, setSearchInput] = useState<string>(topicKey === "cold" ? coldQuery : "");
  const [batch05Idx, setBatch05Idx] = useState<number>(0);
  const [recalcTick, setRecalcTick] = useState<number>(0);
  const didMountFiveDimRef = useRef<boolean>(false);
  const [viewportH, setViewportH] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerHeight : 900
  );

  useEffect(() => {
    setSearchInput(topicKey === "cold" ? coldQuery : "");
  }, [topicKey, coldQuery]);

  useEffect(() => {
    setBatch05Idx(0);
  }, [workspace.meta.topicId, workspace.meta.query]);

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
    if (typeof window === "undefined") return;
    const syncViewport = () => setViewportH(window.innerHeight);
    syncViewport();
    window.addEventListener("resize", syncViewport);
    return () => window.removeEventListener("resize", syncViewport);
  }, []);

  const isShortDesktop = orient !== "portrait" && viewportH <= 855;
  const isTallDesktop = orient !== "portrait" && viewportH >= 1000;
  const target05Count = orient === "portrait" ? 2 : isShortDesktop ? 4 : 5;

  const category = resolveTopicCategory(workspace);
  const copy = getCategoryUiCopy(category, workspace.meta.query);

  const und = workspace.understand;
  const ent = workspace.enter;
  const fb = und.feedbackPanel;
  const cd = fb.costAndDuration;
  const mainArt = getTopicArt(topicKey, workspace.meta.query);

  const schedule = useMemo(
    () => applyLocalCustomization(cd, ent.knowledgeNodes || [], fiveDim),
    [cd, ent.knowledgeNodes, fiveDim]
  );

  const useBuckets = useMemo(
    () => calcChartPercents(und.useCasesChart, workspace.citations),
    [und.useCasesChart, workspace.citations]
  );

  const painBuckets = useMemo(
    () => calcChartPercents(fb.painPointsChart, workspace.citations),
    [fb.painPointsChart, workspace.citations]
  );

  const milestones = (und.timeline?.milestones || []).slice(-3);
  const tlCols = Math.max(1, milestones.length);
  const nodes = ent.knowledgeNodes || [];
  const disList = fb.perspectives?.dissuade || [];
  const sucList = fb.perspectives?.succeeded || [];

  // 去重选取全头版真实原帖，并支持 05 区按批次无刷新轮换全部 40–46 篇知乎真帖
  const {
    leadPosts,
    column05Posts,
    safeBatch05Idx,
    total05Batches,
    statHighlightPost,
    stepCiteList
  } = useMemo(() => {
    const stagePreferred = [
      ...(und.stageAssessment.citationIds || []),
      ...milestones.flatMap((m) => m.citationIds || [])
    ];
    const pickedLead = pickDistinctCitations(workspace.citations, stagePreferred, 2, []);
    const leadIdSet = new Set(pickedLead.map((c) => c.id));

    // 建立防坑冷水与实操经验的定制摘要及色调索引
    const quoteMetaMap: Record<
      string,
      { customQuote?: string; tone: "warm" | "sage" | "default"; tagText: string }
    > = {};
    const disIds: string[] = [];
    const sucIds: string[] = [];

    for (const d of disList) {
      if (!d.citationId || !workspace.citations[d.citationId]) continue;
      if (!quoteMetaMap[d.citationId]) {
        quoteMetaMap[d.citationId] = {
          customQuote: d.point || workspace.citations[d.citationId].excerpt,
          tone: "warm",
          tagText: "防坑"
        };
      }
      disIds.push(d.citationId);
    }

    for (const s of sucList) {
      if (!s.citationId || !workspace.citations[s.citationId]) continue;
      if (!quoteMetaMap[s.citationId]) {
        quoteMetaMap[s.citationId] = {
          customQuote: s.point || workspace.citations[s.citationId].excerpt,
          tone: "sage",
          tagText: "经验"
        };
      }
      sucIds.push(s.citationId);
    }

    // 交替编排防坑与经验优先队列，确保第 1 批与 01 区不重复且视角均衡，后续批次覆盖全量真帖
    const interleavedPersp: string[] = [];
    const maxLen = Math.max(disIds.length, sucIds.length);
    for (let i = 0; i < maxLen; i += 1) {
      if (disIds[i] && !leadIdSet.has(disIds[i])) interleavedPersp.push(disIds[i]);
      if (sucIds[i] && !leadIdSet.has(sucIds[i])) interleavedPersp.push(sucIds[i]);
    }

    const leadIds = pickedLead.map((c) => c.id);
    const totalCitPool = Object.keys(workspace.citations || {}).length;
    const batchExcludeIds = leadIds.slice(0, Math.max(0, totalCitPool - target05Count));

    const middlePool = [
      ...painBuckets.flatMap((b) => b.citationIds),
      ...useBuckets.flatMap((b) => b.citationIds),
      ...nodes.flatMap((n) => n.citationIds || []),
      ...Object.keys(workspace.citations || {})
    ].filter((id) => !leadIdSet.has(id));

    const preferred05Queue = [...interleavedPersp, ...middlePool];
    const batchRes = pickCitationBatch(
      workspace.citations,
      preferred05Queue,
      batch05Idx,
      target05Count,
      batchExcludeIds
    );

    // 02 区代表统计原帖：严格排除 01 区 leadPosts 与当前批次 column05Posts 已占用的全部 ID，确保全头版 0 撞帖
    const statPref = [
      ...(useBuckets[0]?.citationIds || []),
      ...(painBuckets[0]?.citationIds || [])
    ];
    const statExcludeIds = Array.from(
      new Set([...leadIds, ...batchRes.items.map((c) => c.id)])
    );
    const pickedStat =
      pickDistinctCitations(workspace.citations, statPref, 1, statExcludeIds)[0] || null;

    const quoteEntries: Array<{
      cite: CitationItem;
      customQuote?: string;
      tone: "warm" | "sage" | "default";
      tagText: string;
    }> = batchRes.items.map((cite, idx) => {
      const meta = quoteMetaMap[cite.id];
      if (meta) {
        return {
          cite,
          customQuote: meta.customQuote,
          tone: meta.tone,
          tagText: meta.tagText
        };
      }
      return {
        cite,
        tone: idx % 2 === 0 ? "warm" : "sage",
        tagText: idx % 2 === 0 ? "实录" : "实操"
      };
    });

    // 04 区 4 个步骤各自去重匹配不同知乎答主原帖
    const stepUsed: string[] = [];
    const stepCiteList = nodes.slice(0, 4).map((n) => {
      const sc = pickDistinctCitations(workspace.citations, n.citationIds || [], 1, stepUsed)[0] || null;
      if (sc) stepUsed.push(sc.id);
      return sc;
    });

    return {
      leadPosts: pickedLead,
      column05Posts: quoteEntries,
      safeBatch05Idx: batchRes.safeBatchIdx,
      total05Batches: batchRes.totalBatches,
      statHighlightPost: pickedStat,
      stepCiteList
    };
  }, [
    batch05Idx,
    disList,
    milestones,
    nodes,
    painBuckets,
    sucList,
    target05Count,
    und.stageAssessment.citationIds,
    useBuckets,
    workspace.citations
  ]);

  const safeCostSearchUrl = buildSafeZhihuSearchUrlClient(
    `${workspace.meta.query} 入门要花多少钱 学多久`
  );

  const miniTimelineNode = milestones.length > 0 && (
    <div
      className="mini-h-timeline"
      style={{
        gridTemplateColumns: `repeat(${tlCols}, minmax(0, 1fr))`,
        paddingTop: "4px",
        gap: "6px"
      }}
    >
      {milestones.map((m, idx) => {
        const isNow = idx === milestones.length - 1;
        return (
          <div key={idx} className={`mini-tl-step${isNow ? " is-now" : ""}`}>
            <span className="mini-tl-dot" />
            <div className="mini-tl-period">{stripExampleTag(m.period)}</div>
            <div className="mini-tl-desc">{stripExampleTag(m.title)}</div>
          </div>
        );
      })}
    </div>
  );

  // ==================== 手机竖版 00 头版（社论级降噪留白流：精选减量 + 舒适行高） ====================
  if (orient === "portrait") {
    const renderPortraitBarList = (arr: typeof useBuckets, kind: "use" | "pain") => {
      const isPain = kind === "pain";
      return arr.slice(0, 3).map((b, idx) => (
        <div
          key={b.id}
          className="bar-chart-item click-row"
          role="button"
          tabIndex={0}
          data-drill-bucket={kind}
          data-bucket-id={b.id}
          onClick={() => onDrillBucket(kind, b.id)}
          onKeyDown={activateOnKey(() => onDrillBucket(kind, b.id))}
        >
          <div className="bar-chart-top">
            <span className="bar-chart-label">
              {idx + 1}. {conciseClause(b.label, 20)}
            </span>
            <span
              className="bar-chart-pct"
              style={{ color: isPain ? "var(--seal-red)" : "var(--steel-blue)" }}
            >
              {b.percent}% <span className="drill-cue-arrow" aria-hidden="true">▸</span>
            </span>
          </div>
          <HatchedProgressBar percent={b.percent} tone={isPain ? "pain" : "blue"} />
        </div>
      ));
    };

    const pKpiNode =
      cd && cd.isAvailable && schedule.isDurationAvailable ? (
        <div className="kpi-3col-grid">
          <div
            className="kpi-card click-row"
            role="button"
            tabIndex={0}
            onClick={() => onDrillEdition("02")}
            onKeyDown={activateOnKey(() => onDrillEdition("02"))}
          >
            <div className="kpi-label-row">
              <WalletCostIcon />
              <span>花多少</span>
            </div>
            <div className="kpi-big-num">{extractMoneyHeadline(cd.moneyRangeText)}</div>
            <div className="kpi-desc">入门预算</div>
          </div>
          <div
            className="kpi-card click-row"
            role="button"
            tabIndex={0}
            onClick={() => onDrillEdition("02")}
            onKeyDown={activateOnKey(() => onDrillEdition("02"))}
          >
            <div className="kpi-label-row">
              <ClockTimeIcon />
              <span>练多久</span>
            </div>
            <div className="kpi-big-num">
              {cd.durationHoursMin}–{cd.durationHoursMax}h
            </div>
            <div className="kpi-desc">上手累计</div>
          </div>
          <div
            className="kpi-card click-row"
            role="button"
            tabIndex={0}
            onClick={() => onDrillEdition("04")}
            onKeyDown={activateOnKey(() => onDrillEdition("04"))}
          >
            <div className="kpi-label-row">
              <CalendarWeekIcon />
              <span>约几周</span>
            </div>
            <div
              key={recalcTick}
              className={`kpi-big-num is-accent${recalcTick > 0 ? " metric-recalc-pop" : ""}`}
            >
              {schedule.estimatedWeeksMin}–{schedule.estimatedWeeksMax}周
            </div>
            <div className="kpi-desc">每周{fiveDim.weeklyHours}h · 点调 ▸</div>
          </div>
        </div>
      ) : (
        <div className="honest-empty-box" style={{ padding: "12px 6px" }}>
          <HollowCinnabarSealSvg size={38} />
          <div style={{ fontSize: "13.2px", lineHeight: 1.56, color: "var(--ink-body)" }}>
            <strong style={{ color: "var(--seal-red)" }}>样本暂缺 · 不瞎编花费数字</strong>
            <div>
              <a href={safeCostSearchUrl} target="_blank" rel="noopener noreferrer">
                去知乎搜真实开销
                <ExtLinkIcon />
              </a>
            </div>
          </div>
        </div>
      );

    const pSteps = nodes.slice(0, 4);

    const pLeftPlate = (
      <>
        <CaseSearchHeaderBlock
          topicKey={topicKey}
          coldQuery={coldQuery}
          isSearching={isSearching}
          recentTopics={recentTopics}
          hotTopics={hotTopics}
          onCancelSearch={onCancelSearch}
          onSubmitQuery={onSubmitSearchQuery}
          onSelectPresetTopic={onSelectPresetTopic}
          onOpenNewsstand={onOpenNewsstand}
        />

        <article
          className="mod-card is-hero"
          style={{ justifyContent: "flex-start" }}
        >
          <div className="mod-head">
            <div className="mod-head-left">
              <SectionOrderStamp num="01" tone="red" />
              <h2 className="mod-title">{copy.ed00.s01Title}</h2>
            </div>
            <button
              type="button"
              className="action-btn is-ghost"
              onClick={() => onDrillEdition("01")}
            >
              <span>详看</span>
              <span className="drill-cue-arrow" aria-hidden="true">▸</span>
            </button>
          </div>

          <CopperplateEngravingFigure
            art={mainArt}
            hideCaption
            className="portrait-hero-engraving"
          />

          <div
            style={{
              fontFamily: "var(--font-serif)",
              fontSize: "17px",
              fontWeight: 900,
              lineHeight: 1.4,
              color: "var(--ink)"
            }}
          >
            {stripExampleTag(und.stageAssessment.stageLabel)}
          </div>
          <p
            style={{
              margin: 0,
              fontSize: "13.5px",
              lineHeight: 1.62,
              color: "var(--ink-body)",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden"
            }}
          >
            {stripExampleTag(und.stageAssessment.oneYearTrendSummary)}
          </p>
          {leadPosts.length > 0 && (
            <div style={{ paddingTop: "2px" }}>
              {leadPosts.slice(0, 1).map((c) => (
                <InlineZhihuPostCard
                  key={c.id}
                  citation={c}
                  tone="warm"
                  tagText="高赞定调"
                  linkLabel="原帖"
                  hideTitle
                  maxLines={2}
                />
              ))}
            </div>
          )}
        </article>

        <article className="mod-card" style={{ flexShrink: 0 }}>
          <div className="mod-head">
            <div className="mod-head-left">
              <SectionOrderStamp num="02" tone="ink" />
              <h3 className="mod-title">大家图啥 &amp; 新手常栽的坑</h3>
            </div>
            <button
              type="button"
              className="action-btn is-ghost"
              onClick={() => onDrillEdition("02")}
            >
              <span>02 比例</span>
              <span className="drill-cue-arrow" aria-hidden="true">▸</span>
            </button>
          </div>
          <div className="ed00-bars-2col" style={{ display: "grid", minWidth: 0 }}>
            <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "7px" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  fontSize: "12.5px"
                }}
              >
                <strong style={{ color: "var(--steel-blue)" }}>大家学它主要图啥</strong>
                <span style={{ fontSize: "11.5px", color: "var(--ink-muted)" }}>点条看原帖</span>
              </div>
              {renderPortraitBarList(useBuckets, "use")}
            </div>
            <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "7px" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  fontSize: "12.5px"
                }}
              >
                <strong style={{ color: "var(--seal-red)" }}>新手最常栽的坑</strong>
                <span style={{ fontSize: "11.5px", color: "var(--ink-muted)" }}>点条防踩坑</span>
              </div>
              {renderPortraitBarList(painBuckets, "pain")}
            </div>
          </div>
        </article>
      </>
    );

    const pRightPlate = (
      <>
        <article className="mod-card" style={{ flexShrink: 0 }}>
          <div className="mod-head">
            <div className="mod-head-left">
              <SectionOrderStamp num="03" tone="ink" />
              <h3 className="mod-title">花多少钱 · 练多久能上道</h3>
            </div>
            <button
              type="button"
              className="action-btn is-ghost"
              onClick={() => onDrillEdition("03")}
            >
              <span>{copy.ed00.s03Btn}</span>
            </button>
          </div>
          {pKpiNode}
        </article>

        <article className="mod-card" style={{ flexShrink: 0 }}>
          <div className="mod-head">
            <div className="mod-head-left">
              <SectionOrderStamp num="04" tone="red" />
              <h3 className="mod-title">{copy.ed00.s04Title}</h3>
            </div>
            <button
              type="button"
              className="action-btn is-ghost"
              onClick={() => onDrillEdition("04")}
            >
              <span>去定制</span>
              <span className="drill-cue-arrow" aria-hidden="true">▸</span>
            </button>
          </div>
          <div className="steps-2x2-grid">
            {pSteps.map((n, idx) => {
              const done = checkedNodeIds.has(n.id);
              return (
                <div
                  key={n.id}
                  className="step-flow-card click-row"
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenCourseNode(n.id)}
                  onKeyDown={activateOnKey(() => onOpenCourseNode(n.id))}
                >
                  <div className="step-flow-top">
                    <div style={{ display: "flex", alignItems: "baseline", gap: "8px", minWidth: 0 }}>
                      <span className={`step-badge-pill${done ? " is-done" : ""}`}>{idx + 1}.</span>
                      <span className="step-flow-title">{stripExampleTag(n.title)}</span>
                    </div>
                    <span className="drill-cue-tag">{done ? "已打卡 ▸" : "详练 ▸"}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </article>

        <article
          className="mod-card"
          style={{ justifyContent: "space-between", minHeight: 0 }}
        >
          <div className="mod-head">
            <div className="mod-head-left" style={{ minWidth: 0 }}>
              <SectionOrderStamp num="05" tone="ink" />
              <h3 className="mod-title">知乎真话精选</h3>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
              <BatchSwitchBtn
                batchIdx={safeBatch05Idx}
                totalBatches={total05Batches}
                shortLabel
                onSwitch={() => setBatch05Idx((prev) => prev + 1)}
              />
              <button
                type="button"
                className="action-btn is-ghost"
                onClick={() => onOpenDossier("")}
              >
                <span>全 {workspace.meta.sampleSize} 篇</span>
                <span className="drill-cue-arrow" aria-hidden="true">▸</span>
              </button>
            </div>
          </div>
          {column05Posts.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "13px" }}>
              {column05Posts.slice(0, 2).map((q, idx) => (
                <InlineZhihuPostCard
                  key={q.cite.id}
                  citation={q.cite}
                  customQuote={q.customQuote}
                  tone={q.tone}
                  tagText={q.tagText}
                  linkLabel="原帖"
                  hideTitle
                  maxLines={2}
                  staggerIdx={idx}
                  batchSeq={batch05Idx}
                />
              ))}
            </div>
          ) : (
            <div
              style={{
                padding: "10px 0 10px 12px",
                borderLeft: "2px solid var(--rule-mid)",
                fontSize: "13.5px",
                lineHeight: 1.62,
                color: "var(--ink-muted)"
              }}
            >
              当前冷门课题暂无已收录原帖，拒绝编造假引文；可复制下方草稿去知乎发问。
            </div>
          )}

          <div className="fp-coupon-box" style={{ marginTop: "8px", padding: "14px 12px 10px", gap: "10px" }}>
            <ScissorsFloatingIcon />
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <strong
                style={{
                  fontFamily: "var(--font-serif)",
                  fontSize: "13.5px",
                  color: "var(--ink)",
                  marginLeft: "20px"
                }}
              >
                知乎破冰提问草稿
              </strong>
              <p className="fp-coupon-draft">“{icebreakerText}”</p>
            </div>
            <div style={{ display: "flex", gap: "8px", paddingTop: "2px" }}>
              <button
                type="button"
                className="action-btn is-primary"
                style={{ flex: 1, padding: "8px 10px" }}
                onClick={onCopyIcebreaker}
              >
                <CopyDocIcon />
                <span>一键复制提问草稿</span>
              </button>
              <button
                type="button"
                className="action-btn"
                style={{ padding: "8px 10px" }}
                onClick={() => onDrillEdition("05", "A")}
              >
                <span>05 {copy.editionShortTabs["05"]} ▸</span>
              </button>
            </div>
          </div>
        </article>
      </>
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
        halfLeftLabel={`① 上半页 · ${copy.ed00.s01Tag}与比例`}
        halfRightLabel="② 下半页 · 花费与原帖真话"
        leftPlate={pLeftPlate}
        rightPlate={pRightPlate}
        onJumpHome={() => onDrillEdition("00")}
        onClearSubPage={() => onDrillEdition("00")}
        onGoBack={onGoBack}
        onSetPortraitHalf={onSetPortraitHalf}
        onSetSubTab05={onSetSubTab05}
        onSubmitSearchQuery={onSubmitSearchQuery}
        onSelectPresetTopic={onSelectPresetTopic}
        onOpenNewsstand={onOpenNewsstand}
      />
    );
  }

  // ==================== 电脑横版 00 头版（古典雕版斜体序号 + 无框呼吸感 + 6–7 篇真实知乎原帖直排） ====================
  const aiBadge = getAiRefinementBadge(workspace.meta);
  const isAuthed = Boolean(authState?.authenticated && authState.user);

  const renderBroadsheetBars = (arr: typeof useBuckets, kind: "use" | "pain") => {
    const isPain = kind === "pain";
    return arr.slice(0, 3).map((b, idx) => (
      <div
        key={b.id}
        className="bar-chart-item click-row"
        role="button"
        tabIndex={0}
        data-drill-bucket={kind}
        data-bucket-id={b.id}
        onClick={() => onDrillBucket(kind, b.id)}
        onKeyDown={activateOnKey(() => onDrillBucket(kind, b.id))}
      >
        <div className="bar-chart-top">
          <span className="bar-chart-label" style={{ fontSize: "11.8px" }}>
            {isPain ? "坑" : "TOP"} {idx + 1} · {conciseClause(b.label, 14)}
          </span>
          <span
            className="bar-chart-pct"
            style={{
              fontSize: "12.5px",
              color: isPain ? "var(--seal-red)" : "var(--steel-blue)"
            }}
          >
            {b.percent}% <span className="drill-cue-arrow" aria-hidden="true">▸</span>
          </span>
        </div>
        <HatchedProgressBar percent={b.percent} tone={isPain ? "pain" : "blue"} />
      </div>
    ));
  };

  return (
    <>
      <header className="broadsheet-masthead">
        <div className="masthead-folio-bar">
          <span>
            知乎过来人真话汇编 · 有真帖不编数 ·{" "}
            {isAuthed ? (
              <strong style={{ color: "var(--sage-green)" }}>
                已登录：{authState?.user?.displayName}
              </strong>
            ) : (
              <button
                type="button"
                className="crumb-link-btn"
                style={{ fontSize: "11.5px", padding: "0 4px" }}
                onClick={onLoginDemoJudge}
              >
                [评委免密体验席]
              </button>
            )}
          </span>
          <span className="masthead-folio-center">那件一直想学的事，随时都能开始</span>
          <span className="masthead-folio-right">
            {isSearching ? (
              "正在翻检知乎真帖…"
            ) : !workspaceReady ? (
              "正在装载知乎真帖…"
            ) : (
              <>
                <span>共汇总 {workspace.meta.sampleSize} 篇知乎出处</span>
                <span
                  className={`ai-refinement-micro-badge is-${aiBadge.tone}`}
                  title={aiBadge.title}
                >
                  {aiBadge.label}
                </span>
              </>
            )}
          </span>
        </div>

        <div className="masthead-main-band">
          {/* 左报耳：无框裸排当前话题与下划线切换签 */}
          <div className="masthead-ear" data-cc-zone="masthead-ear-left">
            <div className="ear-top-row">
              <div style={{ display: "flex", alignItems: "center", gap: "5px", minWidth: 0 }}>
                <span className="ear-stamp-label">当前在看：</span>
                <span className="ear-cur-topic">{stripExampleTag(workspace.meta.query)}</span>
              </div>
              <button
                type="button"
                className="action-btn is-ghost"
                style={{ fontSize: "11.5px", flexShrink: 0 }}
                data-open-newsstand="1"
                onClick={onOpenNewsstand}
              >
                全部话题 ▸
              </button>
            </div>
            <div className="hot-pills-wrap">
              <button
                type="button"
                className={`topic-chip-btn${topicKey === "self-media" ? " is-current" : ""}`}
                data-preset-topic="self-media"
                onClick={() => onSelectPresetTopic("self-media")}
              >
                做自媒体
              </button>
              <button
                type="button"
                className={`topic-chip-btn${topicKey === "video-editing" ? " is-current" : ""}`}
                data-preset-topic="video-editing"
                onClick={() => onSelectPresetTopic("video-editing")}
              >
                学视频剪辑
              </button>
              <button
                type="button"
                className={`topic-chip-btn${topicKey === "guitar" ? " is-current" : ""}`}
                data-preset-topic="guitar"
                onClick={() => onSelectPresetTopic("guitar")}
              >
                零基础学吉他
              </button>
              <button
                type="button"
                className={`topic-chip-btn${topicKey === "cold" && workspace.meta.query === "笛子" ? " is-current" : ""}`}
                data-preset-live="笛子"
                onClick={() => onSubmitSearchQuery("笛子")}
              >
                笛子
              </button>
              <button
                type="button"
                className={`topic-chip-btn${topicKey === "cold" && workspace.meta.query === "水下考古摄影" ? " is-current" : ""}`}
                data-preset-fallback="水下考古摄影"
                onClick={() => onSelectPresetTopic("cold", "水下考古摄影")}
              >
                水下考古摄影
              </button>
            </div>
          </div>

          {/* 正中央特大号老宋主报头 + L1 朱砂篆刻书印 */}
          <div className="masthead-center-box" data-cc-zone="masthead-center">
            <div className="masthead-title-line">
              <h1 className="masthead-giant-h1">今 天 学 点 啥</h1>
              {onOpenLogoPicker ? (
                <button
                  type="button"
                  className="masthead-brand-emblem-btn"
                  id="btnMastheadBrandLogo"
                  title="今天学点啥 · 朱砂篆刻书印（调试挑款模式）"
                  aria-label="切换品牌徽标"
                  onClick={onOpenLogoPicker}
                >
                  <BrandLogoSvg logoKey={brandLogo} size={36} mode="paper" />
                </button>
              ) : (
                <span
                  className="masthead-brand-emblem-btn"
                  id="btnMastheadBrandLogo"
                  title="今天学点啥 · 朱砂篆刻书印"
                  aria-hidden="true"
                >
                  <BrandLogoSvg logoKey={brandLogo} size={36} mode="paper" />
                </span>
              )}
            </div>
            <div className="masthead-motto-sub">{copy.mastheadMotto}</div>
          </div>

          {/* 右报耳：无框底横线搜索栏 */}
          <div className="masthead-ear" data-cc-zone="masthead-ear-right">
            <div className="ear-top-row">
              {isSearching ? (
                <span className="ear-stamp-label search-live-status" role="status" aria-live="polite">
                  <span className="search-live-pulse" aria-hidden="true" />
                  <span>正在翻检知乎真帖…</span>
                  {onCancelSearch && (
                    <button
                      type="button"
                      className="search-cancel-inline-btn"
                      onClick={onCancelSearch}
                    >
                      取消
                    </button>
                  )}
                </span>
              ) : (
                <span className="ear-stamp-label">想学点啥？搜知乎真话</span>
              )}
              <span className="tag-pill is-red">· {copy.categoryBadge}</span>
            </div>
            <form
              className="clean-search-form"
              data-case-search-form="1"
              onSubmit={(e) => {
                e.preventDefault();
                const q = searchInput.trim();
                if (!q) return;
                onSubmitSearchQuery(q);
              }}
            >
              <input
                type="text"
                className="clean-search-input"
                name="topicQuery"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="输入想学的事，如：笛子 / 网球 / 烘焙…"
                aria-label="输入想学的事情搜知乎真话"
              />
              <button type="submit" className="clean-search-btn" disabled={isSearching}>
                <SearchLensIcon />
                <span>{isSearching ? "翻检中…" : "搜真话"}</span>
              </button>
            </form>
          </div>
        </div>

        <div
          className={`broadsheet-double-rule${isSearching ? " is-searching" : ""}`}
          aria-hidden="true"
        />
      </header>

      {/* 40% : 27% : 33% 经典三栏留白大报头版 */}
      <div className="frontpage-3wing-grid">
        {/* 左翼（40%）：01 核心定调与 2 篇高赞原帖 + 02 无框比例条与 1 篇统计原帖 */}
        <div className="fp-wing is-left">
          {/* 01 板块 */}
          <article
            className="fp-block is-lead-story"
            style={{ flex: 56, gap: "6px", justifyContent: "space-between" }}
            data-cc-zone="fp-01"
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
              <div className="mod-head">
                <div className="mod-head-left">
                  <SectionOrderStamp num="01" tone="red" />
                  <h2 className="mod-title" style={{ fontSize: "15.8px" }}>
                    {copy.ed00.s01Title}
                  </h2>
                </div>
                <button
                  type="button"
                  className="action-btn is-ghost"
                  style={{ fontSize: "11.8px" }}
                  data-drill-edition="01"
                  onClick={() => onDrillEdition("01")}
                >
                  <span>{copy.ed00.s01Btn}</span>
                </button>
              </div>

              <div style={{ display: "flex", gap: "12px", alignItems: "stretch", minHeight: 0 }}>
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    gap: "5px"
                  }}
                >
                  <div
                    style={{
                      fontFamily: "var(--font-serif)",
                      fontSize: "15.5px",
                      fontWeight: 900,
                      lineHeight: 1.25,
                      color: "var(--ink)"
                    }}
                  >
                    {stripExampleTag(und.stageAssessment.stageLabel)}
                  </div>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "11.8px",
                      lineHeight: 1.4,
                      color: "var(--ink-body)",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden"
                    }}
                  >
                    {stripExampleTag(und.stageAssessment.oneYearTrendSummary)}
                  </p>
                </div>

                <CopperplateEngravingFigure
                  art={mainArt}
                  hideCaption
                  className="hero-art-aside"
                  style={{ width: "106px", height: "74px", flexShrink: 0 }}
                />
              </div>
            </div>

            {miniTimelineNode}

            {/* 01 区并排双栏展示 2 条高赞定调知乎原帖真话 */}
            {leadPosts.length > 0 ? (
              <div className="open-posts-2col" style={{ paddingTop: "2px" }}>
                {leadPosts.map((cite, idx) => (
                  <InlineZhihuPostCard
                    key={cite.id}
                    citation={cite}
                    tone={idx === 0 ? "warm" : "default"}
                    tagText={idx === 0 ? "高赞定调" : "实情补充"}
                    linkLabel="原帖"
                    compact
                    hideTitle
                    maxLines={isShortDesktop ? 2 : isTallDesktop ? 3 : 2}
                  />
                ))}
              </div>
            ) : (
              <div
                style={{
                  padding: "4px 0 4px 10px",
                  borderLeft: "2px solid var(--rule-mid)",
                  fontSize: "11.5px",
                  color: "var(--ink-muted)"
                }}
              >
                当前冷门课题暂无高赞定调原帖摘录，拒绝编造虚拟答主引文。
              </div>
            )}
          </article>

          {/* 02 板块：无框裸排比例墨条 + 代表原帖 */}
          <article className="fp-block" style={{ flex: 44, gap: "5px" }} data-cc-zone="fp-02">
            <div className="mod-head">
              <div className="mod-head-left">
                <SectionOrderStamp num="02" tone="ink" />
                <h3 className="mod-title">{copy.ed00.s02Title}</h3>
              </div>
              <button
                type="button"
                className="action-btn is-ghost"
                style={{ fontSize: "11.8px" }}
                data-drill-edition="02"
                onClick={() => onDrillEdition("02")}
              >
                <span>{copy.ed00.s02Btn}</span>
              </button>
            </div>

            <div className="fp-bars-split" style={{ flex: 1, alignContent: "center" }}>
              <div className="fp-bars-col is-left">
                <div
                  style={{
                    fontSize: "11.5px",
                    fontWeight: 800,
                    color: "var(--steel-blue)",
                    display: "flex",
                    justifyContent: "space-between"
                  }}
                >
                  <span>大家学它主要图啥</span>
                  <span style={{ color: "var(--ink-muted)", fontWeight: 600 }}>点条看原帖</span>
                </div>
                {renderBroadsheetBars(useBuckets, "use")}
              </div>
              <div className="fp-bars-col is-right">
                <div
                  style={{
                    fontSize: "11.5px",
                    fontWeight: 800,
                    color: "var(--seal-red)",
                    display: "flex",
                    justifyContent: "space-between"
                  }}
                >
                  <span>新手最常栽的坑</span>
                  <span style={{ color: "var(--ink-muted)", fontWeight: 600 }}>点条防踩坑</span>
                </div>
                {renderBroadsheetBars(painBuckets, "pain")}
              </div>
            </div>

            {statHighlightPost && (
              <InlineZhihuPostCard
                citation={statHighlightPost}
                tone="default"
                tagText="高频反馈"
                linkLabel="看原帖"
                compact
                maxLines={isShortDesktop ? 1 : 2}
              />
            )}
          </article>
        </div>

        {/* 中翼（27%）：03 裸排三格关键数据 + 05 开放式 4 篇知乎过来人真话专栏 */}
        <div className="fp-wing is-center">
          {/* 03 板块：纸媒财经版裸排大字关键数据横栏 */}
          <article
            className="fp-block"
            style={{ flexShrink: 0, gap: "5px" }}
            data-cc-zone="fp-03"
          >
            <div className="mod-head">
              <div className="mod-head-left">
                <SectionOrderStamp num="03" tone="ink" />
                <h3 className="mod-title" style={{ fontSize: "14.5px" }}>
                  花多少钱 · 练多久
                </h3>
              </div>
              <button
                type="button"
                className="action-btn is-ghost"
                style={{ fontSize: "11.5px" }}
                data-drill-edition="03"
                onClick={() => onDrillEdition("03")}
              >
                {copy.ed00.s03Btn}
              </button>
            </div>

            {cd && cd.isAvailable && schedule.isDurationAvailable ? (
              <>
                <div className="bare-kpi-strip">
                  <div
                    className="bare-kpi-cell click-row"
                    role="button"
                    tabIndex={0}
                    onClick={() => onDrillEdition("02")}
                    onKeyDown={activateOnKey(() => onDrillEdition("02"))}
                  >
                    <span className="bare-kpi-label">
                      <WalletCostIcon /> 花费
                    </span>
                    <span className="bare-kpi-val">{extractMoneyHeadline(cd.moneyRangeText)}</span>
                    <span className="bare-kpi-sub">入门预算</span>
                  </div>

                  <div
                    className="bare-kpi-cell click-row"
                    role="button"
                    tabIndex={0}
                    onClick={() => onDrillEdition("02")}
                    onKeyDown={activateOnKey(() => onDrillEdition("02"))}
                  >
                    <span className="bare-kpi-label">
                      <ClockTimeIcon /> 学时
                    </span>
                    <span className="bare-kpi-val">
                      {cd.durationHoursMin}–{cd.durationHoursMax}h
                    </span>
                    <span className="bare-kpi-sub">上手累计</span>
                  </div>

                  <div
                    className="bare-kpi-cell click-row"
                    role="button"
                    tabIndex={0}
                    onClick={() => onDrillEdition("04")}
                    onKeyDown={activateOnKey(() => onDrillEdition("04"))}
                  >
                    <span className="bare-kpi-label">
                      <CalendarWeekIcon /> 周期
                    </span>
                    <span
                      key={recalcTick}
                      className={`bare-kpi-val is-accent${recalcTick > 0 ? " metric-recalc-pop" : ""}`}
                    >
                      {schedule.estimatedWeeksMin}–{schedule.estimatedWeeksMax}周
                    </span>
                    <span className="bare-kpi-sub" style={{ color: "var(--steel-blue)" }}>
                      每周{fiveDim.weeklyHours}h <span className="drill-cue-arrow" aria-hidden="true">▸</span>
                    </span>
                  </div>
                </div>
                <div
                  style={{
                    fontSize: "11.5px",
                    color: "var(--ink-muted)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis"
                  }}
                >
                  实测口径：
                  {stripExampleTag(cd.moneyRangeText)
                    .replace(/^[^（(]{1,12}[（(]/, "")
                    .replace(/[）)]\s*$/, "")}
                </div>
              </>
            ) : (
              <div
                className="honest-empty-box"
                style={{
                  padding: "6px 2px",
                  gap: "8px"
                }}
              >
                <HollowCinnabarSealSvg size={38} />
                <div style={{ fontSize: "11.5px", lineHeight: 1.35, color: "var(--ink-body)", minWidth: 0 }}>
                  <strong style={{ color: "var(--seal-red)", display: "block" }}>
                    样本暂缺 · 拒绝瞎编花费和周数
                  </strong>
                  <a href={safeCostSearchUrl} target="_blank" rel="noopener noreferrer">
                    <span>去知乎搜真实开销</span>
                    <ExtLinkIcon />
                  </a>
                </div>
              </div>
            )}
          </article>

          {/* 05 板块：无框轻盈排布 4–5 条不同视角的真实知乎答主原帖摘录，支持无刷新换批 */}
          <article
            className="fp-block"
            style={{ flex: 1, minHeight: 0, gap: isShortDesktop ? "4px" : "6px" }}
            data-cc-zone="fp-05"
          >
            <div className="mod-head">
              <div className="mod-head-left" style={{ minWidth: 0 }}>
                <SectionOrderStamp num="05" tone="ink" />
                <h3
                  className="mod-title"
                  style={{
                    fontSize: "14.5px",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis"
                  }}
                >
                  {copy.ed00.s05Title}
                </h3>
              </div>
              {total05Batches > 1 ? (
                <BatchSwitchBtn
                  batchIdx={safeBatch05Idx}
                  totalBatches={total05Batches}
                  shortLabel
                  onSwitch={() => setBatch05Idx((prev) => prev + 1)}
                />
              ) : (
                <button
                  type="button"
                  className="action-btn is-ghost"
                  style={{ fontSize: "11.5px", flexShrink: 0 }}
                  onClick={() => onOpenDossier("")}
                >
                  全部 {workspace.meta.sampleSize} 篇 ▸
                </button>
              )}
            </div>

            {column05Posts.length > 0 ? (
              <div
                className="fp-quotes-column"
                style={{
                  flex: 1,
                  minHeight: 0,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent:
                    column05Posts.length >= target05Count ? "space-between" : "flex-start",
                  gap: isShortDesktop ? "4px" : "6px",
                  overflow: "hidden"
                }}
              >
                {column05Posts.map((item, idx) => (
                  <InlineZhihuPostCard
                    key={item.cite.id}
                    citation={item.cite}
                    customQuote={item.customQuote}
                    tone={item.tone}
                    tagText={item.tagText}
                    linkLabel="原帖"
                    compact
                    hideTitle={isShortDesktop}
                    maxLines={isTallDesktop ? 3 : 2}
                    staggerIdx={idx}
                    batchSeq={batch05Idx}
                  />
                ))}
              </div>
            ) : (
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  padding: "8px 0 8px 10px",
                  borderLeft: "2px solid var(--rule-mid)",
                  fontSize: "11.6px",
                  lineHeight: 1.45,
                  color: "var(--ink-body)",
                  gap: "6px"
                }}
              >
                <strong style={{ color: "var(--seal-red)" }}>
                  当前冷门课题暂无已提取的过来人回答
                </strong>
                <span style={{ color: "var(--ink-muted)" }}>
                  本刊坚持「有真帖不编数」，不生成虚拟语录；可复制右侧草稿去知乎发起首问。
                </span>
              </div>
            )}

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                paddingTop: "4px",
                borderTop: "1px solid var(--rule-soft)",
                fontSize: "11.5px",
                marginTop: "auto",
                flexShrink: 0
              }}
            >
              <button
                type="button"
                className="action-btn is-ghost"
                style={{ fontSize: "11.5px" }}
                data-open-dossier="all"
                onClick={() => onOpenDossier("")}
              >
                <span>全部 {workspace.meta.sampleSize} 篇原帖 ▸</span>
              </button>
              <button
                type="button"
                className="action-btn is-ghost"
                style={{ fontSize: "11.6px", fontWeight: 800 }}
                onClick={() => onDrillEdition("03")}
              >
                <span>去 03 看原话大墙 ▸</span>
              </button>
            </div>
          </article>
        </div>

        {/* 右翼（33%）：04 开放式四步清单（附答主原帖微链） + 单顶虚线提问电报草稿 */}
        <div className="fp-wing is-right">
          {/* 04 板块 */}
          <article className="fp-block" style={{ flex: 68, gap: "5px" }} data-cc-zone="fp-04">
            <div className="mod-head">
              <div className="mod-head-left">
                <SectionOrderStamp num="04" tone="red" />
                <h3 className="mod-title">{copy.ed00.s04Title}</h3>
              </div>
              <button
                type="button"
                className="action-btn is-ghost"
                style={{ fontSize: "11.8px" }}
                data-drill-edition="04"
                onClick={() => onDrillEdition("04")}
              >
                <span>{copy.ed00.s04Btn}</span>
              </button>
            </div>

            <div className="fp-course-rows">
              {nodes.slice(0, 4).map((n, idx) => {
                const isCore = n.priority === "core_80";
                const done = checkedNodeIds.has(n.id);
                const act10 = n.microActionByTime?.["10min"] || "";
                const refCite = stepCiteList[idx] || null;

                return (
                  <div
                    key={n.id}
                    className="fp-course-item click-row"
                    role="button"
                    tabIndex={0}
                    data-open-course={n.id}
                    onClick={() => onOpenCourseNode(n.id)}
                    onKeyDown={activateOnKey(() => onOpenCourseNode(n.id))}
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
                        style={{
                          display: "flex",
                          alignItems: "baseline",
                          gap: "7px",
                          minWidth: 0
                        }}
                      >
                        <span className={`editorial-step-num${done ? " is-done" : ""}`}>
                          {idx + 1}.
                        </span>
                        <strong
                          style={{
                            fontSize: "12.6px",
                            color: "var(--ink)",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis"
                          }}
                        >
                          {conciseClause(n.title, 20)}
                        </strong>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "baseline",
                          gap: "6px",
                          flexShrink: 0
                        }}
                      >
                        {done && <span className="tag-pill is-green">已练</span>}
                        {refCite ? (
                          <a
                            className="inline-orig-link"
                            href={refCite.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            title={`看 @${stripExampleTag(refCite.authorName)} 的知乎原帖`}
                          >
                            <span>@{conciseClause(refCite.authorName, 5)}原帖</span>
                            <ExtLinkIcon />
                          </a>
                        ) : (
                          <span className={`tag-pill ${isCore ? "is-red" : ""}`}>
                            {isCore ? "必练" : "进阶"}
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      style={{
                        paddingLeft: "28px",
                        fontSize: "11.5px",
                        lineHeight: 1.32,
                        color: "var(--ink-muted)",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis"
                      }}
                    >
                      <BoltActionIcon />{" "}
                      <strong style={{ color: "var(--ink-body)" }}>先干 10 分钟：</strong>
                      {conciseClause(act10, 23)}
                    </div>
                  </div>
                );
              })}

              {nodes.length < 4 &&
                Array.from({ length: 4 - nodes.length }, (_, extraIdx) => {
                  const cFill = nodes.length + extraIdx + 1;
                  return (
                    <div
                      key={`cfill-${cFill}`}
                      className="fp-course-item click-row"
                      role="button"
                      tabIndex={0}
                      onClick={() => onDrillEdition("05", "B")}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "baseline",
                          gap: "8px"
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "baseline", gap: "7px", minWidth: 0 }}>
                          <span className="editorial-step-num">{cFill}.</span>
                          <strong
                            style={{
                              fontSize: "12.6px",
                              color: "var(--ink)",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis"
                            }}
                          >
                            带着你的情况去知乎问问过来人
                          </strong>
                        </div>
                        <span className="tag-pill is-blue">去提问 ▸</span>
                      </div>
                      <div
                        style={{
                          paddingLeft: "28px",
                          fontSize: "11.5px",
                          color: "var(--ink-muted)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis"
                        }}
                      >
                        <BoltActionIcon />{" "}
                        <strong style={{ color: "var(--ink-body)" }}>先干 10 分钟：</strong>
                        复制下方提问草稿直接去知乎相关问题下留言请教。
                      </div>
                    </div>
                  );
                })}
            </div>
          </article>

          {/* 帮你想好的提问草稿（仅保留单层手撕细虚线顶边 + 浅暖纸阶） */}
          <article
            className="fp-coupon-box"
            style={{ flex: 32, minHeight: 0, marginTop: "6px" }}
            data-cc-zone="fp-coupon"
          >
            <ScissorsFloatingIcon />
            <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
              <strong
                style={{
                  fontFamily: "var(--font-serif)",
                  fontSize: "12.8px",
                  color: "var(--ink)",
                  marginLeft: "20px",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis"
                }}
              >
                帮你想好的提问草稿（复制去知乎直接问）
              </strong>
              <p className="fp-coupon-draft">“{icebreakerText}”</p>
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "8px"
              }}
            >
              <button
                type="button"
                className="action-btn is-primary"
                style={{ flex: 1, padding: "4px 10px", fontSize: "11.6px" }}
                data-quick-copy-ice="1"
                onClick={onCopyIcebreaker}
              >
                <CopyDocIcon />
                <span>一键复制提问草稿</span>
              </button>
              <button
                type="button"
                className="action-btn"
                style={{ padding: "4px 9px", fontSize: "11.6px" }}
                data-drill-05="A"
                onClick={() => onDrillEdition("05", "A")}
              >
                <span>05 {copy.editionShortTabs["05"]} ▸</span>
              </button>
            </div>
          </article>
        </div>
      </div>
    </>
  );
};
