import React, { useEffect, useMemo, useState } from "react";
import type {
  BroadsheetRouteState,
  EditionCode,
  OrientMode,
  PresetTopicKey,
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
  DualPlateSpread,
  InlineZhihuPostCard,
  pickDistinctCitations,
  SectionOrderStamp
} from "./双页对开印版骨架";

export interface Edition05SupplementPageProps {
  workspace: TopicWorkspace;
  route: BroadsheetRouteState;
  orient: OrientMode;
  topicKey: PresetTopicKey;
  coldQuery: string;
  isSearching?: boolean;
  hasHistory: boolean;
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
  hasHistory,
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

  const ent = workspace.enter;
  const tab = route.subTab05 || "A";

  // 预备 Tab B 所需的 6 篇高赞实操经验原帖 + 5 条官方推荐知乎问题直跳
  const { expPosts, recQuestions } = useMemo(() => {
    const exits = ent.directExits;
    const learnPri = exits?.learn?.zhihuPriority || [];
    const commItems = exits?.community?.zhihuCirclesAndCreators || [];
    const earnItems = exits?.applyAndEarn || [];
    const benchArr = ent.slangAndCases?.benchmarks || [];

    const preferredIds: string[] = [
      ...learnPri.map((x) => x.citationId),
      ...benchArr.flatMap((b) => b.citationIds || (b.citationId ? [b.citationId] : [])),
      ...(ent.knowledgeNodes || []).flatMap((n) => n.citationIds || []),
      ...earnItems.map((e) => e.ruleCitationId)
    ];
    const targetCount = orient === "portrait" ? 5 : 6;
    const pickedExp = pickDistinctCitations(workspace.citations, preferredIds, targetCount, []);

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
    for (const cite of Object.values(workspace.citations || {})) {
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

    return { expPosts: pickedExp, recQuestions: qList.slice(0, 5) };
  }, [ent.directExits, ent.knowledgeNodes, ent.slangAndCases?.benchmarks, orient, workspace.citations, workspace.meta.query]);

  const topDualTabs = (
    <div className="dual-big-tabs desktop-only" role="tablist" aria-label="05章节子视图切换">
      <button
        type="button"
        className={`big-tab-btn${tab === "A" ? " is-active" : ""}`}
        data-sub05-tab="A"
        onClick={() => onSetSubTab05("A")}
      >
        {copy.ed05.tabALabel}
      </button>
      <button
        type="button"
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
          style={{ flex: 1, justifyContent: "space-between", gap: "8px" }}
          data-cc-zone="ed05-tools"
        >
          <div className="mod-head">
            <div className="mod-head-left">
              <SectionOrderStamp num="01" tone="red" size="inner" />
              <h2 className="mod-title">{copy.ed05.toolsTitle}</h2>
            </div>
            <span className="tag-pill is-green">
              预算偏好：{copy.ed04.budgetLabels[fiveDim.budget]}
            </span>
          </div>

          {tools.length > 0 ? (
            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: "grid",
                gridTemplateColumns: orient === "portrait" ? "1fr" : "repeat(2, minmax(0, 1fr))",
                gap: orient === "portrait" ? "6px" : "0"
              }}
            >
              {tools.slice(0, 4).map((t, idx) => {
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
                const toolCite = t.citationIds?.[0] ? workspace.citations[t.citationIds[0]] : null;

                const isRightCol = orient !== "portrait" && idx % 2 === 1;
                const isTopRow = orient !== "portrait" && idx < 2;

                return (
                  <div
                    key={idx}
                    className="click-row"
                    tabIndex={0}
                    role="button"
                    data-open-tool={idx}
                    onClick={() => onOpenToolProof(idx)}
                    style={{
                      padding:
                        orient === "portrait"
                          ? "5px 0"
                          : `${isTopRow ? "4px" : "10px"} ${isRightCol ? "0" : "12px"} ${isTopRow ? "10px" : "4px"} ${isRightCol ? "12px" : "0"}`,
                      borderLeft: isRightCol ? "1px solid var(--rule-soft)" : "none",
                      borderBottom:
                        orient === "portrait"
                          ? idx < Math.min(3, tools.length - 1)
                            ? "1px dashed var(--rule-mid)"
                            : "none"
                          : isTopRow
                            ? "1px dashed var(--rule-mid)"
                            : "none",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: "4px",
                      minHeight: 0,
                      overflow: "hidden"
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
                          <span className="editorial-step-num" style={{ fontSize: "19px", minWidth: "18px" }}>
                            {idx + 1}.
                          </span>
                          <strong
                            style={{
                              fontSize: "12.6px",
                              lineHeight: 1.25,
                              color: "var(--ink)",
                              whiteSpace: "nowrap",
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
                          fontSize: "11.5px",
                          color: "var(--ink-body)",
                          marginBottom: "2px",
                          lineHeight: 1.3,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis"
                        }}
                      >
                        <strong>怎么用：</strong>
                        {conciseClause(t.domesticAccess, 22)}
                      </div>

                      <div
                        style={{
                          fontSize: "11.5px",
                          color: "var(--ink-muted)",
                          lineHeight: 1.32,
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden"
                        }}
                      >
                        {stripExampleTag(t.bestFor)}（{stripExampleTag(priceDesc)}）
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "11.5px"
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
                      {toolCite ? (
                        <a
                          className="inline-orig-link"
                          href={toolCite.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span>实测原帖</span>
                          <ExtLinkIcon />
                        </a>
                      ) : (
                        <span style={{ color: "var(--steel-blue)", fontWeight: 700 }}>详情 ▸</span>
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
              paddingTop: "5px",
              borderTop: "1px solid var(--rule-soft)",
              flexShrink: 0
            }}
          >
            <span style={{ fontSize: "11.5px", color: "var(--ink-muted)" }}>
              点「实测原帖」直达知乎答主推荐原文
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

    const rightA = (
      <div
        className="mod-card"
        style={{ flex: 1, justifyContent: "space-between", gap: "8px" }}
        data-cc-zone="ed05-slang"
      >
        <div className="mod-head">
          <div className="mod-head-left">
            <SectionOrderStamp num="02" tone="ink" size="inner" />
            <h3 className="mod-title">{copy.ed05.slangTitle}</h3>
          </div>
          <span className="mod-sub-note">看帖不再犯迷糊</span>
        </div>

        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: "6px"
          }}
        >
          {slangArr.slice(0, 3).map((s, idx) => {
            const firstCid =
              s.citationIds && s.citationIds.length > 0 ? s.citationIds[0] : s.citationId;
            const sCite = firstCid ? workspace.citations[firstCid] : null;
            const isLast = idx === Math.min(2, slangArr.length - 1);

            return (
              <div
                key={idx}
                style={{
                  flex: 1,
                  minHeight: 0,
                  padding: "4px 0 6px",
                  borderBottom: isLast ? "none" : "1px dashed var(--rule-mid)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  gap: "3px",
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
                        fontSize: "13.5px",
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
                    fontSize: "12px",
                    fontWeight: 700,
                    lineHeight: 1.36,
                    color: "var(--ink)",
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden"
                  }}
                >
                  {stripExampleTag(s.plainMeaning)}
                </div>

                <div
                  style={{
                    fontFamily: "var(--font-serif)",
                    fontSize: "11.5px",
                    color: "var(--ink-muted)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis"
                  }}
                >
                  答主原话：“{stripExampleTag(s.contextQuote)}”
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            paddingTop: "6px",
            borderTop: "1px solid var(--ink)",
            display: "flex",
            flexDirection: "column",
            gap: "5px",
            flexShrink: 0
          }}
        >
          <div style={{ fontSize: "12px", fontWeight: 800, color: "var(--ink)" }}>
            知乎高赞经验参考帖（一键直达）：
          </div>
          {benchArr.length > 0 ? (
            benchArr.slice(0, 2).map((b, idx) => (
              <div
                key={idx}
                style={{
                  padding: "3px 0",
                  borderBottom: idx === 0 && benchArr.length > 1 ? "1px dashed var(--rule-soft)" : "none",
                  display: "flex",
                  flexDirection: "column",
                  gap: "2px"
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
                  <a
                    href={b.zhihuUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      fontWeight: 800,
                      fontSize: "12px",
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
                    <span>看知乎原帖</span>
                    <ExtLinkIcon />
                  </a>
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
                  看点：{stripExampleTag(b.whyLearn)}
                </div>
              </div>
            ))
          ) : (
            <div style={{ fontSize: "11.5px", color: "var(--ink-muted)" }}>
              点上方切到「{copy.ed05.portraitTabBLabel}」即可查看 6 篇高赞经验原帖与知乎同好问题直跳。
            </div>
          )}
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

  // ==================== 副刊 Tab B：5–6 篇高赞实操经验原帖 + 5 条推荐知乎问题直跳 + 轻量化手撕电报草稿 ====================
  const primaryCommUrl =
    recQuestions[0]?.url || buildSafeZhihuSearchUrlClient(workspace.meta.query);

  const leftB = (
    <>
      {topDualTabs}
      <div
        className="mod-card"
        style={{ flex: 1, justifyContent: "space-between", gap: "7px" }}
        data-cc-zone="ed05-exits"
      >
        <div className="mod-head">
          <div className="mod-head-left">
            <SectionOrderStamp num="01" tone="red" size="inner" />
            <h2 className="mod-title">知乎高赞实操经验原帖精选</h2>
          </div>
          <span className="tag-pill is-green num-tab">精选 {expPosts.length} 篇真实回答</span>
        </div>

        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: orient === "portrait" ? "6px" : "8px",
            overflow: "hidden"
          }}
        >
          {expPosts.map((cite, idx) => (
            <InlineZhihuPostCard
              key={cite.id}
              citation={cite}
              tone={idx % 2 === 0 ? "sage" : "default"}
              tagText={`实操 0${idx + 1}`}
              linkLabel="原帖"
              compact
              hideTitle={orient === "portrait"}
              maxLines={orient === "portrait" ? 2 : 2}
            />
          ))}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            paddingTop: "5px",
            borderTop: "1px solid var(--rule-soft)",
            fontSize: "11.5px",
            color: "var(--ink-muted)",
            flexShrink: 0
          }}
        >
          <span>跟着已经练成/跑通的知乎答主少走弯路</span>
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
      {/* 右页上半：5 条官方推荐知乎问题与同好讨论直跳 */}
      <div
        className="mod-card"
        style={{ flexShrink: 0, gap: "5px" }}
        data-cc-zone="ed05-questions"
      >
        <div className="mod-head">
          <div className="mod-head-left">
            <SectionOrderStamp num="02" tone="ink" size="inner" />
            <h3 className="mod-title">推荐直达的 5 个知乎问题与同好讨论</h3>
          </div>
          <span className="tag-pill is-blue num-tab">5 条官方站内直跳</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
          {recQuestions.map((q, idx) => (
            <div
              key={idx}
              style={{
                padding: "3px 0",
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
                  style={{ fontSize: "17px", minWidth: "18px" }}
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
                    fontSize: "12px",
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
      </div>

      {/* 右页下半：单层细虚线手撕顶边提问草稿区（去掉外框套内框！） */}
      <div
        className="mod-card"
        style={{ flex: 1, justifyContent: "space-between", gap: "6px" }}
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
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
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
            marginTop: "4px",
            padding: "10px 12px 8px",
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
              rows={3}
              aria-label="编辑去知乎提问的草稿"
              style={{
                width: "100%",
                padding: "4px",
                border: "none",
                borderBottom: "1px solid var(--seal-red)",
                background: "transparent",
                fontFamily: "var(--font-serif)",
                fontSize: "12.2px",
                lineHeight: 1.48,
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
                fontSize: "12.2px",
                lineHeight: 1.48,
                color: "var(--ink)",
                cursor: "text",
                display: "-webkit-box",
                WebkitLineClamp: orient === "portrait" ? 3 : 4,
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
            paddingTop: "4px",
            flexShrink: 0
          }}
        >
          <button
            type="button"
            className="action-btn is-primary"
            id="btnCopyTelegram"
            style={{ flex: 1, padding: "6px 12px", fontSize: "12.2px" }}
            onClick={() => onCopyText(customDraft)}
          >
            <CopyDocIcon />
            <span>一键复制提问草稿</span>
          </button>
          <a
            className="action-btn is-dark"
            style={{ padding: "6px 12px", fontSize: "12.2px" }}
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
      hasHistory={hasHistory}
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
