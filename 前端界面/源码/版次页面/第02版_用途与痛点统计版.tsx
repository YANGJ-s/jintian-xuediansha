import React, { useMemo } from "react";
import type {
  BroadsheetRouteState,
  CitationItem,
  OrientMode,
  PresetTopicKey,
  TopicWorkspace
} from "../数据类型/专刊契约";
import {
  ClockTimeIcon,
  ExtLinkIcon,
  HollowCinnabarSealSvg,
  WalletCostIcon
} from "../样式与资源/内联矢量印章与图标";
import {
  calcChartPercents,
  conciseClause,
  extractMoneyHeadline,
  stripExampleTag
} from "../状态管理/本地定制与计量引擎";
import { buildSafeZhihuSearchUrlClient } from "../状态管理/专刊数据适配器";
import {
  CitationBadges,
  DualPlateSpread,
  HatchedProgressBar,
  InlineZhihuPostCard,
  pickDistinctCitations,
  SectionOrderStamp
} from "./双页对开印版骨架";

export interface Edition02StatsPageProps {
  workspace: TopicWorkspace;
  route: BroadsheetRouteState;
  orient: OrientMode;
  topicKey: PresetTopicKey;
  coldQuery: string;
  isSearching?: boolean;
  hasHistory: boolean;
  onJumpHome: () => void;
  onGoBack: () => void;
  onSetPortraitHalf: (half: "left" | "right") => void;
  onSetSubTab05: (tab: "A" | "B") => void;
  onSubmitSearchQuery: (q: string) => void;
  onSelectPresetTopic: (key: PresetTopicKey, customQuery?: string) => void;
  onOpenNewsstand: () => void;
  onDrillBucket: (kind: "use" | "pain", bucketId: string) => void;
  onOpenCitation: (cid: string) => void;
}

export const Edition02StatsPage: React.FC<Edition02StatsPageProps> = ({
  workspace,
  route,
  orient,
  topicKey,
  coldQuery,
  isSearching = false,
  hasHistory,
  onJumpHome,
  onGoBack,
  onSetPortraitHalf,
  onSetSubTab05,
  onSubmitSearchQuery,
  onSelectPresetTopic,
  onOpenNewsstand,
  onDrillBucket,
  onOpenCitation
}) => {
  const uc = workspace.understand.useCasesChart;
  const fb = workspace.understand.feedbackPanel;
  const pp = fb.painPointsChart;
  const cd = fb.costAndDuration;

  const useBuckets = useMemo(
    () => calcChartPercents(uc, workspace.citations),
    [uc, workspace.citations]
  );

  const painBuckets = useMemo(
    () => calcChartPercents(pp, workspace.citations),
    [pp, workspace.citations]
  );

  const safeSearchUrl = buildSafeZhihuSearchUrlClient(`${workspace.meta.query} 花费 多久入门`);

  // 为每个用途桶与踩坑桶去重分配 1–2 篇真实答主原帖（全版合计 6–8 篇）
  const { usePostsByBucket, painPostsByBucket } = useMemo(() => {
    const usedIds: string[] = [];
    const uMap: Record<string, CitationItem[]> = {};
    const pMap: Record<string, CitationItem[]> = {};

    const visibleUse = useBuckets.slice(0, 4);
    visibleUse.forEach((b, idx) => {
      const want =
        orient === "portrait"
          ? idx === 0 && visibleUse.length <= 2
            ? 2
            : 1
          : visibleUse.length <= 2
            ? 2
            : idx === 0
              ? 2
              : 1;
      const picked = pickDistinctCitations(workspace.citations, b.citationIds, want, usedIds);
      picked.forEach((c) => usedIds.push(c.id));
      uMap[b.id] = picked;
    });

    const visiblePain = painBuckets.slice(0, 4);
    visiblePain.forEach((b, idx) => {
      const want =
        orient === "portrait"
          ? 1
          : visiblePain.length <= 2
            ? 2
            : visiblePain.length === 3 && idx === 0
              ? 2
              : 1;
      const picked = pickDistinctCitations(workspace.citations, b.citationIds, want, usedIds);
      picked.forEach((c) => usedIds.push(c.id));
      pMap[b.id] = picked;
    });

    return { usePostsByBucket: uMap, painPostsByBucket: pMap };
  }, [orient, painBuckets, useBuckets, workspace.citations]);

  const leftPlate = (
    <div
      className="mod-card"
      style={{ flex: 1, justifyContent: "space-between", gap: "8px" }}
      data-cc-zone="ed02-use"
    >
      <div className="mod-head">
        <div className="mod-head-left">
          <SectionOrderStamp num="01" tone="red" size="inner" />
          <h2 className="mod-title">大家学它主要图啥？</h2>
        </div>
        <span className="tag-pill is-blue num-tab">来自 {uc.sampleSize} 篇知乎真帖</span>
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: "8px"
        }}
      >
        {useBuckets.slice(0, 4).map((b, idx) => {
          const bPosts = usePostsByBucket[b.id] || [];
          const isLast = idx === Math.min(3, useBuckets.length - 1);

          return (
            <div
              key={b.id}
              className="bar-chart-item click-row"
              style={{
                flex: 1,
                justifyContent: "space-between",
                padding: "4px 0 6px",
                gap: "4px",
                borderBottom: isLast ? "none" : "1px dashed var(--rule-soft)"
              }}
              tabIndex={0}
              role="button"
              data-drill-bucket="use"
              data-bucket-id={b.id}
              onClick={() => onDrillBucket("use", b.id)}
            >
              <div className="bar-chart-top">
                <span className="bar-chart-label" style={{ fontSize: "12.5px" }}>
                  <span
                    className="editorial-step-num is-ink"
                    style={{ fontSize: "18px", minWidth: "20px", marginRight: "5px" }}
                  >
                    {idx + 1}.
                  </span>
                  {stripExampleTag(b.label)}
                </span>
                <div style={{ display: "flex", alignItems: "baseline", gap: "6px", flexShrink: 0 }}>
                  <span className="num-tab" style={{ fontSize: "11.5px", color: "var(--ink-muted)" }}>
                    {b.hitCount}/{uc.sampleSize}篇
                  </span>
                  <span className="bar-chart-pct" style={{ color: "var(--steel-blue)" }}>
                    {b.percent}%
                  </span>
                </div>
              </div>

              <HatchedProgressBar percent={b.percent} tone="blue" />

              {bPosts.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "5px",
                    paddingTop: "2px"
                  }}
                >
                  {bPosts.map((cite) => (
                    <InlineZhihuPostCard
                      key={cite.id}
                      citation={cite}
                      tone="default"
                      linkLabel="原帖"
                      compact
                      hideTitle={orient === "portrait" || bPosts.length > 1}
                      maxLines={orient === "portrait" ? 1 : 2}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div
        style={{
          paddingTop: "5px",
          borderTop: "1px solid var(--rule-soft)",
          fontSize: "11.5px",
          color: "var(--ink-muted)",
          flexShrink: 0
        }}
      >
        统计口径：按每篇知乎回答的核心方向实时计比，点任意条目可展开全部命中原帖。
      </div>
    </div>
  );

  const manyPains = painBuckets.length >= 3 && orient !== "portrait";

  const rightPlate = (
    <>
      <div
        className="mod-card"
        style={{ flex: 1, justifyContent: "space-between", gap: "7px" }}
        data-cc-zone="ed02-pain"
      >
        <div className="mod-head">
          <div className="mod-head-left">
            <SectionOrderStamp num="02" tone="ink" size="inner" />
            <h3 className="mod-title">新手最常栽的坑</h3>
          </div>
          <span className="tag-pill is-red num-tab">过来人高频防坑提醒</span>
        </div>

        <div
          style={
            manyPains
              ? {
                  flex: 1,
                  minHeight: 0,
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: "10px 18px",
                  alignContent: "space-between"
                }
              : {
                  flex: 1,
                  minHeight: 0,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "7px"
                }
          }
        >
          {painBuckets.slice(0, 4).map((b, idx) => {
            const pPosts = painPostsByBucket[b.id] || [];
            return (
              <div
                key={b.id}
                className="bar-chart-item click-row"
                style={{
                  justifyContent: "space-between",
                  padding: "3px 0 6px",
                  gap: "4px",
                  borderBottom: "1px dashed var(--rule-soft)"
                }}
                tabIndex={0}
                role="button"
                data-drill-bucket="pain"
                data-bucket-id={b.id}
                onClick={() => onDrillBucket("pain", b.id)}
              >
                <div className="bar-chart-top">
                  <span className="bar-chart-label" style={{ fontSize: "12.2px" }}>
                    <span
                      className="editorial-step-num"
                      style={{ fontSize: "18px", minWidth: "18px", marginRight: "5px" }}
                    >
                      {idx + 1}.
                    </span>
                    {conciseClause(b.label, manyPains ? 17 : 26)}
                  </span>
                  <span className="bar-chart-pct" style={{ color: "var(--seal-red)" }}>
                    {b.percent}%
                  </span>
                </div>

                <HatchedProgressBar percent={b.percent} tone="pain" />

                {pPosts.map((cite) => (
                  <InlineZhihuPostCard
                    key={cite.id}
                    citation={cite}
                    tone="warm"
                    linkLabel="原帖"
                    compact
                    hideTitle
                    maxLines={orient === "portrait" ? 1 : 2}
                  />
                ))}
              </div>
            );
          })}
        </div>
      </div>

      <div className="mod-card" style={{ flexShrink: 0, gap: "6px" }} data-cc-zone="ed02-cost">
        <div className="mod-head">
          <div className="mod-head-left">
            <SectionOrderStamp num="03" tone="ink" size="inner" />
            <h3 className="mod-title">大概要花多少钱 &amp; 练多久能上道</h3>
          </div>
          <div>
            <CitationBadges ids={cd?.citationIds || []} onOpenCitation={onOpenCitation} />
          </div>
        </div>

        {cd && cd.isAvailable ? (
          <div className="bare-kpi-strip is-2col" style={{ borderTop: "none", paddingBottom: "2px" }}>
            <div className="bare-kpi-cell">
              <span className="bare-kpi-label">
                <WalletCostIcon /> 大概要花多少钱
              </span>
              <span className="bare-kpi-val" style={{ fontSize: "20px" }}>
                {extractMoneyHeadline(cd.moneyRangeText)}
              </span>
              <span
                style={{
                  fontSize: "11.5px",
                  lineHeight: 1.34,
                  color: "var(--ink-body)",
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden"
                }}
              >
                {stripExampleTag(cd.moneyRangeText)}
              </span>
            </div>

            <div className="bare-kpi-cell">
              <span className="bare-kpi-label">
                <ClockTimeIcon /> 练多久能上道
              </span>
              <span className="bare-kpi-val is-accent" style={{ fontSize: "20px" }}>
                {cd.durationHoursMin && cd.durationHoursMax
                  ? `${cd.durationHoursMin}–${cd.durationHoursMax} 小时`
                  : "按周渐进上手"}
              </span>
              <span
                style={{
                  fontSize: "11.5px",
                  lineHeight: 1.34,
                  color: "var(--ink-body)",
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden"
                }}
              >
                {stripExampleTag(cd.durationNote)}
              </span>
            </div>
          </div>
        ) : (
          <div className="honest-empty-box">
            <HollowCinnabarSealSvg size={40} />
            <div style={{ fontSize: "11.6px", lineHeight: 1.38 }}>
              <strong
                style={{
                  color: "var(--seal-red)",
                  fontSize: "12.5px",
                  display: "block",
                  marginBottom: "2px"
                }}
              >
                样本暂缺 · 不瞎编花费与时长数字
              </strong>
              <div style={{ color: "var(--ink-body)", marginBottom: "3px" }}>
                当前检索到的帖子没有形成统一的花费或学时数字，我们宁可留白也不替你乱估。
              </div>
              <a href={safeSearchUrl} target="_blank" rel="noopener noreferrer">
                <span>去知乎搜「{stripExampleTag(workspace.meta.query)}」真实花费</span>
                <ExtLinkIcon />
              </a>
            </div>
          </div>
        )}
      </div>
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
      halfLeftLabel="① 上半页 · 大家学它主要图啥"
      halfRightLabel="② 下半页 · 新手常栽的坑与花费"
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
