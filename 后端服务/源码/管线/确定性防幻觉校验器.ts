import type {
  CitationItem,
  ComputedSampleCountedChart,
  SampleCountedChart,
  TopicWorkspace
} from "../数据类型/专刊契约.js";

export interface PromotionalDetectionResult {
  isPromotional: boolean;
  score: number;
  matchedSignals: string[];
}

const STRONG_PROMO_TEXT_RULES: Array<{ label: string; pattern: RegExp }> = [
  { label: "毕业率宣传", pattern: /毕业率/i },
  { label: "就业率宣传", pattern: /就业率\s*\d{1,3}\s*%/i },
  { label: "线下校区引流", pattern: /线下校区|全国\d*大?校区|校区地址/i },
  { label: "培训学院软文", pattern: /培训学院|传媒学院|职业培训学校|实训基地/i },
  { label: "报班咨询引流", pattern: /报班咨询|报名咨询|预约试听|免费试听课?|招生简章/i },
  {
    label: "教育机构推广",
    pattern: /教育机构(?!(?:骗局|套路|割韭菜|千万别|不要|避坑|跑路|坑))/i
  },
  { label: "包就业派单话术", pattern: /包就业|保底派单|学完包接单|训练营招生/i },
  { label: "私域导流话术", pattern: /(?:加微|V信|威信|vx[:：]|私信领(?:课|资料|大纲)|评论区扣\d)/i }
];

const STRONG_PROMO_AUTHOR_PATTERN =
  /琴行|培训学院|传媒学院|教育机构|职业学校|招生办|课代表助理|训练营官方|机构咨询|报名老师|主理人/i;

const PIANO_SHOP_NEGATION_PATTERN =
  /(?:别去|不要去|避坑|远离|千万别去|被|坑人的|黑心|套路).{0,6}琴行/;

const SECONDARY_PROMO_RULES: Array<{ label: string; pattern: RegExp }> = [
  { label: "夸大月薪标题", pattern: /月薪\s*\d+\s*[kK]\s*[-~–—]\s*\d+\s*[kK]/ },
  { label: "机构榜单SEO", pattern: /哪家培训机构好|培训机构排名|十大品牌推荐|口碑最好的机构/i },
  { label: "速成班推广", pattern: /零基础速成班|名额有限|点击下方卡片/i }
];

/**
 * 通用培训机构 / SEO 软文特征降权识别器：
 * - 命中商业招生、线下校区、毕业率宣传、琴行导流、教育机构软文等显著特征时标记为疑似推广；
 * - 仅用于排序与前排展示位自然降权，严禁删除真实记录或篡改既有 citationId。
 */
export function detectPromotionalSoftAd(input: {
  title?: string;
  excerpt?: string;
  text?: string;
  authorName?: string;
  authorBadge?: string;
}): PromotionalDetectionResult {
  const authorText = `${input.authorName || ""} ${input.authorBadge || ""}`.trim();
  const bodyText = `${input.title || ""} ${input.excerpt || ""} ${input.text || ""}`.trim();
  const matchedSignals: string[] = [];
  let score = 0;

  if (authorText && STRONG_PROMO_AUTHOR_PATTERN.test(authorText)) {
    score += 2;
    matchedSignals.push("机构/商户类答主标识");
  }

  for (const rule of STRONG_PROMO_TEXT_RULES) {
    if (rule.pattern.test(bodyText)) {
      score += 2;
      matchedSignals.push(rule.label);
    }
  }

  // “琴行”在作者名或非避坑语境下视为商业导流特征，避免误伤“别去琴行踩坑”类真话帖
  if (
    /琴行/.test(`${authorText} ${bodyText}`) &&
    !PIANO_SHOP_NEGATION_PATTERN.test(bodyText)
  ) {
    if (!matchedSignals.includes("琴行商户特征")) {
      score += 2;
      matchedSignals.push("琴行商户特征");
    }
  }

  for (const rule of SECONDARY_PROMO_RULES) {
    if (rule.pattern.test(bodyText)) {
      score += 1;
      matchedSignals.push(rule.label);
    }
  }

  return {
    isPromotional: score >= 2,
    score,
    matchedSignals
  };
}

/**
 * 构造知乎站内安全搜索聚合直达 URL（用于现场新词无已核验圈子/外链时的安全降级出口）
 */
export function buildSafeZhihuSearchUrl(keyword: string): string {
  const clean = keyword.trim() || "行业入门经验";
  return `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(clean)}`;
}

/**
 * 提取知乎专栏文章或知乎问题主链接的规范化形式，用于白名单精准比对
 */
export function extractCanonicalZhihuEntityUrl(rawUrl: string): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    if (u.protocol !== "https:") return "";
    if (host === "zhuanlan.zhihu.com") {
      const m = u.pathname.match(/^\/p\/(\d+)/i);
      if (m) return `https://zhuanlan.zhihu.com/p/${m[1]}`;
    }
    if (host === "www.zhihu.com" || host === "zhihu.com") {
      const qm = u.pathname.match(/^\/question\/(\d+)/i);
      if (qm) return `https://www.zhihu.com/question/${qm[1]}`;
    }
  } catch {
    return "";
  }
  return "";
}

function normalizeUrlForMatch(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    u.hostname = u.hostname.toLowerCase();
    // 移除开放平台自动追加的追踪参数以方便与正文引用做等价匹配，同时保留核心路径
    u.searchParams.delete("utm_medium");
    u.searchParams.delete("utm_source");
    u.searchParams.delete("utm_campaign");
    u.searchParams.delete("utm_content");
    u.searchParams.delete("utm_id");
    u.hash = "";
    return u.toString().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

export function isWhitelistedZhihuSafeSearchUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase();
    return (
      u.protocol === "https:" &&
      (host === "www.zhihu.com" || host === "zhihu.com") &&
      u.pathname === "/search"
    );
  } catch {
    return false;
  }
}

/**
 * 现场新词跳转 URL 白名单校验器：
 * 1. 馆藏种子模式（isSeed=true）：放行已由人工核验过的 https 链接；
 * 2. 现场新词模式（isSeed=false）：严禁放行大模型自由拼接的 `zhihu.com/club/...` 或未出现在检索证据池中的第三方链接；
 *    仅放行：① 本次知乎搜索/全网搜索真实返回的原帖 URL（兼容归一化 zhuanlan.zhihu.com/p/\d+ 与 question/\d+）；② 知乎站内安全搜索聚合链接。
 */
export function verifyExitUrlOrFallback(
  candidateUrl: string,
  verifiedUrls: Set<string>,
  isSeedMode: boolean,
  fallbackSearchKeyword?: string
): string {
  const trimmed = (candidateUrl || "").trim();
  if (!trimmed) {
    return fallbackSearchKeyword ? buildSafeZhihuSearchUrl(fallbackSearchKeyword) : "";
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return fallbackSearchKeyword ? buildSafeZhihuSearchUrl(fallbackSearchKeyword) : "";
  }

  if (parsed.protocol !== "https:") {
    return fallbackSearchKeyword ? buildSafeZhihuSearchUrl(fallbackSearchKeyword) : "";
  }

  if (isSeedMode) {
    return trimmed;
  }

  // 现场新词模式：拦截任何未在真实检索结果中出现过的 club 圈子链接与外域钓鱼链接
  if (isWhitelistedZhihuSafeSearchUrl(trimmed)) {
    return trimmed;
  }

  const normalized = normalizeUrlForMatch(trimmed);
  const canonicalZhihu = extractCanonicalZhihuEntityUrl(trimmed);
  if (
    verifiedUrls.has(trimmed) ||
    (normalized && verifiedUrls.has(normalized)) ||
    (canonicalZhihu && verifiedUrls.has(canonicalZhihu))
  ) {
    return trimmed;
  }

  return fallbackSearchKeyword ? buildSafeZhihuSearchUrl(fallbackSearchKeyword) : "";
}

/**
 * Sample-Counted Chart Aggregation（按去重 Citation ID 篇数确定性算比）
 * - 严禁信任大模型写死的百分比
 * - 空 citations 池时强制 sampleSize 归零（绝不沿用伪造的 chart.sampleSize）
 * - 单选互斥模式（exclusive_primary_use）：同一篇 Citation ID 只计入首次命中的主分类，确保分子之和 <= N
 * - 多选提及模式（multi_mention_per_sample）：单桶内部去重，各痛点独立按 k / N 计算提及率，绝不强凑 100%
 * - 计数为 0 的空桶自动省略
 */
export function computeSampleCountedChart(
  chart: SampleCountedChart,
  citations: Record<string, CitationItem>
): ComputedSampleCountedChart {
  const validIds = new Set(Object.keys(citations || {}));
  const safeSampleSize =
    validIds.size === 0 ? 0 : Math.max(0, Math.min(chart.sampleSize, validIds.size));
  const claimedInExclusive = new Set<string>();

  const computedBuckets =
    safeSampleSize === 0
      ? []
      : chart.buckets
          .map((bucket) => {
            const dedupedInBucket: string[] = [];
            const seenLocal = new Set<string>();

            for (const cid of bucket.citationIds) {
              if (!validIds.has(cid) || seenLocal.has(cid)) {
                continue;
              }
              if (chart.countingMode === "exclusive_primary_use" && claimedInExclusive.has(cid)) {
                continue;
              }
              seenLocal.add(cid);
              claimedInExclusive.add(cid);
              dedupedInBucket.push(cid);
            }

            const hitCount = dedupedInBucket.length;
            const percent =
              safeSampleSize > 0 ? Math.round((hitCount / safeSampleSize) * 100) : 0;

            return {
              ...bucket,
              citationIds: dedupedInBucket,
              hitCount,
              percent
            };
          })
          .filter((b) => b.hitCount > 0);

  return {
    sampleSize: safeSampleSize,
    countingMode: chart.countingMode,
    buckets: computedBuckets
  };
}

/**
 * 对整份 TopicWorkspace 执行确定性防幻觉清洗：
 * 1. 剔除所有指向不存在 Citation ID 的孤立引用，空引用池或诚实留白态强制 sampleSize 归零；
 * 2. 若起步资金/工时底线缺乏有效 Citation ID 共识，强制置为 `isAvailable: false` 并清空数字区间，交由前端加盖「样本暂缺 · 拒绝编造」红章；
 * 3. 对现场新词的所有外链（工具官网、学习出口、知乎圈子、变现入口）执行严格白名单核验（兼容归一化 zhuanlan.zhihu.com/p/\d+）；
 * 4. 完整透传 meta.aiRefinement。
 */
export function sanitizeTopicWorkspace(
  workspace: TopicWorkspace,
  extraVerifiedUrls: string[] = []
): TopicWorkspace {
  const citationsObj = workspace.citations || {};
  const validCitationIds = new Set(Object.keys(citationsObj));
  const isSeedMode = workspace.meta.dataSourceMode === "seed";
  const isFallbackMode = workspace.meta.dataSourceMode === "search_fallback";

  const verifiedUrls = new Set<string>();
  const registerVerifiedUrl = (rawUrl: string) => {
    const cleanUrl = (rawUrl || "").trim();
    if (!cleanUrl) return;
    verifiedUrls.add(cleanUrl);
    const norm = normalizeUrlForMatch(cleanUrl);
    if (norm) verifiedUrls.add(norm);
    const canonicalZhihu = extractCanonicalZhihuEntityUrl(cleanUrl);
    if (canonicalZhihu) verifiedUrls.add(canonicalZhihu);
  };

  for (const item of Object.values(citationsObj)) {
    if (item?.url) {
      registerVerifiedUrl(item.url);
    }
  }
  for (const extUrl of extraVerifiedUrls) {
    if (extUrl) {
      registerVerifiedUrl(extUrl);
    }
  }

  const filterCids = (ids: string[]) =>
    Array.from(new Set((ids || []).filter((id) => validCitationIds.has(id))));

  const useCasesComputed = isFallbackMode
    ? {
        sampleSize: 0,
        countingMode: workspace.understand.useCasesChart.countingMode,
        buckets: []
      }
    : computeSampleCountedChart(workspace.understand.useCasesChart, citationsObj);

  const painPointsComputed = isFallbackMode
    ? {
        sampleSize: 0,
        countingMode: workspace.understand.feedbackPanel.painPointsChart.countingMode,
        buckets: []
      }
    : computeSampleCountedChart(workspace.understand.feedbackPanel.painPointsChart, citationsObj);

  const costCids = filterCids(workspace.understand.feedbackPanel.costAndDuration.citationIds);
  const rawCost = workspace.understand.feedbackPanel.costAndDuration;
  const sanitizedCost =
    !isFallbackMode && costCids.length > 0 && rawCost.isAvailable
      ? {
          ...rawCost,
          citationIds: costCids
        }
      : {
          isAvailable: false,
          moneyRangeText: "",
          durationHoursMin: null,
          durationHoursMax: null,
          durationNote: "当前检索样本未形成可靠工时与成本区间共识，拒绝编造数字",
          citationIds: []
        };

  const topicKeyword = workspace.routing.primaryNode.label || workspace.meta.query;

  return {
    ...workspace,
    meta: {
      ...workspace.meta,
      sampleSize: isFallbackMode ? 0 : validCitationIds.size,
      ...(workspace.meta.aiRefinement ? { aiRefinement: { ...workspace.meta.aiRefinement } } : {})
    },
    understand: {
      ...workspace.understand,
      stageAssessment: {
        ...workspace.understand.stageAssessment,
        citationIds: filterCids(workspace.understand.stageAssessment.citationIds)
      },
      useCasesChart: {
        sampleSize: useCasesComputed.sampleSize,
        countingMode: useCasesComputed.countingMode,
        buckets: useCasesComputed.buckets.map(({ id, label, summary, citationIds }) => ({
          id,
          label,
          summary,
          citationIds
        }))
      },
      timeline: {
        ...workspace.understand.timeline,
        milestones: workspace.understand.timeline.milestones
          .map((m) => ({ ...m, citationIds: filterCids(m.citationIds) }))
          .filter((m) => m.citationIds.length > 0 || isSeedMode || isFallbackMode)
      },
      domesticChannels: workspace.understand.domesticChannels.map((ch) => ({
        ...ch,
        citationIds: filterCids(ch.citationIds)
      })),
      feedbackPanel: {
        ...workspace.understand.feedbackPanel,
        painPointsChart: {
          sampleSize: painPointsComputed.sampleSize,
          countingMode: painPointsComputed.countingMode,
          buckets: painPointsComputed.buckets.map(({ id, label, summary, citationIds }) => ({
            id,
            label,
            summary,
            citationIds
          }))
        },
        costAndDuration: sanitizedCost,
        perspectives: {
          dissuade: workspace.understand.feedbackPanel.perspectives.dissuade.filter((p) =>
            validCitationIds.has(p.citationId)
          ),
          succeeded: workspace.understand.feedbackPanel.perspectives.succeeded.filter((p) =>
            validCitationIds.has(p.citationId)
          )
        },
        eraContrast: {
          earlyBonus: workspace.understand.feedbackPanel.eraContrast.earlyBonus.filter((e) =>
            validCitationIds.has(e.citationId)
          ),
          recentOneYear: workspace.understand.feedbackPanel.eraContrast.recentOneYear.filter((e) =>
            validCitationIds.has(e.citationId)
          )
        }
      }
    },
    enter: {
      ...workspace.enter,
      knowledgeNodes: workspace.enter.knowledgeNodes.map((node) => ({
        ...node,
        citationIds: filterCids(node.citationIds)
      })),
      domesticTools: workspace.enter.domesticTools.map((tool) => ({
        ...tool,
        citationIds: filterCids(tool.citationIds),
        officialUrl: verifyExitUrlOrFallback(
          tool.officialUrl,
          verifiedUrls,
          isSeedMode,
          `${topicKeyword} ${tool.name}`
        )
      })),
      slangAndCases: {
        slang: workspace.enter.slangAndCases.slang.map((s) => ({
          ...s,
          citationIds: filterCids(s.citationIds)
        })),
        benchmarks: workspace.enter.slangAndCases.benchmarks.map((b) => ({
          ...b,
          citationIds: filterCids(b.citationIds),
          zhihuUrl: verifyExitUrlOrFallback(
            b.zhihuUrl,
            verifiedUrls,
            isSeedMode,
            `${topicKeyword} ${b.nameOrWork}`
          )
        }))
      },
      directExits: {
        learn: {
          zhihuPriority: workspace.enter.directExits.learn.zhihuPriority
            .filter((item) => validCitationIds.has(item.citationId) || isSeedMode)
            .map((item) => ({
              ...item,
              url: verifyExitUrlOrFallback(
                item.url,
                verifiedUrls,
                isSeedMode,
                `${topicKeyword} 入门实操`
              )
            })),
          externalToolSupplement: workspace.enter.directExits.learn.externalToolSupplement
            .map((item) => ({
              ...item,
              url: verifyExitUrlOrFallback(
                item.url,
                verifiedUrls,
                isSeedMode,
                `${topicKeyword} ${item.title}`
              )
            }))
            .filter((item) => Boolean(item.url))
        },
        community: {
          zhihuCirclesAndCreators: workspace.enter.directExits.community.zhihuCirclesAndCreators.map(
            (item) => ({
              ...item,
              url: verifyExitUrlOrFallback(
                item.url,
                verifiedUrls,
                isSeedMode,
                `${topicKeyword} 经验交流`
              )
            })
          )
        },
        applyAndEarn: workspace.enter.directExits.applyAndEarn
          .map((item) => ({
            ...item,
            entryUrl: verifyExitUrlOrFallback(
              item.entryUrl,
              verifiedUrls,
              isSeedMode,
              `${topicKeyword} 接单变现规则`
            )
          }))
          .filter((item) => Boolean(item.entryUrl))
      }
    }
  };
}
