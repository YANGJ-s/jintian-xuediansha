import React, { useEffect, useMemo, useState } from "react";
import type {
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
import {
  ArrowRightIcon,
  CheckTickIcon,
  CrossMarkIcon,
  ExtLinkIcon,
  HollowCinnabarSealSvg
} from "../样式与资源/内联矢量印章与图标";
import { conciseClause, stripExampleTag } from "../状态管理/本地定制与计量引擎";
import { buildSafeZhihuSearchUrlClient } from "../状态管理/专刊数据适配器";
import { getCategoryUiCopy, resolveTopicCategory } from "../状态管理/课题分类文案字典";
import {
  activateOnKey,
  BatchSwitchBtn,
  CitationBadges,
  DualPlateSpread,
  InlineZhihuPostCard,
  pickCitationBatch,
  pickDistinctCitations,
  SectionOrderStamp
} from "./双页对开印版骨架";

export interface Edition01TrendPageProps {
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
  onJumpRelatedTopic: (nodeId: string, label: string) => void;
  onOpenStageProof: (focusKey: string) => void;
  onDrillEdition: (ed: EditionCode) => void;
  onOpenCitation: (cid: string) => void;
}

export const Edition01TrendPage: React.FC<Edition01TrendPageProps> = ({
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
  onJumpRelatedTopic,
  onOpenStageProof,
  onDrillEdition,
  onOpenCitation
}) => {
  const [batchIdx, setBatchIdx] = useState<number>(0);
  const [viewportH, setViewportH] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerHeight : 900
  );

  useEffect(() => {
    setBatchIdx(0);
  }, [workspace.meta.topicId, workspace.meta.query]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncViewport = () => setViewportH(window.innerHeight);
    syncViewport();
    window.addEventListener("resize", syncViewport);
    return () => window.removeEventListener("resize", syncViewport);
  }, []);

  const isShortDesktop = orient !== "portrait" && viewportH <= 855;
  const isTallDesktop = orient !== "portrait" && viewportH >= 1000;

  const category = resolveTopicCategory(workspace);
  const copy = getCategoryUiCopy(category, workspace.meta.query);

  const und = workspace.understand;
  const sa = und.stageAssessment;
  const tl = und.timeline;
  const ed = und.entryDecision;
  const ec = und.feedbackPanel.eraContrast;
  const persp = und.feedbackPanel.perspectives;

  const milestones = tl.milestones || [];
  const early0 = ec.earlyBonus?.[0];
  const recent0 = ec.recentOneYear?.[0];
  const safeTrendSearchUrl = buildSafeZhihuSearchUrlClient(
    `${workspace.meta.query} 现在入局晚不晚 真实经验`
  );

  // 左页三阶段去重匹配各自答主原帖
  const milestoneCites = useMemo(() => {
    const used: string[] = [];
    return milestones.slice(0, 3).map((m) => {
      const picked = pickDistinctCitations(workspace.citations, m.citationIds || [], 1, used)[0] || null;
      if (picked) used.push(picked.id);
      return picked;
    });
  }, [milestones, workspace.citations]);

  // 左页「适合谁 / 劝退谁」下方对称原帖支撑（标准桌面 4 篇 2×2，矮屏桌面与竖版各精选 2 篇，与左页三阶段去重）
  const fitProofPosts = useMemo(() => {
    const targetPairs = orient === "portrait" ? 1 : isShortDesktop ? 1 : 2;
    const usedSet = new Set(milestoneCites.filter(Boolean).map((c) => (c as CitationItem).id));
    const sucEntries: Array<{
      cite: CitationItem;
      customQuote?: string;
      tone: "sage" | "warm";
      tagText: string;
    }> = [];
    const disEntries: Array<{
      cite: CitationItem;
      customQuote?: string;
      tone: "sage" | "warm";
      tagText: string;
    }> = [];

    for (const s of persp?.succeeded || []) {
      if (sucEntries.length >= targetPairs) break;
      const c = s.citationId ? workspace.citations[s.citationId] : null;
      if (c && !usedSet.has(c.id)) {
        usedSet.add(c.id);
        sucEntries.push({
          cite: c,
          customQuote: s.point || c.excerpt,
          tone: "sage",
          tagText: "入局实感"
        });
      }
    }

    for (const d of persp?.dissuade || []) {
      if (disEntries.length >= targetPairs) break;
      const c = d.citationId ? workspace.citations[d.citationId] : null;
      if (c && !usedSet.has(c.id)) {
        usedSet.add(c.id);
        disEntries.push({
          cite: c,
          customQuote: d.point || d.authorRole || c.excerpt,
          tone: "warm",
          tagText: "过来人冷水"
        });
      }
    }

    const needMore = targetPairs * 2 - (sucEntries.length + disEntries.length);
    if (needMore > 0) {
      const fillers = pickDistinctCitations(
        workspace.citations,
        sa.citationIds || [],
        needMore,
        Array.from(usedSet)
      );
      for (const fc of fillers) {
        if (sucEntries.length <= disEntries.length && sucEntries.length < targetPairs) {
          sucEntries.push({ cite: fc, tone: "sage", tagText: "入局实感" });
        } else {
          disEntries.push({ cite: fc, tone: "warm", tagText: "防坑提醒" });
        }
      }
    }

    // 按双栏栅格左右对应交错：左列对应「适合谁」（sage），右列对应「劝退谁」（warm）
    const paired: Array<{
      cite: CitationItem;
      customQuote?: string;
      tone: "sage" | "warm";
      tagText: string;
    }> = [];
    for (let i = 0; i < targetPairs; i += 1) {
      if (sucEntries[i]) paired.push(sucEntries[i]);
      if (disEntries[i]) paired.push(disEntries[i]);
    }
    return paired;
  }, [isShortDesktop, milestoneCites, orient, persp?.dissuade, persp?.succeeded, sa.citationIds, workspace.citations]);

  // 右页无刷新批次轮换：桌面端展示 8 篇（双栏 4×2 饱满排布），竖屏精选展示 3 篇呼吸态，并排除左页已展示原帖实现整版 0 撞帖
  const targetRightCount = orient === "portrait" ? 3 : 8;
  const {
    items: rightDirectPosts,
    safeBatchIdx,
    totalBatches
  } = useMemo(() => {
    const preferredIds: string[] = [
      ...(sa.citationIds || []),
      ...(recent0?.citationId ? [recent0.citationId] : []),
      ...(early0?.citationId ? [early0.citationId] : []),
      ...milestones.flatMap((m) => m.citationIds || [])
    ];
    const leftPriorityExclude = Array.from(
      new Set([
        ...fitProofPosts.map((p) => p.cite.id),
        ...milestoneCites.filter(Boolean).map((c) => (c as CitationItem).id)
      ])
    );
    const totalCitPool = Object.keys(workspace.citations || {}).length;
    const safeExcludeIds = leftPriorityExclude.slice(
      0,
      Math.max(0, totalCitPool - targetRightCount)
    );
    return pickCitationBatch(
      workspace.citations,
      preferredIds,
      batchIdx,
      targetRightCount,
      safeExcludeIds
    );
  }, [
    batchIdx,
    early0?.citationId,
    fitProofPosts,
    milestoneCites,
    milestones,
    recent0?.citationId,
    sa.citationIds,
    targetRightCount,
    workspace.citations
  ]);

  const leftPlate = (
    <>
      <div
        className="mod-card is-hero"
        style={{ flexShrink: 0, gap: orient === "portrait" ? undefined : "6px" }}
        data-cc-zone="ed01-judge"
      >
        <div className="mod-head">
          <div className="mod-head-left">
            <SectionOrderStamp num="01" tone="red" size="inner" />
            <h2 className="mod-title">{copy.ed01.judgeTitle}</h2>
          </div>
          <div>
            <CitationBadges ids={sa.citationIds} onOpenCitation={onOpenCitation} />
          </div>
        </div>

        <div
          style={{
            fontFamily: "var(--font-serif)",
            fontWeight: 900,
            fontSize: orient === "portrait" ? "17px" : "16.8px",
            lineHeight: orient === "portrait" ? 1.4 : 1.26,
            color: "var(--seal-red)"
          }}
        >
          {stripExampleTag(sa.stageLabel)}
        </div>

        <p
          style={{
            margin: 0,
            fontSize: orient === "portrait" ? "13.5px" : "11.8px",
            lineHeight: orient === "portrait" ? 1.62 : 1.4,
            color: "var(--ink-body)",
            display: "-webkit-box",
            WebkitLineClamp: orient === "portrait" ? 3 : 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden"
          }}
        >
          {stripExampleTag(sa.oneYearTrendSummary)}
        </p>

        {/* 三阶段开放脉络：竖版清爽单列纵向排布（gap 12px），每阶段附代表性 @答主 真话短句与原帖直跳 */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr)",
            gap: orient === "portrait" ? "12px" : "4px",
            paddingTop: orient === "portrait" ? "8px" : "4px",
            borderTop: "1px solid var(--rule-soft)"
          }}
          aria-label="三阶段脉络与过来人原话"
        >
          {milestones.slice(0, 3).map((m, idx) => {
            const mCite = milestoneCites[idx] || null;
            const isLast = idx === Math.min(2, milestones.length - 1);
            return (
              <div
                key={idx}
                className="click-row"
                role="button"
                tabIndex={0}
                onClick={() => onOpenStageProof(String(idx))}
                onKeyDown={activateOnKey(() => onOpenStageProof(String(idx)))}
                style={{
                  padding: orient === "portrait" ? "4px 0 12px" : "3px 0",
                  borderBottom: isLast ? "none" : "1px dashed var(--rule-soft)",
                  display: "flex",
                  flexDirection: "column",
                  gap: orient === "portrait" ? "5px" : "2px"
                }}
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
                      gap: "6px",
                      minWidth: 0
                    }}
                  >
                    <span
                      className={`editorial-step-num${isLast ? "" : " is-ink"}`}
                      style={{ fontSize: "18px", minWidth: "18px" }}
                    >
                      {idx + 1}.
                    </span>
                    <strong
                      style={{
                        fontSize: orient === "portrait" ? "14px" : "12px",
                        lineHeight: orient === "portrait" ? 1.4 : undefined,
                        color: isLast ? "var(--seal-red)" : "var(--ink)",
                        whiteSpace: orient === "portrait" ? "normal" : "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis"
                      }}
                    >
                      {stripExampleTag(m.period)} · {conciseClause(m.title, orient === "portrait" ? 26 : 18)}
                    </strong>
                    <span className="drill-cue-arrow" aria-hidden="true">▸</span>
                  </div>

                  {mCite ? (
                    <a
                      className="inline-orig-link"
                      href={mCite.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span>@{conciseClause(mCite.authorName, 5)}原帖</span>
                      <ExtLinkIcon />
                    </a>
                  ) : (
                    <span className="drill-cue-tag">核验 ▸</span>
                  )}
                </div>

                <div
                  style={
                    orient === "portrait"
                      ? {
                          paddingLeft: "24px",
                          fontSize: "13.2px",
                          lineHeight: 1.58,
                          color: "var(--ink-muted)",
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden"
                        }
                      : {
                          paddingLeft: "24px",
                          fontSize: "11.5px",
                          lineHeight: 1.3,
                          color: "var(--ink-muted)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis"
                        }
                  }
                >
                  {mCite
                    ? `“${conciseClause(mCite.excerpt, orient === "portrait" ? 48 : 30)}”`
                    : conciseClause(m.barrierShift, orient === "portrait" ? 48 : 32)}
                </div>
              </div>
            );
          })}
        </div>

        {orient !== "portrait" && workspace.routing.relatedNodes?.length > 0 && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "6px",
              paddingTop: "4px",
              borderTop: "1px solid var(--rule-soft)",
              fontSize: "11.5px",
              color: "var(--ink-muted)"
            }}
          >
            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              相邻延伸：
            </span>
            <div style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
              {workspace.routing.relatedNodes.slice(0, 2).map((rn) => (
                <button
                  key={rn.id}
                  type="button"
                  className="action-btn is-ghost"
                  style={{ fontSize: "11.5px" }}
                  onClick={() => onJumpRelatedTopic(rn.id, stripExampleTag(rn.label))}
                >
                  <span>看「{stripExampleTag(rn.label)}」▸</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div
        className="mod-card"
        style={{
          flex: 1,
          minHeight: 0,
          justifyContent: "flex-start",
          gap: isShortDesktop ? "5px" : "8px",
          overflow: "hidden"
        }}
        data-cc-zone="ed01-fit"
      >
        <div className="mod-head" style={{ flexShrink: 0 }}>
          <div className="mod-head-left">
            <SectionOrderStamp num="02" tone="ink" size="inner" />
            <h3 className="mod-title">{copy.ed01.fitTitle}</h3>
          </div>
          <span className="mod-sub-note">过来人掏心窝提醒</span>
        </div>

        <div className="fit-2col-grid" style={{ flexShrink: 0 }}>
          <div className="fit-box is-yes">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "5px",
                fontWeight: 800,
                fontSize: "12.5px",
                color: "var(--sage-green)",
                flexShrink: 0
              }}
            >
              <CheckTickIcon />
              <span>{copy.ed01.fitYesLabel}</span>
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: orient === "portrait" ? "8px" : "4px",
                minHeight: 0,
                overflow: "hidden"
              }}
            >
              {(ed.suitableFor || []).slice(0, orient === "portrait" ? 2 : 3).map((s, idx) => (
                <div
                  key={idx}
                  style={{
                    fontSize: orient === "portrait" ? "13.5px" : "11.6px",
                    lineHeight: orient === "portrait" ? 1.6 : 1.34,
                    color: "var(--ink-body)",
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden"
                  }}
                >
                  <strong style={{ color: "var(--sage-green)", marginRight: "4px" }}>
                    {idx + 1}.
                  </strong>
                  {stripExampleTag(s)}
                </div>
              ))}
            </div>
          </div>

          <div className="fit-box is-no">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "5px",
                fontWeight: 800,
                fontSize: "12.5px",
                color: "var(--seal-red)",
                flexShrink: 0
              }}
            >
              <CrossMarkIcon />
              <span>{copy.ed01.fitNoLabel}</span>
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: orient === "portrait" ? "8px" : "4px",
                minHeight: 0,
                overflow: "hidden"
              }}
            >
              {(ed.unsuitableFor || []).slice(0, orient === "portrait" ? 2 : 3).map((s, idx) => (
                <div
                  key={idx}
                  style={{
                    fontSize: orient === "portrait" ? "13.5px" : "11.6px",
                    lineHeight: orient === "portrait" ? 1.6 : 1.34,
                    color: "var(--ink-body)",
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden"
                  }}
                >
                  <strong style={{ color: "var(--seal-red)", marginRight: "4px" }}>
                    {idx + 1}.
                  </strong>
                  {stripExampleTag(s)}
                </div>
              ))}
            </div>
          </div>
        </div>

        {fitProofPosts.length > 0 && (
          <div
            style={{
              flex: orient === "portrait" ? undefined : 1,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              paddingTop: orient === "portrait" ? "12px" : isShortDesktop ? "4px" : "6px",
              borderTop: "1px dashed var(--rule-soft)",
              overflow: orient === "portrait" ? "visible" : "hidden"
            }}
          >
            <div
              className="open-posts-2col"
              style={{
                gap: orient === "portrait" ? "13px" : isShortDesktop ? "6px 14px" : "10px 16px",
                alignContent: "center"
              }}
            >
              {fitProofPosts.map((item) => (
                <InlineZhihuPostCard
                  key={item.cite.id}
                  citation={item.cite}
                  customQuote={item.customQuote}
                  tone={item.tone}
                  tagText={item.tagText}
                  linkLabel="原帖"
                  compact={orient !== "portrait"}
                  hideTitle
                  maxLines={orient === "portrait" ? 2 : isShortDesktop ? 1 : isTallDesktop ? 3 : 2}
                />
              ))}
            </div>
          </div>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "8px",
            paddingTop: "5px",
            borderTop: "1px solid var(--rule-soft)",
            marginTop: "auto",
            flexShrink: 0
          }}
        >
          <button
            type="button"
            className="action-btn is-ghost"
            onClick={() => onOpenStageProof("-1")}
          >
            <span>按阶段筛选原帖 ▸</span>
          </button>
          <button
            type="button"
            className="action-btn is-primary"
            onClick={() => onDrillEdition("04")}
          >
            <span>合适，去 {copy.editionFullNames["04"]}</span>
            <ArrowRightIcon />
          </button>
        </div>
      </div>
    </>
  );

  const rightPlate = (
    <div
      className="mod-card"
      style={{
        flex: 1,
        minHeight: 0,
        justifyContent: "space-between",
        gap: isShortDesktop ? "5px" : "7px",
        overflow: "hidden"
      }}
      data-cc-zone="ed01-timeline"
    >
      <div className="mod-head" style={{ flexShrink: 0 }}>
        <div className="mod-head-left" style={{ minWidth: 0 }}>
          <SectionOrderStamp num="03" tone="ink" size="inner" />
          <h3
            className="mod-title"
            style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
          >
            {copy.ed01.rightTitle}
          </h3>
        </div>
        {totalBatches > 1 ? (
          <BatchSwitchBtn
            batchIdx={safeBatchIdx}
            totalBatches={totalBatches}
            onSwitch={() => setBatchIdx((prev) => prev + 1)}
          />
        ) : (
          <span className="tag-pill is-red num-tab" style={{ flexShrink: 0 }}>
            精选 {rightDirectPosts.length} 篇真实回答直排
          </span>
        )}
      </div>

      {/* 上层：无框精炼对比（竖版改为单列上下对照，横版保持双栏单细竖线收口） */}
      <div
        style={{
          paddingBottom: orient === "portrait" ? "12px" : isShortDesktop ? "5px" : "7px",
          borderBottom: "1px solid var(--rule-mid)",
          display: "flex",
          flexDirection: "column",
          gap: orient === "portrait" ? "10px" : isShortDesktop ? "4px" : "6px",
          flexShrink: 0
        }}
      >
        <div
          style={{
            fontSize: orient === "portrait" ? "13.2px" : "11.8px",
            fontWeight: 700,
            color: "var(--ink)",
            lineHeight: orient === "portrait" ? 1.5 : 1.32,
            whiteSpace: orient === "portrait" ? "normal" : "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis"
          }}
        >
          <strong style={{ color: "var(--steel-blue)" }}>{copy.ed01.contrastBoxTitle}：</strong>
          {stripExampleTag(tl.lateOrNotSummary)}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: orient === "portrait" ? "minmax(0, 1fr)" : "1fr 1fr",
            gap: orient === "portrait" ? "10px" : 0
          }}
        >
          <div
            className="click-row"
            role="button"
            tabIndex={0}
            style={{
              paddingRight: orient === "portrait" ? 0 : "12px",
              paddingBottom: orient === "portrait" ? "10px" : 0,
              borderBottom: orient === "portrait" ? "1px dashed var(--rule-soft)" : "none",
              fontSize: orient === "portrait" ? "13.4px" : "11.5px",
              lineHeight: orient === "portrait" ? 1.58 : isShortDesktop ? 1.3 : 1.34
            }}
            onClick={() => onOpenStageProof("early")}
            onKeyDown={activateOnKey(() => onOpenStageProof("early"))}
          >
            <strong style={{ color: "var(--ink-muted)", display: "block", marginBottom: "2px" }}>
              {copy.ed01.contrastLeftTag} <span className="drill-cue-arrow" aria-hidden="true">▸</span>
            </strong>
            <span
              style={{
                color: "var(--ink-body)",
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden"
              }}
            >
              {stripExampleTag(
                early0?.point || milestones[0]?.barrierShift || "盲目摸索容易走弯路"
              )}
            </span>
          </div>

          <div
            className="click-row"
            role="button"
            tabIndex={0}
            style={{
              paddingLeft: orient === "portrait" ? 0 : "12px",
              borderLeft: orient === "portrait" ? "none" : "1px solid var(--rule-soft)",
              fontSize: orient === "portrait" ? "13.4px" : "11.5px",
              lineHeight: orient === "portrait" ? 1.58 : isShortDesktop ? 1.3 : 1.34
            }}
            onClick={() => onOpenStageProof("recent")}
            onKeyDown={activateOnKey(() => onOpenStageProof("recent"))}
          >
            <strong style={{ color: "var(--seal-red)", display: "block", marginBottom: "2px" }}>
              {copy.ed01.contrastRightTag} <span className="drill-cue-arrow" aria-hidden="true">▸</span>
            </strong>
            <span
              style={{
                color: "var(--ink)",
                fontWeight: 600,
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden"
              }}
            >
              {stripExampleTag(
                recent0?.point ||
                  milestones[milestones.length - 1]?.barrierShift ||
                  "抓准重点稳扎稳打更容易出成果"
              )}
            </span>
          </div>
        </div>
      </div>

      {/* 下层核心区：开放式双栏流排列 8 篇（竖版精选 3 篇单列）知乎真实原帖回答摘录，支持换批 */}
      {rightDirectPosts.length > 0 ? (
        <div
          className="open-posts-2col"
          style={{
            flex: 1,
            minHeight: 0,
            alignContent:
              rightDirectPosts.length >= 6 && orient !== "portrait"
                ? "space-between"
                : "flex-start",
            gap:
              orient === "portrait"
                ? "14px"
                : isShortDesktop
                  ? "7px 14px"
                  : isTallDesktop
                    ? "14px 20px"
                    : "10px 18px",
            paddingTop: "2px",
            overflow: orient === "portrait" ? "visible" : "hidden"
          }}
          data-ed01-direct-posts="1"
        >
          {rightDirectPosts.map((cite, idx) => (
            <InlineZhihuPostCard
              key={cite.id}
              citation={cite}
              tone={idx % 3 === 0 ? "warm" : idx % 3 === 1 ? "default" : "sage"}
              linkLabel="原帖"
              compact={isShortDesktop}
              hideTitle={orient === "portrait" || isShortDesktop}
              maxLines={orient === "portrait" ? 2 : isShortDesktop ? 2 : isTallDesktop ? 3 : 2}
              staggerIdx={idx}
              batchSeq={batchIdx}
            />
          ))}
        </div>
      ) : (
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: "10px",
            padding: "12px"
          }}
        >
          <HollowCinnabarSealSvg size={42} />
          <div style={{ fontSize: "12px", lineHeight: 1.48, color: "var(--ink-body)", maxWidth: "340px" }}>
            <strong style={{ color: "var(--seal-red)", display: "block", marginBottom: "4px" }}>
              当前冷门课题暂无已提取的知乎实证原帖
            </strong>
            <span>拒绝使用大模型虚构答主言论；可前往知乎站内搜索真实讨论。</span>
          </div>
          <a
            className="action-btn is-primary"
            href={safeTrendSearchUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>去知乎检索「{stripExampleTag(workspace.meta.query)}」</span>
            <ExtLinkIcon />
          </a>
        </div>
      )}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "8px",
          paddingTop: isShortDesktop ? "4px" : "5px",
          borderTop: "1px solid var(--rule-soft)",
          marginTop: "auto",
          flexShrink: 0
        }}
      >
        <span
          style={{
            fontSize: "11.5px",
            color: "var(--ink-muted)",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis"
          }}
        >
          每条引文均提取自真实知乎回答，点「原帖」一键查看全文
        </span>
        <button
          type="button"
          className="action-btn"
          style={{ padding: "3px 9px", fontSize: "11.6px", flexShrink: 0 }}
          onClick={() => onDrillEdition("02")}
        >
          <span>下一页：{copy.editionFullNames["02"]}</span>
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
      halfLeftLabel={`① 上半页 · ${copy.ed00.s01Tag}与适合谁`}
      halfRightLabel="② 下半页 · 对比与知乎真帖流"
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
