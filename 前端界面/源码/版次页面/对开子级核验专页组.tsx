import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  BrandLogoKey,
  BroadsheetRouteState,
  BroadsheetSubParams,
  CuratedSeedSummary,
  HotTopicItem,
  OrientMode,
  PresetTopicKey,
  RecentTopicRecord,
  SessionDurationKey,
  TopicWorkspace
} from "../数据类型/专刊契约";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BoltActionIcon,
  CinnabarSealIcon,
  ClockTimeIcon,
  ExtLinkIcon,
  HollowCinnabarSealSvg,
  ReturnArrowIcon,
  TargetGoalIcon
} from "../样式与资源/内联矢量印章与图标";
import type { FiveDimCustomizationState } from "../状态管理/本地定制与计量引擎";
import { calcChartPercents, conciseClause, stripExampleTag } from "../状态管理/本地定制与计量引擎";
import {
  buildSafeZhihuSearchUrlClient,
  getAiRefinementBadge,
  getTopicArt,
  normalizePresetTopicKey
} from "../状态管理/专刊数据适配器";
import { getCategoryUiCopy, resolveTopicCategory } from "../状态管理/课题分类文案字典";
import {
  AnswerListBox,
  CopperplateEngravingFigure,
  DifficultyMeter,
  DualPlateSpread,
  HatchedProgressBar,
  SectionOrderStamp
} from "./双页对开印版骨架";

export interface SubProofSpreadsProps {
  workspace: TopicWorkspace;
  seeds: CuratedSeedSummary[];
  route: BroadsheetRouteState;
  orient: OrientMode;
  topicKey: PresetTopicKey;
  coldQuery: string;
  isSearching?: boolean;
  workspaceReady?: boolean;
  recentTopics?: RecentTopicRecord[];
  hotTopics?: HotTopicItem[];
  onCancelSearch?: () => void;
  onDossierTotalPagesChange?: (totalPages: number) => void;
  hasHistory: boolean;
  brandLogo?: BrandLogoKey;
  onOpenLogoPicker?: () => void;
  fiveDim: FiveDimCustomizationState;
  checkedNodeIds: Set<string>;
  onUpdateSubParams: (partial: Partial<BroadsheetSubParams>) => void;
  onUpdateFiveDim: (partial: Partial<FiveDimCustomizationState>) => void;
  onToggleNodeCheckin: (nodeId: string) => void;
  onSelectPresetTopic: (key: PresetTopicKey, customQuery?: string) => void;
  onSubmitSearchQuery: (q: string) => void;
  onOpenNewsstand: () => void;
  onJumpHome: () => void;
  onClearSubPage: () => void;
  onGoBack: () => void;
  onSetPortraitHalf: (half: "left" | "right") => void;
  onSetSubTab05: (tab: "A" | "B") => void;
}

export const SubProofSpreads: React.FC<SubProofSpreadsProps> = ({
  workspace,
  seeds,
  route,
  orient,
  topicKey,
  coldQuery,
  isSearching = false,
  workspaceReady = true,
  recentTopics = [],
  hotTopics = [],
  onCancelSearch,
  onDossierTotalPagesChange,
  hasHistory,
  brandLogo,
  onOpenLogoPicker,
  fiveDim,
  checkedNodeIds,
  onUpdateSubParams,
  onUpdateFiveDim,
  onToggleNodeCheckin,
  onSelectPresetTopic,
  onSubmitSearchQuery,
  onOpenNewsstand,
  onJumpHome,
  onClearSubPage,
  onGoBack,
  onSetPortraitHalf,
  onSetSubTab05
}) => {
  const [justStampedSeq, setJustStampedSeq] = useState<number>(0);
  const [justStampedActive, setJustStampedActive] = useState<boolean>(false);
  const [dossierSort, setDossierSort] = useState<"default" | "upvotes">("default");
  const [dossierKeyword, setDossierKeyword] = useState<string>("");
  const stampTimerRef = useRef<number>(0);

  useEffect(() => {
    setDossierSort("default");
    setDossierKeyword("");
  }, [workspace.meta.topicId, workspace.meta.query]);

  useEffect(() => {
    return () => {
      if (stampTimerRef.current) window.clearTimeout(stampTimerRef.current);
    };
  }, []);

  const subType = route.subType;
  const p = route.subParams || {};

  const category = resolveTopicCategory(workspace);
  const copy = getCategoryUiCopy(category, workspace.meta.query);

  const useBuckets = useMemo(
    () => calcChartPercents(workspace.understand.useCasesChart, workspace.citations),
    [workspace.understand.useCasesChart, workspace.citations]
  );

  const painBuckets = useMemo(
    () =>
      calcChartPercents(
        workspace.understand.feedbackPanel.painPointsChart,
        workspace.citations
      ),
    [workspace.understand.feedbackPanel.painPointsChart, workspace.citations]
  );

  const commonSpreadProps = {
    workspace,
    route,
    orient,
    topicKey,
    coldQuery,
    isSearching,
    workspaceReady,
    recentTopics,
    hotTopics,
    onCancelSearch,
    hasHistory,
    brandLogo,
    onOpenLogoPicker,
    onJumpHome,
    onClearSubPage,
    onGoBack,
    onSetPortraitHalf,
    onSetSubTab05,
    onSubmitSearchQuery,
    onSelectPresetTopic,
    onOpenNewsstand
  };

  // ==================== 1. 全部话题目录与实时搜演示 (newsstand) ====================
  if (subType === "newsstand") {
    const fallbackSummaries: CuratedSeedSummary[] =
      seeds.length > 0
        ? seeds
        : [
            {
              editionNo: "精编话题 01",
              topicId: "self-media",
              fileName: "自媒体_种子.json",
              title: "做自媒体",
              defaultQuery: "我想做自媒体",
              intentType: "both",
              activePerspective: "industry",
              sampleSize: 46,
              stageLabel: "靠AI洗稿很难赚钱，选准细分写实在经验更容易出头",
              aliases: ["做自媒体", "公众号流量主"],
              generatedAt: ""
            },
            {
              editionNo: "精编话题 02",
              topicId: "video-editing",
              fileName: "剪辑_种子.json",
              title: "学视频剪辑",
              defaultQuery: "学视频剪辑",
              intentType: "skill",
              activePerspective: "skill",
              sampleSize: 46,
              stageLabel: "光会软件按钮不好接活，懂节奏和细分场景才吃香",
              aliases: ["学视频剪辑", "短视频剪辑"],
              generatedAt: ""
            },
            {
              editionNo: "精编话题 03",
              topicId: "guitar",
              fileName: "吉他_种子.json",
              title: "零基础学吉他",
              defaultQuery: "零基础学吉他",
              intentType: "skill",
              activePerspective: "skill",
              sampleSize: 43,
              stageLabel: "零基础完全好上手，头两周熬过按弦手疼就能弹唱首曲",
              aliases: ["零基础学吉他", "民谣吉他"],
              generatedAt: ""
            }
          ];

    const renderSeedCard = (s: CuratedSeedSummary, badgeNum: string) => {
      const k = normalizePresetTopicKey(s.topicId);
      const isCur = topicKey === k;
      const art = getTopicArt(k);
      return (
        <div
          key={s.topicId}
          className="mod-card"
          style={{ flex: 1, justifyContent: "space-between" }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: orient === "portrait" ? "minmax(0, 1fr)" : "108px minmax(0, 1fr)",
              gap: "14px",
              alignItems: "stretch",
              flex: 1,
              minWidth: 0,
              minHeight: 0
            }}
          >
            <CopperplateEngravingFigure
              art={art}
              hideCaption
              className={orient === "portrait" ? "portrait-seed-engraving" : undefined}
            />
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                minWidth: 0,
                maxWidth: "100%",
                gap: "5px"
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                    gap: "6px",
                    minWidth: 0,
                    flexWrap: "wrap",
                    marginBottom: "5px"
                  }}
                >
                  <div style={{ display: "flex", alignItems: "baseline", gap: "8px", minWidth: 0 }}>
                    <SectionOrderStamp num={badgeNum} tone="red" size="inner" />
                    <strong style={{ fontFamily: "var(--font-serif)", fontSize: "15.5px", color: "var(--ink)" }}>
                      {stripExampleTag(s.defaultQuery)}
                    </strong>
                  </div>
                  <span className="tag-pill is-blue num-tab" style={{ flexShrink: 0 }}>{s.sampleSize} 篇知乎真帖</span>
                </div>
                <div style={{ fontSize: "12.2px", color: "var(--ink-body)", marginBottom: "4px" }}>
                  <strong>一句话实话：</strong>
                  {stripExampleTag(s.stageLabel)}
                </div>
                <div style={{ fontSize: "11.5px", color: "var(--steel-blue)" }}>
                  <strong>常搜词：</strong>
                  {s.aliases.slice(0, 3).join(" · ")}
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className={`action-btn ${isCur ? "" : "is-primary"}`}
                  onClick={() => {
                    if (isCur) onJumpHome();
                    else onSelectPresetTopic(k);
                  }}
                >
                  <span>{isCur ? "正在看这个 · 回 00 总览" : "看这个话题"}</span>
                  <ArrowRightIcon />
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    };

    const leftPlate = (
      <>
        {fallbackSummaries[0] && renderSeedCard(fallbackSummaries[0], "01")}
        {fallbackSummaries[1] && renderSeedCard(fallbackSummaries[1], "02")}
      </>
    );

    const rightPlate = (
      <>
        {fallbackSummaries[2] && renderSeedCard(fallbackSummaries[2], "03")}
        <div className="mod-card" style={{ flex: 1, justifyContent: "space-between", overflow: orient === "portrait" ? "visible" : "hidden" }}>
          <div style={{ minWidth: 0 }}>
            <div className="mod-head" style={{ marginBottom: "5px" }}>
              <div className="mod-head-left">
                <SectionOrderStamp num="04" tone="ink" size="inner" />
                <h3 className="mod-title">实时搜知乎真帖 &amp; 今日热议探索</h3>
              </div>
              <span className="tag-pill is-red">真帖提取 + 不编数字</span>
            </div>
            <p
              style={{
                margin: "0 0 8px",
                fontSize: "11.8px",
                lineHeight: 1.42,
                color: "var(--ink-body)"
              }}
            >
              输入任意想学的才艺或手艺（如「笛子」）即可实搜知乎高赞真帖并自适应排版；极冷门词缺少统一花费共识时诚实留白、绝不编造。
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "8px" }}>
              <button
                type="button"
                className="action-btn is-primary"
                style={{ fontSize: "11.5px", padding: "3px 9px" }}
                onClick={() => onSubmitSearchQuery("笛子")}
              >
                试试实时真帖：笛子
              </button>
              <button
                type="button"
                className="action-btn"
                style={{ fontSize: "11.5px", padding: "3px 9px" }}
                onClick={() => onSelectPresetTopic("cold", "水下考古摄影")}
              >
                试试诚实留白：水下考古摄影
              </button>
            </div>

            {recentTopics.length > 0 && (
              <div className="newsstand-discover-row">
                <span className="newsstand-discover-label">最近翻阅：</span>
                <div className="newsstand-discover-chips">
                  {recentTopics.slice(0, 4).map((rec) => (
                    <button
                      key={`${rec.topicId}-${rec.query}`}
                      type="button"
                      className="topic-chip-btn"
                      onClick={() => {
                        if (rec.topicKey !== "cold") {
                          onSelectPresetTopic(rec.topicKey);
                        } else {
                          onSubmitSearchQuery(rec.query);
                        }
                      }}
                    >
                      {conciseClause(rec.query, 8)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {hotTopics.length > 0 && (
              <div className="newsstand-discover-row">
                <span className="newsstand-discover-label is-hot">今日知乎热议：</span>
                <div className="newsstand-discover-chips">
                  {hotTopics.slice(0, 4).map((hot, hIdx) => (
                    <button
                      key={`${hot.searchQuery}-${hIdx}`}
                      type="button"
                      className="topic-chip-btn is-hot-chip"
                      title={hot.summary || hot.title}
                      onClick={() => onSubmitSearchQuery(hot.searchQuery)}
                    >
                      {hot.tag ? `[${hot.tag}] ` : ""}
                      {conciseClause(hot.searchQuery, 9)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div
            style={{
              fontSize: "11.2px",
              color: "var(--ink-muted)",
              paddingTop: "5px",
              borderTop: "1px dashed var(--rule-mid)",
              flexShrink: 0
            }}
          >
            按快捷键 / 可随时呼出搜索栏，输入任何想学的新方向。
          </div>
        </div>
      </>
    );

    return (
      <DualPlateSpread
        {...commonSpreadProps}
        subTitle="全部话题与实时搜演示"
        halfLeftLabel="① 上半页 · 自媒体与视频剪辑"
        halfRightLabel="② 下半页 · 吉他与实时搜演示"
        leftPlate={leftPlate}
        rightPlate={rightPlate}
      />
    );
  }

  // ==================== 2. 01 子页：按阶段查看知乎原回答 (stage-proof) ====================
  if (subType === "stage-proof") {
    const und = workspace.understand;
    const sel = p.focusKey != null ? String(p.focusKey) : "-1";
    const milestones = und.timeline.milestones || [];
    const ec = und.feedbackPanel.eraContrast;

    const citeSet: string[] = [];
    const addIds = (arr?: string[]) => {
      (arr || []).forEach((id) => {
        if (id && workspace.citations[id] && !citeSet.includes(id)) citeSet.push(id);
      });
    };

    let focusTitle = "全部阶段关联的知乎真帖";
    let focusDetail = stripExampleTag(und.stageAssessment.oneYearTrendSummary);
    let focusSub = stripExampleTag(und.timeline.lateOrNotSummary);

    if (sel === "-1") {
      addIds(und.stageAssessment.citationIds);
      milestones.forEach((m) => addIds(m.citationIds));
    } else if (sel === "early" && ec.earlyBonus?.[0]) {
      focusTitle = stripExampleTag(ec.earlyBonus[0].yearLabel || copy.ed01.contrastLeftTag);
      focusDetail = stripExampleTag(ec.earlyBonus[0].point);
      focusSub = "过来人真实体感记录，点右边标题或链接即可打开知乎原帖。";
      addIds([ec.earlyBonus[0].citationId]);
    } else if (sel === "recent" && ec.recentOneYear?.[0]) {
      focusTitle = stripExampleTag(ec.recentOneYear[0].yearLabel || copy.ed01.contrastRightTag);
      focusDetail = stripExampleTag(ec.recentOneYear[0].point);
      focusSub = "来自近期知乎答主的真实实操反馈。";
      addIds([ec.recentOneYear[0].citationId]);
    } else {
      const mIdx = Number(sel);
      const mObj = milestones[mIdx] || milestones[0];
      if (mObj) {
        focusTitle = `${stripExampleTag(mObj.period)} · ${stripExampleTag(mObj.title)}`;
        focusDetail = stripExampleTag(mObj.barrierShift);
        focusSub = stripExampleTag(und.timeline.lateOrNotSummary);
        addIds(mObj.citationIds);
      }
    }

    const leftPlate = (
      <div className="mod-card is-hero" style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
        <div style={{ minWidth: 0, maxWidth: "100%" }}>
          <div className="mod-head" style={{ marginBottom: "8px" }}>
            <div className="mod-head-left">
              <SectionOrderStamp num="01" tone="red" size="inner" />
              <h2 className="mod-title">{focusTitle}</h2>
            </div>
            <span className="tag-pill is-red num-tab">{citeSet.length} 篇原帖</span>
          </div>
          <p
            style={{
              margin: "0 0 8px",
              fontSize: "13.2px",
              fontWeight: 700,
              color: "var(--ink)",
              lineHeight: 1.48
            }}
          >
            {focusDetail}
          </p>
          <p
            style={{
              margin: "0 0 12px",
              fontSize: "12px",
              color: "var(--ink-muted)",
              lineHeight: 1.46
            }}
          >
            补充说明：{focusSub}
          </p>
          <div style={{ paddingTop: "10px", borderTop: "1px dashed var(--rule-mid)" }}>
            <div
              style={{
                fontSize: "12px",
                fontWeight: 800,
                color: "var(--ink)",
                marginBottom: "8px"
              }}
            >
              切换看看其他阶段：
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              <button
                type="button"
                className={`opt-pill-btn${sel === "-1" ? " is-selected" : ""}`}
                onClick={() => onUpdateSubParams({ focusKey: "-1", page: 1 })}
              >
                全部相关回答
              </button>
              {milestones.map((m, i) => (
                <button
                  key={i}
                  type="button"
                  className={`opt-pill-btn${sel === String(i) ? " is-selected" : ""}`}
                  onClick={() => onUpdateSubParams({ focusKey: String(i), page: 1 })}
                >
                  0{i + 1} · {stripExampleTag(m.period)}
                </button>
              ))}
              {ec.earlyBonus?.length > 0 && (
                <button
                  type="button"
                  className={`opt-pill-btn${sel === "early" ? " is-selected" : ""}`}
                  onClick={() => onUpdateSubParams({ focusKey: "early", page: 1 })}
                >
                  {copy.ed01.contrastLeftTag}
                </button>
              )}
              {ec.recentOneYear?.length > 0 && (
                <button
                  type="button"
                  className={`opt-pill-btn${sel === "recent" ? " is-selected" : ""}`}
                  onClick={() => onUpdateSubParams({ focusKey: "recent", page: 1 })}
                >
                  {copy.ed01.contrastRightTag}
                </button>
              )}
            </div>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "6px",
            minWidth: 0,
            paddingTop: "8px",
            borderTop: "1px solid var(--rule-soft)"
          }}
        >
          <button type="button" className="action-btn is-primary" onClick={onGoBack}>
            <ReturnArrowIcon />
            <span>返回 {copy.editionFullNames["01"]}</span>
          </button>
          <span style={{ fontSize: "11.6px", color: "var(--ink-muted)" }}>
            右边可直接点进知乎原帖
          </span>
        </div>
      </div>
    );

    const rightPlate = (
      <AnswerListBox
        citationsMap={workspace.citations}
        citationIds={citeSet}
        badgeNum="02"
        boxTitle="对应的知乎真实回答与专栏"
        page={p.page || 1}
        perPage={orient === "portrait" ? 4 : 3}
        orient={orient}
        onChangePage={(nextPage) => onUpdateSubParams({ page: nextPage })}
      />
    );

    return (
      <DualPlateSpread
        {...commonSpreadProps}
        subTitle={focusTitle}
        halfLeftLabel="① 上半页 · 阶段小结与切换"
        halfRightLabel={`② 下半页 · 知乎原帖 (${citeSet.length})`}
        leftPlate={leftPlate}
        rightPlate={rightPlate}
      />
    );
  }

  // ==================== 3. 02 子页：统计比例命中的全部原回答 (chart-bucket) ====================
  if (subType === "chart-bucket") {
    const isPain = p.kind === "pain";
    const chart = isPain
      ? workspace.understand.feedbackPanel.painPointsChart
      : workspace.understand.useCasesChart;
    const buckets = isPain ? painBuckets : useBuckets;
    const curBucket = buckets.find((b) => b.id === p.bucketId) || buckets[0];
    const curLabel = stripExampleTag(curBucket?.label || "统计详情");

    const leftPlate = (
      <div className="mod-card is-hero" style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
        <div style={{ minWidth: 0, maxWidth: "100%" }}>
          <div className="mod-head" style={{ marginBottom: "8px" }}>
            <div className="mod-head-left">
              <SectionOrderStamp num="01" tone="red" size="inner" />
              <h2 className="mod-title">{isPain ? "新手常栽的坑详情" : "大家学它图啥详情"}</h2>
            </div>
            <span className={`tag-pill ${isPain ? "is-red" : "is-blue"} num-tab`}>
              提及 {curBucket?.hitCount || 0} / {chart.sampleSize} 篇
            </span>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              gap: "10px",
              marginBottom: "6px"
            }}
          >
            <strong style={{ fontSize: "15.5px", color: "var(--ink)" }}>{curLabel}</strong>
            <span
              className="num-tab"
              style={{
                fontSize: "26px",
                fontWeight: 900,
                color: isPain ? "var(--seal-red)" : "var(--steel-blue)"
              }}
            >
              {curBucket?.percent || 0}%
            </span>
          </div>

          <HatchedProgressBar
            percent={curBucket?.percent || 0}
            tone={isPain ? "pain" : "blue"}
          />

          <p
            style={{
              margin: "10px 0",
              fontSize: "12.5px",
              lineHeight: 1.5,
              color: "var(--ink-body)"
            }}
          >
            {curBucket?.summary
              ? stripExampleTag(curBucket.summary)
              : "多位知乎过来人在真实回答与专栏分享里重点提到了这一点，右边列出了全部命中的原帖。"}
          </p>

          <div
            className="num-tab"
            style={{
              fontSize: "11.6px",
              color: "var(--ink-muted)",
              paddingTop: "6px",
              borderTop: "1px dashed var(--rule-soft)",
              marginBottom: "12px"
            }}
          >
            算法说明：{curBucket?.formulaText || "0 ÷ 0 = 0%"}
          </div>

          <div>
            <div
              style={{
                fontSize: "12px",
                fontWeight: 800,
                color: "var(--ink)",
                marginBottom: "8px"
              }}
            >
              切换看看同组其他条目：
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              {buckets.map((b) => {
                const sel = curBucket && b.id === curBucket.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    className={`opt-pill-btn${sel ? " is-selected" : ""}`}
                    onClick={() =>
                      onUpdateSubParams({
                        kind: isPain ? "pain" : "use",
                        bucketId: b.id,
                        page: 1
                      })
                    }
                  >
                    {stripExampleTag(b.label)} ({b.percent}%)
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "6px",
            minWidth: 0,
            paddingTop: "8px",
            borderTop: "1px solid var(--rule-soft)"
          }}
        >
          <button type="button" className="action-btn is-primary" onClick={onGoBack}>
            <ReturnArrowIcon />
            <span>返回 {copy.editionFullNames["02"]}</span>
          </button>
          {isPain ? (
            <button
              type="button"
              className="action-btn is-ghost"
              onClick={() =>
                onUpdateSubParams({
                  kind: "use",
                  bucketId: useBuckets[0]?.id || "",
                  page: 1
                })
              }
            >
              切去看「大家学它图啥」▸
            </button>
          ) : (
            <button
              type="button"
              className="action-btn is-ghost"
              onClick={() =>
                onUpdateSubParams({
                  kind: "pain",
                  bucketId: painBuckets[0]?.id || "",
                  page: 1
                })
              }
            >
              切去看「新手常栽的坑」▸
            </button>
          )}
        </div>
      </div>
    );

    const rightPlate = (
      <AnswerListBox
        citationsMap={workspace.citations}
        citationIds={curBucket?.citationIds || []}
        badgeNum="02"
        boxTitle={`提到「${curLabel}」的知乎真实原帖`}
        page={p.page || 1}
        perPage={orient === "portrait" ? 4 : 3}
        orient={orient}
        onChangePage={(nextPage) => onUpdateSubParams({ page: nextPage })}
      />
    );

    return (
      <DualPlateSpread
        {...commonSpreadProps}
        subTitle={curLabel}
        halfLeftLabel="① 上半页 · 占比算法与切换"
        halfRightLabel={`② 下半页 · 命中的知乎原帖 (${curBucket?.hitCount || 0})`}
        leftPlate={leftPlate}
        rightPlate={rightPlate}
      />
    );
  }

  // ==================== 4. 03 子页 A：器材/学法/平台详情 (channel-detail) ====================
  if (subType === "channel-detail") {
    const channels = workspace.understand.domesticChannels || [];
    const idx = Math.max(0, Math.min(channels.length - 1, Number(p.channelIdx) || 0));
    const ch = channels[idx] || channels[0];
    const shortName = stripExampleTag(ch?.platformName || "").split("（")[0];

    const leftPlate = (
      <div className="mod-card is-hero" style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
        <div style={{ minWidth: 0, maxWidth: "100%" }}>
          <div className="mod-head" style={{ marginBottom: "8px", flexWrap: orient === "portrait" ? "wrap" : "nowrap" }}>
            <div className="mod-head-left">
              <SectionOrderStamp num="01" tone="red" size="inner" />
              <h2 className="mod-title">{stripExampleTag(ch?.platformName)}</h2>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
              <DifficultyMeter diffText={ch?.coldStartDifficulty} />
              <span className="tag-pill is-red">{stripExampleTag(ch?.coldStartDifficulty)}</span>
            </div>
          </div>

          <div
            style={{
              fontSize: "12.6px",
              lineHeight: 1.5,
              color: "var(--ink-body)",
              marginBottom: "10px"
            }}
          >
            <strong>特点说明：</strong>
            {stripExampleTag(ch?.channelRole)}
          </div>

          <div style={{ marginBottom: "10px", fontSize: "12.5px" }}>
            <strong>{copy.ed03.modeTagLabel}</strong>
            <span style={{ color: "var(--steel-blue)", fontWeight: 700, marginLeft: "6px" }}>
              {(ch?.monetizationModes || []).map((m) => stripExampleTag(m)).join(" · ")}
            </span>
          </div>

          <div
            style={{
              position: "relative",
              padding: "4px 0 4px 12px",
              fontSize: "12.5px",
              lineHeight: 1.5,
              color: "var(--ink)",
              marginBottom: "14px",
              borderTop: "1px dashed var(--rule-soft)",
              borderBottom: "1px dashed var(--rule-soft)"
            }}
          >
            <strong style={{ color: "var(--seal-red)" }}>防坑实话：</strong>
            {stripExampleTag(ch?.rulesAndTips)}
          </div>

          {channels.length > 1 && (
            <div>
              <div
                style={{
                  fontSize: "12px",
                  fontWeight: 800,
                  color: "var(--ink)",
                  marginBottom: "8px"
                }}
              >
                切换对比其他选项：
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                {channels.map((c, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`opt-pill-btn${i === idx ? " is-selected" : ""}`}
                    onClick={() => onUpdateSubParams({ channelIdx: i, page: 1 })}
                  >
                    {stripExampleTag(c.platformName).split("（")[0]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "6px",
            minWidth: 0,
            paddingTop: "8px",
            borderTop: "1px solid var(--rule-soft)"
          }}
        >
          <button type="button" className="action-btn is-primary" onClick={onGoBack}>
            <ReturnArrowIcon />
            <span>返回 {copy.editionFullNames["03"]}</span>
          </button>
          <span style={{ fontSize: "11.6px", color: "var(--ink-muted)" }}>
            右边查看关联知乎真实回答
          </span>
        </div>
      </div>
    );

    const rightPlate = (
      <AnswerListBox
        citationsMap={workspace.citations}
        citationIds={ch?.citationIds || []}
        badgeNum="02"
        boxTitle={`聊到「${shortName}」的知乎真实原帖`}
        page={p.page || 1}
        perPage={orient === "portrait" ? 4 : 3}
        orient={orient}
        onChangePage={(nextPage) => onUpdateSubParams({ page: nextPage })}
      />
    );

    return (
      <DualPlateSpread
        {...commonSpreadProps}
        subTitle={`对比详情 · ${shortName}`}
        halfLeftLabel="① 上半页 · 特点与防坑"
        halfRightLabel="② 下半页 · 关联知乎原帖"
        leftPlate={leftPlate}
        rightPlate={rightPlate}
      />
    );
  }

  // ==================== 5. 03 子页 B：过来人真话详情 (perspective-detail) ====================
  if (subType === "perspective-detail") {
    const persp = workspace.understand.feedbackPanel.perspectives || {
      dissuade: [],
      succeeded: []
    };
    const kind = p.kind === "succeeded" ? "succeeded" : "dissuade";
    const list = persp[kind] || [];
    const idx = Math.max(0, Math.min(list.length - 1, Number(p.idx) || 0));
    const cur = list[idx] || list[0];
    const oppositeList = kind === "dissuade" ? persp.succeeded || [] : persp.dissuade || [];
    const opp0 = oppositeList[0] || null;

    const leftPlate = (
      <div className="mod-card is-hero" style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
        <div style={{ minWidth: 0, maxWidth: "100%" }}>
          <div className="mod-head" style={{ marginBottom: "8px" }}>
            <div className="mod-head-left">
              <SectionOrderStamp num="01" tone="red" size="inner" />
              <h2 className="mod-title">{stripExampleTag(cur?.authorRole)}</h2>
            </div>
            <span className={`tag-pill ${kind === "dissuade" ? "is-red" : "is-green"}`}>
              {stripExampleTag(cur?.stanceTag)}
            </span>
          </div>

          <p
            style={{
              margin: "0 0 12px",
              fontFamily: "var(--font-serif)",
              fontSize: "13.5px",
              lineHeight: 1.54,
              color: "var(--ink)"
            }}
          >
            “{stripExampleTag(cur?.point)}”
          </p>

          {opp0 && (
            <div
              style={{
                padding: "8px 0",
                borderTop: "1px dashed var(--rule-soft)",
                borderBottom: "1px dashed var(--rule-soft)",
                fontSize: "12px",
                lineHeight: 1.46,
                color: "var(--ink-body)",
                marginBottom: "12px"
              }}
            >
              <strong>
                另一边的经验（{stripExampleTag(opp0.stanceTag)} · {stripExampleTag(opp0.authorRole)}
                ）：
              </strong>
              “{stripExampleTag(opp0.point)}”
            </div>
          )}

          <div>
            <div
              style={{
                fontSize: "12px",
                fontWeight: 800,
                color: "var(--ink)",
                marginBottom: "8px"
              }}
            >
              切换看看其他过来人原话：
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              {(persp.dissuade || []).map((d, i) => (
                <button
                  key={`dis-${i}`}
                  type="button"
                  className={`opt-pill-btn${kind === "dissuade" && i === idx ? " is-selected" : ""}`}
                  onClick={() => onUpdateSubParams({ kind: "dissuade", idx: i })}
                >
                  踩坑 {i + 1}：{stripExampleTag(d.authorRole).slice(0, 8)}
                </button>
              ))}
              {(persp.succeeded || []).map((s, i) => (
                <button
                  key={`suc-${i}`}
                  type="button"
                  className={`opt-pill-btn${kind === "succeeded" && i === idx ? " is-selected" : ""}`}
                  onClick={() => onUpdateSubParams({ kind: "succeeded", idx: i })}
                >
                  经验 {i + 1}：{stripExampleTag(s.authorRole).slice(0, 8)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "6px",
            minWidth: 0,
            paddingTop: "8px",
            borderTop: "1px solid var(--rule-soft)"
          }}
        >
          <button type="button" className="action-btn is-primary" onClick={onGoBack}>
            <ReturnArrowIcon />
            <span>返回 {copy.editionFullNames["03"]}</span>
          </button>
          <span className="num-tab" style={{ fontSize: "11.6px", color: "var(--ink-muted)" }}>
            对应知乎原帖 [{cur?.citationId || "C1"}]
          </span>
        </div>
      </div>
    );

    const rightPlate = (
      <AnswerListBox
        citationsMap={workspace.citations}
        citationIds={cur?.citationId ? [cur.citationId] : []}
        pinnedId={cur?.citationId || ""}
        badgeNum="02"
        boxTitle={`这条真话对应的知乎原帖 [${cur?.citationId || ""}]`}
        page={1}
        perPage={orient === "portrait" ? 4 : 3}
        orient={orient}
      />
    );

    return (
      <DualPlateSpread
        {...commonSpreadProps}
        subTitle={`过来人真话 · ${stripExampleTag(cur?.authorRole || "")}`}
        halfLeftLabel="① 上半页 · 观点对照"
        halfRightLabel="② 下半页 · 对应知乎原帖"
        leftPlate={leftPlate}
        rightPlate={rightPlate}
      />
    );
  }

  // ==================== 6. 04 子页：单步练习详情与三档时长 (course-node) ====================
  if (subType === "course-node") {
    const nodes = workspace.enter.knowledgeNodes || [];
    let idx = nodes.findIndex((n) => n.id === p.nodeId);
    if (idx === -1) idx = 0;
    const node = nodes[idx] || nodes[0];
    const stamped = Boolean(node && checkedNodeIds.has(node.id));
    const isCore = node?.priority === "core_80";

    const slotDefs: Array<{
      key: SessionDurationKey;
      icon: React.ReactNode;
      label: string;
    }> = [
      {
        key: "10min",
        icon: <BoltActionIcon />,
        label: "今天抽 10 分钟先干这件（碎片时间）"
      },
      {
        key: "30min",
        icon: <ClockTimeIcon />,
        label: "下班抽 30 分钟练这件（日常节奏）"
      },
      {
        key: "60min_plus",
        icon: <TargetGoalIcon />,
        label: "周末留 1 小时完整练一遍（整块时间）"
      }
    ];

    const prevNode = idx > 0 ? nodes[idx - 1] : null;
    const nextNode = idx < nodes.length - 1 ? nodes[idx + 1] : null;
    const nodeSummary =
      node?.summary ||
      `所属阶段：${stripExampleTag(node?.stageLabel)} · 单次建议约 ${node?.estimatedMinutes || 25} 分钟（右边附 ${node?.citationIds?.length || 0} 篇知乎过来人怎么练的原帖）。`;

    const leftPlate = (
      <div className="mod-card is-hero" style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
        <div style={{ minWidth: 0, maxWidth: "100%" }}>
          <div className="mod-head" style={{ marginBottom: "6px" }}>
            <div className="mod-head-left">
              <SectionOrderStamp num={`0${idx + 1}`} tone="red" size="inner" />
              <h2 className="mod-title">{stripExampleTag(node?.title)}</h2>
            </div>
            <span className={`tag-pill ${isCore ? "is-red" : ""}`}>
              {isCore ? "必做重点" : "进阶选练"}
            </span>
          </div>

          <p
            style={{
              margin: "0 0 10px",
              fontSize: "12.2px",
              lineHeight: 1.46,
              color: "var(--ink-body)"
            }}
          >
            {stripExampleTag(nodeSummary)}
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px", minWidth: 0 }}>
            {slotDefs.map((sd, sIdx) => {
              const active = fiveDim.sessionSlice === sd.key;
              const txt = stripExampleTag(node?.microActionByTime?.[sd.key] || "");
              return (
                <button
                  key={sd.key}
                  type="button"
                  className="click-row"
                  onClick={() => onUpdateFiveDim({ sessionSlice: sd.key })}
                  style={{
                    width: "100%",
                    minWidth: 0,
                    textAlign: "left",
                    padding: "7px 2px",
                    border: "none",
                    borderBottom: sIdx < 2 ? "1px dashed var(--rule-mid)" : "none",
                    background: "transparent"
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      gap: "6px",
                      minWidth: 0,
                      marginBottom: "3px"
                    }}
                  >
                    <strong
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                        minWidth: 0,
                        fontSize: "12.4px",
                        color: active ? "var(--seal-red)" : "var(--ink)"
                      }}
                    >
                      {sd.icon}
                      <span>{sd.label}</span>
                    </strong>
                    <span className={`tag-pill ${active ? "is-red" : ""}`} style={{ flexShrink: 0 }}>
                      {active ? "当前选中" : "点此切换"}
                    </span>
                  </div>
                  <div style={{ fontSize: "12px", lineHeight: 1.44, color: "var(--ink-body)" }}>
                    {txt}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "6px",
            minWidth: 0,
            paddingTop: "8px",
            borderTop: "1px solid var(--rule-soft)"
          }}
        >
          <button
            type="button"
            className={`action-btn cinnabar-stamp-btn ${
              stamped ? "is-primary is-stamped" : ""
            }${justStampedActive && stamped ? ` is-just-stamped-${justStampedSeq % 2}` : ""}`}
            onClick={() => {
              if (!node) return;
              if (!stamped) {
                if (stampTimerRef.current) window.clearTimeout(stampTimerRef.current);
                setJustStampedSeq((s) => s + 1);
                setJustStampedActive(true);
                stampTimerRef.current = window.setTimeout(() => {
                  setJustStampedActive(false);
                }, 560);
              } else {
                setJustStampedActive(false);
              }
              onToggleNodeCheckin(node.id);
            }}
          >
            <CinnabarSealIcon size={12} />
            <span>{stamped ? "已盖章打卡（点此取消）" : "盖朱砂章：这步我练完了"}</span>
          </button>

          <div style={{ display: "flex", gap: "6px" }}>
            <button
              type="button"
              className="action-btn is-ghost"
              disabled={!prevNode}
              onClick={() => prevNode && onUpdateSubParams({ nodeId: prevNode.id, page: 1 })}
            >
              <ArrowLeftIcon />
              <span>上一步</span>
            </button>
            <button
              type="button"
              className="action-btn is-ghost"
              disabled={!nextNode}
              onClick={() => nextNode && onUpdateSubParams({ nodeId: nextNode.id, page: 1 })}
            >
              <span>下一步</span>
              <ArrowRightIcon />
            </button>
          </div>
        </div>
      </div>
    );

    const rightPlate = (
      <AnswerListBox
        citationsMap={workspace.citations}
        citationIds={node?.citationIds || []}
        badgeNum="02"
        boxTitle="支撑这步练法的知乎真实原帖"
        page={p.page || 1}
        perPage={orient === "portrait" ? 4 : 3}
        orient={orient}
        onChangePage={(nextPage) => onUpdateSubParams({ page: nextPage })}
      />
    );

    return (
      <DualPlateSpread
        {...commonSpreadProps}
        subTitle={`第 ${idx + 1} 步怎么练`}
        halfLeftLabel="① 上半页 · 三档练习动作与打卡"
        halfRightLabel="② 下半页 · 过来人原帖参考"
        leftPlate={leftPlate}
        rightPlate={rightPlate}
      />
    );
  }

  // ==================== 7. 05 子页：装备/工具详情与原回答 (tool-proof) ====================
  if (subType === "tool-proof") {
    const tools = workspace.enter.domesticTools || [];
    const idx = Math.max(0, Math.min(tools.length - 1, Number(p.toolIdx) || 0));
    const t = tools[idx] || tools[0];
    const shortName = stripExampleTag(t?.name || "").split("（")[0];
    const isFree = t?.pricingTier === "free" || t?.pricingTier === "freemium";
    const priceDesc =
      t?.priceNote ||
      (t?.pricingTier === "free"
        ? "核心功能完全免费"
        : t?.pricingTier === "freemium"
          ? "日常基础免费够用"
          : "按需小额购买");

    const leftPlate = (
      <div className="mod-card is-hero" style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
        <div style={{ minWidth: 0, maxWidth: "100%" }}>
          <div className="mod-head" style={{ marginBottom: "8px" }}>
            <div className="mod-head-left">
              <SectionOrderStamp num="01" tone="red" size="inner" />
              <h2 className="mod-title">{stripExampleTag(t?.name)}</h2>
            </div>
            <span className={`tag-pill ${isFree ? "is-green" : "is-red"}`}>
              {isFree ? "免费起步" : "按需购入"}
            </span>
          </div>

          <div
            style={{
              padding: "6px 0 10px",
              borderBottom: "1px dashed var(--rule-mid)",
              fontSize: "12.5px",
              lineHeight: 1.65,
              color: "var(--ink-body)",
              marginBottom: "12px"
            }}
          >
            <div>
              <strong style={{ color: "var(--ink)" }}>怎么获取/使用：</strong>
              {stripExampleTag(t?.domesticAccess)}
            </div>
            <div>
              <strong style={{ color: "var(--ink)" }}>大概要花多少：</strong>
              {stripExampleTag(priceDesc)}
            </div>
            <div>
              <strong style={{ color: "var(--ink)" }}>好不好上手：</strong>
              {stripExampleTag(t?.difficulty)}
            </div>
            <div>
              <strong style={{ color: "var(--ink)" }}>主要拿来干嘛：</strong>
              {stripExampleTag(t?.bestFor)}
            </div>
            {t?.officialUrl && (
              <div style={{ marginTop: "4px", wordBreak: "break-all" }}>
                <a href={t.officialUrl} target="_blank" rel="noopener noreferrer">
                  打开官网/直达链接 ({t.officialUrl})
                  <ExtLinkIcon />
                </a>
              </div>
            )}
          </div>

          {tools.length > 1 && (
            <div>
              <div
                style={{
                  fontSize: "12px",
                  fontWeight: 800,
                  color: "var(--ink)",
                  marginBottom: "8px"
                }}
              >
                切换查看其他装备/工具：
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                {tools.map((item, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`opt-pill-btn${i === idx ? " is-selected" : ""}`}
                    onClick={() => onUpdateSubParams({ toolIdx: i, page: 1 })}
                  >
                    {stripExampleTag(item.name).split("（")[0]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "6px",
            minWidth: 0,
            paddingTop: "8px",
            borderTop: "1px solid var(--rule-soft)"
          }}
        >
          <button type="button" className="action-btn is-primary" onClick={onGoBack}>
            <ReturnArrowIcon />
            <span>返回 {copy.editionFullNames["05"]}</span>
          </button>
          <span style={{ fontSize: "11.6px", color: "var(--ink-muted)" }}>
            右边看推荐它的知乎原帖
          </span>
        </div>
      </div>
    );

    const rightPlate = (
      <AnswerListBox
        citationsMap={workspace.citations}
        citationIds={t?.citationIds || []}
        badgeNum="02"
        boxTitle={`聊到「${shortName}」的知乎真实原帖`}
        page={p.page || 1}
        perPage={orient === "portrait" ? 4 : 3}
        orient={orient}
        onChangePage={(nextPage) => onUpdateSubParams({ page: nextPage })}
      />
    );

    return (
      <DualPlateSpread
        {...commonSpreadProps}
        subTitle={`装备/工具 · ${shortName}`}
        halfLeftLabel="① 上半页 · 详情与切换"
        halfRightLabel="② 下半页 · 知乎实测原帖"
        leftPlate={leftPlate}
        rightPlate={rightPlate}
      />
    );
  }

  // ==================== 8. 全局子页：原声存根总室 (dossier-room，桌面横版单屏 8 篇，竖版每页精选 4 篇) ====================
  const isPortraitDossier = orient === "portrait";
  const allKeys = Object.keys(workspace.citations || {});
  const pinnedId = p.pinnedId || "";
  const kwLower = dossierKeyword.trim().toLowerCase();

  const orderedIds = useMemo(() => {
    let keys =
      pinnedId && allKeys.includes(pinnedId)
        ? [pinnedId, ...allKeys.filter((k) => k !== pinnedId)]
        : [...allKeys];

    if (kwLower) {
      keys = keys.filter((k) => {
        const c = workspace.citations[k];
        if (!c) return false;
        const hay = `${c.id} ${c.title} ${c.authorName} ${c.authorBadge} ${c.excerpt}`.toLowerCase();
        return hay.includes(kwLower);
      });
    }

    if (dossierSort === "upvotes") {
      keys.sort((a, b) => {
        if (a === pinnedId) return -1;
        if (b === pinnedId) return 1;
        return (workspace.citations[b]?.upvotes || 0) - (workspace.citations[a]?.upvotes || 0);
      });
    }

    return keys;
  }, [allKeys, dossierSort, kwLower, pinnedId, workspace.citations]);

  const perHalf = 4;
  const perSpread = isPortraitDossier ? 4 : perHalf * 2;
  const total = orderedIds.length;
  const rawTotal = allKeys.length;
  const totalPages = Math.max(1, Math.ceil(total / perSpread));
  const curPage = Math.max(1, Math.min(totalPages, Number(p.page) || 1));

  useEffect(() => {
    if (subType === "dossier-room") {
      onDossierTotalPagesChange?.(totalPages);
    }
  }, [onDossierTotalPagesChange, subType, totalPages]);

  const start = (curPage - 1) * perSpread;
  const leftIds = orderedIds.slice(start, start + perHalf);
  const rightIds = isPortraitDossier ? [] : orderedIds.slice(start + perHalf, start + perSpread);
  const safeDossierSearchUrl = buildSafeZhihuSearchUrlClient(`${workspace.meta.query} 经验 真实感受`);
  const aiBadge = getAiRefinementBadge(workspace.meta);

  const dossierFilterBar = rawTotal > 0 && (
    <div className="dossier-filter-strip" data-no-swipe="1">
      <div className="dossier-filter-pills">
        <button
          type="button"
          className={`dossier-filter-btn${dossierSort === "default" ? " is-active" : ""}`}
          onClick={() => {
            setDossierSort("default");
            if (curPage !== 1) onUpdateSubParams({ page: 1 });
          }}
        >
          全部 ({rawTotal})
        </button>
        <button
          type="button"
          className={`dossier-filter-btn${dossierSort === "upvotes" ? " is-active" : ""}`}
          onClick={() => {
            setDossierSort("upvotes");
            if (curPage !== 1) onUpdateSubParams({ page: 1 });
          }}
        >
          高赞优先
        </button>
      </div>
      <div className="dossier-filter-search">
        <input
          type="text"
          className="dossier-filter-input"
          value={dossierKeyword}
          onChange={(e) => {
            setDossierKeyword(e.target.value);
            if (curPage !== 1) onUpdateSubParams({ page: 1 });
          }}
          placeholder="筛关键词 / 答主名…"
          aria-label="在当前课题知乎原帖中按关键词或答主筛选"
        />
        {dossierKeyword && (
          <button
            type="button"
            className="dossier-filter-clear"
            onClick={() => {
              setDossierKeyword("");
              if (curPage !== 1) onUpdateSubParams({ page: 1 });
            }}
          >
            清空
          </button>
        )}
      </div>
      <span
        className={`ai-refinement-micro-badge is-${aiBadge.tone} desktop-only`}
        title={aiBadge.title}
        style={{ flexShrink: 0 }}
      >
        {kwLower ? `命中 ${total}/${rawTotal}` : aiBadge.label}
      </span>
    </div>
  );

  const pagerBar = (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "6px",
        minWidth: 0,
        padding: isPortraitDossier ? "10px 2px 0" : "4px 2px 0",
        borderTop: "1px solid var(--rule-soft)",
        flexShrink: 0
      }}
    >
      <button
        type="button"
        className="action-btn is-ghost"
        disabled={curPage <= 1}
        onClick={() => onUpdateSubParams({ page: curPage - 1 })}
      >
        <ArrowLeftIcon />
        <span>上一页</span>
      </button>
      <span className="num-tab" style={{ fontSize: "11.8px", fontWeight: 700, color: "var(--ink-muted)", textAlign: "center" }}>
        第 {curPage} / {totalPages} 页（共 {total} 篇知乎原帖）
      </span>
      <button
        type="button"
        className="action-btn is-ghost"
        disabled={curPage >= totalPages}
        onClick={() => onUpdateSubParams({ page: curPage + 1 })}
      >
        <span>下一页</span>
        <ArrowRightIcon />
      </button>
    </div>
  );

  const leftFooterNote = (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "6px",
        minWidth: 0,
        flexWrap: isPortraitDossier ? "wrap" : "nowrap",
        padding: isPortraitDossier ? "8px 2px 0" : "4px 2px 0",
        borderTop: "1px solid var(--rule-soft)",
        fontSize: "11.5px",
        color: "var(--ink-muted)",
        flexShrink: 0
      }}
    >
      <span style={{ minWidth: 0 }}>每篇存根均保留原始知乎链接，点击标题或「看知乎原帖」直达核验</span>
      <span className="num-tab" style={{ fontWeight: 700, color: "var(--ink)", flexShrink: 0 }}>
        {isPortraitDossier ? `每页 4 篇 · 共 ${total} 篇` : `单屏双栏 ${perSpread} 篇直排`}
      </span>
    </div>
  );

  const emptyDossierCard = (
    <div
      className="mod-card"
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        gap: "12px",
        padding: "16px 8px"
      }}
    >
      <HollowCinnabarSealSvg size={44} />
      <div style={{ fontSize: "13px", lineHeight: 1.56, color: "var(--ink-body)", maxWidth: "360px" }}>
        <strong style={{ color: "var(--seal-red)", display: "block", marginBottom: "4px" }}>
          当前冷门课题暂无已提取的知乎原帖存根
        </strong>
        <span>本刊坚持「有真帖不编数」，绝不伪造虚拟答主与假引文。</span>
      </div>
      <a
        className="action-btn is-primary"
        href={safeDossierSearchUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        <span>前往知乎站内检索「{stripExampleTag(workspace.meta.query)}」</span>
        <ExtLinkIcon />
      </a>
    </div>
  );

  const leftDossier = isPortraitDossier && rawTotal === 0 ? (
    emptyDossierCard
  ) : (
    <>
      {dossierFilterBar}
      <AnswerListBox
        citationsMap={workspace.citations}
        citationIds={leftIds}
        pinnedId={pinnedId}
        badgeNum="01"
        boxTitle={
          kwLower && leftIds.length === 0
            ? `未找到含「${dossierKeyword.trim()}」的知乎原帖`
            : pinnedId && curPage === 1 && !kwLower
              ? `当前查看原帖 [${pinnedId}] 及其他回答（第 ${start + 1}–${start + leftIds.length} 篇）`
              : leftIds.length > 0
                ? `知乎真实原帖（第 ${start + 1}–${start + leftIds.length} 篇）`
                : "知乎真实原帖存根（暂无已收录条目）"
        }
        page={1}
        perPage={perHalf}
        orient={orient}
        hidePager
      />
      {isPortraitDossier && totalPages > 1 && pagerBar}
      {leftFooterNote}
    </>
  );

  const rightDossier = (
    <>
      {rightIds.length > 0 ? (
        <AnswerListBox
          citationsMap={workspace.citations}
          citationIds={rightIds}
          pinnedId={pinnedId}
          badgeNum="02"
          boxTitle={`知乎真实原帖（第 ${start + perHalf + 1}–${start + perHalf + rightIds.length} 篇）`}
          page={1}
          perPage={perHalf}
          orient={orient}
          hidePager
        />
      ) : rawTotal === 0 ? (
        emptyDossierCard
      ) : total === 0 && kwLower ? (
        <div
          className="mod-card"
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: "8px"
          }}
        >
          <div style={{ fontSize: "12.8px", fontWeight: 700, color: "var(--ink-muted)" }}>
            没有匹配「{dossierKeyword.trim()}」的原帖摘录，可清空筛选词查看全部 {rawTotal} 篇。
          </div>
          <button
            type="button"
            className="action-btn is-ghost"
            onClick={() => setDossierKeyword("")}
          >
            清空关键词筛选
          </button>
        </div>
      ) : (
        <div
          className="mod-card"
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center"
          }}
        >
          <div style={{ fontSize: "13px", fontWeight: 700, color: "var(--ink-muted)" }}>
            当前话题共整理了{" "}
            <strong className="num-tab" style={{ color: "var(--seal-red)" }}>
              {total}
            </strong>{" "}
            篇知乎真实回答与专栏，已全部列出。
          </div>
        </div>
      )}
      {pagerBar}
    </>
  );

  const leftHalfRange =
    leftIds.length > 0 ? `${start + 1}-${start + leftIds.length}` : "1-4";
  const rightHalfRange =
    rightIds.length > 0
      ? `${start + perHalf + 1}-${start + perHalf + rightIds.length}`
      : `${start + perHalf + 1}-${start + perSpread}`;

  return (
    <DualPlateSpread
      {...commonSpreadProps}
      subTitle={`全部知乎原帖${pinnedId ? ` · 当前查看 [${pinnedId}]` : ""}`}
      halfLeftLabel={`① 上半页 · 知乎原帖 (${leftHalfRange})`}
      halfRightLabel={`② 下半页 · 知乎原帖 (${rightHalfRange})`}
      leftPlate={leftDossier}
      rightPlate={isPortraitDossier ? null : rightDossier}
    />
  );
};
