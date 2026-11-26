import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type {
  TopicWorkspace,
  WorkspaceAskCitedItem,
  WorkspaceAskResponse
} from "../数据类型/专刊契约";
import { CrossMarkIcon, ExtLinkIcon } from "../样式与资源/内联矢量印章与图标";
import {
  askWorkspaceQuestion,
  trackMetricEvent,
  WorkspaceRequestAbortedError
} from "../状态管理/专刊数据适配器";
import type { FiveDimCustomizationState } from "../状态管理/本地定制与计量引擎";
import {
  BUDGET_LABELS,
  GOAL_LABELS,
  LEVEL_LABELS,
  SESSION_SLICE_LABELS,
  stripExampleTag
} from "../状态管理/本地定制与计量引擎";
import { getCategoryUiCopy, resolveTopicCategory } from "../状态管理/课题分类文案字典";

export interface CornerAiAskNoteProps {
  open: boolean;
  workspace: TopicWorkspace;
  fiveDim: FiveDimCustomizationState;
  onClose: () => void;
  onOpenCitation: (cid: string) => void;
}

interface AskTurnRecord {
  id: string;
  question: string;
  response?: WorkspaceAskResponse;
  error?: string;
  loading?: boolean;
}

function mapSessionSliceToMinutes(slice: FiveDimCustomizationState["sessionSlice"]): string {
  if (slice === "10min") return "10";
  if (slice === "30min") return "30";
  return "60";
}

function buildStarterQuestions(
  topicTitle: string,
  category: ReturnType<typeof resolveTopicCategory>,
  fiveDim: FiveDimCustomizationState
): string[] {
  const budgetShort = fiveDim.budget === "zero" ? "0 元预算" : "小额预算";
  if (category === "personal_hobby") {
    return [
      `纯新手学${topicTitle}，前两周最容易劝退的坑是什么？`,
      `我每周抽 ${fiveDim.weeklyHours} 小时、${budgetShort}，第一步怎么练最稳？`,
      `知乎高赞过来人最推荐的装备和避坑建议有哪些？`
    ];
  }
  if (category === "career_skill") {
    return [
      `现在零基础学${topicTitle}，按每周 ${fiveDim.weeklyHours} 小时多久能做出像样作品？`,
      `${budgetShort}怎么避开高价培训班坑，靠免费资源怎么起步？`,
      `知乎老手说的核心门槛是什么，怎么接第一单或攒作品集？`
    ];
  }
  return [
    `现在普通人做${topicTitle}还能跑通吗？新手最容易踩哪几个坑？`,
    `我每周有 ${fiveDim.weeklyHours} 小时、${budgetShort}，头 30 天该怎么切入？`,
    `知乎高赞过来人对比各平台后，最推荐先试哪个方向？`
  ];
}

/**
 * 将回答正文中的 [C1]、[C12] 或 [C1, C2] 渲染为可点击朱砂角标
 */
function renderAnswerWithCitations(
  text: string,
  selectedCid: string | null,
  onSelectCid: (cid: string) => void
): React.ReactNode {
  const paragraphs = text.split(/\n+/).filter((p) => p.trim().length > 0);
  const tokenRegex = /(\[C\d+(?:\s*[,，、]\s*C?\d+)*\])/gi;

  return paragraphs.map((para, pIdx) => {
    const parts = para.split(tokenRegex);
    return (
      <p key={pIdx} className="ai-ask-answer-para">
        {parts.map((part, idx) => {
          if (/^\[C\d+/i.test(part)) {
            const ids = Array.from(part.matchAll(/C(\d+)/gi)).map((m) => `C${m[1]}`);
            if (ids.length === 0) return part;
            return (
              <React.Fragment key={idx}>
                {ids.map((cid) => (
                  <button
                    key={`${idx}-${cid}`}
                    type="button"
                    className={`ai-ask-cite-chip${selectedCid === cid ? " is-active" : ""}`}
                    onClick={() => onSelectCid(cid)}
                    title={`点击展开知乎原帖 [${cid}] 摘录`}
                  >
                    [{cid}]
                  </button>
                ))}
              </React.Fragment>
            );
          }
          return <React.Fragment key={idx}>{part}</React.Fragment>;
        })}
      </p>
    );
  });
}

export const CornerAiAskNote: React.FC<CornerAiAskNoteProps> = ({
  open,
  workspace,
  fiveDim,
  onClose,
  onOpenCitation
}) => {
  const [questionInput, setQuestionInput] = useState("");
  const [turnsByTopic, setTurnsByTopic] = useState<Record<string, AskTurnRecord[]>>({});
  const [activeCiteByTurn, setActiveCiteByTurn] = useState<Record<string, string | null>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const topicId = workspace.meta.topicId;
  const cleanTopic = stripExampleTag(workspace.meta.query || workspace.routing.primaryNode.label);
  const category = resolveTopicCategory(workspace);
  const copy = getCategoryUiCopy(category, cleanTopic);
  const topicTurns = turnsByTopic[topicId] || [];

  const starterChips = useMemo(
    () => buildStarterQuestions(cleanTopic, category, fiveDim),
    [cleanTopic, category, fiveDim]
  );

  const fiveDimSummary = useMemo(() => {
    const lv = LEVEL_LABELS[fiveDim.level].replace("新手", "").replace("想突破瓶颈的", "");
    const goal = copy.ed04.goalLabels[fiveDim.goal] || GOAL_LABELS[fiveDim.goal];
    const slice = SESSION_SLICE_LABELS[fiveDim.sessionSlice];
    const bud = fiveDim.budget === "zero" ? "0元预算" : "小额投入";
    return `${lv} · ${goal} · 每周${fiveDim.weeklyHours}h · ${slice} · ${bud}`;
  }, [copy.ed04.goalLabels, fiveDim]);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open, topicId]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [open, topicTurns.length, isSubmitting]);

  const resolveCiteDetail = useCallback(
    (cid: string, response?: WorkspaceAskResponse): WorkspaceAskCitedItem | null => {
      const fromResp = response?.citedItems?.find((item) => item.id === cid);
      if (fromResp) return fromResp;
      const fromWs = workspace.citations?.[cid];
      if (fromWs) {
        return {
          id: fromWs.id,
          title: fromWs.title,
          author: fromWs.authorName,
          url: fromWs.url,
          upvotes: fromWs.upvotes,
          excerpt: fromWs.excerpt
        };
      }
      return null;
    },
    [workspace.citations]
  );

  const submitQuestion = useCallback(
    async (rawQ: string) => {
      const q = rawQ.trim();
      if (!q || isSubmitting) return;

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      const turnId = `ask-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const currentTopicId = workspace.meta.topicId;

      setQuestionInput("");
      setIsSubmitting(true);
      setTurnsByTopic((prev) => ({
        ...prev,
        [currentTopicId]: [...(prev[currentTopicId] || []), { id: turnId, question: q, loading: true }]
      }));

      trackMetricEvent("ai_ask", currentTopicId);

      try {
        const res = await askWorkspaceQuestion(
          {
            topicId: currentTopicId,
            topicTitle: cleanTopic,
            query: cleanTopic,
            question: q,
            fiveDim: {
              level: LEVEL_LABELS[fiveDim.level],
              weeklyHours: String(fiveDim.weeklyHours),
              dailyMinutes: mapSessionSliceToMinutes(fiveDim.sessionSlice),
              budget: BUDGET_LABELS[fiveDim.budget],
              goal: copy.ed04.goalLabels[fiveDim.goal] || GOAL_LABELS[fiveDim.goal]
            }
          },
          ctrl.signal
        );

        setTurnsByTopic((prev) => ({
          ...prev,
          [currentTopicId]: (prev[currentTopicId] || []).map((t) =>
            t.id === turnId ? { ...t, loading: false, response: res } : t
          )
        }));
      } catch (err) {
        if (err instanceof WorkspaceRequestAbortedError && !err.isTimeout) {
          setTurnsByTopic((prev) => ({
            ...prev,
            [currentTopicId]: (prev[currentTopicId] || []).filter((t) => t.id !== turnId)
          }));
          return;
        }
        const msg = err instanceof Error ? err.message : "总编室追问暂时不可用，请稍后重试";
        setTurnsByTopic((prev) => ({
          ...prev,
          [currentTopicId]: (prev[currentTopicId] || []).map((t) =>
            t.id === turnId ? { ...t, loading: false, error: msg } : t
          )
        }));
      } finally {
        setIsSubmitting(false);
      }
    },
    [cleanTopic, copy.ed04.goalLabels, fiveDim, isSubmitting, workspace.meta.topicId]
  );

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <aside
      className="corner-ai-ask-note"
      id="cornerAiAskNote"
      role="dialog"
      aria-modal="false"
      aria-label="报角批注签 · 问总编知乎直答追问"
      data-no-swipe="1"
    >
      <header className="ai-ask-head">
        <div className="ai-ask-head-left">
          <span className="ai-ask-kicker">报角批注签 · AI 追问</span>
          <h2 className="ai-ask-title">问总编 ·「{cleanTopic}」</h2>
        </div>
        <div className="ai-ask-head-right">
          {topicTurns.length > 0 && (
            <button
              type="button"
              className="ai-ask-clear-btn"
              onClick={() => {
                abortRef.current?.abort();
                setIsSubmitting(false);
                setTurnsByTopic((prev) => ({ ...prev, [topicId]: [] }));
              }}
            >
              清空
            </button>
          )}
          <button
            type="button"
            className="ai-ask-close-btn"
            aria-label="关闭报角 AI 追问签"
            onClick={onClose}
          >
            <CrossMarkIcon />
            <span>[Esc]</span>
          </button>
        </div>
      </header>

      <div className="ai-ask-context-bar" title={fiveDimSummary}>
        <span className="ai-ask-ctx-label">已带入条件：</span>
        <span className="ai-ask-ctx-val">{fiveDimSummary}</span>
      </div>

      <div className="ai-ask-scroll-body" ref={scrollRef}>
        {topicTurns.length === 0 ? (
          <div className="ai-ask-welcome">
            <p className="ai-ask-welcome-text">
              结合当前专刊 <strong>{workspace.meta.sampleSize} 篇</strong>知乎真帖与你的五维定制条件直接追问，回答将自动标注可点击原帖编号{" "}
              <code>[C#]</code>。
            </p>
            <div className="ai-ask-chips-label">点选快捷追问：</div>
            <div className="ai-ask-starter-chips">
              {starterChips.map((chip, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="ai-ask-chip-btn"
                  onClick={() => void submitQuestion(chip)}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="ai-ask-turns">
            {topicTurns.map((turn) => {
              const selectedCid = activeCiteByTurn[turn.id] || null;
              const activeCite =
                selectedCid && turn.response
                  ? resolveCiteDetail(selectedCid, turn.response)
                  : null;
              const isLive = turn.response?.mode === "zhida_live";

              return (
                <article key={turn.id} className="ai-ask-turn">
                  <div className="ai-ask-q-bubble">
                    <span className="ai-ask-q-tag">问</span>
                    <span>{turn.question}</span>
                  </div>

                  {turn.loading ? (
                    <div className="ai-ask-loading-row" role="status" aria-live="polite">
                      <span className="search-live-pulse" aria-hidden="true" />
                      <span>总编正在对照知乎原帖核验并拟答…</span>
                    </div>
                  ) : turn.error ? (
                    <div className="ai-ask-error-box">{turn.error}</div>
                  ) : turn.response ? (
                    <div className="ai-ask-a-card">
                      <div className="ai-ask-source-row">
                        <span className={`tag-pill ${isLive ? "is-green" : "is-red"}`}>
                          {isLive
                            ? `知乎直答 ${turn.response.model || "zhida-fast-1p5"}`
                            : "本地原帖对照降级"}
                        </span>
                        <span className="num-tab ai-ask-latency">
                          {turn.response.latencyMs ? `${turn.response.latencyMs}ms` : ""}
                          {turn.response.citedIds.length > 0
                            ? ` · 核验 ${turn.response.citedIds.length} 篇`
                            : ""}
                        </span>
                      </div>

                      <div className="ai-ask-answer-body">
                        {renderAnswerWithCitations(turn.response.answer, selectedCid, (cid) =>
                          setActiveCiteByTurn((prev) => ({
                            ...prev,
                            [turn.id]: prev[turn.id] === cid ? null : cid
                          }))
                        )}
                      </div>

                      {turn.response.citedIds.length > 0 && (
                        <div className="ai-ask-cited-strip">
                          <span className="ai-ask-cited-label">出处：</span>
                          {turn.response.citedIds.map((cid) => (
                            <button
                              key={cid}
                              type="button"
                              className={`ai-ask-cite-chip${selectedCid === cid ? " is-active" : ""}`}
                              onClick={() =>
                                setActiveCiteByTurn((prev) => ({
                                  ...prev,
                                  [turn.id]: prev[turn.id] === cid ? null : cid
                                }))
                              }
                            >
                              [{cid}]
                            </button>
                          ))}
                        </div>
                      )}

                      {activeCite && (
                        <div className="ai-ask-excerpt-pop">
                          <div className="ai-ask-excerpt-head">
                            <strong>
                              [{activeCite.id}] @{stripExampleTag(activeCite.author)}
                            </strong>
                            <span className="num-tab">
                              {activeCite.upvotes > 0 ? `${activeCite.upvotes} 赞` : "知乎实录"}
                            </span>
                          </div>
                          <div className="ai-ask-excerpt-title">
                            {stripExampleTag(activeCite.title).replace(/\s*-\s*知乎\s*$/i, "")}
                          </div>
                          <p className="ai-ask-excerpt-quote">
                            “{stripExampleTag(activeCite.excerpt)}”
                          </p>
                          <div className="ai-ask-excerpt-actions">
                            <a
                              href={activeCite.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-orig-link"
                              onClick={() => trackMetricEvent("source_click", topicId)}
                            >
                              <span>直跳知乎原帖</span>
                              <ExtLinkIcon />
                            </a>
                            {workspace.citations[activeCite.id] && (
                              <button
                                type="button"
                                className="crumb-link-btn"
                                onClick={() => onOpenCitation(activeCite.id)}
                              >
                                在档案室定位 ▸
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {turn.response.suggestedFollowUps?.length > 0 && (
                        <div className="ai-ask-followups">
                          {turn.response.suggestedFollowUps.slice(0, 3).map((fq, fIdx) => (
                            <button
                              key={fIdx}
                              type="button"
                              className="ai-ask-followup-chip"
                              disabled={isSubmitting}
                              onClick={() => void submitQuestion(fq)}
                            >
                              ▸ {stripExampleTag(fq)}
                            </button>
                          ))}
                        </div>
                      )}

                      {turn.response.disclaimer && (
                        <div className="ai-ask-disclaimer">
                          {stripExampleTag(turn.response.disclaimer)}
                        </div>
                      )}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <form
        className="ai-ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(questionInput);
        }}
      >
        <input
          ref={inputRef}
          type="text"
          className="ai-ask-input"
          value={questionInput}
          onChange={(e) => setQuestionInput(e.target.value)}
          placeholder={`追问「${cleanTopic}」的任何细节…`}
          aria-label="输入想向总编追问的问题"
          disabled={isSubmitting}
        />
        <button
          type="submit"
          className="ai-ask-submit-btn"
          disabled={isSubmitting || !questionInput.trim()}
        >
          {isSubmitting ? "拟答中…" : "追问"}
        </button>
      </form>
    </aside>,
    document.body
  );
};
