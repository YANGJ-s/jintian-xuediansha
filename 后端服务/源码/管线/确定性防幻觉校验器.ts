import type {
  CitationItem,
  ComputedSampleCountedChart,
  SampleCountedChart,
  TopicWorkspace
} from "../数据类型/专刊契约.js";

/**
 * 构造知乎站内安全搜索聚合直达 URL（用于现场新词无已核验圈子/外链时的安全降级出口）
 */
export function buildSafeZhihuSearchUrl(keyword: string): string {
  const clean = keyword.trim() || "行业入门经验";
  return `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(clean)}`;
}

function normalizeUrlForMatch(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    // 移除开放平台自动追加的 utm_medium / utm_source 以方便与正文引用做等价匹配，同时保留核心路径
    u.searchParams.delete("utm_medium");
    u.searchParams.delete("utm_source");
    return u.toString().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

export function isWhitelistedZhihuSafeSearchUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    return (
      u.protocol === "https:" &&
      (u.hostname === "www.zhihu.com" || u.hostname === "zhihu.com") &&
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
 *    仅放行：① 本次知乎搜索/全网搜索真实返回的原帖 URL；② 知乎站内安全搜索聚合链接。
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

  // 现场新词模式：拦截任何未在真实检索结果中出现过的 club 圈子链接，防 404
  if (isWhitelistedZhihuSafeSearchUrl(trimmed)) {
    return trimmed;
  }

  const normalized = normalizeUrlForMatch(trimmed);
  if (normalized && (verifiedUrls.has(trimmed) || verifiedUrls.has(normalized))) {
    return trimmed;
  }

  return fallbackSearchKeyword ? buildSafeZhihuSearchUrl(fallbackSearchKeyword) : "";
}

/**
 * Sample-Counted Chart Aggregation（按去重 Citation ID 篇数确定性算比）
 * - 严禁信任大模型写死的百分比
 * - 单选互斥模式（exclusive_primary_use）：同一篇 Citation ID 只计入首次命中的主分类，确保分子之和 <= N
 * - 多选提及模式（multi_mention_per_sample）：单桶内部去重，各痛点独立按 k / N 计算提及率，绝不强凑 100%
 * - 计数为 0 的空桶自动省略
 */
export function computeSampleCountedChart(
  chart: SampleCountedChart,
  citations: Record<string, CitationItem>
): ComputedSampleCountedChart {
  const validIds = new Set(Object.keys(citations));
  const safeSampleSize = Math.max(0, Math.min(chart.sampleSize, validIds.size || chart.sampleSize));
  const claimedInExclusive = new Set<string>();

  const computedBuckets = chart.buckets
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
 * 1. 剔除所有指向不存在 Citation ID 的孤立引用；
 * 2. 若起步资金/工时底线缺乏有效 Citation ID 共识，强制置为 `isAvailable: false` 并清空数字区间，交由前端加盖「样本暂缺 · 拒绝编造」红章；
 * 3. 对现场新词的所有外链（工具官网、学习出口、知乎圈子、变现入口）执行严格白名单核验。
 */
export function sanitizeTopicWorkspace(
  workspace: TopicWorkspace,
  extraVerifiedUrls: string[] = []
): TopicWorkspace {
  const validCitationIds = new Set(Object.keys(workspace.citations));
  const isSeedMode = workspace.meta.dataSourceMode === "seed";

  const verifiedUrls = new Set<string>();
  for (const item of Object.values(workspace.citations)) {
    if (item.url) {
      const cleanUrl = item.url.trim();
      verifiedUrls.add(cleanUrl);
      const norm = normalizeUrlForMatch(cleanUrl);
      if (norm) verifiedUrls.add(norm);
      const qMatch = cleanUrl.match(/^https:\/\/www\.zhihu\.com\/question\/\d+/i);
      if (qMatch) {
        verifiedUrls.add(qMatch[0]);
      }
    }
  }
  for (const extUrl of extraVerifiedUrls) {
    if (extUrl) {
      verifiedUrls.add(extUrl.trim());
      const norm = normalizeUrlForMatch(extUrl);
      if (norm) verifiedUrls.add(norm);
    }
  }

  const filterCids = (ids: string[]) =>
    Array.from(new Set((ids || []).filter((id) => validCitationIds.has(id))));

  const useCasesComputed = computeSampleCountedChart(
    workspace.understand.useCasesChart,
    workspace.citations
  );
  const painPointsComputed = computeSampleCountedChart(
    workspace.understand.feedbackPanel.painPointsChart,
    workspace.citations
  );

  const costCids = filterCids(workspace.understand.feedbackPanel.costAndDuration.citationIds);
  const rawCost = workspace.understand.feedbackPanel.costAndDuration;
  const sanitizedCost =
    costCids.length > 0 && rawCost.isAvailable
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
      sampleSize: validCitationIds.size || workspace.meta.sampleSize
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
          .filter((m) => m.citationIds.length > 0 || isSeedMode)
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
        officialUrl: verifyExitUrlOrFallback(tool.officialUrl, verifiedUrls, isSeedMode)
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
              url: verifyExitUrlOrFallback(item.url, verifiedUrls, isSeedMode)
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
