import React, { useMemo } from "react";
import type {
  BroadsheetRouteState,
  EditionCode,
  OrientMode,
  PresetTopicKey,
  TopicWorkspace
} from "../数据类型/专刊契约";
import {
  ArrowRightIcon,
  CheckTickIcon,
  CrossMarkIcon,
  ExtLinkIcon
} from "../样式与资源/内联矢量印章与图标";
import { conciseClause, stripExampleTag } from "../状态管理/本地定制与计量引擎";
import { getCategoryUiCopy, resolveTopicCategory } from "../状态管理/课题分类文案字典";
import {
  CitationBadges,
  DualPlateSpread,
  InlineZhihuPostCard,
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
  hasHistory: boolean;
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
  hasHistory,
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
  const category = resolveTopicCategory(workspace);
  const copy = getCategoryUiCopy(category, workspace.meta.query);

  const und = workspace.understand;
  const sa = und.stageAssessment;
  const tl = und.timeline;
  const ed = und.entryDecision;
  const ec = und.feedbackPanel.eraContrast;

  const milestones = tl.milestones || [];
  const early0 = ec.earlyBonus?.[0];
  const recent0 = ec.recentOneYear?.[0];

  // 左页三阶段去重匹配各自答主原帖
  const milestoneCites = useMemo(() => {
    const used: string[] = [];
    return milestones.slice(0, 3).map((m) => {
      const picked = pickDistinctCitations(workspace.citations, m.citationIds || [], 1, used)[0] || null;
      if (picked) used.push(picked.id);
      return picked;
    });
  }, [milestones, workspace.citations]);

  // 收集支撑 01 版结论的 6 篇去重真实知乎原帖（桌面双栏 6 篇 / 竖版紧凑 5 篇）
  const rightDirectPosts = useMemo(() => {
    const preferredIds: string[] = [
      ...(sa.citationIds || []),
      ...(recent0?.citationId ? [recent0.citationId] : []),
      ...(early0?.citationId ? [early0.citationId] : []),
      ...milestones.flatMap((m) => m.citationIds || [])
    ];
    const targetCount = orient === "portrait" ? 5 : 6;
    return pickDistinctCitations(workspace.citations, preferredIds, targetCount, []);
  }, [early0?.citationId, milestones, orient, recent0?.citationId, sa.citationIds, workspace.citations]);

  const leftPlate = (
    <>
      <div
        className="mod-card is-hero"
        style={{ flexShrink: 0, gap: "6px" }}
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
            fontSize: orient === "portrait" ? "15px" : "16.8px",
            lineHeight: 1.26,
            color: "var(--seal-red)"
          }}
        >
          {stripExampleTag(sa.stageLabel)}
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
          {stripExampleTag(sa.oneYearTrendSummary)}
        </p>

        {/* 三阶段开放脉络：每个阶段下附代表性 @答主 真话短句与原帖直跳 */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "4px",
            paddingTop: "4px",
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
                style={{
                  padding: "3px 0",
                  borderBottom: isLast ? "none" : "1px dashed var(--rule-soft)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "1px"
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
                        fontSize: "12px",
                        color: isLast ? "var(--seal-red)" : "var(--ink)",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis"
                      }}
                    >
                      {stripExampleTag(m.period)} · {conciseClause(m.title, 18)}
                    </strong>
                  </div>

                  {mCite && (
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
                  )}
                </div>

                <div
                  style={{
                    paddingLeft: "24px",
                    fontSize: "11.5px",
                    lineHeight: 1.3,
                    color: "var(--ink-muted)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis"
                  }}
                >
                  {mCite
                    ? `“${conciseClause(mCite.excerpt, 30)}”`
                    : conciseClause(m.barrierShift, 32)}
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
        style={{ flex: 1, justifyContent: "space-between", gap: "6px" }}
        data-cc-zone="ed01-fit"
      >
        <div className="mod-head">
          <div className="mod-head-left">
            <SectionOrderStamp num="02" tone="ink" size="inner" />
            <h3 className="mod-title">{copy.ed01.fitTitle}</h3>
          </div>
          <span className="mod-sub-note">过来人掏心窝提醒</span>
        </div>

        <div className="fit-2col-grid">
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
                gap: "4px",
                minHeight: 0,
                overflow: "hidden"
              }}
            >
              {(ed.suitableFor || []).slice(0, orient === "portrait" ? 2 : 3).map((s, idx) => (
                <div
                  key={idx}
                  style={{
                    fontSize: "11.6px",
                    lineHeight: 1.34,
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
                gap: "4px",
                minHeight: 0,
                overflow: "hidden"
              }}
            >
              {(ed.unsuitableFor || []).slice(0, orient === "portrait" ? 2 : 3).map((s, idx) => (
                <div
                  key={idx}
                  style={{
                    fontSize: "11.6px",
                    lineHeight: 1.34,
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
      style={{ flex: 1, justifyContent: "space-between", gap: "8px" }}
      data-cc-zone="ed01-timeline"
    >
      <div className="mod-head">
        <div className="mod-head-left">
          <SectionOrderStamp num="03" tone="ink" size="inner" />
          <h3 className="mod-title">{copy.ed01.rightTitle}</h3>
        </div>
        <span className="tag-pill is-red num-tab">精选 {rightDirectPosts.length} 篇真实回答直排</span>
      </div>

      {/* 上层：无框精炼左右对比（拆掉套娃方框，仅靠单细竖线与底细横线收口） */}
      <div
        style={{
          paddingBottom: "7px",
          borderBottom: "1px solid var(--rule-mid)",
          display: "flex",
          flexDirection: "column",
          gap: "6px",
          flexShrink: 0
        }}
      >
        <div
          style={{
            fontSize: "11.8px",
            fontWeight: 700,
            color: "var(--ink)",
            lineHeight: 1.34,
            whiteSpace: "nowrap",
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
            gridTemplateColumns: "1fr 1fr",
            gap: 0
          }}
        >
          <div
            className="click-row"
            role="button"
            tabIndex={0}
            style={{
              paddingRight: "12px",
              fontSize: "11.5px",
              lineHeight: 1.34
            }}
            onClick={() => onOpenStageProof("early")}
          >
            <strong style={{ color: "var(--ink-muted)", display: "block", marginBottom: "2px" }}>
              {copy.ed01.contrastLeftTag} ▸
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
              paddingLeft: "12px",
              borderLeft: "1px solid var(--rule-soft)",
              fontSize: "11.5px",
              lineHeight: 1.34
            }}
            onClick={() => onOpenStageProof("recent")}
          >
            <strong style={{ color: "var(--seal-red)", display: "block", marginBottom: "2px" }}>
              {copy.ed01.contrastRightTag} ▸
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

      {/* 下层核心区：清爽开放式双栏流直接排列 6 篇（竖版 5 篇）知乎真实原帖回答摘录 */}
      <div
        className="open-posts-2col"
        style={{
          flex: 1,
          alignContent: orient === "portrait" ? "space-between" : "flex-start",
          gap: orient === "portrait" ? "6px" : "20px 20px",
          paddingTop: orient === "portrait" ? "0" : "4px",
          overflow: "hidden"
        }}
        data-ed01-direct-posts="1"
      >
        {rightDirectPosts.map((cite, idx) => (
          <InlineZhihuPostCard
            key={cite.id}
            citation={cite}
            tone={idx % 3 === 0 ? "warm" : idx % 3 === 1 ? "default" : "sage"}
            linkLabel="原帖"
            compact={orient === "portrait"}
            hideTitle={orient === "portrait"}
            maxLines={orient === "portrait" ? 1 : 4}
          />
        ))}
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
          每条引文均提取自真实知乎回答，点「原帖」一键查看全文
        </span>
        <button
          type="button"
          className="action-btn"
          style={{ padding: "3px 9px", fontSize: "11.6px" }}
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
      hasHistory={hasHistory}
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
