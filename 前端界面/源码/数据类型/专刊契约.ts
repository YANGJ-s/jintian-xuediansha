/**
 * 前端专刊数据契约与大报状态机类型（与后端 `源码/数据类型/专刊契约.ts` 及《网站设计方案》第 5 节严格对齐）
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
export type SessionDurationKey = "10min" | "30min" | "60min_plus";
export type LearnerLevelKey = "beginner" | "some_base" | "advanced";

export type EditionCode = "00" | "01" | "02" | "03" | "04" | "05";
export type SubSpreadType =
  | "newsstand"
  | "stage-proof"
  | "chart-bucket"
  | "channel-detail"
  | "perspective-detail"
  | "course-node"
  | "tool-proof"
  | "dossier-room"
  | null;

export type OrientMode = "landscape" | "portrait";
export type AnimDirection = "forward" | "back" | "drill-in" | "drill-out" | null;
export type CursorCompanionMode = "nib" | "seal" | "loupe" | "typeset" | "off";
export type BrandLogoKey = "L1" | "L2" | "L3" | "L4" | "L5";
export type PresetTopicKey = "self-media" | "video-editing" | "guitar" | "cold";

export interface BroadsheetSubParams {
  focusKey?: string;
  kind?: "use" | "pain" | "dissuade" | "succeeded";
  bucketId?: string;
  channelIdx?: number;
  idx?: number;
  nodeId?: string;
  toolIdx?: number;
  page?: number;
  pinnedId?: string;
}

export interface BroadsheetRouteState {
  edition: EditionCode;
  subType: SubSpreadType;
  subParams: BroadsheetSubParams;
  subTab05: "A" | "B";
  portraitHalf: "left" | "right";
}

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

export interface CostAndDurationInfo {
  isAvailable: boolean;
  moneyRangeText: string;
  durationHoursMin: number | null;
  durationHoursMax: number | null;
  durationNote: string;
  citationIds: string[];
}

export interface KnowledgeNodeItem {
  id: string;
  stage: NodeStage;
  stageLabel: string;
  title: string;
  summary?: string;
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
  pricingTier: "free" | "freemium" | "paid";
  priceNote?: string;
  difficulty: string;
  bestFor: string;
  recommendedForBudget: BudgetTag[];
  officialUrl: string;
  citationIds: string[];
}

export type AiRefinementMode =
  | "zhida_refined"
  | "deterministic_fallback"
  | "curated_seed"
  | "preheated_live";

export interface AiRefinementMeta {
  usedLlm: boolean;
  model: string;
  mode: AiRefinementMode;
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
      stageCode?: string;
      stageLabel: string;
      oneYearTrendSummary: string;
      citationIds: string[];
    };
    useCasesChart: SampleCountedChart;
    timeline: {
      lateOrNotSummary: string;
      milestones: Array<{
        period: string;
        title: string;
        barrierShift: string;
        citationIds: string[];
      }>;
    };
    domesticChannels: Array<{
      platformName: string;
      channelRole: string;
      coldStartDifficulty: string;
      monetizationModes: string[];
      rulesAndTips: string;
      citationIds: string[];
    }>;
    feedbackPanel: {
      painPointsChart: SampleCountedChart;
      costAndDuration: CostAndDurationInfo;
      perspectives: {
        dissuade: Array<{
          stanceTag: string;
          authorRole: string;
          point: string;
          citationId: string;
        }>;
        succeeded: Array<{
          stanceTag: string;
          authorRole: string;
          point: string;
          citationId: string;
        }>;
      };
      eraContrast: {
        earlyBonus: Array<{ yearLabel: string; point: string; citationId: string }>;
        recentOneYear: Array<{ yearLabel: string; point: string; citationId: string }>;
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
      slang: Array<{
        term: string;
        plainMeaning: string;
        contextQuote: string;
        citationIds: string[];
        citationId?: string;
      }>;
      benchmarks: Array<{
        nameOrWork: string;
        whyLearn: string;
        zhihuUrl: string;
        citationIds: string[];
        citationId?: string;
      }>;
    };
    directExits: {
      learn: {
        zhihuPriority: Array<{ title: string; url: string; citationId: string; tag?: string }>;
        externalToolSupplement: Array<{ title: string; note: string; url: string; tag?: string }>;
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
    };
  };
  citations: Record<string, CitationItem>;
}

export interface CuratedSeedSummary {
  editionNo: string;
  topicId: string;
  fileName: string;
  title: string;
  defaultQuery: string;
  topicCategory?: TopicCategory;
  intentType: IntentType;
  activePerspective: PerspectiveType;
  sampleSize: number;
  stageLabel: string;
  aliases: string[];
  generatedAt: string;
}

export interface SeedsListResponse {
  ok: boolean;
  totalSeeds: number;
  totalVerifiedCitations: number;
  seeds: CuratedSeedSummary[];
}

export interface ResolveWorkspaceResponse {
  ok: boolean;
  matchedBy: "curated_seed" | "live_cache" | "live_search" | "honest_cold_fallback" | string;
  seedSummary?: CuratedSeedSummary;
  workspace: TopicWorkspace;
}

export interface HealthApiResponse {
  ok: boolean;
  service: string;
  timestamp: string;
  readiness: {
    nodeVersion: string;
    nodeEnv: string;
    port: number;
    frontendOrigin: string;
    credentials: {
      zhihuAccessSecretConfigured: boolean;
      zhihuOAuthConfigured: boolean;
      zhihuOAuthAppIdConfigured: boolean;
      zhihuOAuthRedirectUri: string;
      kanshanLlmConfigured: boolean;
      customSessionSecretConfigured: boolean;
      demoJudgeAccountEnabled: boolean;
      demoJudgePasswordConfigured: boolean;
    };
    cliBridge: {
      binaryDetected: boolean;
      binaryFileName: string;
    };
  };
}

export interface AuthMeResponse {
  ok: boolean;
  authenticated: boolean;
  provider: "zhihu_oauth" | "demo_judge" | null;
  expiresAt?: string;
  user: {
    uid: string;
    displayName: string;
    headline: string;
    avatarUrl: string;
    isDemoJudge: boolean;
  } | null;
}

export interface ProgressCheckinGetResponse {
  ok: boolean;
  ownerScope: string;
  checkedNodeIdsByTopic: Record<string, string[]>;
  preferences: Record<string, unknown> | null;
  updatedAt: string | null;
}

export interface WorkspaceAskRequest {
  topicId?: string;
  topicTitle?: string;
  query?: string;
  question: string;
  fiveDim?: {
    level?: string;
    weeklyHours?: string;
    dailyMinutes?: string;
    budget?: string;
    goal?: string;
  };
}

export interface WorkspaceAskCitedItem {
  id: string;
  title: string;
  author: string;
  url: string;
  upvotes: number;
  excerpt: string;
}

export interface WorkspaceAskResponse {
  ok: true;
  answer: string;
  citedIds: string[];
  citedItems: WorkspaceAskCitedItem[];
  mode: "zhida_live" | "local_grounded_fallback";
  model: string;
  latencyMs: number;
  disclaimer: string;
  suggestedFollowUps: string[];
}

export interface HotTopicItem {
  title: string;
  summary: string;
  url: string;
  searchQuery: string;
  tag: string;
}

export interface HotTopicsResponse {
  ok: true;
  source: "zhihu_hot_list" | "curated_fallback";
  updatedAt: string;
  items: HotTopicItem[];
}

export type MetricEventName =
  | "chart_drill"
  | "source_click"
  | "batch_rotate"
  | "icebreaker_copy"
  | "checkin_stamp"
  | "ai_ask"
  | "clipping_export";

export interface RecentTopicRecord {
  topicId: string;
  topicKey: PresetTopicKey;
  query: string;
  sampleSize: number;
  visitedAt: number;
}
