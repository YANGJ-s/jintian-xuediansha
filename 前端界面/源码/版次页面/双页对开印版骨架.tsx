import React, { useCallback, useEffect, useRef, useState } from "react";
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
import { BrandLogoSvg, DEFAULT_BRAND_LOGO } from "../样式与资源/品牌徽标库";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ExtLinkIcon,
  RefreshCycleIcon,
  ReturnArrowIcon,
  SearchLensIcon,
  ThumbUpVoteIcon
} from "../样式与资源/内联矢量印章与图标";
import {
  computeDifficultyLevel,
  conciseClause,
  stripExampleTag
} from "../状态管理/本地定制与计量引擎";
import type { CopperplateArtInfo } from "../状态管理/专刊数据适配器";
import {
  getAiRefinementBadge,
  normalizeLocalImageSrc,
  trackMetricEvent
} from "../状态管理/专刊数据适配器";
import { getCategoryUiCopy, resolveTopicCategory } from "../状态管理/课题分类文案字典";

/**
 * 从当前课题 citations 池中按优先相关性 + 高赞自动去重选取指定篇数的真实知乎原帖
 */
export function pickDistinctCitations(
  citationsMap: Record<string, CitationItem>,
  preferredIds: Array<string | undefined | null> = [],
  count = 4,
  excludeIds: string[] = []
): CitationItem[] {
  const excl = new Set(excludeIds.filter(Boolean));
  const seen = new Set<string>();
  const seenAuthors = new Set<string>();
  const out: CitationItem[] = [];
  const deferredSameAuthor: CitationItem[] = [];

  const sortedAll = Object.values(citationsMap || {}).sort(
    (a, b) => (b.upvotes || 0) - (a.upvotes || 0)
  );
  const candidateQueue: CitationItem[] = [];

  for (const rawId of preferredIds) {
    if (!rawId || excl.has(rawId) || seen.has(rawId)) continue;
    const item = citationsMap[rawId];
    if (item) {
      seen.add(rawId);
      candidateQueue.push(item);
    }
  }
  for (const item of sortedAll) {
    if (!item || excl.has(item.id) || seen.has(item.id)) continue;
    seen.add(item.id);
    candidateQueue.push(item);
  }

  const genericAuthorLabels = new Set([
    "知乎过来人答主",
    "知乎匿名/实录答主",
    "知乎答主",
    "知乎站内直达检索"
  ]);

  for (const item of candidateQueue) {
    if (out.length >= count) break;
    const rawAuthor = stripExampleTag(item.authorName || "");
    const authorKey = rawAuthor.toLowerCase();
    const isGeneric = genericAuthorLabels.has(rawAuthor);
    if (!isGeneric && authorKey && seenAuthors.has(authorKey)) {
      deferredSameAuthor.push(item);
      continue;
    }
    if (!isGeneric && authorKey) seenAuthors.add(authorKey);
    out.push(item);
  }

  for (const item of deferredSameAuthor) {
    if (out.length >= count) break;
    out.push(item);
  }

  return out;
}

/**
 * 按批次无刷新轮换真实知乎原帖组（供 00 / 01 / 03 / 05 等版面「换一批真帖」使用）
 */
export function pickCitationBatch(
  citationsMap: Record<string, CitationItem>,
  preferredIds: Array<string | undefined | null> = [],
  batchIdx = 0,
  batchSize = 8,
  excludeIds: string[] = []
): { items: CitationItem[]; safeBatchIdx: number; totalBatches: number; totalPool: number } {
  const totalAvailable = Math.max(0, Object.keys(citationsMap || {}).length - excludeIds.length);
  const fullPool = pickDistinctCitations(
    citationsMap,
    preferredIds,
    Math.max(batchSize, totalAvailable),
    excludeIds
  );
  if (fullPool.length === 0) {
    return { items: [], safeBatchIdx: 0, totalBatches: 1, totalPool: 0 };
  }
  const totalBatches = Math.max(1, Math.ceil(fullPool.length / batchSize));
  const safeBatchIdx = ((batchIdx % totalBatches) + totalBatches) % totalBatches;
  let start = safeBatchIdx * batchSize;
  let slice = fullPool.slice(start, start + batchSize);
  // 若最后一页不足 batchSize，从池首循环补齐，保证版面高度恒定饱满无空洞
  if (slice.length < batchSize && fullPool.length >= batchSize) {
    const needed = batchSize - slice.length;
    const existingSet = new Set(slice.map((x) => x.id));
    for (const cand of fullPool) {
      if (slice.length >= batchSize) break;
      if (!existingSet.has(cand.id)) {
        slice.push(cand);
      }
    }
    void needed;
  }
  return {
    items: slice,
    safeBatchIdx,
    totalBatches,
    totalPool: fullPool.length
  };
}

export function activateOnKey(fn: () => void) {
  return (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fn();
    }
  };
}

export const BatchSwitchBtn: React.FC<{
  batchIdx: number;
  totalBatches: number;
  shortLabel?: boolean;
  onSwitch: () => void;
}> = ({ batchIdx, totalBatches, shortLabel = false, onSwitch }) => {
  const [spinTurn, setSpinTurn] = useState(0);
  if (totalBatches <= 1) return null;
  return (
    <button
      type="button"
      className="batch-switch-btn"
      data-batch-switch="1"
      onClick={(e) => {
        e.stopPropagation();
        setSpinTurn((t) => t + 1);
        trackMetricEvent("batch_rotate");
        onSwitch();
      }}
      title="无刷新切换浏览下一组真实知乎回答"
    >
      <span className="num-tab">
        {shortLabel
          ? `${batchIdx + 1}/${totalBatches} · 换一批`
          : `第 ${batchIdx + 1}/${totalBatches} 组 · 换一批真帖`}
      </span>
      <RefreshCycleIcon
        size={11}
        className="batch-refresh-icon"
        style={{ transform: `rotate(${spinTurn * 360}deg)` }}
      />
    </button>
  );
};

/**
 * 裸排古典雕版艺术衬线斜体序号（01–05，零背景块、零边框、零阴影）
 */
export const SectionOrderStamp: React.FC<{
  num: string;
  tone?: "red" | "blue" | "green" | "ink";
  size?: "lg" | "inner";
}> = ({ num, tone = "ink", size = "lg" }) => {
  const isPureDigits = /^\d+$/.test(num.trim());
  const toneCls =
    tone === "red"
      ? "is-red"
      : tone === "blue"
        ? "is-blue"
        : tone === "green"
          ? "is-green"
          : "is-ink";
  const sizeCls = size === "inner" ? " is-inner" : "";

  return (
    <span className={`section-order-stamp ${toneCls}${sizeCls}`} aria-hidden="true">
      {isPureDigits && <span className="stamp-no-mark">№</span>}
      <span>{num}</span>
      {isPureDigits && <span className="stamp-dot">.</span>}
    </span>
  );
};

export interface InlineZhihuPostCardProps {
  citation?: CitationItem | null;
  customQuote?: string;
  tone?: "default" | "warm" | "sage";
  tagText?: string;
  linkLabel?: string;
  compact?: boolean;
  hideTitle?: boolean;
  maxLines?: 1 | 2 | 3 | 4;
  staggerIdx?: number;
  batchSeq?: number;
  style?: React.CSSProperties;
}

/**
 * 经典纸媒开放式知乎原帖文摘组件：
 * 左侧 2px 朱砂/青黛/松绿竖向引文线 + 第一行紧凑答主/赞数/微题/外链 + 第二行弯引号真实原话
 */
export const InlineZhihuPostCard: React.FC<InlineZhihuPostCardProps> = ({
  citation,
  customQuote,
  tone = "default",
  tagText,
  linkLabel = "看原帖",
  compact = false,
  hideTitle = false,
  maxLines = 2,
  staggerIdx = 0,
  batchSeq = 0,
  style
}) => {
  if (!citation) return null;
  const cleanTitle = stripExampleTag(citation.title).replace(/\s*-\s*知乎\s*$/i, "");
  const cleanAuthor = stripExampleTag(citation.authorName || "知乎答主");
  const rawBody = stripExampleTag(customQuote || citation.excerpt || "");
  const votes = Number(citation.upvotes || 0);

  const baseToneCls =
    tone === "warm"
      ? "inline-zhihu-post-card is-warm"
      : tone === "sage"
        ? "inline-zhihu-post-card is-sage"
        : "inline-zhihu-post-card";
  const enterCls =
    batchSeq > 0 ? ` is-batch-entering-${batchSeq % 2}` : "";
  const toneCls = `${baseToneCls}${enterCls}`;

  const stanceCls =
    tone === "warm"
      ? "inline-post-stance"
      : tone === "sage"
        ? "inline-post-stance is-sage"
        : "inline-post-stance is-blue";

  return (
    <article
      className={toneCls}
      style={{
        ...(compact ? { gap: "1px" } : undefined),
        ...(batchSeq > 0
          ? ({ ["--stagger-i" as string]: String(Math.min(staggerIdx, 3)) } as React.CSSProperties)
          : undefined),
        ...style
      }}
      data-zhihu-post-card={citation.id}
    >
      <div className="inline-post-meta">
        <div className="inline-post-meta-left">
          {tagText && <span className={stanceCls}>{tagText} ·</span>}
          <span className="inline-post-author">@{conciseClause(cleanAuthor, 10)}</span>
          {votes > 0 && <span className="inline-post-votes">· {votes}赞</span>}
          {!hideTitle && cleanTitle && (
            <a
              className="inline-post-title-inline"
              href={citation.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.stopPropagation();
                trackMetricEvent("source_click");
              }}
              title={cleanTitle}
            >
              · {conciseClause(cleanTitle, 24)}
            </a>
          )}
        </div>
        <a
          className="inline-orig-link"
          href={citation.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.stopPropagation();
            trackMetricEvent("source_click");
          }}
        >
          <span>{linkLabel}</span>
          <ExtLinkIcon />
        </a>
      </div>

      <p
        className="inline-post-excerpt"
        style={{
          fontSize: compact ? "11.5px" : "11.8px",
          lineHeight: compact ? 1.33 : 1.36,
          WebkitLineClamp: maxLines
        }}
      >
        “{rawBody}”
      </p>
    </article>
  );
};

export interface CitationBadgesProps {
  ids?: string[];
  maxShow?: number;
  onOpenCitation: (cid: string) => void;
}

export const CitationBadges: React.FC<CitationBadgesProps> = ({
  ids,
  maxShow = 4,
  onOpenCitation
}) => {
  if (!ids || ids.length === 0) return null;
  const shown = ids.slice(0, maxShow);
  const extraCount = Math.max(0, ids.length - shown.length);
  return (
    <>
      {shown.map((cid) => (
        <button
          key={cid}
          type="button"
          className="cite-badge-btn"
          data-open-cite={cid}
          title={`查看知乎原帖详情 [${cid}]`}
          onClick={(e) => {
            e.stopPropagation();
            onOpenCitation(cid);
          }}
        >
          [{cid}]
        </button>
      ))}
      {extraCount > 0 && (
        <button
          type="button"
          className="cite-badge-btn"
          title={`查看其余 ${extraCount} 篇知乎原帖`}
          onClick={(e) => {
            e.stopPropagation();
            onOpenCitation(ids[shown.length] || ids[0]);
          }}
        >
          +{extraCount}篇
        </button>
      )}
    </>
  );
};

export const HatchedProgressBar: React.FC<{
  percent: number;
  tone?: "blue" | "pain" | "green";
}> = ({ percent, tone = "blue" }) => {
  const safePct = Math.max(0, Math.min(100, Number(percent) || 0));
  const cls =
    tone === "pain"
      ? "bar-fill is-pain"
      : tone === "green"
        ? "bar-fill is-green"
        : "bar-fill";
  return (
    <div className="bar-track" aria-hidden="true">
      <div className={cls} style={{ width: `${safePct}%` }} />
    </div>
  );
};

export const DifficultyMeter: React.FC<{ diffText?: string }> = ({ diffText }) => {
  const { level, isHigh } = computeDifficultyLevel(diffText);
  return (
    <span className="diff-meter" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => {
        let cls = "diff-seg";
        if (i <= level) cls += isHigh ? " is-on" : " is-mid";
        return <span key={i} className={cls} />;
      })}
    </span>
  );
};

export const CopperplateEngravingFigure: React.FC<{
  art: CopperplateArtInfo;
  hideCaption?: boolean;
  customCaption?: string;
  className?: string;
  style?: React.CSSProperties;
}> = ({ art, hideCaption = false, customCaption, className, style }) => {
  const safeSrc = normalizeLocalImageSrc(art.src);
  return (
    <figure className={`engraving-figure${className ? ` ${className}` : ""}`} style={style}>
      <div className="engraving-frame">
        <img
          className="engraving-img"
          src={safeSrc}
          alt={art.alt}
          width={720}
          height={538}
          decoding="async"
          style={{ objectPosition: art.pos || "center center" }}
        />
      </div>
      {!hideCaption && (
        <figcaption
          style={{
            padding: "4px 6px",
            fontSize: "11.5px",
            color: "var(--ink-muted)",
            background: "transparent",
            borderTop: "1px solid var(--rule-soft)",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis"
          }}
        >
          {customCaption || art.caption}
        </figcaption>
      )}
    </figure>
  );
};

export interface CaseSearchHeaderBlockProps {
  topicKey: PresetTopicKey;
  coldQuery: string;
  isSearching?: boolean;
  isDrawer?: boolean;
  recentTopics?: RecentTopicRecord[];
  hotTopics?: HotTopicItem[];
  onCancelSearch?: () => void;
  onSubmitQuery: (query: string) => void;
  onSelectPresetTopic: (key: PresetTopicKey, customQuery?: string) => void;
  onOpenNewsstand: () => void;
  onCloseDrawer?: () => void;
}

export const CaseSearchHeaderBlock: React.FC<CaseSearchHeaderBlockProps> = ({
  topicKey,
  coldQuery,
  isSearching = false,
  isDrawer = false,
  recentTopics = [],
  hotTopics = [],
  onCancelSearch,
  onSubmitQuery,
  onSelectPresetTopic,
  onOpenNewsstand,
  onCloseDrawer
}) => {
  const [inputVal, setInputVal] = useState<string>(topicKey === "cold" ? coldQuery : "");

  useEffect(() => {
    setInputVal(topicKey === "cold" ? coldQuery : "");
  }, [topicKey, coldQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetQ = inputVal.trim();
    if (!targetQ) return;
    onSubmitQuery(targetQ);
  };

  return (
    <div className={isDrawer ? undefined : "brand-search-header"} data-cc-zone="search-box">
      <form className="clean-search-form" data-case-search-form="1" onSubmit={handleSubmit}>
        <input
          type="text"
          className="clean-search-input"
          name="topicQuery"
          value={inputVal}
          onChange={(e) => setInputVal(e.target.value)}
          placeholder="想学点啥？输入如：笛子 / 视频剪辑 / 网球…"
          aria-label="想学点啥？搜知乎真话"
        />
        <button type="submit" className="clean-search-btn" disabled={isSearching}>
          <SearchLensIcon />
          <span>{isSearching ? "正在翻检…" : "搜真话"}</span>
        </button>
      </form>
      <div className="hot-topics-bar">
        {isSearching ? (
          <span className="search-live-status" role="status" aria-live="polite">
            <span className="search-live-pulse" aria-hidden="true" />
            <span>正在翻检知乎高赞真帖并提炼上手脉络，稍候片刻…</span>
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
          <div className="hot-pills-wrap" style={{ gap: "5px" }}>
            <span style={{ fontWeight: 800, color: "var(--ink)" }}>常看：</span>
            <button
              type="button"
              className={`topic-chip-btn${topicKey === "self-media" ? " is-current" : ""}`}
              data-preset-topic="self-media"
              onClick={() => onSelectPresetTopic("self-media")}
            >
              自媒体
            </button>
            <button
              type="button"
              className={`topic-chip-btn${topicKey === "video-editing" ? " is-current" : ""}`}
              data-preset-topic="video-editing"
              onClick={() => onSelectPresetTopic("video-editing")}
            >
              视频剪辑
            </button>
            <button
              type="button"
              className={`topic-chip-btn${topicKey === "guitar" ? " is-current" : ""}`}
              data-preset-topic="guitar"
              onClick={() => onSelectPresetTopic("guitar")}
            >
              学吉他
            </button>
            <button
              type="button"
              className={`topic-chip-btn${topicKey === "cold" && coldQuery === "笛子" ? " is-current" : ""}`}
              data-preset-live="笛子"
              onClick={() => onSubmitQuery("笛子")}
            >
              笛子
            </button>
          </div>
        )}
        {isDrawer ? (
          <button type="button" className="action-btn is-ghost" onClick={onCloseDrawer}>
            收起
          </button>
        ) : (
          <button
            type="button"
            className="action-btn is-ghost"
            data-open-newsstand="1"
            onClick={onOpenNewsstand}
          >
            <span>全部话题 ▸</span>
          </button>
        )}
      </div>

      {isDrawer && !isSearching && (recentTopics.length > 0 || hotTopics.length > 0) && (
        <div className="drawer-discover-strip">
          {recentTopics.length > 0 && (
            <div className="drawer-discover-group">
              <span className="drawer-discover-label">最近翻阅：</span>
              {recentTopics.slice(0, 3).map((rec) => (
                <button
                  key={`${rec.topicId}-${rec.query}`}
                  type="button"
                  className="topic-chip-btn"
                  onClick={() => {
                    if (rec.topicKey !== "cold") {
                      onSelectPresetTopic(rec.topicKey);
                    } else {
                      onSubmitQuery(rec.query);
                    }
                  }}
                >
                  {conciseClause(rec.query, 8)}
                </button>
              ))}
            </div>
          )}
          {hotTopics.length > 0 && (
            <div className="drawer-discover-group">
              <span className="drawer-discover-label is-hot">今日知乎热议：</span>
              {hotTopics.slice(0, 4).map((hot, idx) => (
                <button
                  key={`${hot.searchQuery}-${idx}`}
                  type="button"
                  className="topic-chip-btn is-hot-chip"
                  title={hot.summary || hot.title}
                  onClick={() => onSubmitQuery(hot.searchQuery)}
                >
                  {conciseClause(hot.searchQuery, 9)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export interface AnswerListBoxProps {
  citationsMap: Record<string, CitationItem>;
  citationIds?: string[];
  badgeNum?: string;
  boxTitle?: string;
  page?: number;
  perPage?: number;
  pinnedId?: string;
  hidePager?: boolean;
  orient?: OrientMode;
  onChangePage?: (nextPage: number) => void;
}

/**
 * 开放式报纸原帖文摘流（无四面卡片框，左侧 2px 引文竖线 + 干净虚线呼吸分隔）
 */
export const AnswerListBox: React.FC<AnswerListBoxProps> = ({
  citationsMap,
  citationIds,
  badgeNum = "02",
  boxTitle = "对应的知乎真实回答与专栏",
  page = 1,
  perPage = 3,
  pinnedId = "",
  hidePager = false,
  orient,
  onChangePage
}) => {
  const [viewportMetrics, setViewportMetrics] = useState<{ w: number; h: number }>(() =>
    typeof window !== "undefined"
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1440, h: 900 }
  );
  const [pageTurnSeq, setPageTurnSeq] = useState(0);
  const prevPageRef = useRef(page);

  useEffect(() => {
    if (prevPageRef.current !== page) {
      prevPageRef.current = page;
      setPageTurnSeq((s) => s + 1);
    }
  }, [page]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleResize = () =>
      setViewportMetrics({ w: window.innerWidth, h: window.innerHeight });
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const isPortraitFlow = orient === "portrait" || (!orient && viewportMetrics.w <= 860);
  const isShortDesktop = !isPortraitFlow && viewportMetrics.h <= 855;
  const isTallDesktop = !isPortraitFlow && viewportMetrics.h >= 1000;
  const isDense = !isPortraitFlow && perPage >= 4;
  const isCompact = !isPortraitFlow && (isDense || isShortDesktop);
  const isUltraDense = !isPortraitFlow && isDense && isShortDesktop;
  const excerptClamp = isPortraitFlow
    ? 2
    : isDense
      ? isTallDesktop
        ? 3
        : 2
      : isShortDesktop
        ? 2
        : 3;

  const allIds =
    citationIds && citationIds.length > 0
      ? citationIds.filter((id) => Boolean(citationsMap?.[id]))
      : Object.keys(citationsMap || {});
  const total = allIds.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.max(1, Math.min(totalPages, page));
  const start = (safePage - 1) * perPage;
  const sliceIds = allIds.slice(start, start + perPage);
  const isFullSlice = !isPortraitFlow && sliceIds.length >= perPage && perPage >= 3;

  return (
    <div
      className="mod-card"
      style={{
        flex: 1,
        minHeight: 0,
        justifyContent: "flex-start",
        gap: isPortraitFlow ? "12px" : isUltraDense ? "4px" : isCompact ? "6px" : "8px",
        overflow: isPortraitFlow ? "visible" : "hidden"
      }}
    >
      <div
        className="mod-head"
        style={isUltraDense ? { paddingBottom: "3px", flexShrink: 0 } : { flexShrink: 0 }}
      >
        <div className="mod-head-left" style={{ minWidth: 0 }}>
          <SectionOrderStamp num={badgeNum} tone="red" size="inner" />
          <h3
            className="mod-title"
            style={{
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis"
            }}
          >
            {boxTitle}
          </h3>
        </div>
        <span className="tag-pill num-tab" style={{ flexShrink: 0 }}>
          共 {total} 篇真帖
        </span>
      </div>

      <div
        className="answer-list-wrap"
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: isFullSlice ? "space-between" : "flex-start",
          gap: isPortraitFlow ? "14px" : isUltraDense ? "4px" : isCompact ? "6px" : "10px",
          overflow: isPortraitFlow ? "visible" : "hidden"
        }}
      >
        {sliceIds.length === 0 ? (
          <div
            style={{
              padding: "10px 0 10px 10px",
              borderLeft: "2px solid var(--rule-mid)",
              borderBottom: "1px dashed var(--rule-soft)",
              fontSize: "12px",
              lineHeight: 1.5,
              color: "var(--ink-muted)"
            }}
          >
            <strong style={{ color: "var(--ink)", display: "block", marginBottom: "2px" }}>
              当前条目暂无已收录的知乎原帖摘录
            </strong>
            <span>拒绝编造虚假引文；可点击顶部「搜别的话题」切换课题或前往知乎站内检索。</span>
          </div>
        ) : (
          sliceIds.map((cid, sIdx) => {
            const c = citationsMap[cid];
            if (!c) return null;
            const isPinned = cid === pinnedId;
            const cleanTitle = stripExampleTag(c.title).replace(/\s*-\s*知乎\s*$/i, "");
            const votes = Number(c.upvotes || 0);
            const comments = Number(c.comments || 0);
            const enterCls = pageTurnSeq > 0 ? ` is-batch-entering-${pageTurnSeq % 2}` : "";

            return (
              <article
                key={cid}
                className={`answer-card${isPinned ? " is-pinned" : ""}${enterCls}`}
                data-cc-zone="answer-card"
                data-zhihu-post-card={c.id}
                style={{
                  ...(isCompact
                    ? {
                        paddingTop: isUltraDense ? "3px" : "5px",
                        paddingBottom: isUltraDense ? "4px" : "5px",
                        minHeight: 0
                      }
                    : undefined),
                  ...(pageTurnSeq > 0
                    ? ({ ["--stagger-i" as string]: String(Math.min(sIdx, 3)) } as React.CSSProperties)
                    : undefined)
                }}
              >
                <div style={{ minWidth: 0, maxWidth: "100%" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      gap: "8px",
                      marginBottom: isCompact ? "1px" : "2px",
                      fontSize: isUltraDense ? "11.2px" : "11.6px",
                      lineHeight: 1.25
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "baseline",
                        gap: "6px",
                        minWidth: 0,
                        overflow: "hidden",
                        whiteSpace: "nowrap"
                      }}
                    >
                      <strong style={{ color: "var(--ink)", flexShrink: 0 }}>
                        @{stripExampleTag(c.authorName)}
                      </strong>
                      {votes > 0 && (
                        <span
                          className="num-tab"
                          style={{ color: "var(--seal-red)", fontWeight: 800, flexShrink: 0 }}
                        >
                          · <ThumbUpVoteIcon /> {votes} 赞
                        </span>
                      )}
                      {comments > 0 && (
                        <span className="num-tab desktop-only" style={{ color: "var(--ink-muted)" }}>
                          · {comments} 评
                        </span>
                      )}
                      {c.authorBadge && (
                        <span
                          className="desktop-only"
                          style={{
                            color: "var(--ink-muted)",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis"
                          }}
                        >
                          · {conciseClause(c.authorBadge, 16)}
                        </span>
                      )}
                      {isPinned && (
                        <span className="tag-pill is-red" style={{ flexShrink: 0 }}>
                          · 当前定位
                        </span>
                      )}
                    </div>

                    <a
                      className="inline-orig-link"
                      style={{ flexShrink: 0 }}
                      href={c.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackMetricEvent("source_click")}
                    >
                      <span>看知乎原帖</span>
                      <ExtLinkIcon />
                    </a>
                  </div>

                  <a
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackMetricEvent("source_click")}
                    style={{
                      fontWeight: 800,
                      fontSize: isUltraDense ? "11.9px" : isDense ? "12.2px" : "12.8px",
                      lineHeight: isCompact ? 1.25 : 1.3,
                      color: "var(--ink)",
                      display: "block",
                      marginBottom: isCompact ? "2px" : "3px",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      textDecoration: "none"
                    }}
                    title={cleanTitle}
                  >
                    {cleanTitle}
                  </a>

                  <p
                    className="answer-excerpt"
                    style={
                      isCompact
                        ? {
                            margin: 0,
                            fontSize: isUltraDense ? "11.3px" : "11.6px",
                            lineHeight: isUltraDense ? 1.3 : 1.35,
                            display: "-webkit-box",
                            WebkitBoxOrient: "vertical",
                            WebkitLineClamp: excerptClamp,
                            overflow: "hidden"
                          }
                        : undefined
                    }
                  >
                    “{stripExampleTag(c.excerpt)}”
                  </p>
                </div>
              </article>
            );
          })
        )}
      </div>

      {!hidePager && totalPages > 1 && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            paddingTop: isPortraitFlow ? "10px" : isUltraDense ? "3px" : "4px",
            borderTop: "1px solid var(--rule-soft)",
            marginTop: "auto",
            flexShrink: 0
          }}
        >
          <button
            type="button"
            className="action-btn is-ghost"
            disabled={safePage <= 1}
            onClick={() => onChangePage?.(safePage - 1)}
          >
            <ArrowLeftIcon />
            <span>上一页</span>
          </button>
          <span className="num-tab" style={{ fontSize: "11.8px", fontWeight: 700, color: "var(--ink-muted)" }}>
            第 {safePage} / {totalPages} 页（共 {total} 篇知乎原帖）
          </span>
          <button
            type="button"
            className="action-btn is-ghost"
            disabled={safePage >= totalPages}
            onClick={() => onChangePage?.(safePage + 1)}
          >
            <span>下一页</span>
            <ArrowRightIcon />
          </button>
        </div>
      )}
    </div>
  );
};

export interface DualPlateSpreadProps {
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
  subTitle?: string;
  halfLeftLabel?: string;
  halfRightLabel?: string;
  leftPlate: React.ReactNode;
  rightPlate: React.ReactNode;
  onJumpHome: () => void;
  onClearSubPage: () => void;
  onGoBack: () => void;
  onSetPortraitHalf: (half: "left" | "right") => void;
  onSetSubTab05: (tab: "A" | "B") => void;
  onSubmitSearchQuery: (q: string) => void;
  onSelectPresetTopic: (key: PresetTopicKey, customQuery?: string) => void;
  onOpenNewsstand: () => void;
  onJumpEdition?: (ed: EditionCode) => void;
}

export const DualPlateSpread: React.FC<DualPlateSpreadProps> = ({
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
  subTitle = "",
  halfLeftLabel: _halfLeftLabel = "① 上半页",
  halfRightLabel: _halfRightLabel = "② 下半页",
  leftPlate,
  rightPlate,
  onJumpHome,
  onClearSubPage,
  onGoBack,
  onSetPortraitHalf,
  onSetSubTab05,
  onSubmitSearchQuery,
  onSelectPresetTopic,
  onOpenNewsstand
}) => {
  void _halfLeftLabel;
  void _halfRightLabel;
  const [inlineSearchOpen, setInlineSearchOpen] = useState(false);
  const spreadScrollRef = useRef<HTMLDivElement>(null);
  const rightPlateRef = useRef<HTMLElement>(null);

  const category = resolveTopicCategory(workspace);
  const copy = getCategoryUiCopy(category, workspace.meta.query);
  const aiBadge = getAiRefinementBadge(workspace.meta);

  const half = route.portraitHalf || "left";
  const isInner = Boolean(route.subType) || route.edition !== "00";
  const isSub = Boolean(route.subType);
  const canBack = isInner || hasHistory;
  const edTitle = copy.editionFullNames[route.edition] || "00 总览";
  const cleanQuery = stripExampleTag(workspace.meta.query);
  const activeLogoKey = brandLogo || DEFAULT_BRAND_LOGO;

  // 响应全局 `/` 快捷键唤出内页搜索抽屉并聚焦
  useEffect(() => {
    if (!isInner) return;
    const onOpenSearch = () => {
      setInlineSearchOpen(true);
      requestAnimationFrame(() => {
        const input = document.querySelector<HTMLInputElement>(
          ".inline-search-drawer.is-open .clean-search-input, .portrait-search-drawer.is-open .clean-search-input"
        );
        input?.focus();
      });
    };
    window.addEventListener("broadsheet:open-inline-search", onOpenSearch);
    return () => window.removeEventListener("broadsheet:open-inline-search", onOpenSearch);
  }, [isInner]);

  // Esc 优先关闭内页搜索抽屉
  useEffect(() => {
    if (!inlineSearchOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setInlineSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onEsc, true);
    return () => window.removeEventListener("keydown", onEsc, true);
  }, [inlineSearchOpen]);

  // 切换版次、核验子页、05子Tab或课题时自动归零回顶并收起搜索抽屉
  useEffect(() => {
    setInlineSearchOpen(false);
    if (spreadScrollRef.current) {
      spreadScrollRef.current.scrollTop = 0;
    }
  }, [
    route.edition,
    route.subType,
    route.subTab05,
    workspace.meta.topicId,
    workspace.meta.query
  ]);

  const handleSpreadScroll = useCallback(() => {
    if (orient !== "portrait") return;
    const scrollBox = spreadScrollRef.current;
    const rightEl = rightPlateRef.current;
    if (!scrollBox || !rightEl) return;
    const nearBottom =
      scrollBox.scrollTop + scrollBox.clientHeight >= scrollBox.scrollHeight - 20;
    const triggerLine = scrollBox.scrollTop + scrollBox.clientHeight * 0.38;
    const nextHalf: "left" | "right" =
      nearBottom || triggerLine >= rightEl.offsetTop ? "right" : "left";
    if (nextHalf !== half) {
      onSetPortraitHalf(nextHalf);
    }
  }, [half, onSetPortraitHalf, orient]);

  return (
    <>
      {isInner && (
        <header className="running-broadsheet-header" data-cc-zone="running-header">
          <div className="running-header-row">
            <div className="running-brand-crumb">
              {brandLogo && (
                <button
                  type="button"
                  className="masthead-brand-emblem-btn"
                  style={{ transform: "none", padding: 0 }}
                  title="对比切换品牌 Logo（L1–L5）"
                  onClick={onOpenLogoPicker}
                >
                  <BrandLogoSvg logoKey={brandLogo} size={22} mode="paper" />
                </button>
              )}
              <span
                className="running-mini-masthead"
                title="回到 00 总览"
                onClick={onJumpHome}
              >
                今天学点啥
              </span>
              <div className="crumb-trail">
                <button type="button" className="crumb-link-btn" onClick={onJumpHome}>
                  00 总览
                </button>
                <ArrowRightIcon />
                {isSub ? (
                  <>
                    <button type="button" className="crumb-link-btn" onClick={onClearSubPage}>
                      {edTitle}
                    </button>
                    <ArrowRightIcon />
                    <span style={{ color: "var(--seal-red)", fontWeight: 800 }}>{subTitle}</span>
                  </>
                ) : (
                  <span style={{ color: "var(--seal-red)", fontWeight: 800 }}>{edTitle}</span>
                )}
              </div>
            </div>

            <div className="running-center-topic">
              <span style={{ color: "var(--ink-muted)", fontWeight: 700 }}>当前在看：</span>
              <strong style={{ color: "var(--seal-red)" }}>{cleanQuery}</strong>
              <span style={{ color: "var(--rule-mid)" }}>·</span>
              <span className="num-tab" style={{ fontWeight: 700, color: "var(--ink)" }}>
                {isSearching
                  ? "正在翻检知乎真帖…"
                  : !workspaceReady
                    ? "装载知乎真帖中…"
                    : `共 ${workspace.meta.sampleSize} 篇知乎真帖`}
              </span>
              {workspaceReady && !isSearching && (
                <span
                  className={`ai-refinement-micro-badge is-${aiBadge.tone}`}
                  title={aiBadge.title}
                >
                  {aiBadge.label}
                </span>
              )}
            </div>

            <div className="running-actions-right">
              <button
                type="button"
                className={`action-btn is-ghost${inlineSearchOpen ? " is-active" : ""}`}
                aria-expanded={inlineSearchOpen}
                onClick={() => setInlineSearchOpen((v) => !v)}
              >
                <SearchLensIcon />
                <span>搜别的话题</span>
              </button>
              <button type="button" className="action-btn" onClick={onGoBack}>
                <ReturnArrowIcon />
                <span>{isSub ? "返回上一页" : "回 00 总览"}</span>
              </button>
            </div>
          </div>
          <div
            className={`broadsheet-double-rule is-compact${isSearching ? " is-searching" : ""}`}
            aria-hidden="true"
          />
          <div
            className={`inline-search-drawer${inlineSearchOpen ? " is-open" : ""}`}
            aria-hidden={!inlineSearchOpen}
          >
            <div className="inline-search-drawer-inner">
              <div className="inline-search-drawer-pad">
                <CaseSearchHeaderBlock
                  topicKey={topicKey}
                  coldQuery={coldQuery}
                  isSearching={isSearching}
                  isDrawer
                  recentTopics={recentTopics}
                  hotTopics={hotTopics}
                  onCancelSearch={onCancelSearch}
                  onSubmitQuery={(q) => {
                    setInlineSearchOpen(false);
                    onSubmitSearchQuery(q);
                  }}
                  onSelectPresetTopic={(k, cq) => {
                    setInlineSearchOpen(false);
                    onSelectPresetTopic(k, cq);
                  }}
                  onOpenNewsstand={() => {
                    setInlineSearchOpen(false);
                    onOpenNewsstand();
                  }}
                  onCloseDrawer={() => setInlineSearchOpen(false)}
                />
              </div>
            </div>
          </div>
        </header>
      )}

      {/* 手机/竖版极简粘性早报顶栏（00 头版去重搜索键，移除多余上下半页分段栏） */}
      <div className="portrait-top-bar" data-no-swipe="1">
        <div className="portrait-masthead-box">
          <div className="portrait-brand-strip">
            <div className="portrait-brand-left">
              <button
                type="button"
                className="masthead-brand-emblem-btn portrait-seal-btn"
                title="对比切换品牌印鉴（L1–L5）"
                aria-label="对比切换品牌印鉴"
                onClick={onOpenLogoPicker}
              >
                <BrandLogoSvg logoKey={activeLogoKey} size={22} mode="paper" />
              </button>
              <button
                type="button"
                className="portrait-brand-title"
                title="回到 00 总览"
                onClick={onJumpHome}
              >
                今天学点啥
              </button>
              <span className="portrait-ed-pill">
                {isSub ? conciseClause(subTitle || edTitle, 9) : edTitle}
              </span>
            </div>

            <div className="portrait-brand-actions">
              {isInner ? (
                <>
                  <button
                    type="button"
                    className={`portrait-top-action-btn${inlineSearchOpen ? " is-open" : ""}`}
                    aria-expanded={inlineSearchOpen}
                    onClick={() => setInlineSearchOpen((v) => !v)}
                  >
                    <SearchLensIcon />
                    <span>搜话题</span>
                  </button>
                  {canBack && (
                    <button
                      type="button"
                      className="portrait-top-action-btn is-back"
                      onClick={onGoBack}
                    >
                      <ReturnArrowIcon />
                      <span>返回</span>
                    </button>
                  )}
                </>
              ) : (
                <span className="num-tab portrait-sample-pill">
                  {isSearching
                    ? "翻检中…"
                    : !workspaceReady
                      ? "装载中…"
                      : `${workspace.meta.sampleSize} 篇真帖`}
                </span>
              )}
            </div>
          </div>

          <div className="portrait-folio-micro">
            <span className="portrait-folio-topic">
              当前：<strong>{cleanQuery}</strong>
            </span>
            <span className="num-tab portrait-folio-meta">
              {isSearching ? (
                <span className="search-live-status">
                  <span className="search-live-pulse" aria-hidden="true" />
                  <span>正在翻检知乎真帖…</span>
                </span>
              ) : isInner ? (
                `${workspace.meta.sampleSize} 篇真帖 · 有帖有据`
              ) : (
                "知乎过来人真话汇编"
              )}
            </span>
          </div>

          <div
            className={`broadsheet-double-rule is-compact${isSearching ? " is-searching" : ""}`}
            aria-hidden="true"
          />
        </div>

        {isInner && (
          <div
            className={`portrait-search-drawer${inlineSearchOpen ? " is-open" : ""}`}
            aria-hidden={!inlineSearchOpen}
          >
            <div className="inline-search-drawer-inner">
              <div className="portrait-search-drawer-pad">
                <CaseSearchHeaderBlock
                  topicKey={topicKey}
                  coldQuery={coldQuery}
                  isSearching={isSearching}
                  isDrawer
                  recentTopics={recentTopics}
                  hotTopics={hotTopics}
                  onCancelSearch={onCancelSearch}
                  onSubmitQuery={(q) => {
                    setInlineSearchOpen(false);
                    onSubmitSearchQuery(q);
                  }}
                  onSelectPresetTopic={(k, cq) => {
                    setInlineSearchOpen(false);
                    onSelectPresetTopic(k, cq);
                  }}
                  onOpenNewsstand={() => {
                    setInlineSearchOpen(false);
                    onOpenNewsstand();
                  }}
                  onCloseDrawer={() => setInlineSearchOpen(false)}
                />
              </div>
            </div>
          </div>
        )}

        {route.edition === "05" && !route.subType && (
          <div
            className="portrait-half-switcher is-sub05-bar"
            role="tablist"
            aria-label="05版子栏目切换"
            data-active-idx={route.subTab05 === "B" ? "1" : "0"}
          >
            <button
              type="button"
              role="tab"
              aria-selected={route.subTab05 === "A"}
              className={`portrait-half-btn${route.subTab05 === "A" ? " is-active" : ""}`}
              data-sub05-tab="A"
              onClick={() => onSetSubTab05("A")}
            >
              {copy.ed05.portraitTabALabel}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={route.subTab05 === "B"}
              className={`portrait-half-btn${route.subTab05 === "B" ? " is-active" : ""}`}
              data-sub05-tab="B"
              onClick={() => onSetSubTab05("B")}
            >
              {copy.ed05.portraitTabBLabel}
            </button>
          </div>
        )}
      </div>

      <div
        className="dual-plate-spread"
        ref={spreadScrollRef}
        onScroll={handleSpreadScroll}
      >
        <section className="page-plate is-left">
          {leftPlate}
        </section>
        {(orient !== "portrait" || rightPlate !== null) && (
          <>
            <div className="center-fold-corridor" aria-hidden="true" />
            <section className="page-plate is-right" ref={rightPlateRef}>
              {rightPlate}
            </section>
          </>
        )}
      </div>
    </>
  );
};
