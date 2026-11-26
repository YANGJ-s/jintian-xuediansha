import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  mergeGroundedRefinement,
  parseLlmJsonPayload,
  stripUnverifiedBracketCitations
} from "../源码/接口接入/看山大模型客户端.js";
import { parseZhihuOAuthUserLossless } from "../源码/接口接入/知乎OAuth认证.js";
import { RateLimitTokenBucket } from "../源码/接口接入/限流令牌桶.js";
import {
  buildHonestFallbackWorkspace,
  buildLiveWorkspaceFromSearchItems,
  extractCostAndDurationFromCorpus,
  getShanghaiTodayDate,
  pickBestQuestionItem
} from "../源码/管线/实时检索编排器.js";
import {
  computeSampleCountedChart,
  detectPromotionalSoftAd,
  sanitizeTopicWorkspace
} from "../源码/管线/确定性防幻觉校验器.js";
import { listCuratedSeeds, resolveCuratedSeed } from "../源码/管线/馆藏种子加载器.js";
import type { TopicWorkspace, ZhihuSearchItem } from "../源码/数据类型/专刊契约.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const seedDir = path.resolve(__dirname, "../源码/种子数据");

describe("1. 知乎 OAuth 64 位 uid 无损解析防精度丢失", () => {
  it("应完整保留超过 Number.MAX_SAFE_INTEGER 的 int64 uid 十进制字符串", () => {
    // 969570047710216299 若经 JS Number 解析会被截断舍入为 969570047710216300
    const rawJson =
      '{"code":20000,"data":{"uid":969570047710216299,"hash_id":"abc123","fullname":"测试答主","headline":"实证派"}}';
    const user = parseZhihuOAuthUserLossless(rawJson);
    assert.equal(user.uid, "969570047710216299");
    assert.equal(user.fullname, "测试答主");
    assert.equal(user.hashId, "abc123");
  });

  it("应对明确业务报错（code=404 且无用户标识）拒绝建会话", () => {
    assert.throws(
      () => parseZhihuOAuthUserLossless('{"code":404,"data":"User don\'t exist"}'),
      /业务错误/
    );
  });
});

describe("2. 确定性防幻觉校验器补盲核验", () => {
  const buildMinimalWorkspace = (overrides?: Partial<TopicWorkspace>): TopicWorkspace => ({
    meta: {
      topicId: "live-test",
      query: "手冲咖啡",
      dataSourceMode: "live",
      generatedAt: "2026-11-26T00:00:00.000Z",
      sampleSize: 10,
      disclaimer: "test",
      aiRefinement: {
        usedLlm: true,
        model: "zhida-fast-1p5",
        mode: "zhida_refined",
        latencyMs: 850
      }
    },
    routing: {
      topicCategory: "personal_hobby",
      intentType: "skill",
      activePerspective: "skill",
      primaryNode: { id: "live-coffee", label: "手冲咖啡", type: "skill" },
      relatedNodes: [],
      ambiguityHint: "hint"
    },
    understand: {
      stageAssessment: {
        stageLabel: "入门容易",
        oneYearTrendSummary: "summary",
        citationIds: ["C1", "C999"]
      },
      useCasesChart: {
        sampleSize: 10,
        countingMode: "exclusive_primary_use",
        buckets: [
          { id: "u1", label: "自饮", citationIds: ["C1", "C999"] }
        ]
      },
      timeline: {
        lateOrNotSummary: "不晚",
        milestones: [
          { period: "第1周", title: "入门", barrierShift: "无", citationIds: ["C1", "C888"] }
        ]
      },
      domesticChannels: [],
      feedbackPanel: {
        painPointsChart: {
          sampleSize: 10,
          countingMode: "multi_mention_per_sample",
          buckets: [{ id: "p1", label: "磨豆机踩坑", citationIds: ["C1", "C777"] }]
        },
        costAndDuration: {
          isAvailable: true,
          moneyRangeText: "200-400元",
          durationHoursMin: 10,
          durationHoursMax: 20,
          durationNote: "两周上手",
          citationIds: ["C999"]
        },
        perspectives: {
          dissuade: [
            { stanceTag: "冷水", authorRole: "答主", point: "别乱买", citationId: "C999" }
          ],
          succeeded: [
            { stanceTag: "心得", authorRole: "答主", point: "很好喝", citationId: "C1" }
          ]
        },
        eraContrast: { earlyBonus: [], recentOneYear: [] }
      },
      entryDecision: { suitableFor: [], unsuitableFor: [], bridgePrompt: "" }
    },
    enter: {
      knowledgeNodes: [],
      customizerRules: { icebreakerTemplate: "" },
      domesticTools: [
        {
          name: "手摇磨豆机",
          domesticAccess: "国内电商",
          pricingTier: "paid",
          difficulty: "低",
          bestFor: "入门手冲",
          recommendedForBudget: ["paid"],
          officialUrl: "https://evil-phishing.example/buy",
          citationIds: ["C1", "C999"]
        }
      ],
      slangAndCases: {
        slang: [],
        benchmarks: [
          {
            nameOrWork: "专栏实测",
            whyLearn: "清晰",
            zhihuUrl: "https://zhuanlan.zhihu.com/p/123456789?utm_medium=test_share",
            citationIds: ["C1"]
          }
        ]
      },
      directExits: {
        learn: {
          zhihuPriority: [
            {
              title: "原帖",
              url: "https://zhuanlan.zhihu.com/p/123456789",
              citationId: "C1"
            }
          ],
          externalToolSupplement: [
            {
              title: "第三方假链接",
              note: "测试",
              url: "https://evil-phishing.example/tool"
            }
          ]
        },
        community: {
          zhihuCirclesAndCreators: [
            {
              type: "圈子",
              title: "伪造圈子",
              url: "https://www.zhihu.com/club/999999999",
              note: "测试"
            }
          ]
        },
        applyAndEarn: []
      }
    },
    citations: {
      C1: {
        id: "C1",
        title: "手冲咖啡入门 - 知乎",
        url: "https://zhuanlan.zhihu.com/p/123456789?utm_source=openapi",
        authorName: "咖啡老手",
        authorBadge: "",
        updatedAt: "2026-08-01",
        upvotes: 120,
        comments: 20,
        authorityLabel: "知乎专栏",
        excerpt: "先买个入门手摇磨豆机和滤杯就行"
      }
    },
    ...overrides
  });

  it("空 citations 池时 meta.sampleSize 与图表 sampleSize 必须强制归零", () => {
    const emptyWs = buildMinimalWorkspace({ citations: {} });
    const sanitized = sanitizeTopicWorkspace(emptyWs);
    assert.equal(sanitized.meta.sampleSize, 0);
    assert.equal(sanitized.understand.useCasesChart.sampleSize, 0);
    assert.equal(sanitized.understand.useCasesChart.buckets.length, 0);
    assert.equal(sanitized.understand.feedbackPanel.painPointsChart.sampleSize, 0);

    const directChart = computeSampleCountedChart(
      {
        sampleSize: 15,
        countingMode: "exclusive_primary_use",
        buckets: [{ id: "b1", label: "x", citationIds: ["C1"] }]
      },
      {}
    );
    assert.equal(directChart.sampleSize, 0);
    assert.equal(directChart.buckets.length, 0);
  });

  it("应归一化放行 zhuanlan.zhihu.com/p/\\d+，拦截伪造 citationId 与外域钓鱼链接并兜底为站内安全搜索", () => {
    const sanitized = sanitizeTopicWorkspace(buildMinimalWorkspace());

    // 放行归一化后的专栏链接
    assert.equal(
      sanitized.enter.slangAndCases.benchmarks[0].zhihuUrl,
      "https://zhuanlan.zhihu.com/p/123456789?utm_medium=test_share"
    );
    assert.equal(
      sanitized.enter.directExits.learn.zhihuPriority[0].url,
      "https://zhuanlan.zhihu.com/p/123456789"
    );

    // 剔除伪造 C999 并因成本无有效引用强制留白
    assert.deepEqual(sanitized.understand.stageAssessment.citationIds, ["C1"]);
    assert.equal(sanitized.understand.feedbackPanel.costAndDuration.isAvailable, false);
    assert.equal(sanitized.understand.feedbackPanel.perspectives.dissuade.length, 0);

    // 外域钓鱼链接与伪造 club 链接全部降级为知乎站内安全搜索 URL（不再被误置空）
    assert.match(
      sanitized.enter.domesticTools[0].officialUrl,
      /^https:\/\/www\.zhihu\.com\/search\?type=content&q=/
    );
    assert.match(
      sanitized.enter.directExits.learn.externalToolSupplement[0].url,
      /^https:\/\/www\.zhihu\.com\/search\?type=content&q=/
    );
    assert.match(
      sanitized.enter.directExits.community.zhihuCirclesAndCreators[0].url,
      /^https:\/\/www\.zhihu\.com\/search\?type=content&q=/
    );

    // 透传 meta.aiRefinement
    assert.equal(sanitized.meta.aiRefinement?.mode, "zhida_refined");
    assert.equal(sanitized.meta.aiRefinement?.model, "zhida-fast-1p5");
  });
});

describe("3. 价格与周期提取正则严格防幻觉", () => {
  it("绝不把年份区间 2020-2025 或时长区间 30-60 分钟误抓成价格，无金额提及时严禁编造 100-300 元", () => {
    const res = extractCostAndDurationFromCorpus("水彩画", "personal_hobby", false, [
      {
        cid: "C1",
        title: "2020-2025年新手学水彩趋势复盘",
        text: "从2020-2025年来看，普通人只要每天练30-60分钟，坚持2个月基本都能画出好看的小景。"
      }
    ]);
    assert.equal(res.isAvailable, true);
    assert.match(res.moneyRangeText, /未见明确费用数字|拒绝编造/);
    assert.doesNotMatch(res.moneyRangeText, /100[–-]300|150[–-]350|2020|2025|30[–-]60/);
    assert.ok(res.durationHoursMin !== null && res.durationHoursMax !== null);
  });

  it("语料既无金额又无周期时必须返回 isAvailable: false", () => {
    const res = extractCostAndDurationFromCorpus("水下考古摄影", "personal_hobby", false, [
      {
        cid: "C1",
        title: "关于水下考古摄影的科普",
        text: "2020-2025年间全球水下遗址调查案例增多，这门方向非常考验专业潜水与文物保护知识。"
      }
    ]);
    assert.equal(res.isAvailable, false);
    assert.equal(res.moneyRangeText, "");
    assert.equal(res.durationHoursMin, null);
  });

  it("显式货币单位与价格语境应准确提取真实预算区间", () => {
    const res = extractCostAndDurationFromCorpus("竹笛", "personal_hobby", true, [
      {
        cid: "C1",
        title: "零基础买竹笛避坑",
        text: "新手第一支入门笛预算200-350元就足够，每天练25分钟，2个月能吹完整小曲。"
      }
    ]);
    assert.equal(res.isAvailable, true);
    assert.match(res.moneyRangeText, /200–350 元/);
  });
});

describe("4. 培训机构/SEO 软文特征降权识别器 + 诚实留白态核验", () => {
  it("应精准识别毕业率、线下校区、培训学院、琴行、报班咨询、教育机构等推广特征且不误伤真话帖", () => {
    const promoCases = [
      { title: "深圳这所传媒学院毕业率 95% 靠谱吗？", text: "欢迎预约线下校区参观试听" },
      { title: "新手挑琴避坑", authorName: "12年琴行主理人", text: "本店专业调音" },
      { title: "学剪辑哪家强", text: "我们培训学院提供报班咨询，正规教育机构包就业" }
    ];
    for (const c of promoCases) {
      const verdict = detectPromotionalSoftAd(c);
      assert.equal(verdict.isPromotional, true, `期望命中推广特征: ${c.title}`);
    }

    const authenticCase = detectPromotionalSoftAd({
      title: "普通上班族零基础自学吉他三个月真实复盘",
      authorName: "下班练琴的阿明",
      text: "千万别花上万去报班，每天照着节拍器练 20 分钟爬格子和开放和弦就足够弹唱。"
    });
    assert.equal(authenticCase.isPromotional, false);
  });

  it("诚实留白示例应使用东八区当天日期且 sampleSize=0、图表分桶置空", () => {
    const cold = buildHonestFallbackWorkspace("水下考古摄影", "cold_demo");
    assert.equal(cold.meta.sampleSize, 0);
    assert.equal(cold.understand.useCasesChart.sampleSize, 0);
    assert.equal(cold.understand.useCasesChart.buckets.length, 0);
    assert.equal(cold.understand.feedbackPanel.painPointsChart.buckets.length, 0);
    assert.equal(cold.citations.C1.updatedAt, getShanghaiTodayDate());
  });

  it("问题链接挑选应优先高赞相关非软文项，且回答摘要不伪造当天 updatedAt", () => {
    const mockItems: ZhihuSearchItem[] = [
      {
        Title: "深圳传媒学院毕业率95%推荐",
        ContentType: "Answer",
        ContentID: "1",
        ContentText: "线下校区报班咨询",
        Url: "https://www.zhihu.com/question/111111/answer/1",
        CommentCount: 1,
        VoteUpCount: 5,
        AuthorName: "某培训学院",
        AuthorAvatar: "",
        AuthorBadge: "",
        AuthorBadgeText: "",
        EditTime: 0,
        AuthorityLevel: "",
        RankingScore: 1
      },
      {
        Title: "零基础学手冲咖啡需要准备什么装备？",
        ContentType: "Answer",
        ContentID: "2",
        ContentText: "先买百元手摇磨豆机和V60滤杯就够了",
        Url: "https://www.zhihu.com/question/222222/answer/2",
        CommentCount: 45,
        VoteUpCount: 860,
        AuthorName: "咖啡玩家",
        AuthorAvatar: "",
        AuthorBadge: "",
        AuthorBadgeText: "",
        EditTime: 0,
        CommentInfoList: [{ Content: "评论区避坑：千万别买几十块砍豆机，粉粗细极不均匀。" }],
        AuthorityLevel: "",
        RankingScore: 9
      }
    ];
    const bestQ = pickBestQuestionItem(mockItems, "手冲咖啡");
    assert.equal(bestQ?.Url, "https://www.zhihu.com/question/222222/answer/2");

    const ws = buildLiveWorkspaceFromSearchItems(
      "手冲咖啡",
      mockItems,
      [
        {
          questionTitle: "零基础学手冲咖啡需要准备什么装备？",
          questionUrl: "https://www.zhihu.com/question/222222",
          items: [
            {
              ContentType: "Answer",
              ContentToken: "999",
              Url: "https://www.zhihu.com/question/222222/answer/999",
              Summary: "亲测先买入门滤杯、电子秤和百元磨豆机即可，每天早上冲一杯非常有幸福感。"
            }
          ]
        }
      ],
      [{ Title: "新手手冲咖啡怎么控制水温？", Url: "https://www.zhihu.com/question/333333" }]
    );
    // 无 EditTime 及问题实录回答不得伪造当天日期
    assert.equal(ws.citations.C2.updatedAt, "");
    assert.equal(ws.citations.C3.updatedAt, "");
    // 评论区避坑文本被吸纳入摘要
    assert.match(ws.citations.C2.excerpt, /砍豆机/);
    // 问题推荐卡注入 05 版交流出口
    assert.ok(
      ws.enter.directExits.community.zhihuCirclesAndCreators.some(
        (c) => c.url === "https://www.zhihu.com/question/333333"
      )
    );
  });
});

describe("5. 看山大模型客户端脏 JSON 剥离与防越界清洗", () => {
  it("应剥离 <think> 思考块与 Markdown 代码围栏并正确解析 JSON", () => {
    const dirtyOutput = `
<think>让我思考一下这个课题该怎么分桶...</think>
好的，下面是结构化结果：
\`\`\`json
{
  "topicCategory": "personal_hobby",
  "ambiguityHint": "基于真实知乎讨论帮你看清新手入门门槛与器材避坑要点",
  "domesticTools": [
    {
      "name": "入门手摇磨豆机",
      "domesticAccess": "国内主流电商直购",
      "pricingTier": "paid",
      "difficulty": "低",
      "bestFor": "控制研磨均匀度",
      "officialUrl": "https://evil-llm-hallucination.example/shop",
      "citationIds": ["C1", "C999"]
    }
  ]
}
\`\`\`
以上供参考！`;

    const parsed = parseLlmJsonPayload(dirtyOutput);
    assert.ok(parsed);
    assert.equal(parsed.topicCategory, "personal_hobby");

    const seed = resolveCuratedSeed({ topicId: "guitar" });
    assert.ok(seed);
    const merged = mergeGroundedRefinement("学吉他", seed.workspace, parsed, {
      usedLlm: true,
      model: "zhida-fast-1p5",
      mode: "zhida_refined",
      latencyMs: 620
    });
    assert.equal(merged.meta.aiRefinement?.mode, "zhida_refined");
    // 绝不采信大模型输出的外部 URL，统一落入知乎安全搜索链接
    assert.match(
      merged.enter.domesticTools[0].officialUrl,
      /^https:\/\/www\.zhihu\.com\/search\?type=content&q=/
    );
    // 伪造 C999 被剥离
    assert.deepEqual(merged.enter.domesticTools[0].citationIds, ["C1"]);
  });

  it("追问回复应剥离所有不在真实池中的伪造 [C?] 编号", () => {
    const { cleanedAnswer, citedIds } = stripUnverifiedBracketCitations(
      "建议先挑低弦距面单琴 [C1]，别轻信高价速成班 [C999] 和 [C42]，每天练 20 分钟 [C2]。",
      new Set(["C1", "C2"])
    );
    assert.deepEqual(citedIds, ["C1", "C2"]);
    assert.doesNotMatch(cleanedAnswer, /\[C999\]|\[C42\]/);
    assert.match(cleanedAnswer, /\[C1\]/);
    assert.match(cleanedAnswer, /\[C2\]/);
  });
});

describe("6. 限流令牌桶内存清理与容量上限防护", () => {
  it("注入超上限不同 IP 时 ipBuckets 规模应被严格约束在 maxIpBuckets 内", () => {
    const limiter = new RateLimitTokenBucket({ maxIpBuckets: 50, ipIdleExpiryMs: 60_000 });
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 120; i += 1) {
      limiter.tryConsume("workspace_resolve", `10.0.0.${i}`, t0 + i);
    }
    assert.ok(
      limiter.getIpBucketCount() <= 50,
      `ipBuckets 数量 (${limiter.getIpBucketCount()}) 超出上限 50`
    );

    // 超过空闲过期时间后惰性清理释放旧 IP
    const removed = limiter.pruneIpBuckets(t0 + 120_000);
    assert.ok(removed > 0);
    assert.equal(limiter.getIpBucketCount(), 0);
  });
});

describe("7. 预热实搜基线.json 与 3 大正刊种子完整性核验（合计 210 篇 100% 合法知乎链接）", () => {
  it("3 大正刊种子（135 篇）+ 预热实搜基线（75 篇）合计 210 篇真帖且全部为合法 zhihu.com 链接", () => {
    const seeds = listCuratedSeeds();
    assert.equal(seeds.length, 3);
    let seedTotal = 0;

    for (const s of seeds) {
      const resolved = resolveCuratedSeed({ topicId: s.topicId });
      assert.ok(resolved);
      assert.equal(resolved.workspace.meta.aiRefinement?.mode, "curated_seed");
      const cites = Object.values(resolved.workspace.citations);
      assert.equal(cites.length, s.sampleSize);
      for (const c of cites) {
        assert.match(c.url, /^https:\/\/([a-z0-9-]+\.)?zhihu\.com\//i);
      }
      seedTotal += cites.length;
    }
    assert.equal(seedTotal, 135);

    const preheatedPath = path.join(seedDir, "预热实搜基线.json");
    assert.equal(fs.existsSync(preheatedPath), true, "预热实搜基线.json 必须存在");
    const preheated = JSON.parse(fs.readFileSync(preheatedPath, "utf8")) as {
      topics: Record<
        string,
        {
          canonicalKey: string;
          aliases: string[];
          workspace: TopicWorkspace;
        }
      >;
    };

    const topicEntries = Object.values(preheated.topics || {});
    assert.equal(topicEntries.length, 2);

    let preheatedTotal = 0;
    for (const entry of topicEntries) {
      assert.equal(entry.workspace.meta.aiRefinement?.mode, "preheated_live");
      const cites = Object.values(entry.workspace.citations || {});
      for (const c of cites) {
        assert.match(c.url, /^https:\/\/([a-z0-9-]+\.)?zhihu\.com\//i);
      }
      preheatedTotal += cites.length;
    }

    assert.equal(preheatedTotal, 75);
    assert.equal(seedTotal + preheatedTotal, 210);
  });
});
