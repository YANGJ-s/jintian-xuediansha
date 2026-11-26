import React, { useEffect, useMemo, useState } from "react";
import type {
  BrandLogoKey,
  BroadsheetRouteState,
  CitationItem,
  HotTopicItem,
  OrientMode,
  PresetTopicKey,
  RecentTopicRecord,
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
  activateOnKey,
  BatchSwitchBtn,
  CitationBadges,
  DualPlateSpread,
  HatchedProgressBar,
  InlineZhihuPostCard,
  pickCitationBatch,
  SectionOrderStamp
} from "./双页对开印版骨架";

export interface Edition02StatsPageProps {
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
  workspaceReady = true,
  recentTopics = [],
  hotTopics = [],
  onCancelSearch,
  hasHistory,
  brandLogo,
  onOpenLogoPicker,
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
  const [viewportH, setViewportH] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerHeight : 900
  );
  const [leftBatchIdx, setLeftBatchIdx] = useState(0);
  const [rightBatchIdx, setRightBatchIdx] = useState(0);

  useEffect(() => {
    const syncHeight = () => setViewportH(window.innerHeight);
    syncHeight();
    window.addEventListener("resize", syncHeight);
    return () => window.removeEventListener("resize", syncHeight);
  }, []);

  useEffect(() => {
    setLeftBatchIdx(0);
    setRightBatchIdx(0);
  }, [workspace.meta.topicId, workspace.meta.query]);

  const isShortDesktop = orient !== "portrait" && viewportH <= 855;
  const isTallDesktop = orient !== "portrait" && viewportH >= 980;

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
  const safeUseSearchUrl = buildSafeZhihuSearchUrlClient(`${workspace.meta.query} 学习用途 入门经验`);

  // 按分桶槽位交替编排优先 citationIds，使第 1 组严格命中各桶原帖，后续组无重样遍历全池
  const {
    usePostsByBucket,
    safeLeftBatchIdx,
    totalLeftBatches,
    painPostsByBucket,
    costPosts,
    safeRightBatchIdx,
    totalRightBatches
  } = useMemo(() => {
    const citationsMap = workspace.citations || {};
    const totalPoolCount = Object.keys(citationsMap).length;
    const uMap: Record<string, CitationItem[]> = {};
    const pMap: Record<string, CitationItem[]> = {};

    if (totalPoolCount === 0) {
      return {
        usePostsByBucket: uMap,
        safeLeftBatchIdx: 0,
        totalLeftBatches: 1,
        painPostsByBucket: pMap,
        costPosts: [] as CitationItem[],
        safeRightBatchIdx: 0,
        totalRightBatches: 1
      };
    }

    const buildInterleavedOrder = (
      groups: Array<{ ids: Array<string | undefined | null>; want: number }>,
      excludeIds: string[] = []
    ): string[] => {
      const excl = new Set(excludeIds.filter(Boolean));
      const seen = new Set<string>(excl);
      const validGroups = groups.map((g) => ({
        want: g.want,
        cursor: 0,
        ids: (g.ids || []).filter((id): id is string => Boolean(id && citationsMap[id] && !excl.has(id)))
      }));
      const sortedFallback = Object.values(citationsMap)
        .sort((a, b) => (b.upvotes || 0) - (a.upvotes || 0))
        .map((c) => c.id)
        .filter((id) => !excl.has(id));
      let fbCursor = 0;
      const out: string[] = [];
      const targetTotal = sortedFallback.length;

      let guard = 0;
      while (out.length < targetTotal && guard < targetTotal + 8) {
        guard += 1;
        let addedInRound = false;
        for (const g of validGroups) {
          let picked = 0;
          while (picked < g.want && g.cursor < g.ids.length) {
            const cid = g.ids[g.cursor++];
            if (!seen.has(cid)) {
              seen.add(cid);
              out.push(cid);
              picked += 1;
              addedInRound = true;
            }
          }
          while (picked < g.want && fbCursor < sortedFallback.length) {
            const cid = sortedFallback[fbCursor++];
            if (!seen.has(cid)) {
              seen.add(cid);
              out.push(cid);
              picked += 1;
              addedInRound = true;
            }
          }
        }
        if (!addedInRound) break;
      }
      return out;
    };

    const distributeSlice = (
      items: CitationItem[],
      groups: Array<{ key: string; want: number }>
    ): Record<string, CitationItem[]> => {
      const res: Record<string, CitationItem[]> = {};
      groups.forEach((g) => {
        res[g.key] = [];
      });
      const totalWanted = groups.reduce((acc, g) => acc + g.want, 0);
      if (items.length === 0 || totalWanted === 0) return res;

      if (items.length >= totalWanted) {
        let offset = 0;
        for (const g of groups) {
          res[g.key] = items.slice(offset, offset + g.want);
          offset += g.want;
        }
      } else {
        // 样本极少时轮询均分，避免首桶独占导致后续桶空白
        let idx = 0;
        let loopGuard = 0;
        while (idx < items.length && loopGuard < items.length * 4) {
          loopGuard += 1;
          for (const g of groups) {
            if (idx >= items.length) break;
            if (res[g.key].length < g.want) {
              res[g.key].push(items[idx++]);
            }
          }
        }
      }
      return res;
    };

    // 1. 左页：各用途桶篇数规划（标准桌面 7–8 篇，矮屏桌面每桶 2 篇，竖屏仅 Top 2 桶挂 1 篇精简代表帖）
    const visibleUse = useBuckets.slice(0, 4);
    const useGroups = visibleUse.map((b, idx) => {
      let want = 2;
      if (orient === "portrait") {
        want = idx < 2 ? 1 : 0;
      } else if (isShortDesktop) {
        want = 2;
      } else {
        // 标准桌面（1440×900 / 1920×1080）
        if (visibleUse.length === 1) want = 4;
        else if (visibleUse.length === 2) want = 4;
        else if (visibleUse.length === 3) want = idx < 2 ? 3 : 2; // 3 + 3 + 2 = 8 篇
        else want = 2; // 4 × 2 = 8 篇
      }
      return { key: b.id, ids: b.citationIds || [], want };
    });

    const totalLeftSlots = useGroups.reduce((acc, g) => acc + g.want, 0);
    const leftOrder = buildInterleavedOrder(useGroups);
    const leftBatch =
      totalLeftSlots > 0
        ? pickCitationBatch(citationsMap, leftOrder, leftBatchIdx, totalLeftSlots)
        : { items: [], safeBatchIdx: 0, totalBatches: 1, totalPool: 0 };

    const assignedUse = distributeSlice(leftBatch.items, useGroups);
    Object.assign(uMap, assignedUse);

    // 2. 右页：4 个踩坑项 + 底部花费/时长真帖（标准桌面 4×2 + 2 = 10 篇，竖屏 Top 2 桶各 1 篇 + 花费 1 篇）
    const visiblePain = painBuckets.slice(0, 4);
    const painGroups = visiblePain.map((b, idx) => {
      let want = 1;
      if (orient === "portrait") {
        want = idx < 2 ? 1 : 0;
      } else if (isShortDesktop) {
        want = visiblePain.length <= 2 ? 2 : idx < 2 ? 2 : 1; // 矮屏 2+2+1+1 = 6 篇，严守 800px 零溢出
      } else {
        want = 2; // 标准桌面 4 × 2 = 8 篇
      }
      return { key: b.id, ids: b.citationIds || [], want };
    });

    const costWant = orient === "portrait" ? 1 : 2;
    const rightAllGroups = [
      ...painGroups,
      ...(costWant > 0
        ? [{ key: "__cost__", ids: cd?.citationIds || [], want: costWant }]
        : [])
    ];
    const totalRightSlots = rightAllGroups.reduce((acc, g) => acc + g.want, 0);

    // 若总池充足，自动排除左页当前展示的原帖，实现跨页 18 篇 100% 零重复
    const leftShownIds = leftBatch.items.map((c) => c.id);
    const rightExclude =
      totalPoolCount >= totalLeftSlots + totalRightSlots
        ? leftShownIds
        : totalPoolCount > totalRightSlots
          ? leftShownIds.slice(0, totalPoolCount - totalRightSlots)
          : [];

    const rightOrder = buildInterleavedOrder(rightAllGroups, rightExclude);
    const rightBatch =
      totalRightSlots > 0
        ? pickCitationBatch(citationsMap, rightOrder, rightBatchIdx, totalRightSlots, rightExclude)
        : { items: [], safeBatchIdx: 0, totalBatches: 1, totalPool: 0 };

    const assignedRight = distributeSlice(rightBatch.items, rightAllGroups);
    visiblePain.forEach((b) => {
      pMap[b.id] = assignedRight[b.id] || [];
    });
    const cPosts = assignedRight["__cost__"] || [];

    return {
      usePostsByBucket: uMap,
      safeLeftBatchIdx: leftBatch.safeBatchIdx,
      totalLeftBatches: leftBatch.totalBatches,
      painPostsByBucket: pMap,
      costPosts: cPosts,
      safeRightBatchIdx: rightBatch.safeBatchIdx,
      totalRightBatches: rightBatch.totalBatches
    };
  }, [
    cd?.citationIds,
    isShortDesktop,
    leftBatchIdx,
    orient,
    painBuckets,
    rightBatchIdx,
    useBuckets,
    workspace.citations
  ]);

  const visibleUseBuckets = useBuckets.slice(0, 4);
  const visiblePainBuckets = painBuckets.slice(0, 4);
  const manyPains = visiblePainBuckets.length >= 2 && orient !== "portrait";

  const leftPlate = (
    <div
      className="mod-card"
      style={{ flex: 1, justifyContent: "space-between", gap: isShortDesktop ? "5px" : "7px" }}
      data-cc-zone="ed02-use"
    >
      <div className="mod-head">
        <div className="mod-head-left">
          <SectionOrderStamp num="01" tone="red" size="inner" />
          <h2 className="mod-title">大家学它主要图啥？</h2>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
          {orient !== "portrait" && (
            <span className="tag-pill is-blue num-tab">来自 {uc.sampleSize} 篇知乎真帖</span>
          )}
          <BatchSwitchBtn
            batchIdx={safeLeftBatchIdx}
            totalBatches={totalLeftBatches}
            shortLabel
            onSwitch={() => setLeftBatchIdx((prev) => prev + 1)}
          />
          {orient === "portrait" && totalLeftBatches <= 1 && (
            <span className="tag-pill is-blue num-tab">{uc.sampleSize} 篇真帖</span>
          )}
        </div>
      </div>

      {visibleUseBuckets.length > 0 ? (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-start",
            gap: orient === "portrait" ? "10px" : isShortDesktop ? "5px" : isTallDesktop ? "10px" : "7px"
          }}
        >
          {visibleUseBuckets.map((b, idx) => {
            const bPosts = usePostsByBucket[b.id] || [];
            const isLast = idx === visibleUseBuckets.length - 1;
            const useTwoColPosts = orient !== "portrait" && bPosts.length >= 2;

            return (
              <div
                key={b.id}
                className="bar-chart-item click-row"
                style={{
                  flex: orient === "portrait" ? undefined : 1,
                  minHeight: 0,
                  justifyContent: "flex-start",
                  padding: orient === "portrait" ? "6px 0 12px" : isShortDesktop ? "2px 0 4px" : "3px 0 6px",
                  gap: orient === "portrait" ? "7px" : isShortDesktop ? "3px" : isTallDesktop ? "6px" : "4px",
                  borderBottom: isLast ? "none" : "1px dashed var(--rule-soft)"
                }}
                tabIndex={0}
                role="button"
                data-drill-bucket="use"
                data-bucket-id={b.id}
                onClick={() => onDrillBucket("use", b.id)}
                onKeyDown={activateOnKey(() => onDrillBucket("use", b.id))}
              >
                <div className="bar-chart-top">
                  <span className="bar-chart-label" style={{ fontSize: orient === "portrait" ? "13.5px" : "12.4px" }}>
                    <span
                      className="editorial-step-num is-ink"
                      style={{ fontSize: "17px", minWidth: "19px", marginRight: "5px" }}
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
                      {b.percent}% <span className="drill-cue-arrow" aria-hidden="true">▸</span>
                    </span>
                  </div>
                </div>

                <HatchedProgressBar percent={b.percent} tone="blue" />

                {bPosts.length > 0 && (
                  <div
                    style={
                      useTwoColPosts
                        ? {
                            display: "grid",
                            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                            gap: isShortDesktop ? "4px 10px" : isTallDesktop ? "7px 14px" : "5px 12px",
                            paddingTop: "2px"
                          }
                        : {
                            display: "flex",
                            flexDirection: "column",
                            gap: orient === "portrait" ? "12px" : "4px",
                            paddingTop: "2px"
                          }
                    }
                  >
                    {bPosts.map((cite, pIdx) => {
                      const spanFullRow =
                        useTwoColPosts && bPosts.length % 2 === 1 && pIdx === bPosts.length - 1;
                      const lineClamp: 1 | 2 | 3 =
                        orient === "portrait"
                          ? 2
                          : isShortDesktop
                            ? 1
                            : isTallDesktop
                              ? spanFullRow
                                ? 3
                                : 2
                              : spanFullRow || bPosts.length === 2
                                ? 2
                                : 1;

                      return (
                        <div
                          key={cite.id}
                          style={spanFullRow ? { gridColumn: "1 / -1", minWidth: 0 } : { minWidth: 0 }}
                        >
                          <InlineZhihuPostCard
                            citation={cite}
                            tone="default"
                            linkLabel="原帖"
                            compact={orient !== "portrait"}
                            hideTitle={orient === "portrait" || !spanFullRow}
                            maxLines={lineClamp}
                            staggerIdx={idx + pIdx}
                            batchSeq={leftBatchIdx}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="honest-empty-box" style={{ margin: "auto 0" }}>
          <HollowCinnabarSealSvg size={38} />
          <div style={{ fontSize: "11.6px", lineHeight: 1.4 }}>
            <strong
              style={{
                color: "var(--seal-red)",
                fontSize: "12.5px",
                display: "block",
                marginBottom: "2px"
              }}
            >
              样本暂缺 · 暂无足够知乎讨论归类用途占比
            </strong>
            <div style={{ color: "var(--ink-body)", marginBottom: "3px" }}>
              当前冷门课题尚未检索到有效回答样本，我们坚持零捏造，不生成虚假比例条。
            </div>
            <a href={safeUseSearchUrl} target="_blank" rel="noopener noreferrer">
              <span>去知乎检索「{stripExampleTag(workspace.meta.query)}」相关讨论</span>
              <ExtLinkIcon />
            </a>
          </div>
        </div>
      )}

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

  const rightPlate = (
    <>
      <div
        className="mod-card"
        style={{ flex: 1, minHeight: 0, justifyContent: "flex-start", gap: isShortDesktop ? "5px" : "7px" }}
        data-cc-zone="ed02-pain"
      >
        <div className="mod-head">
          <div className="mod-head-left">
            <SectionOrderStamp num="02" tone="ink" size="inner" />
            <h3 className="mod-title">新手最常栽的坑</h3>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
            {orient !== "portrait" && (
              <span className="tag-pill is-red num-tab">过来人高频防坑提醒</span>
            )}
            <BatchSwitchBtn
              batchIdx={safeRightBatchIdx}
              totalBatches={totalRightBatches}
              shortLabel
              onSwitch={() => setRightBatchIdx((prev) => prev + 1)}
            />
            {orient === "portrait" && totalRightBatches <= 1 && (
              <span className="tag-pill is-red num-tab">高频防坑提醒</span>
            )}
          </div>
        </div>

        {visiblePainBuckets.length > 0 ? (
          <div
            style={
              manyPains
                ? {
                    flex: 1,
                    minHeight: 0,
                    display: "grid",
                    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                    gridTemplateRows:
                      visiblePainBuckets.length >= 3
                        ? "repeat(2, minmax(0, 1fr))"
                        : "minmax(0, 1fr)",
                    gap: isShortDesktop ? "6px 14px" : isTallDesktop ? "12px 18px" : "8px 16px",
                    alignContent: "stretch",
                    alignItems: "stretch"
                  }
                : {
                    flex: 1,
                    minHeight: 0,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "flex-start",
                    gap: orient === "portrait" ? "10px" : "6px"
                  }
            }
          >
            {visiblePainBuckets.map((b, idx) => {
              const pPosts = painPostsByBucket[b.id] || [];
              const isBottomGridRow =
                manyPains && visiblePainBuckets.length >= 3 ? idx >= 2 : manyPains;
              const isLastPortrait = !manyPains && idx === visiblePainBuckets.length - 1;

              return (
                <div
                  key={b.id}
                  className="bar-chart-item click-row"
                  style={{
                    minHeight: 0,
                    justifyContent: "flex-start",
                    padding: orient === "portrait" ? "6px 0 12px" : isShortDesktop ? "2px 0 4px" : "2px 0 6px",
                    gap: orient === "portrait" ? "7px" : isShortDesktop ? "3px" : isTallDesktop ? "6px" : "4px",
                    borderBottom:
                      isBottomGridRow || isLastPortrait ? "none" : "1px dashed var(--rule-soft)"
                  }}
                  tabIndex={0}
                  role="button"
                  data-drill-bucket="pain"
                  data-bucket-id={b.id}
                  onClick={() => onDrillBucket("pain", b.id)}
                  onKeyDown={activateOnKey(() => onDrillBucket("pain", b.id))}
                >
                  <div className="bar-chart-top">
                    <span className="bar-chart-label" style={{ fontSize: orient === "portrait" ? "13.5px" : "12.2px" }}>
                      <span
                        className="editorial-step-num"
                        style={{ fontSize: "17px", minWidth: "18px", marginRight: "5px" }}
                      >
                        {idx + 1}.
                      </span>
                      {conciseClause(b.label, manyPains ? 17 : 26)}
                    </span>
                    <span className="bar-chart-pct" style={{ color: "var(--seal-red)" }}>
                      {b.percent}% <span className="drill-cue-arrow" aria-hidden="true">▸</span>
                    </span>
                  </div>

                  <HatchedProgressBar percent={b.percent} tone="pain" />

                  {pPosts.length > 0 && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: orient === "portrait" ? "12px" : isShortDesktop ? "3px" : isTallDesktop ? "6px" : "4px",
                        paddingTop: "2px"
                      }}
                    >
                      {pPosts.map((cite, pIdx) => (
                        <InlineZhihuPostCard
                          key={cite.id}
                          citation={cite}
                          tone="warm"
                          linkLabel="原帖"
                          compact={orient !== "portrait"}
                          hideTitle
                          maxLines={orient === "portrait" ? 2 : isTallDesktop ? 2 : 1}
                          staggerIdx={idx + pIdx}
                          batchSeq={rightBatchIdx}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="honest-empty-box" style={{ margin: "auto 0" }}>
            <HollowCinnabarSealSvg size={38} />
            <div style={{ fontSize: "11.6px", lineHeight: 1.4 }}>
              <strong
                style={{
                  color: "var(--seal-red)",
                  fontSize: "12.5px",
                  display: "block",
                  marginBottom: "2px"
                }}
              >
                样本暂缺 · 未提取到高频踩坑统计
              </strong>
              <div style={{ color: "var(--ink-body)" }}>
                知乎站内暂无该课题的集中劝退或踩坑样本，不做主观臆测。
              </div>
            </div>
          </div>
        )}
      </div>

      <div
        className="mod-card"
        style={{ flexShrink: 0, gap: isShortDesktop ? "4px" : "6px" }}
        data-cc-zone="ed02-cost"
      >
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
              <span className="bare-kpi-val" style={{ fontSize: isShortDesktop ? "18px" : "20px" }}>
                {extractMoneyHeadline(cd.moneyRangeText)}
              </span>
              <span
                style={{
                  fontSize: "11.5px",
                  lineHeight: 1.32,
                  color: "var(--ink-body)",
                  display: "-webkit-box",
                  WebkitLineClamp: isShortDesktop ? 1 : 2,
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
              <span
                className="bare-kpi-val is-accent"
                style={{ fontSize: isShortDesktop ? "18px" : "20px" }}
              >
                {cd.durationHoursMin && cd.durationHoursMax
                  ? `${cd.durationHoursMin}–${cd.durationHoursMax} 小时`
                  : "按周渐进上手"}
              </span>
              <span
                style={{
                  fontSize: "11.5px",
                  lineHeight: 1.32,
                  color: "var(--ink-body)",
                  display: "-webkit-box",
                  WebkitLineClamp: isShortDesktop ? 1 : 2,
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

        {costPosts.length > 0 && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: orient === "portrait" ? "1fr" : "repeat(2, minmax(0, 1fr))",
              gap: orient === "portrait" ? "12px" : isShortDesktop ? "10px" : "14px",
              paddingTop: orient === "portrait" ? "8px" : isShortDesktop ? "4px" : "6px",
              borderTop: "1px dashed var(--rule-soft)"
            }}
            data-ed02-cost-quotes="1"
          >
            {costPosts.map((cite, cIdx) => (
              <div
                key={cite.id}
                className="click-row drill-post-wrap"
                role="button"
                tabIndex={0}
                style={{ minWidth: 0 }}
                onClick={() => onOpenCitation(cite.id)}
                onKeyDown={activateOnKey(() => onOpenCitation(cite.id))}
              >
                <InlineZhihuPostCard
                  citation={cite}
                  tone={cIdx === 0 ? "default" : "sage"}
                  tagText={cIdx === 0 ? "花费实测" : "周期实录"}
                  linkLabel="原帖"
                  compact={orient !== "portrait"}
                  hideTitle
                  maxLines={orient === "portrait" ? 2 : isTallDesktop ? 2 : 1}
                  staggerIdx={cIdx}
                  batchSeq={rightBatchIdx}
                />
              </div>
            ))}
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
      workspaceReady={workspaceReady}
      recentTopics={recentTopics}
      hotTopics={hotTopics}
      onCancelSearch={onCancelSearch}
      hasHistory={hasHistory}
      brandLogo={brandLogo}
      onOpenLogoPicker={onOpenLogoPicker}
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
