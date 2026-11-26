import {
  loadEnvConfig,
  resolveEffectiveKanshanApiKey,
  type AppEnvConfig
} from "../环境配置.js";
import type {
  AiRefinementMeta,
  BudgetTag,
  ChartBucket,
  CitationItem,
  DomesticChannelItem,
  DomesticToolItem,
  KnowledgeNodeItem,
  NodePriority,
  NodeStage,
  PricingTier,
  SlangItem,
  TargetGoalTag,
  TopicCategory,
  TopicWorkspace
} from "../数据类型/专刊契约.js";
import {
  buildSafeZhihuSearchUrl,
  detectPromotionalSoftAd
} from "../管线/确定性防幻觉校验器.js";
import {
  enqueueZhihuPlatformTask,
  isZhidaCircuitOpen,
  shouldTripZhidaCircuit,
  tripZhidaCircuit
} from "./知乎开放平台客户端.js";
import { RateLimitTokenBucket, sharedRateLimiter } from "./限流令牌桶.js";

export const DEFAULT_KANSHAN_MODEL = "glm-5";
export const DEFAULT_ZHIDA_MODEL = "zhida-fast-1p5";
export const KANSHAN_LLM_TIMEOUT_MS = 22_000;
export const WORKSPACE_ASK_TIMEOUT_MS = 16_000;
export const TOP_CITATIONS_FOR_LLM = 12;
export const LLM_EXCERPT_MAX_CHARS = 380;

interface GroundedCitationDigest {
  id: string;
  title: string;
  authorName: string;
  upvotes: number;
  excerpt: string;
}

interface OpenAiCompatibleChatResponse {
  Code?: number;
  Message?: string;
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
    };
  }>;
  error?: {
    message?: string;
    code?: string | number;
  };
}

const VALID_TOPIC_CATEGORIES = new Set<TopicCategory>([
  "monetize_industry",
  "career_skill",
  "personal_hobby"
]);

const VALID_NODE_STAGES = new Set<NodeStage>([
  "foundation",
  "core_skill",
  "workflow",
  "delivery"
]);

const VALID_PRICING_TIERS = new Set<PricingTier>(["free", "freemium", "paid"]);

const DEFAULT_STAGE_SEQUENCE: NodeStage[] = [
  "foundation",
  "core_skill",
  "workflow",
  "delivery"
];

const DEFAULT_ESTIMATED_MINUTES = [25, 30, 35, 40];

/**
 * 清理 HTML 标签、Markdown 残留强调符、Emoji 表情与营销尾巴，保证纯正大白话排版
 */
export function cleanZhihuContentText(raw: string): string {
  return String(raw || "")
    .replace(/^\uFEFF/, "")
    .replace(/<\/?em>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\[(?:图片|视频|音频|想法|卡片|表情)(?:[:：][^\]]*)?\]/g, " ")
    .replace(/\[文章[:：][^\]]*\]/g, " ")
    .replace(/★+/g, (m) => `${m.length}星`)
    .replace(
      /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\p{Extended_Pictographic}\uFE0F]/gu,
      ""
    )
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(
      /(?:欢迎关注我的公众号|关注公众号|公众号同名|私信我领|私信回复|评论区扣|点击下方卡片|加微|V信|威信|vx[:：])[^。！？\n]*$/gi,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * 判空短路保护：未同时配置 Base URL 与有效凭证（独立 API Key 或知乎直答复用的 Access Secret）时返回 false
 */
export function isKanshanConfigured(cfg: Partial<AppEnvConfig> = loadEnvConfig()): boolean {
  const baseUrl = (cfg.kanshanLlmBaseUrl || "").trim();
  const apiKey = resolveEffectiveKanshanApiKey(cfg);
  return Boolean(baseUrl && apiKey);
}

/**
 * 兼容 kanshanLlmBaseUrl 末尾是否已带 /v1（或 /v4 等版本段）或 /chat/completions
 */
export function buildChatCompletionsEndpoint(rawBaseUrl: string): string {
  const cleaned = (rawBaseUrl || "").trim().replace(/\/+$/, "");
  if (!cleaned) {
    return "";
  }
  if (/\/chat\/completions$/i.test(cleaned)) {
    return cleaned;
  }
  if (/\/v\d+(?:beta\d*)?$/i.test(cleaned)) {
    return `${cleaned}/chat/completions`;
  }
  return `${cleaned}/v1/chat/completions`;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}

/**
 * 从大模型输出文本中剥离可能的思考块或 ```json 代码围栏并解析为 JSON 对象
 */
export function parseLlmJsonPayload(rawText: string): Record<string, unknown> | null {
  const withoutThink = String(rawText || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
  if (!withoutThink) {
    return null;
  }

  const candidates: string[] = [];

  const fencedMatch = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch && fencedMatch[1]) {
    candidates.push(fencedMatch[1].trim());
  }

  candidates.push(withoutThink);

  const firstBrace = withoutThink.indexOf("{");
  const lastBrace = withoutThink.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(withoutThink.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (isPlainObject(parsed)) {
        return parsed;
      }
    } catch {
      // 继续尝试下一个候选切片
    }
  }

  return null;
}

/**
 * 归一化并过滤 Citation ID：仅保留真实存在于 baseWorkspace.citations 中的编号
 */
function filterGroundedCitationIds(raw: unknown, validIds: Set<string>): string[] {
  const tokens: string[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string" || typeof item === "number") {
        const matches = String(item).match(/C\d+/gi);
        if (matches) {
          tokens.push(...matches.map((m) => m.toUpperCase()));
        }
      }
    }
  } else if (typeof raw === "string") {
    const matches = raw.match(/C\d+/gi);
    if (matches) {
      tokens.push(...matches.map((m) => m.toUpperCase()));
    }
  }

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const cid of tokens) {
    if (validIds.has(cid) && !seen.has(cid)) {
      seen.add(cid);
      deduped.push(cid);
    }
  }
  return deduped;
}

function cleanStringList(raw: unknown, minLen = 2, maxItems = 4): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const cleaned = cleanZhihuContentText(item);
    if (cleaned.length >= minLen) {
      result.push(cleaned);
    }
    if (result.length >= maxItems) break;
  }
  return result;
}

/**
 * 精选 Top 12 篇高信息密度原帖（优先非商业软文、高赞同、内容充实），单篇放宽至 380 字，显著缩短大模型延迟
 */
export function selectHighDensityCitationsForLlm(
  citations: CitationItem[],
  topN = TOP_CITATIONS_FOR_LLM,
  focusTerms: string[] = []
): CitationItem[] {
  const loweredTerms = focusTerms.map((t) => t.toLowerCase()).filter((t) => t.length >= 2);

  return [...citations]
    .map((item) => {
      const promo = detectPromotionalSoftAd({
        title: item.title,
        excerpt: item.excerpt,
        authorName: item.authorName,
        authorBadge: item.authorBadge
      });
      const text = `${item.title} ${item.excerpt}`.toLowerCase();
      let score = 0;
      if (promo.isPromotional) {
        score -= 80;
      }
      score += Math.log10((item.upvotes || 0) + 1) * 22;
      score += Math.log10((item.comments || 0) + 1) * 6;
      score += Math.min(cleanZhihuContentText(item.excerpt).length, LLM_EXCERPT_MAX_CHARS) / 14;
      if (/\d/.test(text)) score += 4;
      if (/避坑|建议|新手|入门|步骤|预算|小时|分钟|个月|千万别|推荐/.test(text)) score += 6;
      for (const term of loweredTerms) {
        if (text.includes(term)) {
          score += 18;
        }
      }
      return { item, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, topN)
    .map((x) => x.item);
}

function buildRefinementPrompts(
  cleanQuery: string,
  digests: GroundedCitationDigest[]
): { systemPrompt: string; userPrompt: string } {
  const validIdList = digests.map((d) => d.id).join(", ");

  const systemPrompt = [
    "你是《今天学点啥》知乎黑客松专刊的受控事实精炼编辑。",
    "你的唯一任务：仅基于用户搜索词与给定的知乎真实回答摘要池（C1..Cn），提炼出一份适合零基础普通人阅读的大白话入门指南 JSON。",
    "铁律护栏（违反任一条即判不合格）：",
    "1. 严禁脱离给定的 C1..Cn 摘要池凭空捏造事实、花费数字、外部网址或虚假答主。",
    `2. 所有 citationIds 必须严格从 [${validIdList}] 中选择真实支撑该结论的原帖编号，严禁编造不存在的编号。`,
    "3. 全文使用接地气的自然中文大白话（像实在的知乎过来人朋友聊天），严禁公文黑话（如赋能、抓手、闭环、矩阵、底层逻辑、颗粒度），严禁输出任何 Emoji 表情符号或 HTML 标签。",
    "4. domesticTools 仅提取国内常规渠道真实可得的器材/软件/工具，严禁输出任何外部 URL。",
    "5. 仅输出一个合法的纯 JSON 对象，不要附加任何多余解释文字。"
  ].join("\n");

  const userPrompt = JSON.stringify(
    {
      task: "请基于以下知乎真实检索样本，对课题进行结构化大白话提炼并严格按 outputSchema 返回纯 JSON",
      query: cleanQuery,
      groundedCitations: digests,
      outputSchema: {
        topicCategory:
          "从 monetize_industry | career_skill | personal_hobby 三选一（搞钱副业赛道 / 职场手艺技能 / 个人才艺生活爱好）",
        ambiguityHint:
          "一句话大白话说明本页基于这些知乎真帖帮新手理清的核心关切（25-55字）",
        stageAssessment: {
          stageLabel: "一句话定调当前零基础入门门槛与节奏（16-36字）",
          oneYearTrendSummary: "综合真帖提炼过来人真实共识与起步建议（45-100字）",
          citationIds: ["C1", "C2"]
        },
        useCasesChartBuckets: [
          {
            id: "use_1",
            label: "互斥正向主用途1大白话名（8-18字，共输出3个互斥分桶，同一C编号勿在多桶重复）",
            summary: "一句话大白话说明（16-38字）",
            citationIds: ["C1"]
          }
        ],
        painPointsChartBuckets: [
          {
            id: "pain_1",
            label: "新手高频踩坑点1大白话名（10-22字，共输出4个踩坑分桶，可多选真实提及的C编号）",
            summary: "一句话说明怎么避开（16-38字）",
            citationIds: ["C1", "C2"]
          }
        ],
        domesticChannels: [
          {
            platformName: "国内主流入门渠道/选型/学法名称（共输出3项）",
            channelRole: "在起步阶段起什么作用（14-34字）",
            coldStartDifficulty: "低 / 低至中 / 中（附简短原因）",
            monetizationModes: ["方向标签1", "方向标签2"],
            rulesAndTips: "来自真帖的具体防坑叮嘱（25-60字）",
            citationIds: ["C1"]
          }
        ],
        entryDecision: {
          suitableFor: ["适合人群1（3条大白话具体画像）", "适合人群2", "适合人群3"],
          unsuitableFor: ["不适合/劝退人群1（3条大白话具体画像）", "不适合人群2", "不适合人群3"]
        },
        knowledgeNodes: [
          {
            stageLabel: "第 1 步 · 四字短标（共输出4步按顺序递进的起步表）",
            title: "这一步的具体实操目标（12-28字）",
            microActionByTime: {
              "10min": "只有10分钟立刻能做的动作（18-45字）",
              "30min": "有30分钟能跟练完成的动作（18-45字）",
              "60min_plus": "有1小时以上能打磨巩固的动作（18-45字）"
            },
            citationIds: ["C1"]
          }
        ],
        domesticTools: [
          {
            name: "国内真实可得的装备/软件/工具名称（共输出4款，严禁带网址）",
            domesticAccess: "国内获取渠道与门槛说明（12-30字）",
            pricingTier: "free | freemium | paid",
            difficulty: "极低 / 低 / 中",
            bestFor: "帮新手解决什么具体问题（16-42字）",
            citationIds: ["C1"]
          }
        ],
        slang: [
          {
            term: "圈内常说词或关键概念（共输出3条）",
            plainMeaning: "外行一听就懂的大白话解释与防坑提醒（28-68字）",
            contextQuote: "贴合原帖语境的一句大白话例句（12-38字）",
            citationIds: ["C1"]
          }
        ]
      }
    },
    null,
    2
  );

  return { systemPrompt, userPrompt };
}

/**
 * 铁血合并与回退护栏：
 * 1. baseWorkspace.citations 100% 锁死原样保留；
 * 2. 逐字段校验非空合法性与真实 citationIds 归属，任何空桶或越界字段回退 baseWorkspace 确定性结果；
 * 3. 工具外链一律由知乎站内安全搜索链接承接，绝不信任大模型输出的外部 URL；
 * 4. 写入显性 workspace.meta.aiRefinement 溯源元数据。
 */
export function mergeGroundedRefinement(
  cleanQuery: string,
  baseWorkspace: TopicWorkspace,
  rawPayload: Record<string, unknown>,
  aiMeta?: AiRefinementMeta
): TopicWorkspace {
  const lockedCitations = structuredClone(baseWorkspace.citations);
  const validCitationIds = new Set(Object.keys(lockedCitations));
  if (validCitationIds.size === 0) {
    return baseWorkspace;
  }

  const routingCandidate = isPlainObject(rawPayload.routing) ? rawPayload.routing : {};
  const understandCandidate = isPlainObject(rawPayload.understand) ? rawPayload.understand : {};
  const enterCandidate = isPlainObject(rawPayload.enter) ? rawPayload.enter : {};

  // 1. topicCategory & ambiguityHint
  const rawCategory =
    typeof rawPayload.topicCategory === "string"
      ? rawPayload.topicCategory.trim()
      : typeof routingCandidate.topicCategory === "string"
        ? routingCandidate.topicCategory.trim()
        : "";
  const nextCategory: TopicCategory = VALID_TOPIC_CATEGORIES.has(rawCategory as TopicCategory)
    ? (rawCategory as TopicCategory)
    : baseWorkspace.routing.topicCategory || "personal_hobby";

  const rawAmbiguityHint =
    typeof rawPayload.ambiguityHint === "string"
      ? cleanZhihuContentText(rawPayload.ambiguityHint)
      : typeof routingCandidate.ambiguityHint === "string"
        ? cleanZhihuContentText(routingCandidate.ambiguityHint)
        : "";
  const nextAmbiguityHint =
    rawAmbiguityHint.length >= 6 ? rawAmbiguityHint : baseWorkspace.routing.ambiguityHint;

  const nextPerspective = nextCategory === "monetize_industry" ? "industry" : "skill";

  // 2. stageAssessment
  const rawStage = isPlainObject(rawPayload.stageAssessment)
    ? rawPayload.stageAssessment
    : isPlainObject(understandCandidate.stageAssessment)
      ? understandCandidate.stageAssessment
      : null;

  let nextStageAssessment = baseWorkspace.understand.stageAssessment;
  if (rawStage) {
    const stageLabel = cleanZhihuContentText(String(rawStage.stageLabel || ""));
    const oneYearTrendSummary = cleanZhihuContentText(String(rawStage.oneYearTrendSummary || ""));
    const cids = filterGroundedCitationIds(rawStage.citationIds, validCitationIds);
    if (stageLabel.length >= 4 && oneYearTrendSummary.length >= 8 && cids.length > 0) {
      nextStageAssessment = {
        stageLabel,
        oneYearTrendSummary,
        citationIds: cids
      };
    }
  }

  // 3. useCasesChartBuckets（单选互斥主用途分桶）
  const rawUseBuckets = Array.isArray(rawPayload.useCasesChartBuckets)
    ? rawPayload.useCasesChartBuckets
    : isPlainObject(understandCandidate.useCasesChart) &&
        Array.isArray(understandCandidate.useCasesChart.buckets)
      ? understandCandidate.useCasesChart.buckets
      : null;

  let nextUseCasesChart = baseWorkspace.understand.useCasesChart;
  if (rawUseBuckets && rawUseBuckets.length > 0) {
    const claimedUseCids = new Set<string>();
    const parsedUseBuckets: ChartBucket[] = [];
    let hadEmptyFilteredBucket = false;

    for (let i = 0; i < rawUseBuckets.length && parsedUseBuckets.length < 4; i += 1) {
      const item = rawUseBuckets[i];
      if (!isPlainObject(item)) continue;
      const label = cleanZhihuContentText(String(item.label || ""));
      const summaryRaw = cleanZhihuContentText(String(item.summary || ""));
      const validCids = filterGroundedCitationIds(item.citationIds, validCitationIds).filter(
        (cid) => !claimedUseCids.has(cid)
      );

      if (!label || validCids.length === 0) {
        hadEmptyFilteredBucket = true;
        continue;
      }

      validCids.forEach((cid) => claimedUseCids.add(cid));
      const rawId = cleanZhihuContentText(String(item.id || ""))
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 28);

      parsedUseBuckets.push({
        id: rawId || `kanshan_use_${parsedUseBuckets.length + 1}`,
        label,
        summary: summaryRaw || undefined,
        citationIds: validCids
      });
    }

    if (parsedUseBuckets.length > 0 && !(hadEmptyFilteredBucket && parsedUseBuckets.length < 2)) {
      nextUseCasesChart = {
        sampleSize: validCitationIds.size,
        countingMode: "exclusive_primary_use",
        buckets: parsedUseBuckets
      };
    }
  }

  // 4. painPointsChartBuckets（多选提及踩坑分桶）
  const feedbackCandidate = isPlainObject(understandCandidate.feedbackPanel)
    ? understandCandidate.feedbackPanel
    : {};
  const rawPainBuckets = Array.isArray(rawPayload.painPointsChartBuckets)
    ? rawPayload.painPointsChartBuckets
    : isPlainObject(feedbackCandidate.painPointsChart) &&
        Array.isArray(feedbackCandidate.painPointsChart.buckets)
      ? feedbackCandidate.painPointsChart.buckets
      : null;

  let nextPainPointsChart = baseWorkspace.understand.feedbackPanel.painPointsChart;
  if (rawPainBuckets && rawPainBuckets.length > 0) {
    const parsedPainBuckets: ChartBucket[] = [];
    let hadEmptyPainBucket = false;

    for (let i = 0; i < rawPainBuckets.length && parsedPainBuckets.length < 5; i += 1) {
      const item = rawPainBuckets[i];
      if (!isPlainObject(item)) continue;
      const label = cleanZhihuContentText(String(item.label || ""));
      const summaryRaw = cleanZhihuContentText(String(item.summary || ""));
      const validCids = filterGroundedCitationIds(item.citationIds, validCitationIds);

      if (!label || validCids.length === 0) {
        hadEmptyPainBucket = true;
        continue;
      }

      const rawId = cleanZhihuContentText(String(item.id || ""))
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 28);

      parsedPainBuckets.push({
        id: rawId || `kanshan_pain_${parsedPainBuckets.length + 1}`,
        label,
        summary: summaryRaw || undefined,
        citationIds: validCids
      });
    }

    if (parsedPainBuckets.length > 0 && !(hadEmptyPainBucket && parsedPainBuckets.length < 2)) {
      nextPainPointsChart = {
        sampleSize: validCitationIds.size,
        countingMode: "multi_mention_per_sample",
        buckets: parsedPainBuckets
      };
    }
  }

  // 5. domesticChannels（国内主流入门渠道/学法对比）
  const rawChannels = Array.isArray(rawPayload.domesticChannels)
    ? rawPayload.domesticChannels
    : Array.isArray(understandCandidate.domesticChannels)
      ? understandCandidate.domesticChannels
      : null;

  let nextDomesticChannels = baseWorkspace.understand.domesticChannels;
  if (rawChannels && rawChannels.length > 0) {
    const parsedChannels: DomesticChannelItem[] = [];
    for (let i = 0; i < rawChannels.length && parsedChannels.length < 4; i += 1) {
      const item = rawChannels[i];
      if (!isPlainObject(item)) continue;
      const platformName = cleanZhihuContentText(String(item.platformName || ""));
      const channelRole = cleanZhihuContentText(String(item.channelRole || ""));
      const coldStartDifficulty = cleanZhihuContentText(String(item.coldStartDifficulty || ""));
      const rulesAndTips = cleanZhihuContentText(String(item.rulesAndTips || ""));
      const modes = cleanStringList(item.monetizationModes, 2, 4);
      const validCids = filterGroundedCitationIds(item.citationIds, validCitationIds);

      if (
        !platformName ||
        !channelRole ||
        !coldStartDifficulty ||
        !rulesAndTips ||
        validCids.length === 0
      ) {
        continue;
      }

      parsedChannels.push({
        platformName,
        channelRole,
        coldStartDifficulty,
        monetizationModes:
          modes.length > 0
            ? modes
            : nextCategory === "personal_hobby"
              ? ["日常练习", "兴趣入门"]
              : ["低成本试水", "作品积累"],
        rulesAndTips,
        citationIds: validCids
      });
    }

    if (parsedChannels.length >= 2) {
      nextDomesticChannels = parsedChannels;
    }
  }

  // 6. entryDecision（适合谁 / 劝退谁）
  const rawDecision = isPlainObject(rawPayload.entryDecision)
    ? rawPayload.entryDecision
    : isPlainObject(understandCandidate.entryDecision)
      ? understandCandidate.entryDecision
      : null;

  let nextEntryDecision = baseWorkspace.understand.entryDecision;
  if (rawDecision) {
    const suitableFor = cleanStringList(rawDecision.suitableFor, 4, 4);
    const unsuitableFor = cleanStringList(rawDecision.unsuitableFor, 4, 4);
    const bridgeRaw =
      typeof rawDecision.bridgePrompt === "string"
        ? cleanZhihuContentText(rawDecision.bridgePrompt)
        : "";

    nextEntryDecision = {
      suitableFor:
        suitableFor.length >= 2 ? suitableFor : baseWorkspace.understand.entryDecision.suitableFor,
      unsuitableFor:
        unsuitableFor.length >= 2
          ? unsuitableFor
          : baseWorkspace.understand.entryDecision.unsuitableFor,
      bridgePrompt:
        bridgeRaw.length >= 6 ? bridgeRaw : baseWorkspace.understand.entryDecision.bridgePrompt
    };
  }

  // 7. knowledgeNodes（4 步抓重点实操起步表）
  const rawNodes = Array.isArray(rawPayload.knowledgeNodes)
    ? rawPayload.knowledgeNodes
    : Array.isArray(enterCandidate.knowledgeNodes)
      ? enterCandidate.knowledgeNodes
      : null;

  let nextKnowledgeNodes = baseWorkspace.enter.knowledgeNodes;
  if (rawNodes && rawNodes.length > 0) {
    const parsedNodes: KnowledgeNodeItem[] = [];
    for (let i = 0; i < rawNodes.length && parsedNodes.length < 4; i += 1) {
      const item = rawNodes[i];
      const fallbackNode = baseWorkspace.enter.knowledgeNodes[i];
      if (!isPlainObject(item)) {
        if (fallbackNode) parsedNodes.push(fallbackNode);
        continue;
      }

      const title = cleanZhihuContentText(String(item.title || ""));
      const stageLabel = cleanZhihuContentText(String(item.stageLabel || ""));
      const microObj = isPlainObject(item.microActionByTime) ? item.microActionByTime : {};
      const act10 = cleanZhihuContentText(String(microObj["10min"] || ""));
      const act30 = cleanZhihuContentText(String(microObj["30min"] || ""));
      const act60 = cleanZhihuContentText(String(microObj["60min_plus"] || ""));
      const validCids = filterGroundedCitationIds(item.citationIds, validCitationIds);

      if (!title || !stageLabel || !act10 || !act30 || !act60 || validCids.length === 0) {
        if (fallbackNode) {
          parsedNodes.push(fallbackNode);
        }
        continue;
      }

      const idx = parsedNodes.length;
      const rawStageName = String(item.stage || "").trim();
      const stage: NodeStage = VALID_NODE_STAGES.has(rawStageName as NodeStage)
        ? (rawStageName as NodeStage)
        : DEFAULT_STAGE_SEQUENCE[idx] || "delivery";
      const priority: NodePriority = idx < 3 ? "core_80" : "elective";
      const targetTags: TargetGoalTag[] = ["hobby", "side_hustle", "career"];
      const budgetTags: BudgetTag[] = ["zero", "paid"];
      const rawMin = Number(item.estimatedMinutes);
      const estimatedMinutes =
        Number.isFinite(rawMin) && rawMin >= 10 && rawMin <= 180
          ? Math.round(rawMin)
          : DEFAULT_ESTIMATED_MINUTES[idx] || 30;

      parsedNodes.push({
        id: `live-k${idx + 1}`,
        stage,
        stageLabel,
        title,
        priority,
        targetTags,
        budgetTags,
        estimatedMinutes,
        microActionByTime: {
          "10min": act10,
          "30min": act30,
          "60min_plus": act60
        },
        citationIds: validCids
      });
    }

    if (parsedNodes.length >= 3) {
      nextKnowledgeNodes = parsedNodes;
    }
  }

  // 8a. domesticTools（严禁采信大模型生成的任何外部 URL，统一走白名单安全搜索链接）
  const rawTools = Array.isArray(rawPayload.domesticTools)
    ? rawPayload.domesticTools
    : Array.isArray(enterCandidate.domesticTools)
      ? enterCandidate.domesticTools
      : null;

  let nextDomesticTools = baseWorkspace.enter.domesticTools;
  if (rawTools && rawTools.length > 0) {
    const parsedTools: DomesticToolItem[] = [];
    for (let i = 0; i < rawTools.length && parsedTools.length < 4; i += 1) {
      const item = rawTools[i];
      if (!isPlainObject(item)) continue;
      const name = cleanZhihuContentText(String(item.name || ""));
      const domesticAccess = cleanZhihuContentText(String(item.domesticAccess || ""));
      const difficulty = cleanZhihuContentText(String(item.difficulty || ""));
      const bestFor = cleanZhihuContentText(String(item.bestFor || ""));
      const validCids = filterGroundedCitationIds(item.citationIds, validCitationIds);

      if (!name || !domesticAccess || !difficulty || !bestFor || validCids.length === 0) {
        continue;
      }

      const rawTier = String(item.pricingTier || "").trim().toLowerCase();
      const pricingTier: PricingTier = VALID_PRICING_TIERS.has(rawTier as PricingTier)
        ? (rawTier as PricingTier)
        : /免费/.test(`${name} ${domesticAccess}`)
          ? "free"
          : "freemium";

      parsedTools.push({
        name,
        domesticAccess,
        pricingTier,
        difficulty,
        bestFor,
        recommendedForBudget: ["zero", "paid"],
        officialUrl: buildSafeZhihuSearchUrl(`${cleanQuery} ${name}`),
        citationIds: validCids
      });
    }

    if (parsedTools.length > 0) {
      nextDomesticTools = parsedTools;
    }
  }

  // 8b. slang（圈内常说词大白话解释）
  const slangAndCasesCandidate = isPlainObject(enterCandidate.slangAndCases)
    ? enterCandidate.slangAndCases
    : {};
  const rawSlang = Array.isArray(rawPayload.slang)
    ? rawPayload.slang
    : Array.isArray(slangAndCasesCandidate.slang)
      ? slangAndCasesCandidate.slang
      : null;

  let nextSlang = baseWorkspace.enter.slangAndCases.slang;
  if (rawSlang && rawSlang.length > 0) {
    const parsedSlang: SlangItem[] = [];
    for (let i = 0; i < rawSlang.length && parsedSlang.length < 4; i += 1) {
      const item = rawSlang[i];
      if (!isPlainObject(item)) continue;
      const term = cleanZhihuContentText(String(item.term || ""));
      const plainMeaning = cleanZhihuContentText(String(item.plainMeaning || ""));
      const validCids = filterGroundedCitationIds(item.citationIds, validCitationIds);

      if (!term || !plainMeaning || validCids.length === 0) {
        continue;
      }

      const rawQuote = cleanZhihuContentText(String(item.contextQuote || ""));
      const fallbackExcerpt = lockedCitations[validCids[0]]?.excerpt || "";
      const contextQuote =
        rawQuote.length >= 4
          ? rawQuote
          : cleanZhihuContentText(fallbackExcerpt).slice(0, 56) || term;

      parsedSlang.push({
        term,
        plainMeaning,
        contextQuote,
        citationIds: validCids
      });
    }

    if (parsedSlang.length > 0) {
      nextSlang = parsedSlang;
    }
  }

  return {
    ...baseWorkspace,
    meta: {
      ...baseWorkspace.meta,
      ...(aiMeta ? { aiRefinement: aiMeta } : baseWorkspace.meta.aiRefinement ? { aiRefinement: baseWorkspace.meta.aiRefinement } : {})
    },
    routing: {
      ...baseWorkspace.routing,
      topicCategory: nextCategory,
      intentType: nextPerspective,
      activePerspective: nextPerspective,
      primaryNode: {
        ...baseWorkspace.routing.primaryNode,
        type: nextPerspective
      },
      ambiguityHint: nextAmbiguityHint
    },
    understand: {
      ...baseWorkspace.understand,
      stageAssessment: nextStageAssessment,
      useCasesChart: nextUseCasesChart,
      domesticChannels: nextDomesticChannels,
      feedbackPanel: {
        ...baseWorkspace.understand.feedbackPanel,
        painPointsChart: nextPainPointsChart
      },
      entryDecision: nextEntryDecision
    },
    enter: {
      ...baseWorkspace.enter,
      knowledgeNodes: nextKnowledgeNodes,
      domesticTools: nextDomesticTools,
      slangAndCases: {
        ...baseWorkspace.enter.slangAndCases,
        slang: nextSlang
      }
    },
    citations: lockedCitations
  };
}

function attachFallbackAiMeta(
  baseWorkspace: TopicWorkspace,
  model: string,
  startedAt: number,
  fallbackReason: string
): TopicWorkspace {
  return {
    ...baseWorkspace,
    meta: {
      ...baseWorkspace.meta,
      aiRefinement: {
        usedLlm: false,
        model: model || "deterministic-extractor",
        mode: "deterministic_fallback",
        latencyMs: Math.max(0, Date.now() - startedAt),
        fallbackReason
      }
    }
  };
}

async function invokeChatCompletionText(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  isZhihuZhidaEndpoint: boolean;
  systemPrompt: string;
  userPrompt: string;
  timeoutMs: number;
  clientIp?: string;
  rateLimiter?: RateLimitTokenBucket;
}): Promise<{ ok: true; text: string } | { ok: false; fallbackReason: string }> {
  const {
    endpoint,
    apiKey,
    model,
    isZhihuZhidaEndpoint,
    systemPrompt,
    userPrompt,
    timeoutMs,
    clientIp = "system_llm",
    rateLimiter = sharedRateLimiter
  } = params;

  if (isZhihuZhidaEndpoint) {
    if (isZhidaCircuitOpen()) {
      return { ok: false, fallbackReason: "zhida_circuit_open" };
    }
    const bucketCheck = rateLimiter.tryConsume("zhida_agent", clientIp);
    if (!bucketCheck.allowed) {
      return { ok: false, fallbackReason: "zhida_rate_limited" };
    }
  }

  const executeHttpCall = async (): Promise<
    { ok: true; text: string } | { ok: false; fallbackReason: string }
  > => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);
    timer.unref?.();

    try {
      const requestHeaders: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`
      };
      if (isZhihuZhidaEndpoint) {
        requestHeaders["X-Request-Timestamp"] = Math.floor(Date.now() / 1000).toString();
      }

      const requestBody = isZhihuZhidaEndpoint
        ? {
            model,
            stream: false,
            messages: [{ role: "user", content: `${systemPrompt}\n\n${userPrompt}` }]
          }
        : {
            model,
            temperature: 0.2,
            stream: false,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt }
            ]
          };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: requestHeaders,
        body: JSON.stringify(requestBody),
        signal: controller.signal
      });

      const rawText = await response.text();
      let data: OpenAiCompatibleChatResponse | null = null;
      try {
        data = JSON.parse(rawText) as OpenAiCompatibleChatResponse;
      } catch {
        data = null;
      }

      const errCode = data?.error?.code ?? data?.Code;
      if (
        !response.ok ||
        data?.error ||
        (typeof data?.Code === "number" && data.Code !== 0)
      ) {
        if (isZhihuZhidaEndpoint && shouldTripZhidaCircuit(response.status, errCode)) {
          tripZhidaCircuit(`HTTP_${response.status}_CODE_${String(errCode ?? "unknown")}`);
        }
        const reason = `upstream_http_${response.status}${errCode !== undefined ? `_code_${String(errCode)}` : ""}`;
        console.warn(`[今天学点啥·大模型通道] 上游返回异常，已回退本地确定性引擎 (${reason})`);
        return { ok: false, fallbackReason: reason };
      }

      const rawContent = data?.choices?.[0]?.message?.content;
      let contentText = "";
      if (typeof rawContent === "string") {
        contentText = rawContent;
      } else if (Array.isArray(rawContent)) {
        contentText = rawContent
          .map((part) => (part && typeof part.text === "string" ? part.text : ""))
          .join("\n");
      }

      if (!contentText.trim()) {
        console.warn("[今天学点啥·大模型通道] 上游返回空文本，已回退本地确定性引擎");
        return { ok: false, fallbackReason: "empty_llm_content" };
      }

      return { ok: true, text: contentText };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === "AbortError";
      const reason = isAbort ? "llm_timeout" : "llm_network_error";
      console.warn(
        `[今天学点啥·大模型通道] 请求异常 (${reason}):`,
        err instanceof Error ? err.message.slice(0, 120) : "unknown"
      );
      return { ok: false, fallbackReason: reason };
    } finally {
      clearTimeout(timer);
    }
  };

  // 直连 developer.zhihu.com 时必须经过进程内统一 1600ms 串行节流队列
  return isZhihuZhidaEndpoint ? enqueueZhihuPlatformTask(executeHttpCall) : executeHttpCall();
}

/**
 * 调用看山工作台 / 知乎直答（OpenAI 兼容 Chat Completions 接口）对实时检索结果做受控大白话精炼。
 * - 精选 Top 12 篇高信息密度原帖（单篇放宽至 380 字）降低延迟；
 * - 复用 ZHIHU_ACCESS_SECRET 直连 developer.zhihu.com 时自动进入统一 1600ms 节流队列 + zhida_agent 令牌桶 + 10 分钟熔断冷却；
 * - 无论成功或回退均写入显性 workspace.meta.aiRefinement 溯源元数据。
 */
export async function refineWorkspaceWithKanshanLlm(
  rawQuery: string,
  baseWorkspace: TopicWorkspace,
  cfgOverride?: Partial<AppEnvConfig>,
  options?: { clientIp?: string; rateLimiter?: RateLimitTokenBucket }
): Promise<TopicWorkspace> {
  const startedAt = Date.now();
  const cfg: AppEnvConfig = {
    ...loadEnvConfig(),
    ...cfgOverride
  };

  if (!isKanshanConfigured(cfg)) {
    return attachFallbackAiMeta(baseWorkspace, "deterministic-extractor", startedAt, "llm_not_configured");
  }

  const cleanQuery =
    cleanZhihuContentText(rawQuery || baseWorkspace.meta.query) || baseWorkspace.meta.query;
  const citationEntries = Object.values(baseWorkspace.citations || {});
  if (citationEntries.length === 0) {
    return attachFallbackAiMeta(baseWorkspace, "deterministic-extractor", startedAt, "empty_citations");
  }

  const endpoint = buildChatCompletionsEndpoint(cfg.kanshanLlmBaseUrl);
  const effectiveApiKey = resolveEffectiveKanshanApiKey(cfg);
  if (!endpoint || !effectiveApiKey) {
    return attachFallbackAiMeta(baseWorkspace, "deterministic-extractor", startedAt, "llm_not_configured");
  }

  const isZhihuZhidaEndpoint = /developer\.zhihu\.com/i.test(endpoint);
  const model =
    (cfg.kanshanLlmModel || "").trim() ||
    (isZhihuZhidaEndpoint ? DEFAULT_ZHIDA_MODEL : DEFAULT_KANSHAN_MODEL);

  const topCitations = selectHighDensityCitationsForLlm(citationEntries, TOP_CITATIONS_FOR_LLM);
  const digests: GroundedCitationDigest[] = topCitations.map((item: CitationItem) => ({
    id: item.id,
    title: cleanZhihuContentText(item.title)
      .replace(/\s*-\s*知乎\s*$/i, "")
      .slice(0, 96),
    authorName: cleanZhihuContentText(item.authorName).slice(0, 32),
    upvotes: Number.isFinite(item.upvotes) ? item.upvotes : 0,
    excerpt: cleanZhihuContentText(item.excerpt).slice(0, LLM_EXCERPT_MAX_CHARS)
  }));

  const { systemPrompt, userPrompt } = buildRefinementPrompts(cleanQuery, digests);
  const callResult = await invokeChatCompletionText({
    endpoint,
    apiKey: effectiveApiKey,
    model,
    isZhihuZhidaEndpoint,
    systemPrompt,
    userPrompt,
    timeoutMs: KANSHAN_LLM_TIMEOUT_MS,
    clientIp: options?.clientIp || "system_refine",
    rateLimiter: options?.rateLimiter
  });

  if (!callResult.ok) {
    return attachFallbackAiMeta(baseWorkspace, model, startedAt, callResult.fallbackReason);
  }

  const parsedJson = parseLlmJsonPayload(callResult.text);
  if (!parsedJson) {
    console.warn("[今天学点啥·大模型通道] 模型输出未解析为合法 JSON，已回退本地确定性引擎");
    return attachFallbackAiMeta(baseWorkspace, model, startedAt, "invalid_llm_json");
  }

  return mergeGroundedRefinement(cleanQuery, baseWorkspace, parsedJson, {
    usedLlm: true,
    model,
    mode: "zhida_refined",
    latencyMs: Math.max(0, Date.now() - startedAt)
  });
}

/* ============================================================================
 * POST /api/workspace/ask：带五维条件 + 本专刊真实 [Ck] 样本的 AI 原帖追问引擎
 * ============================================================================ */

export interface FiveDimAskProfile {
  level?: string;
  weeklyHours?: string;
  dailyMinutes?: string;
  budget?: string;
  goal?: string;
}

export interface AskCitedItem {
  id: string;
  title: string;
  author: string;
  url: string;
  upvotes: number;
  excerpt: string;
}

export interface GroundedAskResult {
  answer: string;
  citedIds: string[];
  citedItems: AskCitedItem[];
  mode: "zhida_live" | "local_grounded_fallback";
  model: string;
  latencyMs: number;
  disclaimer: string;
  suggestedFollowUps: string[];
}

function extractQuestionKeywords(text: string): string[] {
  const cleaned = cleanZhihuContentText(text)
    .toLowerCase()
    .replace(/[？?！!。，,、；;：:（）()「」【】"']/g, " ");
  const parts = cleaned
    .split(/\s+/)
    .flatMap((token) => {
      if (token.length <= 4) return [token];
      const grams: string[] = [token];
      // 对中文长词切出 2–3 字高频检索片，提升本地原帖匹配召回率
      const cjk = token.match(/[\u4e00-\u9fa5]{2,}/g) || [];
      for (const seg of cjk) {
        for (let i = 0; i <= seg.length - 2; i += 2) {
          grams.push(seg.slice(i, i + 2));
        }
      }
      return grams;
    })
    .filter((w) => w.length >= 2 && !/^(请问|一下|怎么|如何|可以|是不是|有没有|新手|零基础|这个|那个|什么|应该)$/.test(w));

  return Array.from(new Set(parts)).slice(0, 12);
}

function formatFiveDimSummary(fiveDim?: FiveDimAskProfile): string {
  if (!fiveDim) return "";
  const segs: string[] = [];
  if (fiveDim.level) segs.push(`当前基础：${cleanZhihuContentText(fiveDim.level).slice(0, 24)}`);
  if (fiveDim.weeklyHours) {
    segs.push(`每周可投入：${cleanZhihuContentText(fiveDim.weeklyHours).slice(0, 24)}`);
  }
  if (fiveDim.dailyMinutes) {
    segs.push(`单次可用时间：${cleanZhihuContentText(fiveDim.dailyMinutes).slice(0, 24)}`);
  }
  if (fiveDim.budget) segs.push(`起步预算：${cleanZhihuContentText(fiveDim.budget).slice(0, 24)}`);
  if (fiveDim.goal) segs.push(`主要目标：${cleanZhihuContentText(fiveDim.goal).slice(0, 24)}`);
  return segs.join("；");
}

/**
 * 确定性剥离回答中不存在于真实样本池的 [C?] 伪造编号，同时返回实际引用的合法 ID 列表
 */
export function stripUnverifiedBracketCitations(
  rawAnswer: string,
  validIds: Set<string>
): { cleanedAnswer: string; citedIds: string[] } {
  const cited: string[] = [];
  const seen = new Set<string>();

  const replaced = cleanZhihuContentText(rawAnswer)
    .replace(/\[(?:C|c)(\d+)\]/g, (_full, num: string) => {
      const normalized = `C${num}`;
      if (validIds.has(normalized)) {
        if (!seen.has(normalized)) {
          seen.add(normalized);
          cited.push(normalized);
        }
        return `[${normalized}]`;
      }
      return "";
    })
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([，。！？；])/g, "$1")
    .trim();

  return { cleanedAnswer: replaced, citedIds: cited };
}

function buildSuggestedFollowUps(topicLabel: string, question: string): string[] {
  const q = question.toLowerCase();
  const pool: string[] = [];
  if (!/预算|多少钱|花钱|装备|买/.test(q)) {
    pool.push(`预算有限的话，学「${topicLabel}」最不该把钱花在哪个坑上？`);
  }
  if (!/多久|时间|每天|坚持/.test(q)) {
    pool.push(`如果每天只能抽 20 分钟，「${topicLabel}」大概练多久能看到第一个正反馈？`);
  }
  if (!/劝退|坑|放弃|难/.test(q)) {
    pool.push(`知乎过来人在「${topicLabel}」上最容易半途放弃的卡点是什么？`);
  }
  if (!/教程|工具|软件|步骤/.test(q)) {
    pool.push(`零基础起步「${topicLabel}」，前两周照着哪几个实操动作练最省弯路？`);
  }
  return pool.slice(0, 3);
}

function buildLocalGroundedAskAnswer(params: {
  topicLabel: string;
  question: string;
  fiveDim?: FiveDimAskProfile;
  rankedCitations: CitationItem[];
}): { answer: string; citedIds: string[] } {
  const { topicLabel, question, fiveDim, rankedCitations } = params;
  const profileLine = formatFiveDimSummary(fiveDim);

  if (rankedCitations.length === 0) {
    return {
      answer:
        `当前专刊暂未收录「${topicLabel}」的真实知乎样本，按防幻觉原则我们不凭空编造结论。` +
        `${profileLine ? `结合你的条件（${profileLine}），` : ""}建议先在知乎站内搜索「${topicLabel} ${question.slice(0, 20)}」对照 3–5 篇实名答主经历再做决定。`,
      citedIds: []
    };
  }

  const picked = rankedCitations.slice(0, 4);
  const citedIds = picked.map((c) => c.id);
  const lines: string[] = [];

  if (profileLine) {
    lines.push(`结合你的五维条件（${profileLine}），针对“${question}”，我们直接对照本专刊里最相关的 ${picked.length} 篇知乎过来人真帖整理出以下大白话参考：`);
  } else {
    lines.push(`针对你问的“${question}”，直接对照本专刊里最相关的 ${picked.length} 篇知乎真帖，过来人的核心实话如下：`);
  }

  picked.forEach((cite, idx) => {
    const cleanExcerpt = cleanZhihuContentText(cite.excerpt);
    const shortSnippet =
      cleanExcerpt.length > 96
        ? `${cleanExcerpt.slice(0, 94).replace(/[，、；：:\s]+$/, "")}…`
        : cleanExcerpt;
    const authorLabel = cleanZhihuContentText(cite.authorName) || "知乎答主";
    const voteHint = cite.upvotes > 0 ? `（${cite.upvotes} 赞）` : "";
    lines.push(`${idx + 1}. @${authorLabel}${voteHint}提到：${shortSnippet} [${cite.id}]`);
  });

  const budgetHint =
    fiveDim?.budget && /0|零|免费|zero/i.test(fiveDim.budget)
      ? "你当前优先考虑零成本/低预算，建议先用免费工具与公开经验跑完前两周，千万别急着买高价课或顶配器材。"
      : "实操建议：先从最小成本动作动手验证两周，确认自己真能坐得住，再对照原帖逐步升级装备或进阶路径。";
  lines.push(budgetHint);

  return {
    answer: lines.join("\n"),
    citedIds
  };
}

/**
 * 基于真实专刊 citations 池 + 用户五维条件的原帖追问：
 * - 优先经统一节流与熔断保护的 zhida-fast-1p5（16s 超时）生成大白话建议并严格剥离伪造 [C?]；
 * - 熔断 / 无密钥 / 限流 / 超时时无缝降级为本地多维原帖精准对照引擎。
 */
export async function askGroundedWorkspaceQuestion(params: {
  topicLabel: string;
  question: string;
  fiveDim?: FiveDimAskProfile;
  citations: Record<string, CitationItem>;
  cfgOverride?: Partial<AppEnvConfig>;
  clientIp?: string;
  rateLimiter?: RateLimitTokenBucket;
}): Promise<GroundedAskResult> {
  const startedAt = Date.now();
  const cfg: AppEnvConfig = {
    ...loadEnvConfig(),
    ...params.cfgOverride
  };

  const cleanTopic = cleanZhihuContentText(params.topicLabel) || "当前课题";
  const cleanQuestion = cleanZhihuContentText(params.question);
  const allCitations = Object.values(params.citations || {});
  const validCitationIds = new Set(allCitations.map((c) => c.id));

  const focusTerms = [
    ...extractQuestionKeywords(cleanQuestion),
    ...extractQuestionKeywords(formatFiveDimSummary(params.fiveDim))
  ];
  const topCitations = selectHighDensityCitationsForLlm(
    allCitations,
    TOP_CITATIONS_FOR_LLM,
    focusTerms
  );

  const toAskCitedItem = (c: CitationItem): AskCitedItem => ({
    id: c.id,
    title: cleanZhihuContentText(c.title).replace(/\s*-\s*知乎\s*$/i, ""),
    author: cleanZhihuContentText(c.authorName) || "知乎答主",
    url: c.url,
    upvotes: Number.isFinite(c.upvotes) ? c.upvotes : 0,
    excerpt: cleanZhihuContentText(c.excerpt).slice(0, 180)
  });

  const suggestedFollowUps = buildSuggestedFollowUps(cleanTopic, cleanQuestion);

  if (topCitations.length > 0 && isKanshanConfigured(cfg)) {
    const endpoint = buildChatCompletionsEndpoint(cfg.kanshanLlmBaseUrl);
    const effectiveApiKey = resolveEffectiveKanshanApiKey(cfg);
    if (endpoint && effectiveApiKey) {
      const isZhihuZhidaEndpoint = /developer\.zhihu\.com/i.test(endpoint);
      const model =
        (cfg.kanshanLlmModel || "").trim() ||
        (isZhihuZhidaEndpoint ? DEFAULT_ZHIDA_MODEL : DEFAULT_KANSHAN_MODEL);

      const digests: GroundedCitationDigest[] = topCitations.map((item) => ({
        id: item.id,
        title: cleanZhihuContentText(item.title)
          .replace(/\s*-\s*知乎\s*$/i, "")
          .slice(0, 96),
        authorName: cleanZhihuContentText(item.authorName).slice(0, 32),
        upvotes: Number.isFinite(item.upvotes) ? item.upvotes : 0,
        excerpt: cleanZhihuContentText(item.excerpt).slice(0, LLM_EXCERPT_MAX_CHARS)
      }));
      const validIdList = digests.map((d) => d.id).join(", ");
      const fiveDimText = formatFiveDimSummary(params.fiveDim);

      const systemPrompt = [
        "你是《今天学点啥》知乎原帖实证顾问。请用接地气的中文大白话直接回答用户追问。",
        "严格铁律：",
        `1. 只能依据给定的真实知乎原帖摘要池（编号范围：[${validIdList}]）作答，并在对应论据末尾用方括号标注真实来源编号，如 [C1]、[C3]。`,
        "2. 严禁编造不在摘要池中的 [C?] 编号、虚假价钱、虚假网址或脱离样本的结论；样本没提到的就直说“现有样本未提及”。",
        "3. 结合用户给出的五维条件（基础/时长/预算/目标）给出具体可执行的判断，控制在 180–360 字，严禁公文黑话与 Emoji。"
      ].join("\n");

      const userPrompt = [
        `课题：${cleanTopic}`,
        fiveDimText ? `用户五维条件：${fiveDimText}` : "用户五维条件：零基础普通人常规了解",
        `用户追问：${cleanQuestion}`,
        `知乎真实样本池：\n${JSON.stringify(digests, null, 2)}`
      ].join("\n\n");

      const llmResp = await invokeChatCompletionText({
        endpoint,
        apiKey: effectiveApiKey,
        model,
        isZhihuZhidaEndpoint,
        systemPrompt,
        userPrompt,
        timeoutMs: WORKSPACE_ASK_TIMEOUT_MS,
        clientIp: params.clientIp || "ask_guest",
        rateLimiter: params.rateLimiter
      });

      if (llmResp.ok) {
        const { cleanedAnswer, citedIds } = stripUnverifiedBracketCitations(
          llmResp.text.replace(/<think>[\s\S]*?<\/think>/gi, ""),
          validCitationIds
        );

        if (cleanedAnswer.length >= 16) {
          const finalCitedIds =
            citedIds.length > 0 ? citedIds : topCitations.slice(0, 3).map((c) => c.id);
          const citedItems = finalCitedIds
            .map((id) => params.citations[id])
            .filter((item): item is CitationItem => Boolean(item))
            .map(toAskCitedItem);

          return {
            answer: cleanedAnswer,
            citedIds: finalCitedIds,
            citedItems,
            mode: "zhida_live",
            model,
            latencyMs: Math.max(0, Date.now() - startedAt),
            disclaimer: `以上建议基于本专刊 Top ${topCitations.length} 篇真实知乎原帖经 ${model} 提炼，并已通过确定性编号白名单核验`,
            suggestedFollowUps
          };
        }
      }
    }
  }

  // 无缝回退：本地多维原帖精准对照引擎
  const local = buildLocalGroundedAskAnswer({
    topicLabel: cleanTopic,
    question: cleanQuestion,
    fiveDim: params.fiveDim,
    rankedCitations: topCitations
  });

  const citedItems = local.citedIds
    .map((id) => params.citations[id])
    .filter((item): item is CitationItem => Boolean(item))
    .map(toAskCitedItem);

  return {
    answer: local.answer,
    citedIds: local.citedIds,
    citedItems,
    mode: "local_grounded_fallback",
    model: "local-grounded-matcher",
    latencyMs: Math.max(0, Date.now() - startedAt),
    disclaimer:
      "当前由本地多维原帖精准对照引擎直接从本专刊真实知乎样本提炼生成（0 幻觉、0 外部配额消耗），点击编号可核验原文",
    suggestedFollowUps
  };
}
