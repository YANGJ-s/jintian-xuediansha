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
  TargetGoalTag,
  TopicWorkspace
} from "../数据类型/专刊契约";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckTickIcon,
  CopyDocIcon,
  ExtLinkIcon,
  HollowCinnabarSealSvg,
  ScissorsFloatingIcon
} from "../样式与资源/内联矢量印章与图标";
import type { FiveDimCustomizationState } from "../状态管理/本地定制与计量引擎";
import { conciseClause, stripExampleTag } from "../状态管理/本地定制与计量引擎";
import { buildSafeZhihuSearchUrlClient } from "../状态管理/专刊数据适配器";
import { getCategoryUiCopy, resolveTopicCategory } from "../状态管理/课题分类文案字典";
import {
  activateOnKey,
  BatchSwitchBtn,
  DualPlateSpread,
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

export interface Edition05SupplementPageProps {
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
  icebreakerText: string;
  onUpdateFiveDim: (partial: Partial<FiveDimCustomizationState>) => void;
  onCopyText: (txt: string) => void;
  onOpenToolProof: (toolIdx: number) => void;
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

export const Edition05SupplementPage: React.FC<Edition05SupplementPageProps> = ({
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
  icebreakerText,
  onUpdateFiveDim,
  onCopyText,
  onOpenToolProof,
  onDrillEdition,
  onJumpHome,
  onGoBack,
  onSetPortraitHalf,
  onSetSubTab05,
  onSubmitSearchQuery,
  onSelectPresetTopic,
  onOpenNewsstand
}) => {
  const [customDraft, setCustomDraft] = useState<string>(icebreakerText);
  const [editingDraft, setEditingDraft] = useState<boolean>(false);

  useEffect(() => {
    setCustomDraft(icebreakerText);
    setEditingDraft(false);
  }, [icebreakerText]);

  const category = resolveTopicCategory(workspace);
  const copy = getCategoryUiCopy(category, workspace.meta.query);

  const isPortrait = orient === "portrait";
  const rawFlags = useViewportHeightFlags();
  const isShortDesktop = !isPortrait && rawFlags.isShortDesktop;
  const isTallDesktop = !isPortrait && rawFlags.isTallDesktop;

  const [tabALeftBatchIdx, setTabALeftBatchIdx] = useState<number>(0);
  const [tabARightBatchIdx, setTabARightBatchIdx] = useState<number>(0);
  const [tabBExpBatchIdx, setTabBExpBatchIdx] = useState<number>(0);

  const metaTopicId = (workspace.meta as { topicId?: string }).topicId ?? "";
  useEffect(() => {
    setTabALeftBatchIdx(0);
    setTabARightBatchIdx(0);
    setTabBExpBatchIdx(0);
  }, [topicKey, metaTopicId, workspace.meta.query]);

  const ent = workspace.enter;
  const tab = route.subTab05 || "A";
  const citationsMap = workspace.citations || {};
  const totalCitationCount = Object.keys(citationsMap).length;

  // Tab A 左页：4 款工具内嵌知乎答主实测原话（竖版/矮屏每款1篇，标准/高屏桌面每款2篇），配换批轮换
  const visibleTools = useMemo(() => (ent.domesticTools || []).slice(0, 4), [ent.domesticTools]);
  const perToolCount: number = isPortrait ? 1 : isShortDesktop ? 1 : 2;

  const tabAToolBatch = useMemo(() => {
    if (totalCitationCount === 0 || visibleTools.length === 0 || perToolCount <= 0) {
      return {
        byToolIdx: [] as CitationItem[][],
        flatIds: [] as string[],
        safeBatchIdx: 0,
        totalBatches: 1
      };
    }

    const totalNeeded = visibleTools.length * perToolCount;
    const seedIds: string[] = [];
    const seedItems: CitationItem[] = [];

    for (const t of visibleTools) {
      const picked = pickDistinctCitations(citationsMap, t.citationIds || [], perToolCount, seedIds);
      for (const item of picked) {
        seedIds.push(item.id);
        seedItems.push(item);
      }
    }

    const toolRegex = /工具|软件|装备|器材|免费|平价|替代|下载|配置|好用|实测|新手|入门/;
    const keywordIds = Object.values(citationsMap)
      .filter((c) => toolRegex.test(`${c.title || ""} ${c.excerpt || ""}`))
      .sort((a, b) => (b.upvotes || 0) - (a.upvotes || 0))
      .map((c) => c.id);
    const allToolPrefIds = [
      ...visibleTools.flatMap((t) => t.citationIds || []),
      ...keywordIds
    ];

    const restItems = pickDistinctCitations(
      citationsMap,
      allToolPrefIds,
      Math.max(0, totalCitationCount - seedIds.length),
      seedIds
    );
    const orderedPool = [...seedItems, ...restItems];
    if (orderedPool.length === 0) {
      return {
        byToolIdx: [] as CitationItem[][],
        flatIds: [] as string[],
        safeBatchIdx: 0,
        totalBatches: 1
      };
    }

    const totalBatches = Math.max(1, Math.ceil(orderedPool.length / totalNeeded));
    const safeBatchIdx = ((tabALeftBatchIdx % totalBatches) + totalBatches) % totalBatches;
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

    const byToolIdx = visibleTools.map((_, idx) =>
      batchSlice.slice(idx * perToolCount, (idx + 1) * perToolCount)
    );
    return {
      byToolIdx,
      flatIds: batchSlice.map((x) => x.id),
      safeBatchIdx,
      totalBatches
    };
  }, [totalCitationCount, visibleTools, perToolCount, citationsMap, tabALeftBatchIdx]);

  // Tab A 右页：黑话出处与标杆实战原帖引文池（与左页当前展示去重，支持换批轮换）
  const rightACount = isPortrait ? 2 : isShortDesktop ? 2 : isTallDesktop ? 6 : 4;
  const tabARightBatch = useMemo(() => {
    if (totalCitationCount === 0) {
      return { items: [] as CitationItem[], safeBatchIdx: 0, totalBatches: 1, totalPool: 0 };
    }
    const slangList = ent.slangAndCases?.slang || [];
    const benchList = ent.slangAndCases?.benchmarks || [];
    const learnList = ent.directExits?.learn?.zhihuPriority || [];
    const prefIds: Array<string | undefined | null> = [
      ...benchList.flatMap((b) => b.citationIds || (b.citationId ? [b.citationId] : [])),
      ...slangList.flatMap((s) => s.citationIds || (s.citationId ? [s.citationId] : [])),
      ...learnList.map((l) => l.citationId)
    ];
    const canExcludeLeft = totalCitationCount >= tabAToolBatch.flatIds.length + rightACount;
    const excludeIds = canExcludeLeft ? tabAToolBatch.flatIds : [];
    return pickCitationBatch(citationsMap, prefIds, tabARightBatchIdx, rightACount, excludeIds);
  }, [
    totalCitationCount,
    ent.slangAndCases,
    ent.directExits,
    tabAToolBatch.flatIds,
    rightACount,
    citationsMap,
    tabARightBatchIdx
  ]);

  // Tab B：高赞实操经验原帖（桌面8篇4×2 / 矮屏6篇3×2 / 竖版精选3篇）+ 5条推荐问题 + 三大直达出口
  const expTargetCount = isPortrait ? 3 : isShortDesktop ? 6 : 8;
  const { expBatch, recQuestions, directExitCells } = useMemo(() => {
    const exits = ent.directExits;
    const learnPri = exits?.learn?.zhihuPriority || [];
    const commItems = exits?.community?.zhihuCirclesAndCreators || [];
    const earnItems = exits?.applyAndEarn || [];
    const benchArr = ent.slangAndCases?.benchmarks || [];

    const preferredIds: Array<string | undefined | null> = [
      ...learnPri.map((x) => x.citationId),
      ...benchArr.flatMap((b) => b.citationIds || (b.citationId ? [b.citationId] : [])),
      ...(ent.knowledgeNodes || []).flatMap((n) => n.citationIds || []),
      ...earnItems.map((e) => e.ruleCitationId)
    ];

    const batchRes =
      totalCitationCount > 0
        ? pickCitationBatch(citationsMap, preferredIds, tabBExpBatchIdx, expTargetCount, [])
        : { items: [] as CitationItem[], safeBatchIdx: 0, totalBatches: 1, totalPool: 0 };

    const qList: Array<{ label: string; title: string; url: string }> = [];
    const seenUrls = new Set<string>();
    const addQ = (label: string, title: string, url: string) => {
      const cleanT = stripExampleTag(title).replace(/\s*-\s*知乎\s*$/i, "");
      if (!url || !cleanT || seenUrls.has(url) || qList.length >= 5) return;
      seenUrls.add(url);
      qList.push({ label: stripExampleTag(label), title: cleanT, url });
    };

    for (const c of commItems) {
      addQ(c.type || "同好讨论", c.title, c.url);
    }
    for (const lp of learnPri) {
      addQ(lp.tag || "高赞问答", lp.title, lp.url);
    }
    for (const ea of earnItems) {
      addQ("实战指南", ea.title, ea.entryUrl);
    }
    for (const b of benchArr) {
      addQ("经验标杆", b.nameOrWork, b.zhihuUrl);
    }
    for (const cite of Object.values(citationsMap)) {
      if (qList.length >= 5) break;
      addQ("知乎问答", cite.title, cite.url);
    }
    while (qList.length < 5) {
      const idx = qList.length + 1;
      const kw =
        idx === 1
          ? `${workspace.meta.query} 零基础怎么入门`
          : idx === 2
            ? `${workspace.meta.query} 新手避坑建议`
            : idx === 3
              ? `${workspace.meta.query} 自学多久能学会`
              : idx === 4
                ? `${workspace.meta.query} 入门装备怎么选`
                : `${workspace.meta.query} 过来人真实体验`;
      const fallbackUrl = buildSafeZhihuSearchUrlClient(kw);
      qList.push({ label: "知乎热议", title: kw, url: fallbackUrl });
    }

    const exitCells = [
      {
        tag: "出口一 · 深造体系",
        toneColor: "var(--steel-blue)",
        title: stripExampleTag(learnPri[0]?.title || `${workspace.meta.query} 高赞体系专栏`).replace(
          /\s*-\s*知乎\s*$/i,
          ""
        ),
        url:
          learnPri[0]?.url ||
          buildSafeZhihuSearchUrlClient(`${workspace.meta.query} 系统学习路线 专栏`)
      },
      {
        tag: "出口二 · 同好圈子",
        toneColor: "var(--sage-green)",
        title: stripExampleTag(commItems[0]?.title || `${workspace.meta.query} 新手打卡交流`).replace(
          /\s*-\s*知乎\s*$/i,
          ""
        ),
        url:
          commItems[0]?.url ||
          buildSafeZhihuSearchUrlClient(`${workspace.meta.query} 新手交流 打卡`)
      },
      {
        tag: "出口三 · 实战应用",
        toneColor: "var(--seal-red)",
        title: stripExampleTag(earnItems[0]?.title || `${workspace.meta.query} 作品产出与进阶`).replace(
          /\s*-\s*知乎\s*$/i,
          ""
        ),
        url:
          earnItems[0]?.entryUrl ||
          buildSafeZhihuSearchUrlClient(`${workspace.meta.query} 实战作品 进阶经验`)
      }
    ];

    return { expBatch: batchRes, recQuestions: qList.slice(0, 5), directExitCells: exitCells };
  }, [
    ent.directExits,
    ent.knowledgeNodes,
    ent.slangAndCases?.benchmarks,
    totalCitationCount,
    citationsMap,
    tabBExpBatchIdx,
    expTargetCount,
    workspace.meta.query
  ]);

  const topDualTabs = (
    <div
      className="dual-big-tabs ed05-sub-tabs desktop-only"
      role="tablist"
      aria-label="05章节子视图切换"
      data-active-idx={tab === "B" ? "1" : "0"}
    >
      <button
        type="button"
        role="tab"
        aria-selected={tab === "A"}
        className={`big-tab-btn${tab === "A" ? " is-active" : ""}`}
        data-sub05-tab="A"
        onClick={() => onSetSubTab05("A")}
      >
        {copy.ed05.tabALabel}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === "B"}
        className={`big-tab-btn${tab === "B" ? " is-active" : ""}`}
        data-sub05-tab="B"
        onClick={() => onSetSubTab05("B")}
      >
        {copy.ed05.tabBLabel}
      </button>
    </div>
  );

  // ==================== 副刊 Tab A：开放式装备/工具清单 + 常聊词典与参考帖 ====================
  if (tab === "A") {
    const tools = ent.domesticTools || [];
    const safeToolUrl = buildSafeZhihuSearchUrlClient(`${workspace.meta.query} 新手装备 工具推荐`);
    const slangArr = ent.slangAndCases?.slang || [];
    const benchArr = ent.slangAndCases?.benchmarks || [];

    const leftA = (
      <>
        {topDualTabs}
        <div
          className="mod-card"
          style={{
            flex: 1,
            justifyContent: "space-between",
            gap: isPortrait ? undefined : isShortDesktop ? "5px" : "8px"
          }}
          data-cc-zone="ed05-tools"
        >
          <div className="mod-head">
            <div className="mod-head-left">
              <SectionOrderStamp num="01" tone="red" size="inner" />
              <h2 className="mod-title">{copy.ed05.toolsTitle}</h2>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
              <span className="tag-pill is-green">
                {isPortrait || isShortDesktop
                  ? copy.ed04.budgetLabels[fiveDim.budget]
                  : `预算偏好：${copy.ed04.budgetLabels[fiveDim.budget]}`}
              </span>
              {tools.length > 0 && (
                <BatchSwitchBtn
                  batchIdx={tabAToolBatch.safeBatchIdx}
                  totalBatches={tabAToolBatch.totalBatches}
                  shortLabel
                  onSwitch={() => setTabALeftBatchIdx((v) => v + 1)}
                />
              )}
            </div>
          </div>

          {tools.length > 0 ? (
            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: "grid",
                gridTemplateColumns: isPortrait ? "1fr" : "repeat(2, minmax(0, 1fr))",
                gridTemplateRows: isPortrait
                  ? undefined
                  : `repeat(${Math.max(1, Math.ceil(visibleTools.length / 2))}, minmax(0, 1fr))`,
                gap: isPortrait ? "14px" : "0",
                overflow: isPortrait ? "visible" : "hidden"
              }}
            >
              {visibleTools.map((t, idx) => {
                const isFree = t.pricingTier === "free" || t.pricingTier === "freemium";
                const tierLabel =
                  t.pricingTier === "free"
                    ? "完全免费"
                    : t.pricingTier === "freemium"
                      ? "免费够用"
                      : "平价按需";
                const fit =
                  (t.recommendedForBudget && t.recommendedForBudget.includes(fiveDim.budget)) ||
                  (fiveDim.budget === "zero" && isFree) ||
                  fiveDim.budget === "paid";
                const priceDesc =
                  t.priceNote ||
                  (t.pricingTier === "free"
                    ? "核心功能完全免费"
                    : t.pricingTier === "freemium"
                      ? "日常起步免费够用"
                      : "按需小额投入");
                const embeddedCites = tabAToolBatch.byToolIdx[idx] || [];
                const fallbackCite =
                  embeddedCites[0] ||
                  (t.citationIds?.[0] ? citationsMap[t.citationIds[0]] : null);

                const isRightCol = !isPortrait && idx % 2 === 1;
                const isTopRow = !isPortrait && idx < 2 && visibleTools.length > 2;

                return (
                  <div
                    key={idx}
                    className="click-row"
                    tabIndex={0}
                    role="button"
                    data-open-tool={idx}
                    onClick={() => onOpenToolProof(idx)}
                    onKeyDown={activateOnKey(() => onOpenToolProof(idx))}
                    style={{
                      padding: isPortrait
                        ? "4px 0 14px"
                        : isShortDesktop
                          ? `${isTopRow ? "2px" : "6px"} ${isRightCol ? "0" : "10px"} ${isTopRow ? "6px" : "2px"} ${isRightCol ? "10px" : "0"}`
                          : `${isTopRow ? "4px" : "8px"} ${isRightCol ? "0" : "12px"} ${isTopRow ? "8px" : "4px"} ${isRightCol ? "12px" : "0"}`,
                      borderLeft: isRightCol ? "1px solid var(--rule-soft)" : "none",
                      borderBottom: isPortrait
                        ? idx < visibleTools.length - 1
                          ? "1px dashed var(--rule-mid)"
                          : "none"
                        : isTopRow
                          ? "1px dashed var(--rule-mid)"
                          : "none",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "flex-start",
                      gap: isPortrait ? "7px" : isShortDesktop ? "3px" : "5px",
                      minHeight: 0,
                      overflow: isPortrait ? "visible" : "hidden"
                    }}
                  >
                    <div>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "baseline",
                          gap: "6px",
                          marginBottom: "3px"
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "baseline", gap: "5px", minWidth: 0 }}>
                          <span
                            className="editorial-step-num"
                            style={{ fontSize: isShortDesktop ? "17px" : "19px", minWidth: "18px" }}
                          >
                            {idx + 1}.
                          </span>
                          <strong
                            style={{
                              fontSize: isPortrait ? "14.5px" : isShortDesktop ? "12.2px" : "12.6px",
                              lineHeight: 1.3,
                              color: "var(--ink)",
                              whiteSpace: isPortrait ? "normal" : "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis"
                            }}
                          >
                            {stripExampleTag(t.name)}
                          </strong>
                        </div>
                        <span className={`tag-pill ${isFree ? "is-green" : "is-red"}`}>
                          {tierLabel}
                        </span>
                      </div>

                      <div
                        style={{
                          fontSize: isPortrait ? "13.2px" : "11.4px",
                          color: "var(--ink-body)",
                          marginBottom: "3px",
                          lineHeight: isPortrait ? 1.54 : 1.28,
                          whiteSpace: isPortrait ? "normal" : "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis"
                        }}
                      >
                        <strong>怎么用：</strong>
                        {isPortrait ? stripExampleTag(t.domesticAccess) : conciseClause(t.domesticAccess, 22)}
                      </div>

                      <div
                        style={{
                          fontSize: isPortrait ? "13px" : "11.3px",
                          color: "var(--ink-muted)",
                          lineHeight: isPortrait ? 1.56 : 1.3,
                          display: "-webkit-box",
                          WebkitLineClamp: isPortrait ? 2 : isShortDesktop ? 1 : 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden"
                        }}
                      >
                        {stripExampleTag(t.bestFor)}（{stripExampleTag(priceDesc)}）
                      </div>
                    </div>

                    {embeddedCites.length > 0 && (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: isPortrait ? "12px" : isShortDesktop ? "3px" : "5px",
                          paddingTop: "2px",
                          minHeight: 0,
                          overflow: isPortrait ? "visible" : "hidden"
                        }}
                      >
                        {embeddedCites.map((cite, cIdx) => (
                          <InlineZhihuPostCard
                            key={cite.id}
                            citation={cite}
                            tone={cIdx === 0 ? "sage" : "default"}
                            linkLabel="实测帖"
                            compact={!isPortrait}
                            hideTitle
                            maxLines={isPortrait ? 2 : isTallDesktop ? 2 : 1}
                            staggerIdx={idx + cIdx}
                            batchSeq={tabALeftBatchIdx}
                          />
                        ))}
                      </div>
                    )}

                    <div
                      style={{
                        marginTop: "auto",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: isPortrait ? "12.4px" : "11.3px"
                      }}
                    >
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "3px",
                          fontWeight: 700,
                          color: fit ? "var(--sage-green)" : "var(--ink-muted)"
                        }}
                      >
                        {fit && <CheckTickIcon />}
                        <span>{fit ? "符合当前预算" : "备选参考"}</span>
                      </span>
                      {isPortrait && fallbackCite && embeddedCites.length === 0 ? (
                        <a
                          className="inline-orig-link"
                          href={fallbackCite.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span>实测原帖</span>
                          <ExtLinkIcon />
                        </a>
                      ) : (
                        <span style={{ color: "var(--steel-blue)", fontWeight: 700 }}>
                          详情 <span className="drill-cue-arrow" aria-hidden="true">▸</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ flex: 1, display: "flex", alignItems: "center" }}>
              <div className="honest-empty-box" style={{ width: "100%" }}>
                <HollowCinnabarSealSvg size={44} />
                <div style={{ fontSize: "12px", lineHeight: 1.46 }}>
                  <strong
                    style={{
                      color: "var(--seal-red)",
                      fontSize: "13px",
                      display: "block",
                      marginBottom: "4px"
                    }}
                  >
                    样本暂缺 · 不瞎编装备与工具清单
                  </strong>
                  <div style={{ color: "var(--ink-body)", marginBottom: "6px" }}>
                    为免推荐过时或带广告的工具，建议直接点下面去知乎看答主最新实测：
                  </div>
                  <a
                    className="action-btn is-primary"
                    href={safeToolUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>去知乎搜「{stripExampleTag(workspace.meta.query)}」实测工具</span>
                    <ExtLinkIcon />
                  </a>
                </div>
              </div>
            </div>
          )}

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "6px",
              paddingTop: "4px",
              borderTop: "1px solid var(--rule-soft)",
              flexShrink: 0
            }}
          >
            <span style={{ fontSize: "11.3px", color: "var(--ink-muted)" }}>
              点「实测帖」直达知乎原文 · 点卡片展开工具档案
            </span>
            <button
              type="button"
              className="action-btn is-primary"
              onClick={() => onSetSubTab05("B")}
            >
              <span>看 {copy.ed05.portraitTabBLabel}</span>
              <ArrowRightIcon />
            </button>
          </div>
        </div>
      </>
    );

    const hasRightACites = tabARightBatch.items.length > 0;

    const rightA = (
      <>
        <div
          className="mod-card"
          style={
            hasRightACites
              ? {
                  flexShrink: 0,
                  gap: isPortrait ? undefined : isShortDesktop ? "4px" : "6px"
                }
              : {
                  flex: 1,
                  justifyContent: "space-between",
                  gap: isPortrait ? undefined : "8px"
                }
          }
          data-cc-zone="ed05-slang"
        >
          <div className="mod-head">
            <div className="mod-head-left">
              <SectionOrderStamp num="02" tone="ink" size="inner" />
              <h3 className="mod-title">{copy.ed05.slangTitle}</h3>
            </div>
            <span className="mod-sub-note">看帖不再犯迷糊</span>
          </div>

          {slangArr.length > 0 ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: isPortrait ? "12px" : isShortDesktop ? "3px" : "5px"
              }}
            >
              {slangArr.slice(0, 3).map((s, idx) => {
                const firstCid =
                  s.citationIds && s.citationIds.length > 0 ? s.citationIds[0] : s.citationId;
                const sCite = firstCid ? citationsMap[firstCid] : null;
                const isLast = idx === Math.min(2, slangArr.length - 1);

                return (
                  <div
                    key={idx}
                    style={{
                      padding: isPortrait ? "4px 0 12px" : isShortDesktop ? "2px 0 4px" : "3px 0 5px",
                      borderBottom: isLast ? "none" : "1px dashed var(--rule-mid)",
                      display: "flex",
                      flexDirection: "column",
                      gap: isPortrait ? "5px" : "2px",
                      overflow: "hidden"
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        gap: "6px"
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "baseline", gap: "6px", minWidth: 0 }}>
                        <strong
                          style={{
                            fontFamily: "var(--font-serif)",
                            fontSize: isPortrait ? "14px" : isShortDesktop ? "12.8px" : "13.2px",
                            color: "var(--seal-red)"
                          }}
                        >
                          「{stripExampleTag(s.term)}」
                        </strong>
                        <span style={{ fontSize: "11.5px", fontWeight: 700, color: "var(--ink-muted)" }}>
                          大白话意思是
                        </span>
                      </div>
                      {sCite && (
                        <a
                          className="inline-orig-link"
                          href={sCite.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <span>出处原帖</span>
                          <ExtLinkIcon />
                        </a>
                      )}
                    </div>

                    <div
                      style={{
                        fontSize: isPortrait ? "13.4px" : "11.8px",
                        fontWeight: 700,
                        lineHeight: isPortrait ? 1.58 : 1.32,
                        color: "var(--ink)",
                        display: "-webkit-box",
                        WebkitLineClamp: isShortDesktop ? 1 : 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden"
                      }}
                    >
                      {stripExampleTag(s.plainMeaning)}
                    </div>

                    {!isPortrait && (
                      <div
                        style={{
                          fontFamily: "var(--font-serif)",
                          fontSize: "11.2px",
                          color: "var(--ink-muted)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis"
                        }}
                      >
                        答主原话：“{stripExampleTag(s.contextQuote)}”
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ fontSize: "11.5px", color: "var(--ink-muted)", lineHeight: 1.4 }}>
              当前话题暂无晦涩行话门槛，可直接对照下方知乎高赞参考帖起步。
            </div>
          )}
        </div>

        <div
          className="mod-card"
          style={
            hasRightACites && !isShortDesktop && !isPortrait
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
          data-cc-zone="ed05-cases"
        >
          <div className="mod-head">
            <div className="mod-head-left">
              <SectionOrderStamp num="03" tone="green" size="inner" />
              <h3 className="mod-title">知乎标杆参考帖与过来人原话</h3>
            </div>
            <BatchSwitchBtn
              batchIdx={tabARightBatch.safeBatchIdx}
              totalBatches={tabARightBatch.totalBatches}
              shortLabel
              onSwitch={() => setTabARightBatchIdx((v) => v + 1)}
            />
          </div>

          {benchArr.length > 0 && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  !isPortrait && benchArr.length > 1 ? "repeat(2, minmax(0, 1fr))" : "1fr",
                gap: isPortrait ? "10px" : "10px",
                paddingBottom: hasRightACites ? (isPortrait ? "10px" : "5px") : "0",
                borderBottom: hasRightACites ? "1px solid var(--rule-soft)" : "none",
                flexShrink: 0
              }}
            >
              {benchArr.slice(0, 2).map((b, idx) => (
                <div
                  key={idx}
                  style={{
                    paddingLeft: !isPortrait && idx === 1 ? "10px" : "0",
                    borderLeft:
                      !isPortrait && idx === 1 ? "1px solid var(--rule-soft)" : "none",
                    borderBottom:
                      isPortrait && idx === 0 && benchArr.length > 1
                        ? "1px dashed var(--rule-soft)"
                        : "none",
                    paddingBottom: isPortrait && idx === 0 && benchArr.length > 1 ? "8px" : "0",
                    display: "flex",
                    flexDirection: "column",
                    gap: isPortrait ? "4px" : "1px",
                    minWidth: 0
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      gap: "6px"
                    }}
                  >
                    <a
                      href={b.zhihuUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        fontWeight: 800,
                        fontSize: isPortrait ? "13.5px" : "11.8px",
                        color: "var(--steel-blue)",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis"
                      }}
                    >
                      {stripExampleTag(b.nameOrWork)}
                    </a>
                    <a
                      className="inline-orig-link"
                      href={b.zhihuUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span>看标杆帖</span>
                      <ExtLinkIcon />
                    </a>
                  </div>
                  <div
                    style={{
                      fontSize: isPortrait ? "12.6px" : "11.2px",
                      color: "var(--ink-muted)",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis"
                    }}
                  >
                    看点：{stripExampleTag(b.whyLearn)}
                  </div>
                </div>
              ))}
            </div>
          )}

          {hasRightACites ? (
            <div
              style={
                !isShortDesktop && !isPortrait
                  ? {
                      flex: 1,
                      minHeight: 0,
                      display: "grid",
                      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                      gridTemplateRows: `repeat(${Math.max(1, Math.ceil(tabARightBatch.items.length / 2))}, minmax(0, 1fr))`,
                      overflow: "hidden"
                    }
                  : {
                      display: "grid",
                      gridTemplateColumns: isPortrait ? "1fr" : "repeat(2, minmax(0, 1fr))",
                      gap: isPortrait ? "13px" : "10px",
                      overflow: isPortrait ? "visible" : "hidden"
                    }
              }
            >
              {tabARightBatch.items.map((cite, idx) => {
                if (!isShortDesktop && !isPortrait) {
                  const totalRows = Math.max(1, Math.ceil(tabARightBatch.items.length / 2));
                  const rowIdx = Math.floor(idx / 2);
                  const isRightCol = idx % 2 === 1;
                  const hasBottomRule = rowIdx < totalRows - 1;
                  return (
                    <div
                      key={cite.id}
                      style={{
                        padding: `${rowIdx === 0 ? "2px" : "5px"} ${isRightCol ? "0" : "10px"} ${hasBottomRule ? "5px" : "2px"} ${isRightCol ? "10px" : "0"}`,
                        borderLeft: isRightCol ? "1px solid var(--rule-soft)" : "none",
                        borderBottom: hasBottomRule ? "1px dashed var(--rule-mid)" : "none",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "center",
                        minHeight: 0,
                        overflow: "hidden"
                      }}
                    >
                      <InlineZhihuPostCard
                        citation={cite}
                        tone={idx % 2 === 0 ? "default" : "sage"}
                        linkLabel="原帖"
                        compact
                        hideTitle
                        maxLines={2}
                        staggerIdx={idx}
                        batchSeq={tabARightBatchIdx}
                      />
                    </div>
                  );
                }

                return (
                  <InlineZhihuPostCard
                    key={cite.id}
                    citation={cite}
                    tone={idx % 2 === 0 ? "default" : "sage"}
                    linkLabel="原帖"
                    compact={!isPortrait}
                    hideTitle
                    maxLines={isPortrait ? 2 : 1}
                    staggerIdx={idx}
                    batchSeq={tabARightBatchIdx}
                  />
                );
              })}
            </div>
          ) : (
            benchArr.length === 0 && (
              <div style={{ fontSize: "11.5px", color: "var(--ink-muted)" }}>
                点左侧切到「{copy.ed05.portraitTabBLabel}」查看知乎同好问题直跳与提问草稿。
              </div>
            )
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
        brandLogo={brandLogo}
        onOpenLogoPicker={onOpenLogoPicker}
        halfLeftLabel="① 上半页 · 平价装备与工具"
        halfRightLabel="② 下半页 · 常聊词与参考帖"
        leftPlate={leftA}
        rightPlate={rightA}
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
  }

  // ==================== 副刊 Tab B：8/6/4 篇高赞实操经验原帖（全池换批） + 推荐问题与三大出口 + 提问草稿 ====================
  const primaryCommUrl =
    recQuestions[0]?.url || buildSafeZhihuSearchUrlClient(workspace.meta.query);
  const expPosts = expBatch.items;
  const expRowsDesktop = Math.max(1, Math.ceil(expPosts.length / 2));

  const leftB = (
    <>
      {topDualTabs}
      <div
        className="mod-card"
        style={{
          flex: 1,
          justifyContent: "space-between",
          gap: isShortDesktop || isPortrait ? "5px" : "7px"
        }}
        data-cc-zone="ed05-exits"
      >
        <div className="mod-head">
          <div className="mod-head-left">
            <SectionOrderStamp num="01" tone="red" size="inner" />
            <h2 className="mod-title">知乎高赞实操经验原帖精选</h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
            {expPosts.length > 0 && (
              <span className="tag-pill is-green num-tab">
                本组 {expPosts.length} 篇
              </span>
            )}
            <BatchSwitchBtn
              batchIdx={expBatch.safeBatchIdx}
              totalBatches={expBatch.totalBatches}
              shortLabel
              onSwitch={() => setTabBExpBatchIdx((v) => v + 1)}
            />
          </div>
        </div>

        {expPosts.length > 0 ? (
          isPortrait ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "flex-start",
                gap: "13px"
              }}
            >
              {expPosts.map((cite, idx) => (
                <InlineZhihuPostCard
                  key={cite.id}
                  citation={cite}
                  tone={idx % 2 === 0 ? "sage" : "default"}
                  tagText={`实操 0${idx + 1}`}
                  linkLabel="原帖"
                  hideTitle
                  maxLines={2}
                  staggerIdx={idx}
                  batchSeq={tabBExpBatchIdx}
                />
              ))}
            </div>
          ) : (
            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gridTemplateRows: `repeat(${expRowsDesktop}, minmax(0, 1fr))`,
                overflow: "hidden"
              }}
            >
              {expPosts.map((cite, idx) => {
                const rowIdx = Math.floor(idx / 2);
                const isRightCol = idx % 2 === 1;
                const hasBottomRule = rowIdx < expRowsDesktop - 1;
                const globalNum = expBatch.safeBatchIdx * expTargetCount + idx + 1;
                const numLabel = globalNum < 10 ? `0${globalNum}` : String(globalNum);

                return (
                  <div
                    key={cite.id}
                    style={{
                      padding: isShortDesktop
                        ? `${rowIdx === 0 ? "2px" : "4px"} ${isRightCol ? "0" : "10px"} ${hasBottomRule ? "4px" : "2px"} ${isRightCol ? "10px" : "0"}`
                        : `${rowIdx === 0 ? "2px" : "6px"} ${isRightCol ? "0" : "12px"} ${hasBottomRule ? "6px" : "2px"} ${isRightCol ? "12px" : "0"}`,
                      borderLeft: isRightCol ? "1px solid var(--rule-soft)" : "none",
                      borderBottom: hasBottomRule ? "1px dashed var(--rule-mid)" : "none",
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
                      tagText={`实操 ${numLabel}`}
                      linkLabel="原帖"
                      compact
                      hideTitle
                      maxLines={isShortDesktop ? 2 : 3}
                      staggerIdx={idx}
                      batchSeq={tabBExpBatchIdx}
                    />
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div style={{ flex: 1, display: "flex", alignItems: "center" }}>
            <div className="honest-empty-box" style={{ width: "100%" }}>
              <HollowCinnabarSealSvg size={42} />
              <div style={{ fontSize: "12px", lineHeight: 1.45 }}>
                <strong
                  style={{
                    color: "var(--seal-red)",
                    fontSize: "13px",
                    display: "block",
                    marginBottom: "4px"
                  }}
                >
                  样本暂缺 · 直接去知乎看最新实操讨论
                </strong>
                <a
                  className="action-btn is-primary"
                  href={primaryCommUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span>去知乎搜「{stripExampleTag(workspace.meta.query)}」实操经验</span>
                  <ExtLinkIcon />
                </a>
              </div>
            </div>
          </div>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            paddingTop: "4px",
            borderTop: "1px solid var(--rule-soft)",
            fontSize: "11.3px",
            color: "var(--ink-muted)",
            flexShrink: 0
          }}
        >
          <span>
            {expBatch.totalPool > 0
              ? `全课题共 ${expBatch.totalPool} 篇真帖可无刷新轮换浏览`
              : "跟着已经练成/跑通的知乎答主少走弯路"}
          </span>
          <button
            type="button"
            className="action-btn is-ghost"
            onClick={() => onSetSubTab05("A")}
          >
            <ArrowLeftIcon />
            <span>看 {copy.ed05.portraitTabALabel}</span>
          </button>
        </div>
      </div>
    </>
  );

  const rightB = (
    <>
      {/* 右页上半：5 条官方推荐知乎问题直跳 + 标准桌面屏三大进阶直达出口 */}
      <div
        className="mod-card"
        style={{ flexShrink: 0, gap: isPortrait ? undefined : isShortDesktop ? "4px" : "6px" }}
        data-cc-zone="ed05-questions"
      >
        <div className="mod-head">
          <div className="mod-head-left">
            <SectionOrderStamp num="02" tone="ink" size="inner" />
            <h3 className="mod-title">推荐直达的 5 个知乎问题与同好出口</h3>
          </div>
          <span className="tag-pill is-blue num-tab">站内直跳</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: isPortrait ? "4px" : "2px" }}>
          {recQuestions.map((q, idx) => (
            <div
              key={idx}
              style={{
                padding: isPortrait ? "7px 0" : isShortDesktop ? "2px 0" : "3px 0",
                borderBottom: idx < recQuestions.length - 1 ? "1px dashed var(--rule-soft)" : "none",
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
                  minWidth: 0,
                  overflow: "hidden"
                }}
              >
                <span
                  className="editorial-step-num is-ink"
                  style={{ fontSize: "16px", minWidth: "18px" }}
                >
                  {idx + 1}.
                </span>
                <span className="tag-pill is-green" style={{ flexShrink: 0 }}>
                  {q.label} ·
                </span>
                <a
                  href={q.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    fontWeight: 700,
                    fontSize: isPortrait ? "13.2px" : "12px",
                    color: "var(--ink)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    textDecoration: "none"
                  }}
                  title={q.title}
                >
                  {q.title}
                </a>
              </div>
              <a
                className="inline-orig-link"
                href={q.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>去知乎看</span>
                <ExtLinkIcon />
              </a>
            </div>
          ))}
        </div>

        {!isShortDesktop && (
          <div
            className="bare-kpi-strip"
            style={{
              marginTop: "2px",
              paddingTop: isPortrait ? "8px" : "6px",
              paddingBottom: "2px",
              borderTop: "1px solid var(--rule-soft)",
              ...(isPortrait ? { gridTemplateColumns: "1fr", gap: "8px" } : undefined)
            }}
          >
            {directExitCells.map((ex, idx) => (
              <div
                key={idx}
                className="bare-kpi-cell"
                style={{
                  minWidth: 0,
                  ...(isPortrait ? { padding: "0", borderLeft: "none" } : undefined)
                }}
              >
                <span className="bare-kpi-label" style={{ color: ex.toneColor }}>
                  {ex.tag}
                </span>
                <a
                  href={ex.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "3px",
                    fontSize: isPortrait ? "13px" : "11.5px",
                    fontWeight: 800,
                    color: "var(--ink)",
                    maxWidth: "100%",
                    textDecoration: "none"
                  }}
                  title={ex.title}
                >
                  <span
                    style={{
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis"
                    }}
                  >
                    {ex.title}
                  </span>
                  <ExtLinkIcon />
                </a>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 右页下半：单层细虚线手撕顶边提问草稿区（去掉外框套内框！） */}
      <div
        className="mod-card"
        style={{
          flex: 1,
          justifyContent: "space-between",
          gap: isPortrait ? undefined : isShortDesktop ? "4px" : "6px"
        }}
        data-cc-zone="ed05-ask"
      >
        <div className="mod-head">
          <div className="mod-head-left">
            <SectionOrderStamp num="03" tone="red" size="inner" />
            <h3 className="mod-title">帮你想好的提问草稿（复制去知乎直接问）</h3>
          </div>
          <div style={{ display: "flex", gap: "6px" }}>
            <button
              type="button"
              className="action-btn is-ghost"
              style={{ fontSize: "11.5px" }}
              onClick={() => setEditingDraft((v) => !v)}
            >
              {editingDraft ? "完成编辑" : "自己改两句"}
            </button>
            <button
              type="button"
              className="action-btn is-ghost"
              style={{ fontSize: "11.5px" }}
              onClick={() => onDrillEdition("04")}
            >
              回 04 调条件 ▸
            </button>
          </div>
        </div>

        <div className="quick-tune-strip">
          <div className="quick-tune-line">
            <span style={{ fontSize: "11.5px", fontWeight: 800, color: "var(--ink)" }}>
              快切情况：
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: isShortDesktop ? "6px" : "8px" }}>
              <button
                type="button"
                className={`opt-pill-btn${fiveDim.level === "beginner" ? " is-selected" : ""}`}
                onClick={() => onUpdateFiveDim({ level: "beginner" })}
              >
                纯小白
              </button>
              <button
                type="button"
                className={`opt-pill-btn${fiveDim.level === "some_base" ? " is-selected" : ""}`}
                onClick={() => onUpdateFiveDim({ level: "some_base" })}
              >
                摸过一点
              </button>
              {(["hobby", "side_hustle"] as TargetGoalTag[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`opt-pill-btn${fiveDim.goal === g ? " is-selected" : ""}`}
                  onClick={() => onUpdateFiveDim({ goal: g })}
                >
                  {copy.ed04.goalLabels[g]}
                </button>
              ))}
              <button
                type="button"
                className={`opt-pill-btn${fiveDim.budget === "zero" ? " is-selected" : ""}`}
                onClick={() => onUpdateFiveDim({ budget: "zero" })}
              >
                {copy.ed04.budgetLabels.zero}
              </button>
              <button
                type="button"
                className={`opt-pill-btn${fiveDim.budget === "paid" ? " is-selected" : ""}`}
                onClick={() => onUpdateFiveDim({ budget: "paid" })}
              >
                {copy.ed04.budgetLabels.paid}
              </button>
            </div>
          </div>
        </div>

        {/* 单层手撕细虚线顶边 + 浅暖纸阶电报草稿 */}
        <div
          style={{
            position: "relative",
            marginTop: isShortDesktop ? "2px" : "4px",
            padding: isShortDesktop ? "6px 10px" : "10px 12px 8px",
            borderTop: "1px dashed var(--ink)",
            backgroundColor: "rgba(246, 241, 229, 0.56)",
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center"
          }}
        >
          <ScissorsFloatingIcon />
          {editingDraft ? (
            <textarea
              id="telegramCouponText"
              value={customDraft}
              onChange={(e) => setCustomDraft(e.target.value)}
              rows={isShortDesktop ? 2 : 3}
              aria-label="编辑去知乎提问的草稿"
              style={{
                width: "100%",
                padding: "4px",
                border: "none",
                borderBottom: "1px solid var(--seal-red)",
                background: "transparent",
                fontFamily: "var(--font-serif)",
                fontSize: "12.2px",
                lineHeight: 1.45,
                color: "var(--ink)",
                resize: "none",
                outline: "none"
              }}
            />
          ) : (
            <div
              id="telegramCouponText"
              onClick={() => setEditingDraft(true)}
              title="点击可自己改两句"
              style={{
                fontFamily: "var(--font-serif)",
                fontSize: isPortrait ? "13.5px" : "12.2px",
                lineHeight: isPortrait ? 1.62 : 1.46,
                color: "var(--ink)",
                cursor: "text",
                display: "-webkit-box",
                WebkitLineClamp: isShortDesktop ? 3 : isPortrait ? 4 : 5,
                WebkitBoxOrient: "vertical",
                overflow: "hidden"
              }}
            >
              “{customDraft}”
            </div>
          )}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "8px",
            paddingTop: isShortDesktop ? "2px" : "4px",
            flexShrink: 0
          }}
        >
          <button
            type="button"
            className="action-btn is-primary"
            id="btnCopyTelegram"
            style={{
              flex: 1,
              padding: isShortDesktop ? "5px 10px" : "6px 12px",
              fontSize: "12.2px"
            }}
            onClick={() => onCopyText(customDraft)}
          >
            <CopyDocIcon />
            <span>一键复制提问草稿</span>
          </button>
          <a
            className="action-btn is-dark"
            style={{
              padding: isShortDesktop ? "5px 10px" : "6px 12px",
              fontSize: "12.2px"
            }}
            href={primaryCommUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>去知乎粘贴提问</span>
            <ExtLinkIcon />
          </a>
        </div>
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
      halfLeftLabel="① 上半页 · 实操经验原帖"
      halfRightLabel="② 下半页 · 推荐问题与提问"
      leftPlate={leftB}
      rightPlate={rightB}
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
