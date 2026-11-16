import React, { useEffect, useMemo, useState } from "react";
import type {
  AuthMeResponse,
  BrandLogoKey,
  BroadsheetRouteState,
  CitationItem,
  EditionCode,
  OrientMode,
  PresetTopicKey,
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
import { buildSafeZhihuSearchUrlClient, getTopicArt } from "../状态管理/专刊数据适配器";
import { getCategoryUiCopy, resolveTopicCategory } from "../状态管理/课题分类文案字典";
import {
  CaseSearchHeaderBlock,
  CopperplateEngravingFigure,
  DualPlateSpread,
  HatchedProgressBar,
  InlineZhihuPostCard,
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

  useEffect(() => {
    setSearchInput(topicKey === "cold" ? coldQuery : "");
  }, [topicKey, coldQuery]);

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

  // 去重选取全头版 6–7 条知乎真实原帖（01 区 2 条 + 05 区 4 条 + 02 区 1 条）
  const { leadPosts, column05Posts, statHighlightPost, stepCiteList } = useMemo(() => {
    const stagePreferred = [
      ...(und.stageAssessment.citationIds || []),
      ...milestones.flatMap((m) => m.citationIds || [])
    ];
    const pickedLead = pickDistinctCitations(workspace.citations, stagePreferred, 2, []);
    const usedIds = pickedLead.map((c) => c.id);

    // 05 区：优先选取 2 条防坑冷水 + 2 条实操经验，共 4 条完全不重复原帖
    const quoteEntries: Array<{
      cite: CitationItem;
      customQuote?: string;
      tone: "warm" | "sage" | "default";
      tagText: string;
    }> = [];

    for (const d of disList) {
      if (quoteEntries.length >= 2) break;
      const c = d.citationId ? workspace.citations[d.citationId] : null;
      if (c && !usedIds.includes(c.id)) {
        usedIds.push(c.id);
        quoteEntries.push({
          cite: c,
          customQuote: d.point || c.excerpt,
          tone: "warm",
          tagText: "防坑"
        });
      }
    }

    for (const s of sucList) {
      if (quoteEntries.length >= 4) break;
      const c = s.citationId ? workspace.citations[s.citationId] : null;
      if (c && !usedIds.includes(c.id)) {
        usedIds.push(c.id);
        quoteEntries.push({
          cite: c,
          customQuote: s.point || c.excerpt,
          tone: "sage",
          tagText: "经验"
        });
      }
    }

    if (quoteEntries.length < 4) {
      const extraPool = [
        ...painBuckets.flatMap((b) => b.citationIds),
        ...useBuckets.flatMap((b) => b.citationIds),
        ...nodes.flatMap((n) => n.citationIds || [])
      ];
      const fillers = pickDistinctCitations(
        workspace.citations,
        extraPool,
        4 - quoteEntries.length,
        usedIds
      );
      fillers.forEach((fc, idx) => {
        usedIds.push(fc.id);
        quoteEntries.push({
          cite: fc,
          tone: idx % 2 === 0 ? "warm" : "sage",
          tagText: idx % 2 === 0 ? "实话" : "实操"
        });
      });
    }

    // 02 区代表统计原帖（第 7 条去重真帖）
    const statPref = [
      ...(useBuckets[0]?.citationIds || []),
      ...(painBuckets[0]?.citationIds || [])
    ];
    const pickedStat = pickDistinctCitations(workspace.citations, statPref, 1, usedIds)[0] || null;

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
      statHighlightPost: pickedStat,
      stepCiteList
    };
  }, [
    disList,
    milestones,
    nodes,
    painBuckets,
    sucList,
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

  // ==================== 手机竖版 00 头版（上下半页零滚动条分叠，开放式去框） ====================
  if (orient === "portrait") {
    const renderPortraitBarList = (arr: typeof useBuckets, kind: "use" | "pain") => {
      const isPain = kind === "pain";
      return arr.slice(0, 2).map((b, idx) => (
        <div
          key={b.id}
          className="bar-chart-item click-row"
          role="button"
          tabIndex={0}
          data-drill-bucket={kind}
          data-bucket-id={b.id}
          onClick={() => onDrillBucket(kind, b.id)}
        >
          <div className="bar-chart-top">
            <span className="bar-chart-label">
              {isPain ? "常栽坑" : "图啥"} {idx + 1} · {conciseClause(b.label, 14)}
            </span>
            <span
              className="bar-chart-pct"
              style={{ color: isPain ? "var(--seal-red)" : "var(--steel-blue)" }}
            >
              {b.percent}%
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
          >
            <div className="kpi-label-row">
              <WalletCostIcon />
              <span>花多少</span>
            </div>
            <div className="kpi-big-num">{extractMoneyHeadline(cd.moneyRangeText)}</div>
            <div className="kpi-desc">{conciseClause(cd.moneyRangeText, 14)}</div>
          </div>
          <div
            className="kpi-card click-row"
            role="button"
            tabIndex={0}
            onClick={() => onDrillEdition("02")}
          >
            <div className="kpi-label-row">
              <ClockTimeIcon />
              <span>练多久</span>
            </div>
            <div className="kpi-big-num">
              {cd.durationHoursMin}–{cd.durationHoursMax}h
            </div>
            <div className="kpi-desc">{conciseClause(cd.durationNote, 14)}</div>
          </div>
          <div
            className="kpi-card click-row"
            role="button"
            tabIndex={0}
            onClick={() => onDrillEdition("04")}
          >
            <div className="kpi-label-row">
              <CalendarWeekIcon />
              <span>约几周</span>
            </div>
            <div className="kpi-big-num is-accent">
              {schedule.estimatedWeeksMin}–{schedule.estimatedWeeksMax}周
            </div>
            <div className="kpi-desc">每周{fiveDim.weeklyHours}h · 点调</div>
          </div>
        </div>
      ) : (
        <div className="honest-empty-box" style={{ padding: "5px 4px" }}>
          <HollowCinnabarSealSvg size={34} />
          <div style={{ fontSize: "11.5px", lineHeight: 1.34, color: "var(--ink-body)" }}>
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
          onSubmitQuery={onSubmitSearchQuery}
          onSelectPresetTopic={onSelectPresetTopic}
          onOpenNewsstand={onOpenNewsstand}
        />

        <article
          className="mod-card is-hero"
          style={{ flex: 1, justifyContent: "flex-start", gap: "6px" }}
        >
          <div className="mod-head">
            <div className="mod-head-left">
              <SectionOrderStamp num="01" tone="red" />
              <h2 className="mod-title">{copy.ed00.s01Title}</h2>
            </div>
            <button
              type="button"
              className="action-btn is-ghost"
              style={{ fontSize: "11.5px" }}
              onClick={() => onDrillEdition("01")}
            >
              详看 ▸
            </button>
          </div>
          <div
            style={{
              fontFamily: "var(--font-serif)",
              fontSize: "14px",
              fontWeight: 900,
              lineHeight: 1.26,
              color: "var(--ink)"
            }}
          >
            {conciseClause(und.stageAssessment.stageLabel, 34)}
          </div>
          <p
            style={{
              margin: 0,
              fontSize: "11.6px",
              lineHeight: 1.38,
              color: "var(--ink-body)",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden"
            }}
          >
            {stripExampleTag(und.stageAssessment.oneYearTrendSummary)}
          </p>
          {miniTimelineNode}
          <div style={{ display: "flex", flexDirection: "column", gap: "7px", paddingTop: "2px" }}>
            {[...leadPosts, ...(statHighlightPost ? [statHighlightPost] : [])]
              .slice(0, 3)
              .map((c, idx) => (
                <InlineZhihuPostCard
                  key={c.id}
                  citation={c}
                  tone={idx === 0 ? "warm" : idx === 1 ? "default" : "sage"}
                  tagText={idx === 0 ? "高赞" : idx === 1 ? "实录" : "经验"}
                  linkLabel="原帖"
                  compact
                  hideTitle
                  maxLines={2}
                />
              ))}
          </div>
        </article>

        <article className="mod-card" style={{ flexShrink: 0, gap: "4px" }}>
          <div className="mod-head">
            <div className="mod-head-left">
              <SectionOrderStamp num="02" tone="ink" />
              <h3 className="mod-title">大家图啥 &amp; 常栽的坑</h3>
            </div>
            <button
              type="button"
              className="action-btn is-ghost"
              style={{ fontSize: "11.5px" }}
              onClick={() => onDrillEdition("02")}
            >
              02 比例 ▸
            </button>
          </div>
          <div className="ed00-bars-2col" style={{ display: "grid", gap: "3px", minWidth: 0 }}>
            <div style={{ minWidth: 0 }}>{renderPortraitBarList(useBuckets, "use")}</div>
            <div style={{ minWidth: 0 }}>{renderPortraitBarList(painBuckets, "pain")}</div>
          </div>
        </article>
      </>
    );

    const pRightPlate = (
      <>
        <article className="mod-card" style={{ flexShrink: 0, gap: "4px" }}>
          <div className="mod-head">
            <div className="mod-head-left">
              <SectionOrderStamp num="03" tone="ink" />
              <h3 className="mod-title">花多少钱 · 练多久能上道</h3>
            </div>
            <button
              type="button"
              className="action-btn is-ghost"
              style={{ fontSize: "11.5px" }}
              onClick={() => onDrillEdition("03")}
            >
              {copy.ed00.s03Btn}
            </button>
          </div>
          {pKpiNode}
        </article>

        <article className="mod-card" style={{ flexShrink: 0, gap: "4px" }}>
          <div className="mod-head">
            <div className="mod-head-left">
              <SectionOrderStamp num="04" tone="red" />
              <h3 className="mod-title">{copy.ed00.s04Title}</h3>
            </div>
            <button
              type="button"
              className="action-btn is-ghost"
              style={{ fontSize: "11.5px" }}
              onClick={() => onDrillEdition("04")}
            >
              定制 ▸
            </button>
          </div>
          <div className="steps-2x2-grid">
            {pSteps.map((n, idx) => {
              const refCite =
                n.citationIds?.[0] && workspace.citations[n.citationIds[0]]
                  ? workspace.citations[n.citationIds[0]]
                  : null;
              const act10 = n.microActionByTime?.["10min"] || "";
              return (
                <div
                  key={n.id}
                  className="step-flow-card click-row"
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenCourseNode(n.id)}
                >
                  <div className="step-flow-top">
                    <span className="step-badge-pill">{idx + 1}.</span>
                    {refCite && (
                      <a
                        className="inline-orig-link"
                        href={refCite.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span>@{conciseClause(refCite.authorName, 4)}</span>
                        <ExtLinkIcon />
                      </a>
                    )}
                  </div>
                  <div className="step-flow-title">{conciseClause(n.title, 15)}</div>
                  <div className="step-micro-tip">
                    <span className="step-micro-tip-txt">
                      <BoltActionIcon /> {conciseClause(act10, 16)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </article>

        <article
          className="mod-card"
          style={{ flex: 1, justifyContent: "space-between", gap: "5px" }}
        >
          <div className="mod-head">
            <div className="mod-head-left">
              <SectionOrderStamp num="05" tone="ink" />
              <h3 className="mod-title">知乎过来人真话 &amp; 提问草稿</h3>
            </div>
            <button
              type="button"
              className="action-btn is-ghost"
              style={{ fontSize: "11.5px" }}
              onClick={() => onOpenDossier("")}
            >
              全部 {workspace.meta.sampleSize} 篇 ▸
            </button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
            {column05Posts.slice(0, 3).map((q) => (
              <InlineZhihuPostCard
                key={q.cite.id}
                citation={q.cite}
                customQuote={q.customQuote}
                tone={q.tone}
                tagText={q.tagText}
                linkLabel="原帖"
                compact
                hideTitle
                maxLines={1}
              />
            ))}
          </div>
          <div
            style={{
              display: "flex",
              gap: "6px",
              paddingTop: "5px",
              borderTop: "1px dashed var(--ink)"
            }}
          >
            <button
              type="button"
              className="action-btn is-primary"
              style={{ flex: 1, padding: "4px 8px", fontSize: "11.5px" }}
              onClick={onCopyIcebreaker}
            >
              <CopyDocIcon />
              <span>复制提问草稿</span>
            </button>
            <button
              type="button"
              className="action-btn"
              style={{ padding: "4px 8px", fontSize: "11.5px" }}
              onClick={() => onDrillEdition("05", "A")}
            >
              05 {copy.editionShortTabs["05"]} ▸
            </button>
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
  const modeSourceLabel =
    workspace.meta.dataSourceMode === "seed"
      ? "精编知乎真帖馆藏"
      : workspace.meta.dataSourceMode === "live"
        ? "知乎开放平台实时真帖"
        : "诚实留白防瞎编示例";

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
            {b.percent}%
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
            {isSearching
              ? "正在翻检知乎真帖…"
              : `共汇总 ${workspace.meta.sampleSize} 篇知乎出处 · ${modeSourceLabel}`}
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
              <span className="ear-stamp-label">想学点啥？搜知乎真话</span>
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

        <div className="broadsheet-double-rule" aria-hidden="true" />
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
            {leadPosts.length > 0 && (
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
                    maxLines={2}
                  />
                ))}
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

            <div className="fp-bars-split">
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
                maxLines={1}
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
                  >
                    <span className="bare-kpi-label">
                      <CalendarWeekIcon /> 周期
                    </span>
                    <span className="bare-kpi-val is-accent">
                      {schedule.estimatedWeeksMin}–{schedule.estimatedWeeksMax}周
                    </span>
                    <span className="bare-kpi-sub" style={{ color: "var(--steel-blue)" }}>
                      每周{fiveDim.weeklyHours}h ▸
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

          {/* 05 板块：无框轻盈排布 4 条不同视角的真实知乎答主原帖摘录 */}
          <article className="fp-block" style={{ flex: 1, gap: "6px" }} data-cc-zone="fp-05">
            <div className="mod-head">
              <div className="mod-head-left">
                <SectionOrderStamp num="05" tone="ink" />
                <h3 className="mod-title" style={{ fontSize: "14.5px" }}>
                  {copy.ed00.s05Title}
                </h3>
              </div>
              <button
                type="button"
                className="action-btn is-ghost"
                style={{ fontSize: "11.5px" }}
                data-open-dossier="all"
                onClick={() => onOpenDossier("")}
              >
                全部 {workspace.meta.sampleSize} 篇 ▸
              </button>
            </div>

            <div className="fp-quotes-column">
              {column05Posts.map((item) => (
                <InlineZhihuPostCard
                  key={item.cite.id}
                  citation={item.cite}
                  customQuote={item.customQuote}
                  tone={item.tone}
                  tagText={item.tagText}
                  linkLabel="原帖"
                  compact
                  maxLines={2}
                />
              ))}
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                paddingTop: "4px",
                borderTop: "1px solid var(--rule-soft)",
                fontSize: "11.5px"
              }}
            >
              <span style={{ color: "var(--ink-muted)" }}>防坑冷水 × 跑通经验</span>
              <button
                type="button"
                className="action-btn is-ghost"
                style={{ fontSize: "11.6px", fontWeight: 800 }}
                onClick={() => onDrillEdition("03")}
              >
                <span>去 03 看双栏原话大墙 ▸</span>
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
