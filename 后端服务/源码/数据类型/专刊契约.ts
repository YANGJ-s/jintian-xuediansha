/**
 * 《今天学点啥》前后端统一数据契约（严格对齐《网站设计方案》第 5 节与知乎开放平台真实 HTTP 协议）
 */

export type DataSourceMode = "seed" | "live" | "search_fallback";
export type TopicCategory = "monetize_industry" | "career_skill" | "personal_hobby";
export type IntentType = "industry" | "skill" | "both";
export type PerspectiveType = "industry" | "skill";
export type ChartCountingMode = "exclusive_primary_use" | "multi_mention_per_sample";
export type NodeStage = "foundation" | "core_skill" | "workflow" | "delivery";
export type NodePriority = "core_80" | "elective";
export type TargetGoalTag = "hobby" | "side_hustle" | "career";
export type BudgetTag = "zero" | "paid";
export type PricingTier = "free" | "freemium" | "paid";

export interface CitationItem {
  id: string;
  title: string;
  url: string;
  authorName: string;
  authorBadge: string;
  publishedAt?: string;
  updatedAt: string;
  upvotes: number;
  comments: number;
  authorityLabel: string;
  excerpt: string;
  contentId?: string;
  contentType?: string;
}

export interface ChartBucket {
  id: string;
  label: string;
  summary?: string;
  citationIds: string[];
}

export interface SampleCountedChart {
  sampleSize: number;
  countingMode: ChartCountingMode;
  buckets: ChartBucket[];
}

export interface ComputedChartBucket extends ChartBucket {
  hitCount: number;
  percent: number;
}

export interface ComputedSampleCountedChart {
  sampleSize: number;
  countingMode: ChartCountingMode;
  buckets: ComputedChartBucket[];
}

export interface TimelineMilestone {
  period: string;
  title: string;
  barrierShift: string;
  citationIds: string[];
}

export interface DomesticChannelItem {
  platformName: string;
  channelRole: string;
  coldStartDifficulty: string;
  monetizationModes: string[];
  rulesAndTips: string;
  citationIds: string[];
}

export interface CostAndDurationInfo {
  isAvailable: boolean;
  moneyRangeText: string;
  durationHoursMin: number | null;
  durationHoursMax: number | null;
  durationNote: string;
  citationIds: string[];
}

export interface StancePerspectiveItem {
  stanceTag: string;
  authorRole: string;
  point: string;
  citationId: string;
}

export interface EraContrastItem {
  yearLabel: string;
  point: string;
  citationId: string;
}

export interface KnowledgeNodeItem {
  id: string;
  stage: NodeStage;
  stageLabel: string;
  title: string;
  priority: NodePriority;
  targetTags: TargetGoalTag[];
  budgetTags: BudgetTag[];
  estimatedMinutes: number;
  microActionByTime: {
    "10min": string;
    "30min": string;
    "60min_plus": string;
  };
  citationIds: string[];
}

export interface DomesticToolItem {
  name: string;
  domesticAccess: string;
  pricingTier: PricingTier;
  difficulty: string;
  bestFor: string;
  recommendedForBudget: BudgetTag[];
  officialUrl: string;
  citationIds: string[];
}

export interface SlangItem {
  term: string;
  plainMeaning: string;
  contextQuote: string;
  citationIds: string[];
}

export interface BenchmarkCaseItem {
  nameOrWork: string;
  whyLearn: string;
  zhihuUrl: string;
  citationIds: string[];
}

export interface DirectExitsBlock {
  learn: {
    zhihuPriority: Array<{
      title: string;
      url: string;
      citationId: string;
    }>;
    externalToolSupplement: Array<{
      title: string;
      note: string;
      url: string;
    }>;
  };
  community: {
    zhihuCirclesAndCreators: Array<{
      type: string;
      title: string;
      url: string;
      note: string;
    }>;
  };
  applyAndEarn: Array<{
    title: string;
    purpose: string;
    entryUrl: string;
    ruleCitationId: string;
  }>;
}

export interface AiRefinementMeta {
  usedLlm: boolean;
  model: string;
  mode: "zhida_refined" | "deterministic_fallback" | "curated_seed" | "preheated_live";
  latencyMs?: number;
  fallbackReason?: string;
}

export interface TopicWorkspace {
  meta: {
    topicId: string;
    query: string;
    dataSourceMode: DataSourceMode;
    generatedAt: string;
    sampleSize: number;
    disclaimer: string;
    aiRefinement?: AiRefinementMeta;
  };
  routing: {
    topicCategory?: TopicCategory;
    intentType: IntentType;
    activePerspective: PerspectiveType;
    primaryNode: { id: string; label: string; type: PerspectiveType };
    relatedNodes: Array<{ id: string; label: string; type: PerspectiveType }>;
    ambiguityHint: string;
  };
  understand: {
    stageAssessment: {
      stageLabel: string;
      oneYearTrendSummary: string;
      citationIds: string[];
    };
    useCasesChart: SampleCountedChart;
    timeline: {
      lateOrNotSummary: string;
      milestones: TimelineMilestone[];
    };
    domesticChannels: DomesticChannelItem[];
    feedbackPanel: {
      painPointsChart: SampleCountedChart;
      costAndDuration: CostAndDurationInfo;
      perspectives: {
        dissuade: StancePerspectiveItem[];
        succeeded: StancePerspectiveItem[];
      };
      eraContrast: {
        earlyBonus: EraContrastItem[];
        recentOneYear: EraContrastItem[];
      };
    };
    entryDecision: {
      suitableFor: string[];
      unsuitableFor: string[];
      bridgePrompt: string;
    };
  };
  enter: {
    knowledgeNodes: KnowledgeNodeItem[];
    customizerRules: {
      icebreakerTemplate: string;
    };
    domesticTools: DomesticToolItem[];
    slangAndCases: {
      slang: SlangItem[];
      benchmarks: BenchmarkCaseItem[];
    };
    directExits: DirectExitsBlock;
  };
  citations: Record<string, CitationItem>;
}

/* ============================================================================
 * 知乎数据开放平台真实 HTTP 响应结构（严格对齐 references/http-api.md）
 * ============================================================================ */

export interface ZhihuApiEnvelope<T> {
  Code: number;
  Message: string;
  Data: T;
}

export interface ZhihuCommentSnippet {
  Content: string;
}

export interface ZhihuSearchItem {
  Title: string;
  ContentType: string;
  ContentID: string;
  ContentText: string;
  Url: string;
  CommentCount: number;
  VoteUpCount: number;
  AuthorName: string;
  AuthorAvatar: string;
  AuthorBadge: string;
  AuthorBadgeText: string;
  EditTime: number;
  CommentInfoList?: ZhihuCommentSnippet[];
  AuthorityLevel: string;
  RankingScore: number;
}

export interface ZhihuSearchResponseData {
  HasMore: boolean;
  SearchHashId: string;
  Items: ZhihuSearchItem[];
  EmptyReason?: string;
}

export type GlobalSearchDb = "all" | "realtime" | "static";

export interface GlobalSearchItem {
  Title: string;
  ContentType: string;
  ContentID: string;
  ContentText: string;
  Url: string;
  CommentCount: number;
  VoteUpCount: number;
  AuthorName: string;
  AuthorAvatar: string;
  AuthorBadge: string;
  AuthorBadgeText: string;
  EditTime: number;
  CommentInfoList?: ZhihuCommentSnippet[];
  AuthorityLevel: string;
}

export interface GlobalSearchResponseData {
  HasMore: boolean;
  Items: GlobalSearchItem[];
}

export interface HotListItem {
  Title: string;
  Url: string;
  ThumbnailUrl: string;
  Summary: string;
}

export interface HotListResponseData {
  Total: number;
  Items: HotListItem[];
}

export type ZhidaModel = "zhida-fast-1p5" | "zhida-thinking-1p5" | "zhida-agent";

export interface ZhidaChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ZhidaChatRequest {
  model: ZhidaModel;
  messages: ZhidaChatMessage[];
  stream?: boolean;
}

export interface ZhidaChatResponse {
  id: string;
  object: "chat.completion";
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: string;
      reasoning_content?: string;
      content: string;
    };
    finish_reason: string | null;
  }>;
}

export interface ZhidaStreamChunk {
  id: string;
  object: "chat.completion.chunk";
  created: number;
  model: string;
  choices: Array<{
    index: number;
    delta: {
      role?: string;
      reasoning_content?: string;
      content?: string;
    };
    finish_reason: string | null;
  }>;
  error?: {
    message: string;
    type: string;
    code: string;
    param?: string;
  };
}

export interface QuestionRecommendationItem {
  Title: string;
  Url: string;
}

export interface QuestionRecommendationsData {
  Items: QuestionRecommendationItem[];
}

export interface QuestionAnswerSummaryItem {
  ContentType: string;
  ContentToken: string;
  Url: string;
  Summary: string;
}

export interface QuestionAnswersPaging {
  IsEnd: boolean;
  NextOffset?: number | string;
  Totals?: number;
}

export interface QuestionAnswersData {
  Items: QuestionAnswerSummaryItem[];
  Paging: QuestionAnswersPaging;
}

export type QuotaApiId =
  | "global_search"
  | "zhihu_search"
  | "hot_list"
  | "question_discovery"
  | "zhida_openai"
  | "tools"
  | "knowledge"
  | "user_data"
  | "creator";

export interface QuotaItem {
  APIID: QuotaApiId | string;
  APIName: string;
  TotalQuota: number;
  TotalUsed: number;
  RemainingQuota: number;
}

/* ============================================================================
 * 知乎黑客松专属 OAuth 用户与会话契约（严格防 64 位 uid 精度丢失）
 * ============================================================================ */

export interface ZhihuOAuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  code?: number;
}

export interface ZhihuOAuthUser {
  /** 原始 int64 在解析阶段由正则无损提取为十进制字符串，防 JS Number 精度丢失 */
  uid: string;
  hashId: string;
  fullname: string;
  gender: string;
  headline: string;
  description: string;
  avatarPath: string;
  url: string;
  email: string;
  phoneNo: string;
}

export type SessionAuthProvider = "zhihu_oauth" | "demo_judge";

export interface AppUserSession {
  sessionId: string;
  provider: SessionAuthProvider;
  createdAt: number;
  expiresAt: number;
  /** 真实 OAuth 访问令牌仅存于后端内存，绝不下发至浏览器 */
  oauthAccessToken?: string;
  user: {
    uid: string;
    displayName: string;
    headline: string;
    avatarUrl: string;
    isDemoJudge: boolean;
  };
}
