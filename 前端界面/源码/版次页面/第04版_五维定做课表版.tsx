import React, { useMemo } from "react";
import type {
  BroadsheetRouteState,
  BudgetTag,
  CitationItem,
  EditionCode,
  LearnerLevelKey,
  OrientMode,
  PresetTopicKey,
  SessionDurationKey,
  TargetGoalTag,
  TopicWorkspace
} from "../数据类型/专刊契约";
import {
  BoltActionIcon,
  CinnabarSealIcon
} from "../样式与资源/内联矢量印章与图标";
import type { FiveDimCustomizationState } from "../状态管理/本地定制与计量引擎";
import {
  applyLocalCustomization,
  conciseClause,
  stripExampleTag
} from "../状态管理/本地定制与计量引擎";
import { getCategoryUiCopy, resolveTopicCategory } from "../状态管理/课题分类文案字典";
import {
  CitationBadges,
  DualPlateSpread,
  HatchedProgressBar,
  InlineZhihuPostCard,
  pickDistinctCitations,
  SectionOrderStamp
} from "./双页对开印版骨架";

export interface Edition04SyllabusPageProps {
  workspace: TopicWorkspace;
  route: BroadsheetRouteState;
  orient: OrientMode;
  topicKey: PresetTopicKey;
  coldQuery: string;
  isSearching?: boolean;
  hasHistory: boolean;
  fiveDim: FiveDimCustomizationState;
  checkedNodeIds: Set<string>;
  onUpdateFiveDim: (partial: Partial<FiveDimCustomizationState>) => void;
  onToggleNodeCheckin: (nodeId: string) => void;
  onResetTopicCheckins: () => void;
  onOpenCourseNode: (nodeId: string) => void;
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

export const Edition04SyllabusPage: React.FC<Edition04SyllabusPageProps> = ({
  workspace,
  route,
  orient,
  topicKey,
  coldQuery,
  isSearching = false,
  hasHistory,
  fiveDim,
  checkedNodeIds,
  onUpdateFiveDim,
  onToggleNodeCheckin,
  onResetTopicCheckins,
  onOpenCourseNode,
  onDrillEdition,
  onOpenCitation,
  onJumpHome,
  onGoBack,
  onSetPortraitHalf,
  onSetSubTab05,
  onSubmitSearchQuery,
  onSelectPresetTopic,
  onOpenNewsstand
}) => {
  const category = resolveTopicCategory(workspace);
  const copy = getCategoryUiCopy(category, workspace.meta.query);

  const cd = workspace.understand.feedbackPanel.costAndDuration;
  const nodes = workspace.enter.knowledgeNodes || [];

  const schedule = useMemo(
    () => applyLocalCustomization(cd, nodes, fiveDim),
    [cd, nodes, fiveDim]
  );

  // 为每一步去重匹配对应的知乎答主实操原帖
  const stepCitationsMap = useMemo(() => {
    const usedIds: string[] = [];
    const map: Record<string, CitationItem | null> = {};
    for (const n of schedule.matchedNodes) {
      const picked = pickDistinctCitations(workspace.citations, n.citationIds || [], 1, usedIds)[0] || null;
      if (picked) usedIds.push(picked.id);
      map[n.id] = picked;
    }
    return map;
  }, [schedule.matchedNodes, workspace.citations]);

  const stampedCount = nodes.filter((n) => checkedNodeIds.has(n.id)).length;
  const progressPct = nodes.length ? Math.round((stampedCount / nodes.length) * 100) : 0;

  const slotTitleMap: Record<SessionDurationKey, string> = {
    "10min": "今天抽 10 分钟先干",
    "30min": "下班抽 30 分钟练",
    "60min_plus": "周末留 1 小时集中练"
  };

  const minW = schedule.estimatedWeeksMin || 1;
  const maxW = schedule.estimatedWeeksMax || minW;
  const w1 = Math.max(1, Math.round(minW * 0.3));
  const w2 = Math.max(w1 + 1, Math.round((minW + maxW) * 0.35));

  const leftPlate = (
    <>
      <div
        className="mod-card"
        style={{ flex: 1, justifyContent: "space-between", gap: "6px" }}
        data-cc-zone="ed04-quiz"
      >
        <div className="mod-head">
          <div className="mod-head-left">
            <SectionOrderStamp num="01" tone="red" size="inner" />
            <h2 className="mod-title">勾一下你的情况（点选立马重排计划）</h2>
          </div>
          <span className="mod-sub-note">同步更新 05 提问草稿</span>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            flex: 1,
            minHeight: 0
          }}
        >
          <div className="quiz-row">
            <span className="quiz-label">1 · 现在水平</span>
            <div className="quiz-opts">
              {(
                [
                  { val: "beginner", label: "纯小白零基础" },
                  { val: "some_base", label: "以前摸过一点" },
                  { val: "advanced", label: "卡在瓶颈想进阶" }
                ] as Array<{ val: LearnerLevelKey; label: string }>
              ).map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={`opt-pill-btn${fiveDim.level === opt.val ? " is-selected" : ""}`}
                  data-dial-k="level"
                  data-dial-v={opt.val}
                  onClick={() => onUpdateFiveDim({ level: opt.val })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="quiz-row">
            <span className="quiz-label">2 · 想达成啥</span>
            <div className="quiz-opts">
              {(["hobby", "side_hustle", "career"] as TargetGoalTag[]).map((goalVal) => (
                <button
                  key={goalVal}
                  type="button"
                  className={`opt-pill-btn${fiveDim.goal === goalVal ? " is-selected" : ""}`}
                  data-dial-k="goal"
                  data-dial-v={goalVal}
                  onClick={() => onUpdateFiveDim({ goal: goalVal })}
                >
                  {copy.ed04.goalLabels[goalVal]}
                </button>
              ))}
            </div>
          </div>

          <div className="quiz-row">
            <span className="quiz-label">3 · 每周空余</span>
            <div className="quiz-opts">
              {([3, 6, 12, 20] as const).map((wh) => (
                <button
                  key={wh}
                  type="button"
                  className={`opt-pill-btn${fiveDim.weeklyHours === wh ? " is-selected" : ""}`}
                  data-dial-k="weeklyHours"
                  data-dial-v={String(wh)}
                  onClick={() => onUpdateFiveDim({ weeklyHours: wh })}
                >
                  每周 {wh} 小时
                </button>
              ))}
            </div>
          </div>

          <div className="quiz-row">
            <span className="quiz-label">4 · 每次能腾出</span>
            <div className="quiz-opts">
              {(
                [
                  { val: "10min", label: "10 分钟碎片" },
                  { val: "30min", label: "30 分钟下班练" },
                  { val: "60min_plus", label: "1 小时整块时间" }
                ] as Array<{ val: SessionDurationKey; label: string }>
              ).map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={`opt-pill-btn${fiveDim.sessionSlice === opt.val ? " is-selected" : ""}`}
                  data-dial-k="sessionSlice"
                  data-dial-v={opt.val}
                  onClick={() => onUpdateFiveDim({ sessionSlice: opt.val })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="quiz-row">
            <span className="quiz-label">5 · 打算花多少</span>
            <div className="quiz-opts">
              {(["zero", "paid"] as BudgetTag[]).map((bVal) => (
                <button
                  key={bVal}
                  type="button"
                  className={`opt-pill-btn${fiveDim.budget === bVal ? " is-selected" : ""}`}
                  data-dial-k="budget"
                  data-dial-v={bVal}
                  onClick={() => onUpdateFiveDim({ budget: bVal })}
                >
                  {copy.ed04.budgetLabels[bVal]}
                </button>
              ))}
            </div>
          </div>

          <div
            style={{
              paddingTop: "5px",
              borderTop: "1px solid var(--rule-soft)",
              fontSize: "11.5px",
              lineHeight: 1.36,
              color: "var(--ink-muted)"
            }}
          >
            <strong style={{ color: "var(--ink)" }}>实时联动：</strong>
            点选任意条件，右侧四步动作、下方预计周数与 05 版提问草稿同步重算。
          </div>
        </div>
      </div>

      <div className="mod-card is-hero" style={{ flexShrink: 0, gap: "6px" }} data-cc-zone="ed04-cycle">
        <div className="mod-head">
          <div className="mod-head-left">
            <SectionOrderStamp num="02" tone="ink" size="inner" />
            <h3 className="mod-title">{copy.ed04.cycleTitle}</h3>
          </div>
          <button
            type="button"
            className="action-btn is-ghost"
            id="btnResetStamps"
            style={{ fontSize: "11.5px" }}
            onClick={onResetTopicCheckins}
          >
            清空打卡
          </button>
        </div>

        {schedule.isDurationAvailable ? (
          <>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                gap: "8px",
                flexWrap: "wrap"
              }}
            >
              <div style={{ display: "flex", alignItems: "baseline", gap: "8px" }}>
                <span style={{ fontSize: "12px", fontWeight: 700, color: "var(--ink-muted)" }}>
                  预计总周期
                </span>
                <span
                  className="num-tab"
                  style={{
                    fontSize: "24px",
                    fontWeight: 900,
                    color: "var(--seal-red)",
                    lineHeight: 1.05
                  }}
                >
                  {minW} – {maxW} 周
                </span>
              </div>
              <span className="num-tab" style={{ fontSize: "11.5px", color: "var(--ink-muted)" }}>
                约 {schedule.adjustedHoursMin}–{schedule.adjustedHoursMax}h ÷ 每周{" "}
                {fiveDim.weeklyHours}h{" "}
                <CitationBadges ids={cd.citationIds} onOpenCitation={onOpenCitation} />
              </span>
            </div>

            {/* 无框三格阶段刻度（仅靠 1px 细竖线分隔） */}
            <div className="bare-kpi-strip" style={{ padding: "4px 0" }}>
              <div className="bare-kpi-cell">
                <span className="bare-kpi-label" style={{ color: "var(--steel-blue)" }}>
                  阶段一 · 第1–{w1}周
                </span>
                <strong style={{ fontSize: "12px", color: "var(--ink)" }}>
                  {copy.ed04.phaseLabels[0]}
                </strong>
              </div>
              <div className="bare-kpi-cell">
                <span className="bare-kpi-label" style={{ color: "var(--amber-gold)" }}>
                  阶段二 · 第{w1 + 1}–{Math.max(w1 + 1, w2)}周
                </span>
                <strong style={{ fontSize: "12px", color: "var(--ink)" }}>
                  {copy.ed04.phaseLabels[1]}
                </strong>
              </div>
              <div className="bare-kpi-cell">
                <span className="bare-kpi-label" style={{ color: "var(--sage-green)" }}>
                  阶段三 · 第{Math.min(maxW, w2 + 1)}–{maxW}周
                </span>
                <strong style={{ fontSize: "12px", color: "var(--ink)" }}>
                  {copy.ed04.phaseLabels[2]}
                </strong>
              </div>
            </div>
          </>
        ) : (
          <div style={{ fontSize: "11.8px", lineHeight: 1.4, color: "var(--seal-red)", fontWeight: 700 }}>
            样本暂缺 · 当前话题缺少统一总时长数字（不硬编周数），右边已按每周 {fiveDim.weeklyHours}{" "}
            小时替你排好四步动作。
          </div>
        )}

        <div style={{ paddingTop: "3px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "4px",
              fontSize: "11.5px",
              fontWeight: 700,
              color: "var(--ink-body)"
            }}
          >
            <span className="num-tab">
              打卡进度：已完成 {stampedCount} / {nodes.length} 步 ({progressPct}%)
            </span>
            <button
              type="button"
              className="action-btn is-ghost"
              style={{ fontSize: "11.5px" }}
              onClick={() => onDrillEdition("05")}
            >
              去 {copy.editionFullNames["05"]} ▸
            </button>
          </div>
          <HatchedProgressBar percent={progressPct} tone="green" />
        </div>
      </div>
    </>
  );

  const rightPlate = (
    <div
      className="mod-card"
      style={{ flex: 1, justifyContent: "space-between", gap: "6px" }}
      data-cc-zone="ed04-steps"
    >
      <div className="mod-head">
        <div className="mod-head-left">
          <SectionOrderStamp num="03" tone="ink" size="inner" />
          <h3 className="mod-title">{copy.ed04.stepsTitle}</h3>
        </div>
        <span className="tag-pill is-green num-tab">每步均附知乎答主实操原帖</span>
      </div>

      <div className="stepper-list">
        {schedule.matchedNodes.map((n, idx) => {
          const isCore = n.priority === "core_80";
          const stamped = checkedNodeIds.has(n.id);
          const stepCite = stepCitationsMap[n.id] || null;

          return (
            <div key={n.id} className={`stepper-item${stamped ? " is-done" : ""}`}>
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
                    gap: "7px",
                    minWidth: 0,
                    cursor: "pointer"
                  }}
                  onClick={() => onOpenCourseNode(n.id)}
                >
                  <span className={`editorial-step-num${stamped ? " is-done" : ""}`}>
                    {idx + 1}.
                  </span>
                  <strong
                    style={{
                      fontSize: "13px",
                      color: "var(--ink)",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis"
                    }}
                  >
                    {conciseClause(n.title, orient === "portrait" ? 18 : 26)}
                  </strong>
                  <span className={`tag-pill ${isCore ? "is-red" : ""}`}>
                    · {isCore ? "必练" : "选练"}
                  </span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                  <button
                    type="button"
                    className={`action-btn${stamped ? " is-primary" : ""}`}
                    style={{ padding: "2px 8px", fontSize: "11.5px" }}
                    data-toggle-stamp={n.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleNodeCheckin(n.id);
                    }}
                  >
                    <CinnabarSealIcon size={11} />
                    <span>{stamped ? "已打卡" : "打卡"}</span>
                  </button>
                </div>
              </div>

              <div
                className="stepper-action-box"
                style={{ paddingLeft: "28px", cursor: "pointer" }}
                onClick={() => onOpenCourseNode(n.id)}
              >
                <BoltActionIcon />{" "}
                <strong style={{ color: "var(--seal-red)" }}>
                  {slotTitleMap[fiveDim.sessionSlice]}：
                </strong>
                {stripExampleTag(n.activeMicroAction)}
              </div>

              {stepCite && (
                <div style={{ paddingLeft: "28px", paddingTop: "1px" }}>
                  <InlineZhihuPostCard
                    citation={stepCite}
                    tone={stamped ? "sage" : "default"}
                    linkLabel="实操原帖"
                    compact
                    hideTitle
                    maxLines={1}
                  />
                </div>
              )}
            </div>
          );
        })}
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
      halfLeftLabel="① 上半页 · 选你的情况与周期"
      halfRightLabel="② 下半页 · 四步路线与实操原帖"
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
