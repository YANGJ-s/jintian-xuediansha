import type {
  BudgetTag,
  CitationItem,
  CostAndDurationInfo,
  KnowledgeNodeItem,
  LearnerLevelKey,
  SampleCountedChart,
  SessionDurationKey,
  TargetGoalTag,
  TopicCategory
} from "../数据类型/专刊契约";
import { getCategoryUiCopy } from "./课题分类文案字典";

export interface FiveDimCustomizationState {
  level: LearnerLevelKey;
  goal: TargetGoalTag;
  weeklyHours: 3 | 6 | 12 | 20;
  sessionSlice: SessionDurationKey;
  budget: BudgetTag;
}

export const LEVEL_LABELS: Record<LearnerLevelKey, string> = {
  beginner: "零基础新手",
  some_base: "有一点基础",
  advanced: "想突破瓶颈的进阶者"
};

export const GOAL_LABELS: Record<TargetGoalTag, string> = {
  hobby: "日常兴趣体验",
  side_hustle: "业余副业变现",
  career: "攒作品集或主业转行"
};

export const SESSION_SLICE_LABELS: Record<SessionDurationKey, string> = {
  "10min": "10分钟速练",
  "30min": "30分钟标准",
  "60min_plus": "60分钟+深练"
};

export const BUDGET_LABELS: Record<BudgetTag, string> = {
  zero: "0元免费工具以内",
  paid: "百元到千元内小额投入"
};

export interface CalculatedChartBucket {
  id: string;
  label: string;
  summary?: string;
  citationIds: string[];
  hitCount: number;
  percent: number;
  formulaText: string;
}

/**
 * 清理示例后缀标签与原帖残留 Emoji 符号，保持印刷大报版面 100% 干净零 Emoji
 */
export function stripExampleTag(str?: string | null): string {
  return String(str || "")
    .replace(/（示例）/g, "")
    .replace(/★+/g, (m) => `${m.length}星`)
    .replace(/[\p{Extended_Pictographic}\u2600-\u27BF\uFE0F]/gu, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function closeDanglingBracket(clean: string, candidate: string): string {
  const pairs: Array<[string, string]> = [
    ["「", "」"],
    ["（", "）"],
    ["(", ")"]
  ];
  let out = candidate;
  for (const [op, cl] of pairs) {
    const oIdx = out.lastIndexOf(op);
    const cIdx = out.lastIndexOf(cl);
    if (oIdx > cIdx) {
      const nextCl = clean.indexOf(cl, out.length);
      if (nextCl !== -1 && nextCl <= out.length + 16) {
        out = clean.slice(0, nextCl + 1);
      } else if (oIdx >= 5) {
        out = out.slice(0, oIdx);
      }
    }
  }
  return out.replace(/[，、；：：（(「\s]+$/g, "");
}

/**
 * 智能精炼分句（绝不在词语中间生硬截断或留残缺括号）
 */
export function conciseClause(str: string | undefined | null, maxLen: number): string {
  const clean = stripExampleTag(str);
  if (clean.length <= maxLen) return clean;
  const seps = ["；", "。", "！", "？", "，"];
  let bestIdx = -1;
  for (let p = Math.min(clean.length - 1, maxLen); p >= 6; p--) {
    if (seps.includes(clean.charAt(p))) {
      bestIdx = p;
      break;
    }
  }
  if (bestIdx === -1) {
    for (let f = maxLen + 1; f < Math.min(clean.length, maxLen + 10); f++) {
      if (seps.includes(clean.charAt(f))) {
        bestIdx = f;
        break;
      }
    }
  }
  if (bestIdx !== -1) {
    return closeDanglingBracket(clean, clean.slice(0, bestIdx));
  }
  if (clean.length <= maxLen + 5) return clean;
  return closeDanglingBracket(clean, clean.slice(0, maxLen));
}

/**
 * 提取大报头版与指标卡的预算短标题
 */
export function extractMoneyHeadline(txt?: string | null): string {
  const s = stripExampleTag(txt || "");
  if (!s) return "视情况而定";
  if (s.startsWith("0 元") || s.startsWith("0元") || s.includes("0 元起步") || s.includes("免费起步")) {
    return "0 元起步";
  }
  const m = s.match(/\d+\s*[–\-~至]\s*\d+\s*元/);
  if (m) return m[0].replace(/\s+/g, "");
  return conciseClause(s.split("（")[0].split("；")[0], 10);
}

/**
 * 计算 5 格冷启动难度等级
 */
export function computeDifficultyLevel(diffText?: string | null): {
  level: number;
  isHigh: boolean;
} {
  const s = String(diffText || "");
  if (s.includes("极低") || s.includes("低")) {
    return { level: 2, isHigh: false };
  }
  if (s.includes("较高") || s.includes("偏高")) {
    return { level: 4, isHigh: true };
  }
  if (s.includes("高")) {
    return { level: 5, isHigh: true };
  }
  return { level: 3, isHigh: false };
}

/**
 * 铁律 1：前端严禁信任写死的百分比字段，统一按去重有效 Citation ID 篇数实时算比
 */
export function calcChartPercents(
  chart: SampleCountedChart,
  citations?: Record<string, CitationItem>
): CalculatedChartBucket[] {
  const validSet = citations ? new Set(Object.keys(citations)) : null;
  const N = Math.max(0, chart.sampleSize);
  const exclusiveClaimed = new Set<string>();

  return chart.buckets
    .map((bucket) => {
      const deduped: string[] = [];
      const seen = new Set<string>();
      for (const cid of bucket.citationIds) {
        if (validSet && !validSet.has(cid)) continue;
        if (seen.has(cid)) continue;
        if (chart.countingMode === "exclusive_primary_use" && exclusiveClaimed.has(cid)) {
          continue;
        }
        seen.add(cid);
        exclusiveClaimed.add(cid);
        deduped.push(cid);
      }
      const k = deduped.length;
      const percent = N > 0 ? Math.round((k / N) * 100) : 0;
      return {
        id: bucket.id,
        label: bucket.label,
        summary: bucket.summary,
        citationIds: deduped,
        hitCount: k,
        percent,
        formulaText: `命中 ${k} 篇 ÷ 样本 ${N} 篇 = ${percent}%`
      };
    })
    .filter((b) => b.hitCount > 0);
}

export interface CustomizedScheduleResult {
  isDurationAvailable: boolean;
  estimatedWeeksMin: number | null;
  estimatedWeeksMax: number | null;
  adjustedHoursMin: number | null;
  adjustedHoursMax: number | null;
  matchedNodes: Array<
    KnowledgeNodeItem & {
      isGoalMatched: boolean;
      activeMicroAction: string;
    }
  >;
}

/**
 * 五维活字排印定制盘 0ms 纯本地计算引擎（完全不消耗知乎直答 100 次/天紧配额）
 */
export function applyLocalCustomization(
  costAndDuration: CostAndDurationInfo,
  nodes: KnowledgeNodeItem[],
  state: FiveDimCustomizationState
): CustomizedScheduleResult {
  const levelFactor =
    state.level === "beginner" ? 1.0 : state.level === "some_base" ? 0.78 : 0.6;

  let estimatedWeeksMin: number | null = null;
  let estimatedWeeksMax: number | null = null;
  let adjustedHoursMin: number | null = null;
  let adjustedHoursMax: number | null = null;

  if (
    costAndDuration.isAvailable &&
    costAndDuration.durationHoursMin !== null &&
    costAndDuration.durationHoursMax !== null &&
    costAndDuration.citationIds.length > 0
  ) {
    adjustedHoursMin = Math.max(4, Math.round(costAndDuration.durationHoursMin * levelFactor));
    adjustedHoursMax = Math.max(
      adjustedHoursMin,
      Math.round(costAndDuration.durationHoursMax * levelFactor)
    );
    estimatedWeeksMin = Math.max(1, Math.ceil(adjustedHoursMin / state.weeklyHours));
    estimatedWeeksMax = Math.max(
      estimatedWeeksMin,
      Math.ceil(adjustedHoursMax / state.weeklyHours)
    );
  }

  const matchedNodes = nodes.map((node) => ({
    ...node,
    isGoalMatched:
      node.priority === "core_80" || node.targetTags.includes(state.goal),
    activeMicroAction: node.microActionByTime[state.sessionSlice]
  }));

  return {
    isDurationAvailable: estimatedWeeksMin !== null && estimatedWeeksMax !== null,
    estimatedWeeksMin,
    estimatedWeeksMax,
    adjustedHoursMin,
    adjustedHoursMax,
    matchedNodes
  };
}

/**
 * 实时拼装「帮你想好的提问草稿（复制去知乎直接问）」文案
 */
export function buildIcebreakerText(
  template: string,
  topicLabel: string,
  firstCoreNodeTitle: string,
  state: FiveDimCustomizationState,
  category: TopicCategory = "monetize_industry"
): string {
  const copy = getCategoryUiCopy(category);
  const goalText = copy.ed04.goalLabels[state.goal] || GOAL_LABELS[state.goal];
  const budgetText = copy.ed04.budgetLabels[state.budget] || BUDGET_LABELS[state.budget];

  const base =
    template ||
    "各位前辈好！我是{levelLabel}，每周大概能抽出{weeklyHours}小时，预算打算控制在{budgetLabel}，主要是想{goalLabel}。看完知乎上关于「{topicLabel}」的经验贴，我打算先从「{firstCoreNode}」练起，想请教大家刚开始最容易踩什么坑？";

  return base
    .replace(/\{levelLabel\}/g, LEVEL_LABELS[state.level])
    .replace(/\{weeklyHours\}/g, String(state.weeklyHours))
    .replace(/\{budgetLabel\}/g, budgetText)
    .replace(/\{goalLabel\}/g, goalText)
    .replace(/\{topicLabel\}/g, stripExampleTag(topicLabel))
    .replace(/\{firstCoreNode\}/g, stripExampleTag(firstCoreNodeTitle));
}
