import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  CitationItem,
  IntentType,
  PerspectiveType,
  TopicCategory,
  TopicWorkspace
} from "../数据类型/专刊契约.js";
import {
  detectPromotionalSoftAd,
  sanitizeTopicWorkspace
} from "./确定性防幻觉校验器.js";

export interface CuratedSeedSummary {
  editionNo: string;
  topicId: string;
  fileName: string;
  title: string;
  defaultQuery: string;
  topicCategory: TopicCategory;
  intentType: IntentType;
  activePerspective: PerspectiveType;
  sampleSize: number;
  stageLabel: string;
  aliases: string[];
  generatedAt: string;
}

interface SeedRegistryEntry {
  editionNo: string;
  topicId: string;
  fileName: string;
  idAliases: string[];
  keywordPatterns: RegExp[];
  displayAliases: string[];
}

const SEED_REGISTRY: SeedRegistryEntry[] = [
  {
    editionNo: "第 01 号正刊",
    topicId: "self-media",
    fileName: "自媒体_种子.json",
    idAliases: ["self-media", "self_media", "selfmedia", "自媒体", "做自媒体"],
    keywordPatterns: [
      /自媒体/i,
      /公众号/i,
      /流量主/i,
      /致知计划/i,
      /头条号|今日头条创作|微头条/i,
      /百家号/i,
      /新媒体运营|内容运营|个人ip起号|图文起号|写文变现/i
    ],
    displayAliases: ["我想做自媒体", "做自媒体", "公众号流量主", "新媒体运营"]
  },
  {
    editionNo: "第 02 号正刊",
    topicId: "video-editing",
    fileName: "剪辑_种子.json",
    idAliases: ["video-editing", "video_editing", "videoediting", "剪辑", "视频剪辑"],
    keywordPatterns: [
      /视频剪辑|短视频剪辑|学剪辑|剪视频|剪片子/i,
      /剪辑副业|剪辑接单|后期剪辑|影视后期/i,
      /剪映|premiere|\bpr剪辑\b|达芬奇调色/i,
      /口播剪辑|切片剪辑|ai漫剧剪辑/i
    ],
    displayAliases: ["学视频剪辑", "短视频剪辑", "剪辑接单副业", "剪映与PR入门"]
  },
  {
    editionNo: "第 03 号正刊",
    topicId: "guitar",
    fileName: "吉他_种子.json",
    idAliases: ["guitar", "吉他", "学吉他", "民谣吉他"],
    keywordPatterns: [
      /吉他|木吉他|民谣琴|电吉他|古典吉他/i,
      /六线谱|开放和弦|大横按|吉他弹唱/i
    ],
    displayAliases: ["零基础学吉他", "学吉他", "民谣吉他弹唱", "新手选吉他"]
  }
];

interface LoadedSeedRecord {
  entry: SeedRegistryEntry;
  summary: CuratedSeedSummary;
  workspace: TopicWorkspace;
}

function resolveSeedDirectory(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, "../种子数据"),
    path.resolve(currentDir, "../../源码/种子数据")
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      return dir;
    }
  }
  throw new Error(`未找到馆藏种子数据目录，已检查路径: ${candidates.join(" | ")}`);
}

/**
 * 在不删除任何真实记录、不破坏既有 citationId 的前提下，
 * 将命中培训机构/SEO 软文特征的原帖在前排展示位与引用队列中自然降权至后排。
 */
export function demotePromotionalCitationsInWorkspace(workspace: TopicWorkspace): TopicWorkspace {
  const promoIds = new Set<string>();
  const normalEntries: Array<[string, CitationItem]> = [];
  const promoEntries: Array<[string, CitationItem]> = [];

  for (const [cid, item] of Object.entries(workspace.citations || {})) {
    const verdict = detectPromotionalSoftAd({
      title: item.title,
      excerpt: item.excerpt,
      authorName: item.authorName,
      authorBadge: item.authorBadge
    });
    if (verdict.isPromotional) {
      promoIds.add(cid);
      promoEntries.push([cid, item]);
    } else {
      normalEntries.push([cid, item]);
    }
  }

  if (promoIds.size === 0) {
    return workspace;
  }

  const stableDemoteIds = (ids: string[]): string[] => {
    const nonPromo: string[] = [];
    const promo: string[] = [];
    for (const id of ids) {
      if (promoIds.has(id)) promo.push(id);
      else nonPromo.push(id);
    }
    return [...nonPromo, ...promo];
  };

  const stableDemoteByCid = <T extends { citationId: string }>(items: T[]): T[] => {
    const nonPromo: T[] = [];
    const promo: T[] = [];
    for (const item of items) {
      if (promoIds.has(item.citationId)) promo.push(item);
      else nonPromo.push(item);
    }
    return [...nonPromo, ...promo];
  };

  const stableDemoteByCids = <T extends { citationIds: string[] }>(items: T[]): T[] => {
    const nonPromo: T[] = [];
    const promo: T[] = [];
    for (const item of items) {
      const reordered = { ...item, citationIds: stableDemoteIds(item.citationIds || []) };
      const allPromo =
        reordered.citationIds.length > 0 && reordered.citationIds.every((id) => promoIds.has(id));
      if (allPromo) promo.push(reordered);
      else nonPromo.push(reordered);
    }
    return [...nonPromo, ...promo];
  };

  // 重排 citations 对象插入顺序（保留全部原始 key 与 id 数值，仅令软文排在队列末尾）
  const reorderedCitations: Record<string, CitationItem> = {};
  for (const [cid, item] of normalEntries) {
    reorderedCitations[cid] = item;
  }
  for (const [cid, item] of promoEntries) {
    reorderedCitations[cid] = item;
  }

  return {
    ...workspace,
    understand: {
      ...workspace.understand,
      stageAssessment: {
        ...workspace.understand.stageAssessment,
        citationIds: stableDemoteIds(workspace.understand.stageAssessment.citationIds || [])
      },
      useCasesChart: {
        ...workspace.understand.useCasesChart,
        buckets: workspace.understand.useCasesChart.buckets.map((b) => ({
          ...b,
          citationIds: stableDemoteIds(b.citationIds || [])
        }))
      },
      feedbackPanel: {
        ...workspace.understand.feedbackPanel,
        painPointsChart: {
          ...workspace.understand.feedbackPanel.painPointsChart,
          buckets: workspace.understand.feedbackPanel.painPointsChart.buckets.map((b) => ({
            ...b,
            citationIds: stableDemoteIds(b.citationIds || [])
          }))
        },
        costAndDuration: {
          ...workspace.understand.feedbackPanel.costAndDuration,
          citationIds: stableDemoteIds(
            workspace.understand.feedbackPanel.costAndDuration.citationIds || []
          )
        },
        perspectives: {
          dissuade: stableDemoteByCid(workspace.understand.feedbackPanel.perspectives.dissuade || []),
          succeeded: stableDemoteByCid(
            workspace.understand.feedbackPanel.perspectives.succeeded || []
          )
        }
      }
    },
    enter: {
      ...workspace.enter,
      slangAndCases: {
        ...workspace.enter.slangAndCases,
        benchmarks: stableDemoteByCids(workspace.enter.slangAndCases.benchmarks || [])
      },
      directExits: {
        ...workspace.enter.directExits,
        learn: {
          ...workspace.enter.directExits.learn,
          zhihuPriority: stableDemoteByCid(workspace.enter.directExits.learn.zhihuPriority || [])
        }
      }
    },
    citations: reorderedCitations
  };
}

let cachedSeeds: LoadedSeedRecord[] | null = null;
let cachedMtimeSignature = "";

function ensureSeedsLoaded(): LoadedSeedRecord[] {
  const seedDir = resolveSeedDirectory();
  const sigParts: string[] = [];
  for (const entry of SEED_REGISTRY) {
    const fp = path.join(seedDir, entry.fileName);
    const stat = fs.existsSync(fp) ? fs.statSync(fp) : null;
    sigParts.push(`${entry.fileName}:${stat ? stat.mtimeMs : 0}:${stat ? stat.size : 0}`);
  }
  const currentSig = sigParts.join("|");

  if (cachedSeeds && cachedMtimeSignature === currentSig) {
    return cachedSeeds;
  }

  const records: LoadedSeedRecord[] = [];

  for (const entry of SEED_REGISTRY) {
    const fullPath = path.join(seedDir, entry.fileName);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`缺失馆藏种子文件: ${fullPath}`);
    }
    const rawText = fs.readFileSync(fullPath, "utf8");
    const parsed = JSON.parse(rawText) as TopicWorkspace;
    const withAiMeta: TopicWorkspace = {
      ...parsed,
      meta: {
        ...parsed.meta,
        aiRefinement: parsed.meta.aiRefinement ?? {
          usedLlm: false,
          model: "curated-verified-seed",
          mode: "curated_seed"
        }
      }
    };
    const sanitized = demotePromotionalCitationsInWorkspace(sanitizeTopicWorkspace(withAiMeta));
    const citationCount = Object.keys(sanitized.citations).length;

    records.push({
      entry,
      workspace: sanitized,
      summary: {
        editionNo: entry.editionNo,
        topicId: sanitized.meta.topicId,
        fileName: entry.fileName,
        title: sanitized.routing.primaryNode.label,
        defaultQuery: sanitized.meta.query,
        topicCategory:
          sanitized.routing.topicCategory ||
          (entry.topicId === "self-media"
            ? "monetize_industry"
            : entry.topicId === "video-editing"
              ? "career_skill"
              : "personal_hobby"),
        intentType: sanitized.routing.intentType,
        activePerspective: sanitized.routing.activePerspective,
        sampleSize: citationCount,
        stageLabel: sanitized.understand.stageAssessment.stageLabel,
        aliases: entry.displayAliases,
        generatedAt: sanitized.meta.generatedAt
      }
    });
  }

  cachedSeeds = records;
  cachedMtimeSignature = currentSig;
  return records;
}

/**
 * 返回全部 3 份馆藏正刊摘要与真实样本篇数（供 GET /api/workspace/seeds 使用）
 */
export function listCuratedSeeds(): CuratedSeedSummary[] {
  return ensureSeedsLoaded().map((r) => ({
    ...r.summary,
    aliases: [...r.summary.aliases]
  }));
}

/**
 * 按 topicId 或用户输入同义词匹配馆藏正刊种子：
 * 命中后返回深拷贝且通过 sanitizeTopicWorkspace 核验的 TopicWorkspace
 */
export function resolveCuratedSeed(input: {
  topicId?: string;
  query?: string;
}): { summary: CuratedSeedSummary; workspace: TopicWorkspace } | null {
  const records = ensureSeedsLoaded();

  const rawTopicId = (input.topicId || "").trim().toLowerCase();
  if (rawTopicId) {
    const byId = records.find((r) =>
      r.entry.idAliases.some((alias) => alias.toLowerCase() === rawTopicId)
    );
    if (byId) {
      return {
        summary: { ...byId.summary, aliases: [...byId.summary.aliases] },
        workspace: sanitizeTopicWorkspace(structuredClone(byId.workspace))
      };
    }
  }

  const rawQuery = (input.query || "").trim();
  if (!rawQuery) {
    return null;
  }

  // 先检查是否精确等于某个展示别名或默认 query
  const normalizedQuery = rawQuery.toLowerCase().replace(/\s+/g, "");
  for (const r of records) {
    if (
      r.summary.defaultQuery.toLowerCase().replace(/\s+/g, "") === normalizedQuery ||
      r.entry.idAliases.some((a) => a.toLowerCase().replace(/\s+/g, "") === normalizedQuery) ||
      r.entry.displayAliases.some((a) => a.toLowerCase().replace(/\s+/g, "") === normalizedQuery)
    ) {
      return {
        summary: { ...r.summary, aliases: [...r.summary.aliases] },
        workspace: sanitizeTopicWorkspace(structuredClone(r.workspace))
      };
    }
  }

  // 当句子同时提及“剪辑”与“吉他”之外的组合（例如“自媒体短视频剪辑”），优先匹配更具体的技能“剪辑”与“吉他”，再匹配“自媒体”
  const priorityOrder = ["video-editing", "guitar", "self-media"];
  for (const targetId of priorityOrder) {
    const record = records.find((r) => r.entry.topicId === targetId);
    if (!record) continue;
    if (record.entry.keywordPatterns.some((re) => re.test(rawQuery))) {
      return {
        summary: { ...record.summary, aliases: [...record.summary.aliases] },
        workspace: sanitizeTopicWorkspace(structuredClone(record.workspace))
      };
    }
  }

  return null;
}
