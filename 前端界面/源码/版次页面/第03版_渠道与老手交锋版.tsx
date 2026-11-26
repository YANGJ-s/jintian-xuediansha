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
  ArrowRightIcon,
  CheckTickIcon,
  ExtLinkIcon,
  HollowCinnabarSealSvg,
  WarnTriangleIcon
} from "../样式与资源/内联矢量印章与图标";
import { conciseClause, stripExampleTag } from "../状态管理/本地定制与计量引擎";
import { buildSafeZhihuSearchUrlClient } from "../状态管理/专刊数据适配器";
import { getCategoryUiCopy, resolveTopicCategory } from "../状态管理/课题分类文案字典";
import {
  activateOnKey,
  BatchSwitchBtn,
  DifficultyMeter,
  DualPlateSpread,
  InlineZhihuPostCard,
  pickCitationBatch,
  SectionOrderStamp
} from "./双页对开印版骨架";

export interface Edition03ChannelDebatePageProps {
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
  onOpenChannelDetail: (channelIdx: number) => void;
  onOpenPerspectiveDetail: (kind: "dissuade" | "succeeded", idx: number) => void;
  onOpenDossier: (pinnedId?: string) => void;
  onOpenCitation: (cid: string) => void;
}

export const Edition03ChannelDebatePage: React.FC<Edition03ChannelDebatePageProps> = ({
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
  onOpenChannelDetail,
  onOpenPerspectiveDetail,
  onOpenDossier,
  onOpenCitation
}) => {
  const [viewportH, setViewportH] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerHeight : 900
  );
  const [chBatchIdx, setChBatchIdx] = useState(0);
  const [pkBatchIdx, setPkBatchIdx] = useState(0);

  useEffect(() => {
    const syncHeight = () => setViewportH(window.innerHeight);
    syncHeight();
    window.addEventListener("resize", syncHeight);
    return () => window.removeEventListener("resize", syncHeight);
  }, []);

  useEffect(() => {
    setChBatchIdx(0);
    setPkBatchIdx(0);
  }, [workspace.meta.topicId, workspace.meta.query]);

  const isShortDesktop = orient !== "portrait" && viewportH <= 855;
  const isTallDesktop = orient !== "portrait" && viewportH >= 980;

  const category = resolveTopicCategory(workspace);
  const copy = getCategoryUiCopy(category, workspace.meta.query);

  const channels = workspace.understand.domesticChannels || [];
  const fb = workspace.understand.feedbackPanel;
  const persp = fb.perspectives || {
    dissuade: [],
    succeeded: []
  };
  const cd = fb.costAndDuration;
  const safeChannelSearchUrl = buildSafeZhihuSearchUrlClient(`${workspace.meta.query} 入门渠道 避坑经验`);

  // 统一规划左页渠道引文批次（每项 2 篇，竖屏 1 篇）+ 右页双栏交锋墙全池轮换（标准桌面 5+5=10 篇，矮屏 4+4=8 篇，竖屏 3+2=5 篇）
  const {
    channelPostsByIdx,
    safeChBatchIdx,
    totalChBatches,
    disPosts,
    sucPosts,
    safePkBatchIdx,
    totalPkBatches
  } = useMemo(() => {
    const citationsMap = workspace.citations || {};
    const totalPoolCount = Object.keys(citationsMap).length;
    const emptyChMap: Record<number, CitationItem[]> = {};

    if (totalPoolCount === 0) {
      return {
        channelPostsByIdx: emptyChMap,
        safeChBatchIdx: 0,
        totalChBatches: 1,
        disPosts: [] as Array<{ cite: CitationItem; quote: string; tag: string; perspIdx: number | null }>,
        sucPosts: [] as Array<{ cite: CitationItem; quote: string; tag: string; perspIdx: number | null }>,
        safePkBatchIdx: 0,
        totalPkBatches: 1
      };
    }

    const sortedAllIds = Object.values(citationsMap)
      .sort((a, b) => (b.upvotes || 0) - (a.upvotes || 0))
      .map((c) => c.id);

    // 1. 左页：3 个主流平台/学法各自挂载 2 篇去重原帖（竖屏 1 篇）
    const visibleChannels = channels.slice(0, 3);
    const chPerItem = orient === "portrait" ? 1 : 2;
    const totalChSlots = visibleChannels.length * chPerItem;

    const buildChannelOrder = (): string[] => {
      const seen = new Set<string>();
      const cursors = visibleChannels.map(() => 0);
      const validIdsPerCh = visibleChannels.map((ch) =>
        (ch.citationIds || []).filter((id): id is string => Boolean(id && citationsMap[id]))
      );
      let fbCursor = 0;
      const out: string[] = [];
      let guard = 0;

      while (out.length < totalPoolCount && guard < totalPoolCount + 8) {
        guard += 1;
        let added = false;
        for (let i = 0; i < visibleChannels.length; i += 1) {
          let picked = 0;
          while (picked < chPerItem && cursors[i] < validIdsPerCh[i].length) {
            const cid = validIdsPerCh[i][cursors[i]++];
            if (!seen.has(cid)) {
              seen.add(cid);
              out.push(cid);
              picked += 1;
              added = true;
            }
          }
          while (picked < chPerItem && fbCursor < sortedAllIds.length) {
            const cid = sortedAllIds[fbCursor++];
            if (!seen.has(cid)) {
              seen.add(cid);
              out.push(cid);
              picked += 1;
              added = true;
            }
          }
        }
        if (!added) break;
      }
      return out;
    };

    const chOrder = totalChSlots > 0 ? buildChannelOrder() : [];
    const chBatch =
      totalChSlots > 0
        ? pickCitationBatch(citationsMap, chOrder, chBatchIdx, totalChSlots)
        : { items: [], safeBatchIdx: 0, totalBatches: 1, totalPool: 0 };

    if (chBatch.items.length >= totalChSlots) {
      visibleChannels.forEach((_, idx) => {
        emptyChMap[idx] = chBatch.items.slice(idx * chPerItem, (idx + 1) * chPerItem);
      });
    } else {
      visibleChannels.forEach((_, idx) => {
        emptyChMap[idx] = [];
      });
      chBatch.items.forEach((item, i) => {
        if (visibleChannels.length > 0) {
          const targetIdx = i % visibleChannels.length;
          if (emptyChMap[targetIdx].length < chPerItem) {
            emptyChMap[targetIdx].push(item);
          }
        }
      });
    }

    // 2. 右页：冷水帖池 vs 跑通经验池元数据字典与全池分批轮换
    const disWant = orient === "portrait" ? 2 : isShortDesktop ? 4 : 5;
    const sucWant = orient === "portrait" ? 2 : isShortDesktop ? 4 : 5;
    const totalPkSlots = disWant + sucWant;

    const disMetaMap = new Map<string, { quote: string; tag: string; perspIdx: number | null }>();
    const sucMetaMap = new Map<string, { quote: string; tag: string; perspIdx: number | null }>();
    const disCandidateIds: string[] = [];
    const sucCandidateIds: string[] = [];

    (persp.dissuade || []).forEach((item, i) => {
      const cid = item.citationId;
      if (cid && citationsMap[cid]) {
        disCandidateIds.push(cid);
        if (!disMetaMap.has(cid)) {
          disMetaMap.set(cid, {
            quote: item.point || citationsMap[cid].excerpt,
            tag: conciseClause(stripExampleTag(item.stanceTag || "避坑实话"), 6),
            perspIdx: i
          });
        }
      }
    });

    (fb.painPointsChart?.buckets || []).forEach((b) => {
      const cleanLabel = conciseClause(stripExampleTag(b.label || "高频踩坑"), 6);
      (b.citationIds || []).forEach((cid) => {
        if (cid && citationsMap[cid]) {
          disCandidateIds.push(cid);
          if (!disMetaMap.has(cid)) {
            disMetaMap.set(cid, {
              quote: citationsMap[cid].excerpt,
              tag: cleanLabel || "踩坑提醒",
              perspIdx: null
            });
          }
        }
      });
    });

    (persp.succeeded || []).forEach((item, i) => {
      const cid = item.citationId;
      if (cid && citationsMap[cid]) {
        sucCandidateIds.push(cid);
        if (!sucMetaMap.has(cid)) {
          sucMetaMap.set(cid, {
            quote: item.point || citationsMap[cid].excerpt,
            tag: conciseClause(stripExampleTag(item.stanceTag || "过来人经验"), 6),
            perspIdx: i
          });
        }
      }
    });

    (workspace.understand.useCasesChart?.buckets || []).forEach((b) => {
      const cleanLabel = conciseClause(stripExampleTag(b.label || "实操方向"), 6);
      (b.citationIds || []).forEach((cid) => {
        if (cid && citationsMap[cid]) {
          sucCandidateIds.push(cid);
          if (!sucMetaMap.has(cid)) {
            sucMetaMap.set(cid, {
              quote: citationsMap[cid].excerpt,
              tag: cleanLabel || "实操经验",
              perspIdx: null
            });
          }
        }
      });
    });

    (workspace.enter.knowledgeNodes || []).forEach((n) => {
      (n.citationIds || []).forEach((cid) => {
        if (cid && citationsMap[cid]) {
          sucCandidateIds.push(cid);
          if (!sucMetaMap.has(cid)) {
            sucMetaMap.set(cid, {
              quote: citationsMap[cid].excerpt,
              tag: "进阶实录",
              perspIdx: null
            });
          }
        }
      });
    });

    const chShownIds = chBatch.items.map((c) => c.id);
    const pkExclude =
      totalPoolCount >= totalChSlots + totalPkSlots
        ? chShownIds
        : totalPoolCount > totalPkSlots
          ? chShownIds.slice(0, totalPoolCount - totalPkSlots)
          : [];
    const pkExclSet = new Set(pkExclude);

    const buildPkInterleavedOrder = (): string[] => {
      const seen = new Set<string>(pkExclSet);
      const disValid = disCandidateIds.filter((id) => !pkExclSet.has(id));
      const sucValid = sucCandidateIds.filter((id) => !pkExclSet.has(id));
      const fbIds = sortedAllIds.filter((id) => !pkExclSet.has(id));

      let dCur = 0;
      let sCur = 0;
      let fCur = 0;
      const out: string[] = [];
      let guard = 0;

      while (out.length < fbIds.length && guard < fbIds.length + 8) {
        guard += 1;
        let added = false;

        let dPicked = 0;
        while (dPicked < disWant && dCur < disValid.length) {
          const cid = disValid[dCur++];
          if (!seen.has(cid)) {
            seen.add(cid);
            out.push(cid);
            dPicked += 1;
            added = true;
          }
        }
        while (dPicked < disWant && fCur < fbIds.length) {
          const cid = fbIds[fCur++];
          if (!seen.has(cid)) {
            seen.add(cid);
            out.push(cid);
            dPicked += 1;
            added = true;
          }
        }

        let sPicked = 0;
        while (sPicked < sucWant && sCur < sucValid.length) {
          const cid = sucValid[sCur++];
          if (!seen.has(cid)) {
            seen.add(cid);
            out.push(cid);
            sPicked += 1;
            added = true;
          }
        }
        while (sPicked < sucWant && fCur < fbIds.length) {
          const cid = fbIds[fCur++];
          if (!seen.has(cid)) {
            seen.add(cid);
            out.push(cid);
            sPicked += 1;
            added = true;
          }
        }

        if (!added) break;
      }
      return out;
    };

    const pkOrder = buildPkInterleavedOrder();
    const pkBatch = pickCitationBatch(citationsMap, pkOrder, pkBatchIdx, totalPkSlots, pkExclude);

    const leftCount =
      pkBatch.items.length >= totalPkSlots
        ? disWant
        : Math.min(disWant, Math.ceil((pkBatch.items.length * disWant) / Math.max(1, totalPkSlots)));

    const dSlice = pkBatch.items.slice(0, leftCount);
    const sSlice = pkBatch.items.slice(leftCount, totalPkSlots);

    const dPosts = dSlice.map((cite) => {
      const meta = disMetaMap.get(cite.id);
      return {
        cite,
        quote: meta ? meta.quote : cite.excerpt,
        tag: meta ? meta.tag : "避坑实话",
        perspIdx: meta ? meta.perspIdx : null
      };
    });

    const sPosts = sSlice.map((cite) => {
      const meta = sucMetaMap.get(cite.id);
      return {
        cite,
        quote: meta ? meta.quote : cite.excerpt,
        tag: meta ? meta.tag : "跑通经验",
        perspIdx: meta ? meta.perspIdx : null
      };
    });

    return {
      channelPostsByIdx: emptyChMap,
      safeChBatchIdx: chBatch.safeBatchIdx,
      totalChBatches: chBatch.totalBatches,
      disPosts: dPosts,
      sucPosts: sPosts,
      safePkBatchIdx: pkBatch.safeBatchIdx,
      totalPkBatches: pkBatch.totalBatches
    };
  }, [
    chBatchIdx,
    channels,
    fb.painPointsChart?.buckets,
    isShortDesktop,
    orient,
    persp.dissuade,
    persp.succeeded,
    pkBatchIdx,
    workspace.citations,
    workspace.enter.knowledgeNodes,
    workspace.understand.useCasesChart?.buckets
  ]);

  const visibleChannels = channels.slice(0, 3);

  const leftPlate = (
    <div
      className="mod-card"
      style={{
        flex: 1,
        minWidth: 0,
        maxWidth: "100%",
        justifyContent: "space-between",
        gap: isShortDesktop ? "5px" : "7px"
      }}
      data-cc-zone="ed03-channels"
    >
      <div className="mod-head">
        <div className="mod-head-left">
          <SectionOrderStamp num="01" tone="red" size="inner" />
          <h2 className="mod-title">{copy.ed03.leftTitle}</h2>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
          {(orient !== "portrait" || totalChBatches <= 1) && (
            <span className="mod-sub-note">点条目看细则</span>
          )}
          <BatchSwitchBtn
            batchIdx={safeChBatchIdx}
            totalBatches={totalChBatches}
            shortLabel
            onSwitch={() => setChBatchIdx((prev) => prev + 1)}
          />
        </div>
      </div>

      {visibleChannels.length > 0 ? (
        <div
          style={{
            flex: 1,
            minWidth: 0,
            maxWidth: "100%",
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-start",
            gap: orient === "portrait" ? "14px" : isShortDesktop ? "4px" : isTallDesktop ? "10px" : "6px"
          }}
        >
          {visibleChannels.map((ch, idx) => {
            const tipLine = stripExampleTag(ch.rulesAndTips || ch.channelRole || "");
            const chPosts = channelPostsByIdx[idx] || [];
            const isLast = idx === visibleChannels.length - 1;
            const useTwoColQuotes = orient !== "portrait" && chPosts.length >= 2;
            const indentLeft = orient === "portrait" ? "12px" : "24px";

            return (
              <div
                key={idx}
                className="click-row"
                tabIndex={0}
                role="button"
                data-open-channel={idx}
                onClick={() => onOpenChannelDetail(idx)}
                onKeyDown={activateOnKey(() => onOpenChannelDetail(idx))}
                style={{
                  flex: orient === "portrait" ? "0 0 auto" : 1,
                  minWidth: 0,
                  maxWidth: "100%",
                  minHeight: 0,
                  padding: orient === "portrait" ? "4px 0 14px" : isShortDesktop ? "4px 0 5px" : "5px 0 7px",
                  background: "transparent",
                  borderBottom: isLast ? "none" : "1px dashed var(--rule-mid)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-start",
                  gap: orient === "portrait" ? "7px" : isShortDesktop ? "3px" : isTallDesktop ? "6px" : "4px",
                  overflow: "hidden"
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                    gap: "8px",
                    minWidth: 0,
                    flexWrap: orient === "portrait" ? "wrap" : "nowrap"
                  }}
                >
                  <div style={{ display: "flex", alignItems: "baseline", gap: "7px", minWidth: 0, flex: "1 1 150px" }}>
                    <span
                      className="editorial-step-num"
                      style={{ fontSize: isShortDesktop ? "20px" : "22px" }}
                    >
                      {idx + 1}.
                    </span>
                    <strong
                      style={{
                        minWidth: 0,
                        fontFamily: "var(--font-serif)",
                        fontSize: orient === "portrait" ? "15px" : "13.8px",
                        color: "var(--ink)",
                        whiteSpace: orient === "portrait" ? "normal" : "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis"
                      }}
                    >
                      {stripExampleTag(ch.platformName)}
                    </strong>
                    <span className="drill-cue-arrow" aria-hidden="true">▸</span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                    <span className="desktop-only" style={{ fontSize: "11.5px", color: "var(--ink-muted)" }}>
                      {copy.ed03.diffLabel}
                    </span>
                    <DifficultyMeter diffText={ch.coldStartDifficulty} />
                    <span className="tag-pill is-red">
                      {conciseClause(ch.coldStartDifficulty, 8)}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    minWidth: 0,
                    paddingLeft: indentLeft,
                    fontSize: orient === "portrait" ? "13px" : "11.5px",
                    color: "var(--ink-muted)",
                    whiteSpace: orient === "portrait" ? "normal" : "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis"
                  }}
                >
                  <strong style={{ color: "var(--ink-body)" }}>{copy.ed03.modeTagLabel}</strong>
                  {(ch.monetizationModes || [])
                    .slice(0, 3)
                    .map((m) => stripExampleTag(m))
                    .join(" · ")}
                </div>

                <div
                  style={{
                    minWidth: 0,
                    paddingLeft: indentLeft,
                    fontSize: orient === "portrait" ? "13.5px" : "11.6px",
                    color: "var(--ink-body)",
                    lineHeight: orient === "portrait" ? 1.58 : 1.34,
                    display: "-webkit-box",
                    WebkitLineClamp:
                      orient === "portrait" ? 2 : isTallDesktop ? 3 : isShortDesktop ? 1 : 2,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden"
                  }}
                >
                  <strong style={{ color: "var(--seal-red)" }}>防坑实话：</strong>
                  {stripExampleTag(tipLine)}
                </div>

                {chPosts.length > 0 && (
                  <div
                    style={
                      useTwoColQuotes
                        ? {
                            minWidth: 0,
                            maxWidth: "100%",
                            paddingLeft: indentLeft,
                            paddingTop: "2px",
                            display: "grid",
                            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                            gap: isShortDesktop ? "8px" : "10px"
                          }
                        : {
                            minWidth: 0,
                            maxWidth: "100%",
                            paddingLeft: indentLeft,
                            paddingTop: "2px",
                            display: "flex",
                            flexDirection: "column",
                            gap: "12px"
                          }
                    }
                  >
                    {chPosts.map((cite, cIdx) => (
                      <div key={cite.id} style={{ minWidth: 0, maxWidth: "100%" }}>
                        <InlineZhihuPostCard
                          citation={cite}
                          tone="default"
                          linkLabel="原帖"
                          compact={orient !== "portrait"}
                          hideTitle
                          maxLines={
                            orient === "portrait"
                              ? 2
                              : isShortDesktop
                                ? 1
                                : isTallDesktop
                                  ? 3
                                  : 2
                          }
                          staggerIdx={idx + cIdx}
                          batchSeq={chBatchIdx}
                        />
                      </div>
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
          <div style={{ fontSize: "11.6px", lineHeight: 1.4, minWidth: 0 }}>
            <strong
              style={{
                color: "var(--seal-red)",
                fontSize: "12.5px",
                display: "block",
                marginBottom: "2px"
              }}
            >
              样本暂缺 · 未检出主流渠道或学法路径对比
            </strong>
            <div style={{ color: "var(--ink-body)", marginBottom: "3px" }}>
              当前课题在知乎站内缺乏足够实测样本，我们坚持零编造，不虚构起步门槛或平台规则。
            </div>
            <a href={safeChannelSearchUrl} target="_blank" rel="noopener noreferrer">
              <span>去知乎检索「{stripExampleTag(workspace.meta.query)}」实测渠道</span>
              <ExtLinkIcon />
            </a>
          </div>
        </div>
      )}

      <div
        style={{
          minWidth: 0,
          maxWidth: "100%",
          paddingTop: "5px",
          borderTop: "1px solid var(--rule-soft)",
          fontSize: orient === "portrait" ? "12.2px" : "11.5px",
          lineHeight: orient === "portrait" ? 1.45 : undefined,
          color: "var(--ink-body)",
          flexShrink: 0,
          whiteSpace: orient === "portrait" ? "normal" : "nowrap",
          overflow: "hidden",
          textOverflow: orient === "portrait" ? "clip" : "ellipsis"
        }}
      >
        <strong style={{ color: "var(--ink)" }}>花销底线提醒：</strong>
        {cd && cd.isAvailable ? (
          stripExampleTag(cd.moneyRangeText)
        ) : (
          <span style={{ color: "var(--seal-red)", fontWeight: 700 }}>
            样本暂缺 · 不瞎编器材或渠道报价，建议点右侧原帖看知乎答主实测
          </span>
        )}
      </div>
    </div>
  );

  const hasAnyPkPosts = disPosts.length > 0 || sucPosts.length > 0;

  const rightPlate = (
    <div
      className="mod-card"
      style={{
        flex: 1,
        minWidth: 0,
        maxWidth: "100%",
        justifyContent: "space-between",
        gap: isShortDesktop ? "5px" : "7px"
      }}
      data-cc-zone="ed03-pk"
    >
      <div className="mod-head">
        <div className="mod-head-left">
          <SectionOrderStamp num="02" tone="ink" size="inner" />
          <h3 className="mod-title">{copy.ed03.rightTitle}</h3>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
          {(totalPkBatches <= 1 || (orient !== "portrait" && !isShortDesktop)) && (
            <span className="tag-pill is-red num-tab">
              {disPosts.length + sucPosts.length} 篇真实回答直排
            </span>
          )}
          <BatchSwitchBtn
            batchIdx={safePkBatchIdx}
            totalBatches={totalPkBatches}
            onSwitch={() => setPkBatchIdx((prev) => prev + 1)}
          />
        </div>
      </div>

      {hasAnyPkPosts ? (
        <div className="pk-arena-cols" data-ed03-post-wall="1">
          {/* 左栏：踩坑冷水原帖（标准桌面 5 篇 / 矮屏 4 篇 / 竖屏 3 篇） */}
          <div className="pk-col">
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                justifyContent: "space-between",
                gap: "6px",
                flexWrap: "wrap",
                minWidth: 0,
                paddingBottom: "3px",
                borderBottom: "1px solid var(--rule-soft)",
                fontSize: "12.2px",
                fontWeight: 800,
                color: "var(--seal-red)",
                flexShrink: 0
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", minWidth: 0 }}>
                <WarnTriangleIcon />
                <span>{copy.ed03.disHeading}</span>
              </span>
              <span style={{ fontSize: "11.3px", fontWeight: 600, color: "var(--ink-muted)", flexShrink: 0 }}>
                先看栽在哪 · {disPosts.length}篇
              </span>
            </div>

            <div
              style={{
                flex: 1,
                minWidth: 0,
                maxWidth: "100%",
                minHeight: 0,
                display: "flex",
                flexDirection: "column",
                justifyContent:
                  orient !== "portrait" && disPosts.length >= 4 ? "space-between" : "flex-start",
                gap: orient === "portrait" ? "13px" : isShortDesktop ? "5px" : "7px",
                paddingTop: orient === "portrait" ? "2px" : "2px"
              }}
            >
              {disPosts.map((dp, i) => {
                const openDis = () =>
                  dp.perspIdx !== null
                    ? onOpenPerspectiveDetail("dissuade", dp.perspIdx)
                    : onOpenCitation(dp.cite.id);
                return (
                  <div
                    key={`dis-${dp.cite.id}-${i}`}
                    className="click-row drill-post-wrap"
                    role="button"
                    tabIndex={0}
                    style={{ minWidth: 0, maxWidth: "100%" }}
                    onClick={openDis}
                    onKeyDown={activateOnKey(openDis)}
                  >
                    <InlineZhihuPostCard
                      citation={dp.cite}
                      customQuote={dp.quote}
                      tone="warm"
                      tagText={dp.tag}
                      linkLabel="原帖"
                      compact={orient !== "portrait"}
                      hideTitle
                      maxLines={orient === "portrait" ? 2 : isTallDesktop ? 3 : 2}
                      staggerIdx={i}
                      batchSeq={pkBatchIdx}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* 右栏：练成/跑通经验原帖（标准桌面 5 篇 / 矮屏 4 篇 / 竖屏 2 篇） */}
          <div className="pk-col">
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                justifyContent: "space-between",
                gap: "6px",
                flexWrap: "wrap",
                minWidth: 0,
                paddingBottom: "3px",
                borderBottom: "1px solid var(--rule-soft)",
                fontSize: "12.2px",
                fontWeight: 800,
                color: "var(--sage-green)",
                flexShrink: 0
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", minWidth: 0 }}>
                <CheckTickIcon />
                <span>{copy.ed03.sucHeading}</span>
              </span>
              <span style={{ fontSize: "11.3px", fontWeight: 600, color: "var(--ink-muted)", flexShrink: 0 }}>
                再看怎么成 · {sucPosts.length}篇
              </span>
            </div>

            <div
              style={{
                flex: 1,
                minWidth: 0,
                maxWidth: "100%",
                minHeight: 0,
                display: "flex",
                flexDirection: "column",
                justifyContent:
                  orient !== "portrait" && sucPosts.length >= 4 ? "space-between" : "flex-start",
                gap: orient === "portrait" ? "13px" : isShortDesktop ? "5px" : "7px",
                paddingTop: "2px"
              }}
            >
              {sucPosts.map((sp, i) => {
                const openSuc = () =>
                  sp.perspIdx !== null
                    ? onOpenPerspectiveDetail("succeeded", sp.perspIdx)
                    : onOpenCitation(sp.cite.id);
                return (
                  <div
                    key={`suc-${sp.cite.id}-${i}`}
                    className="click-row drill-post-wrap"
                    role="button"
                    tabIndex={0}
                    style={{ minWidth: 0, maxWidth: "100%" }}
                    onClick={openSuc}
                    onKeyDown={activateOnKey(openSuc)}
                  >
                    <InlineZhihuPostCard
                      citation={sp.cite}
                      customQuote={sp.quote}
                      tone="sage"
                      tagText={sp.tag}
                      linkLabel="原帖"
                      compact={orient !== "portrait"}
                      hideTitle
                      maxLines={orient === "portrait" ? 2 : isTallDesktop ? 3 : 2}
                      staggerIdx={i}
                      batchSeq={pkBatchIdx}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="honest-empty-box" style={{ margin: "auto 0" }}>
          <HollowCinnabarSealSvg size={38} />
          <div style={{ fontSize: "11.6px", lineHeight: 1.4, minWidth: 0 }}>
            <strong
              style={{
                color: "var(--seal-red)",
                fontSize: "12.5px",
                display: "block",
                marginBottom: "2px"
              }}
            >
              样本暂缺 · 暂无足够过来人正反交锋原帖
            </strong>
            <div style={{ color: "var(--ink-body)" }}>
              当前检索词未命中真实答主的踩坑或练成实录，保持版面留白，绝不杜撰虚假语录。
            </div>
          </div>
        </div>
      )}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "8px",
          minWidth: 0,
          maxWidth: "100%",
          flexWrap: orient === "portrait" ? "wrap" : "nowrap",
          paddingTop: "5px",
          borderTop: "1px solid var(--rule-soft)",
          flexShrink: 0
        }}
      >
        <span
          style={{
            flex: "1 1 160px",
            minWidth: 0,
            fontSize: "11.5px",
            color: "var(--ink-muted)",
            whiteSpace: orient === "portrait" ? "normal" : "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis"
          }}
        >
          每条语录均附真实答主与原帖链接，拒绝二手鸡汤
        </span>
        <button
          type="button"
          className="action-btn"
          style={{ padding: "3px 10px", fontSize: "11.6px", flexShrink: 0 }}
          onClick={() => onOpenDossier("")}
        >
          <span>翻看全部 {workspace.meta.sampleSize} 篇原帖</span>
          <ArrowRightIcon />
        </button>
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
      halfLeftLabel={`① 上半页 · ${copy.editionShortTabs["03"]}对比`}
      halfRightLabel="② 下半页 · 双栏知乎原话墙"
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
