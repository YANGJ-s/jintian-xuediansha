import React, { useMemo } from "react";
import type {
  BroadsheetRouteState,
  CitationItem,
  OrientMode,
  PresetTopicKey,
  TopicWorkspace
} from "../数据类型/专刊契约";
import {
  ArrowRightIcon,
  CheckTickIcon,
  ExtLinkIcon,
  WarnTriangleIcon
} from "../样式与资源/内联矢量印章与图标";
import { conciseClause, stripExampleTag } from "../状态管理/本地定制与计量引擎";
import { getCategoryUiCopy, resolveTopicCategory } from "../状态管理/课题分类文案字典";
import {
  DifficultyMeter,
  DualPlateSpread,
  InlineZhihuPostCard,
  pickDistinctCitations,
  SectionOrderStamp
} from "./双页对开印版骨架";

export interface Edition03ChannelDebatePageProps {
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
  hasHistory,
  onJumpHome,
  onGoBack,
  onSetPortraitHalf,
  onSetSubTab05,
  onSubmitSearchQuery,
  onSelectPresetTopic,
  onOpenNewsstand,
  onOpenChannelDetail,
  onOpenPerspectiveDetail,
  onOpenDossier
}) => {
  const category = resolveTopicCategory(workspace);
  const copy = getCategoryUiCopy(category, workspace.meta.query);

  const channels = workspace.understand.domesticChannels || [];
  const fb = workspace.understand.feedbackPanel;
  const persp = fb.perspectives || {
    dissuade: [],
    succeeded: []
  };
  const cd = fb.costAndDuration;

  // 组装右页开放式双栏“知乎过来人原话实录墙”：3 篇踩坑冷水 + 3 篇练成经验（合计 6 篇去重真帖）
  const { disPosts, sucPosts } = useMemo(() => {
    const usedIds: string[] = [];

    const disArr: Array<{ cite: CitationItem; quote: string; tag: string; idx: number }> = [];
    (persp.dissuade || []).forEach((item, i) => {
      if (disArr.length >= 3) return;
      const c = item.citationId ? workspace.citations[item.citationId] : null;
      if (c && !usedIds.includes(c.id)) {
        usedIds.push(c.id);
        disArr.push({
          cite: c,
          quote: item.point || c.excerpt,
          tag: stripExampleTag(item.stanceTag || "避坑实话"),
          idx: i
        });
      }
    });

    if (disArr.length < 3) {
      const painPool = (fb.painPointsChart?.buckets || []).flatMap((b) => b.citationIds);
      const extraDis = pickDistinctCitations(
        workspace.citations,
        painPool,
        3 - disArr.length,
        usedIds
      );
      extraDis.forEach((c) => {
        usedIds.push(c.id);
        disArr.push({
          cite: c,
          quote: c.excerpt,
          tag: "踩坑提醒",
          idx: 0
        });
      });
    }

    const sucArr: Array<{ cite: CitationItem; quote: string; tag: string; idx: number }> = [];
    (persp.succeeded || []).forEach((item, i) => {
      if (sucArr.length >= 3) return;
      const c = item.citationId ? workspace.citations[item.citationId] : null;
      if (c && !usedIds.includes(c.id)) {
        usedIds.push(c.id);
        sucArr.push({
          cite: c,
          quote: item.point || c.excerpt,
          tag: stripExampleTag(item.stanceTag || "过来人经验"),
          idx: i
        });
      }
    });

    if (sucArr.length < 3) {
      const sucPool = [
        ...(workspace.understand.useCasesChart?.buckets || []).flatMap((b) => b.citationIds),
        ...(workspace.enter.knowledgeNodes || []).flatMap((n) => n.citationIds || [])
      ];
      const extraSuc = pickDistinctCitations(
        workspace.citations,
        sucPool,
        3 - sucArr.length,
        usedIds
      );
      extraSuc.forEach((c) => {
        usedIds.push(c.id);
        sucArr.push({
          cite: c,
          quote: c.excerpt,
          tag: "实操经验",
          idx: 0
        });
      });
    }

    return { disPosts: disArr.slice(0, 3), sucPosts: sucArr.slice(0, 3) };
  }, [
    fb.painPointsChart?.buckets,
    persp.dissuade,
    persp.succeeded,
    workspace.citations,
    workspace.enter.knowledgeNodes,
    workspace.understand.useCasesChart?.buckets
  ]);

  // 为左页 3 个渠道去重匹配不同答主原帖
  const channelCites = useMemo(() => {
    const used: string[] = [];
    return channels.slice(0, 3).map((ch) => {
      const picked = pickDistinctCitations(workspace.citations, ch.citationIds || [], 1, used)[0] || null;
      if (picked) used.push(picked.id);
      return picked;
    });
  }, [channels, workspace.citations]);

  const leftPlate = (
    <div
      className="mod-card"
      style={{ flex: 1, justifyContent: "space-between", gap: "8px" }}
      data-cc-zone="ed03-channels"
    >
      <div className="mod-head">
        <div className="mod-head-left">
          <SectionOrderStamp num="01" tone="red" size="inner" />
          <h2 className="mod-title">{copy.ed03.leftTitle}</h2>
        </div>
        <span className="mod-sub-note">点条目看细则</span>
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-around",
          gap: "6px"
        }}
      >
        {channels.slice(0, 3).map((ch, idx) => {
          const tipLine = stripExampleTag(ch.rulesAndTips || ch.channelRole || "");
          const topCite = channelCites[idx] || null;
          const isLast = idx === Math.min(2, channels.length - 1);

          return (
            <div
              key={idx}
              className="click-row"
              tabIndex={0}
              role="button"
              data-open-channel={idx}
              onClick={() => onOpenChannelDetail(idx)}
              style={{
                flex: 1,
                minHeight: 0,
                padding: "8px 0",
                background: "transparent",
                borderBottom: isLast ? "none" : "1px dashed var(--rule-mid)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                gap: "6px",
                overflow: "hidden"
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
                <div style={{ display: "flex", alignItems: "baseline", gap: "7px", minWidth: 0 }}>
                  <span className="editorial-step-num" style={{ fontSize: "24px" }}>
                    {idx + 1}.
                  </span>
                  <strong
                    style={{
                      fontFamily: "var(--font-serif)",
                      fontSize: "14px",
                      color: "var(--ink)",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis"
                    }}
                  >
                    {stripExampleTag(ch.platformName)}
                  </strong>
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
                  paddingLeft: "26px",
                  display: "flex",
                  alignItems: "baseline",
                  justifyContent: "space-between",
                  gap: "8px",
                  flexWrap: "wrap"
                }}
              >
                <div style={{ fontSize: "11.6px", color: "var(--ink-muted)" }}>
                  <strong style={{ color: "var(--ink-body)" }}>{copy.ed03.modeTagLabel}</strong>
                  {(ch.monetizationModes || [])
                    .slice(0, 3)
                    .map((m) => stripExampleTag(m))
                    .join(" · ")}
                </div>
                {topCite && (
                  <a
                    className="inline-orig-link"
                    href={topCite.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span>@{conciseClause(topCite.authorName, 6)}原帖</span>
                    <ExtLinkIcon />
                  </a>
                )}
              </div>

              <div
                style={{
                  paddingLeft: "26px",
                  fontSize: "11.8px",
                  color: "var(--ink-body)",
                  lineHeight: 1.38,
                  display: "-webkit-box",
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden"
                }}
              >
                <strong style={{ color: "var(--seal-red)" }}>防坑实话：</strong>
                {stripExampleTag(tipLine)}
              </div>
            </div>
          );
        })}
      </div>

      <div
        style={{
          paddingTop: "6px",
          borderTop: "1px solid var(--rule-soft)",
          fontSize: "11.5px",
          color: "var(--ink-body)",
          flexShrink: 0,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis"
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

  const rightPlate = (
    <div
      className="mod-card"
      style={{ flex: 1, justifyContent: "space-between", gap: "8px" }}
      data-cc-zone="ed03-pk"
    >
      <div className="mod-head">
        <div className="mod-head-left">
          <SectionOrderStamp num="02" tone="ink" size="inner" />
          <h3 className="mod-title">{copy.ed03.rightTitle}</h3>
        </div>
        <span className="tag-pill is-red num-tab">
          {disPosts.length + sucPosts.length} 篇真实回答直排
        </span>
      </div>

      {/* 开放式双栏“知乎过来人原话实录墙”：左栏 3 篇踩坑冷水 + 右栏 3 篇练成经验 */}
      <div className="pk-arena-cols" data-ed03-post-wall="1">
        {/* 左栏：3 篇踩坑冷水原帖 */}
        <div className="pk-col">
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              paddingBottom: "4px",
              borderBottom: "1px solid var(--rule-soft)",
              fontSize: "12.4px",
              fontWeight: 800,
              color: "var(--seal-red)",
              flexShrink: 0
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
              <WarnTriangleIcon />
              <span>{copy.ed03.disHeading}</span>
            </span>
            <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--ink-muted)" }}>
              先看栽在哪
            </span>
          </div>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              justifyContent: orient === "portrait" ? "space-between" : "flex-start",
              gap: orient === "portrait" ? "5px" : "18px",
              paddingTop: orient === "portrait" ? "0" : "4px"
            }}
          >
            {disPosts.map((dp, i) => (
              <div
                key={`dis-${dp.cite.id}-${i}`}
                style={{ cursor: "pointer" }}
                onClick={() => onOpenPerspectiveDetail("dissuade", dp.idx)}
              >
                <InlineZhihuPostCard
                  citation={dp.cite}
                  customQuote={dp.quote}
                  tone="warm"
                  tagText={dp.tag}
                  linkLabel="原帖"
                  compact={orient === "portrait"}
                  hideTitle={orient === "portrait"}
                  maxLines={orient === "portrait" ? 1 : 4}
                />
              </div>
            ))}
          </div>
        </div>

        {/* 右栏：3 篇练成/跑通经验原帖 */}
        <div className="pk-col">
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              paddingBottom: "4px",
              borderBottom: "1px solid var(--rule-soft)",
              fontSize: "12.4px",
              fontWeight: 800,
              color: "var(--sage-green)",
              flexShrink: 0
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
              <CheckTickIcon />
              <span>{copy.ed03.sucHeading}</span>
            </span>
            <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--ink-muted)" }}>
              再看怎么成
            </span>
          </div>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              justifyContent: orient === "portrait" ? "space-between" : "flex-start",
              gap: orient === "portrait" ? "5px" : "18px",
              paddingTop: orient === "portrait" ? "0" : "4px"
            }}
          >
            {sucPosts.map((sp, i) => (
              <div
                key={`suc-${sp.cite.id}-${i}`}
                style={{ cursor: "pointer" }}
                onClick={() => onOpenPerspectiveDetail("succeeded", sp.idx)}
              >
                <InlineZhihuPostCard
                  citation={sp.cite}
                  customQuote={sp.quote}
                  tone="sage"
                  tagText={sp.tag}
                  linkLabel="原帖"
                  compact={orient === "portrait"}
                  hideTitle={orient === "portrait"}
                  maxLines={orient === "portrait" ? 1 : 4}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "8px",
          paddingTop: "5px",
          borderTop: "1px solid var(--rule-soft)",
          flexShrink: 0
        }}
      >
        <span style={{ fontSize: "11.5px", color: "var(--ink-muted)" }}>
          每条语录均附真实答主与原帖链接，拒绝二手鸡汤
        </span>
        <button
          type="button"
          className="action-btn"
          style={{ padding: "3px 10px", fontSize: "11.6px" }}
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
      hasHistory={hasHistory}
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
