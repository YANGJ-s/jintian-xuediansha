import type {
  BudgetTag,
  EditionCode,
  TargetGoalTag,
  TopicCategory,
  TopicWorkspace
} from "../数据类型/专刊契约";

export interface CategoryUiCopy {
  category: TopicCategory;
  categoryBadge: string;
  mastheadMotto: string;
  editionFullNames: Record<EditionCode, string>;
  editionShortTabs: Record<EditionCode, string>;
  editionPortraitTabs: Record<EditionCode, string>;
  ed00: {
    s01Tag: string;
    s01Title: string;
    s01Btn: string;
    s02Tag: string;
    s02Title: string;
    s02Btn: string;
    s03Tag: string;
    s03Title: string;
    s03Btn: string;
    s04Tag: string;
    s04Title: string;
    s04Btn: string;
    s05Tag: string;
    s05Title: string;
  };
  ed01: {
    judgeTitle: string;
    thermoCells: [string, string, string];
    fitTitle: string;
    fitYesLabel: string;
    fitNoLabel: string;
    rightTitle: string;
    contrastBoxTitle: string;
    contrastLeftTag: string;
    contrastRightTag: string;
  };
  ed03: {
    leftTitle: string;
    modeTagLabel: string;
    diffLabel: string;
    rightTitle: string;
    disHeading: string;
    sucHeading: string;
  };
  ed04: {
    goalLabels: Record<TargetGoalTag, string>;
    budgetLabels: Record<BudgetTag, string>;
    cycleTitle: string;
    phaseLabels: [string, string, string];
    stepsTitle: string;
  };
  ed05: {
    tabALabel: string;
    tabBLabel: string;
    portraitTabALabel: string;
    portraitTabBLabel: string;
    toolsTitle: string;
    slangTitle: string;
    exitsCardTitle: string;
    exit1Title: string;
    exit2Title: string;
    exit3Title: string;
  };
}

/**
 * 确定性识别当前课题所属三维分类（兴趣才艺 / 职场手艺 / 赚钱赛道）
 */
export function resolveTopicCategory(workspace?: TopicWorkspace | null): TopicCategory {
  if (workspace?.routing?.topicCategory) {
    return workspace.routing.topicCategory;
  }
  const tid = (workspace?.meta?.topicId || "").toLowerCase();
  const q = (workspace?.meta?.query || "").toLowerCase();
  if (tid === "self-media" || /自媒体|公众号|流量主|副业|带货|电商|摆摊/.test(q)) {
    return "monetize_industry";
  }
  if (tid === "video-editing" || /剪辑|编程|python|数据分析|设计|接单|求职|考证/.test(q)) {
    return "career_skill";
  }
  return "personal_hobby";
}

export function getCategoryUiCopy(
  category: TopicCategory,
  query = ""
): CategoryUiCopy {
  if (category === "personal_hobby") {
    const isWind = /笛|箫|口琴|葫芦丝|萨克斯|单簧管|长笛|唢呐/.test(query);
    const isStringOrKey = /吉他|尤克里里|钢琴|电钢|古筝|古琴|琵琶|二胡|提琴/.test(query);
    const s01Headline = isWind
      ? "零基础好上手吗？多久能吹响第一首曲？"
      : isStringOrKey
        ? "零基础好上手吗？多久能弹唱第一首歌？"
        : "零基础好上手吗？练多久能摸到门道？";
    const hobbyGoalLabel = isWind
      ? "自娱吹曲解压"
      : isStringOrKey
        ? "自娱弹唱解压"
        : "自己玩着开心";
    const phase2Label = isWind ? "吹顺片段" : isStringOrKey ? "弹顺片段" : "做出小样";
    const cycleLabel = isWind || isStringOrKey ? "预计拿下首曲周期" : "预计摸到门道周期";
    const exit3Label = isWind || isStringOrKey ? "怎么录第一首作品" : "怎么做出第一件作品";

    return {
      category,
      categoryBadge: "兴趣才艺",
      mastheadMotto: "知乎过来人真话汇编 · 3 分钟摸清好不好上手、买装备防坑与每天练啥",
      editionFullNames: {
        "00": "00 总览",
        "01": "01 好学吗",
        "02": "02 玩什么",
        "03": "03 怎么挑",
        "04": "04 怎么练",
        "05": "05 装备同好"
      },
      editionShortTabs: {
        "00": "总览",
        "01": "好学吗",
        "02": "玩什么",
        "03": "怎么挑",
        "04": "怎么练",
        "05": "装备同好"
      },
      editionPortraitTabs: {
        "00": "总览",
        "01": "好学吗",
        "02": "玩什么",
        "03": "怎么挑",
        "04": "怎么练",
        "05": "装备"
      },
      ed00: {
        s01Tag: "好学吗",
        s01Title: s01Headline,
        s01Btn: "看 01 好学吗 ▸",
        s02Tag: "玩什么",
        s02Title: "大家学它主要图啥 & 新手最常栽的坑",
        s02Btn: "看 02 详情 ▸",
        s03Tag: "花多少",
        s03Title: "大概要花多少钱 · 练多久能上道",
        s03Btn: "03 怎么挑 ▸",
        s04Tag: "怎么练",
        s04Title: "每天怎么练 · 四步快速上手",
        s04Btn: "去定制计划 ▸",
        s05Tag: "真话帖",
        s05Title: "知乎过来人真实回答直选"
      },
      ed01: {
        judgeTitle: s01Headline,
        thermoCells: ["① 头两周摸熟手感", `② 1–2月${phase2Label}`, "③ 3个月完整上手"],
        fitTitle: "先对号入座：适不适合你玩？",
        fitYesLabel: "适合谁玩",
        fitNoLabel: "别抱这些想法硬上",
        rightTitle: "新手前三个月真实体感变化 & 原帖实录",
        contrastBoxTitle: "自学摸索 vs 跟着练的差别",
        contrastLeftTag: "纯自学慢慢摸索",
        contrastRightTag: "按顺序跟着练/纠偏"
      },
      ed03: {
        leftTitle: "器材/学法怎么挑 & 过来人防劝退实话",
        modeTagLabel: "适合玩法：",
        diffLabel: "上手门槛",
        rightTitle: "知乎真实原帖墙：过来人踩坑 vs 练成经验",
        disHeading: "过来人踩坑实录原帖",
        sucHeading: "过来人练成经验原帖"
      },
      ed04: {
        goalLabels: {
          hobby: hobbyGoalLabel,
          side_hustle: "把基本功练扎实",
          career: "人前露一手"
        },
        budgetLabels: {
          zero: "低成本试水",
          paid: "一步到位好装备"
        },
        cycleTitle: cycleLabel,
        phaseLabels: ["摸顺手感", phase2Label, "完整上手"],
        stepsTitle: "四步练习路线（附知乎答主怎么练原帖）"
      },
      ed05: {
        tabALabel: "① 平价装备/工具 & 常聊词解释",
        tabBLabel: "② 高赞经验原帖 & 知乎同好提问",
        portraitTabALabel: "① 装备 & 常聊词",
        portraitTabBLabel: "② 同好帖 & 提问",
        toolsTitle: "新手平价装备与免费辅助工具",
        slangTitle: "圈里常聊的词 → 大白话解释",
        exitsCardTitle: `跟着谁练 · 去哪找同好 · ${exit3Label}`,
        exit1Title: "跟着谁练",
        exit2Title: "去哪找同好",
        exit3Title: exit3Label
      }
    };
  }

  if (category === "career_skill") {
    return {
      category,
      categoryBadge: "职场手艺",
      mastheadMotto: "知乎过来人真话汇编 · 3 分钟摸清这门手艺还吃不吃香、接单行情与起步练法",
      editionFullNames: {
        "00": "00 总览",
        "01": "01 值不值",
        "02": "02 干嘛用",
        "03": "03 去哪接",
        "04": "04 怎么练",
        "05": "05 软件圈子"
      },
      editionShortTabs: {
        "00": "总览",
        "01": "值不值",
        "02": "干嘛用",
        "03": "去哪接",
        "04": "怎么练",
        "05": "软件圈子"
      },
      editionPortraitTabs: {
        "00": "总览",
        "01": "值不值",
        "02": "干嘛用",
        "03": "去哪接",
        "04": "怎么练",
        "05": "软件"
      },
      ed00: {
        s01Tag: "值不值",
        s01Title: "现在学这门手艺还吃香吗？",
        s01Btn: "看 01 值不值 ▸",
        s02Tag: "干嘛用",
        s02Title: "大家学它主要图啥 & 新手最常栽的坑",
        s02Btn: "看 02 详情 ▸",
        s03Tag: "花多少",
        s03Title: "大概要花多少钱 · 练多久能上道",
        s03Btn: "03 去哪接 ▸",
        s04Tag: "怎么练",
        s04Title: "零基础怎么练 · 四步快速上手",
        s04Btn: "去定制计划 ▸",
        s05Tag: "真话帖",
        s05Title: "知乎过来人真实回答直选"
      },
      ed01: {
        judgeTitle: "现在学这门手艺还吃香吗？",
        thermoCells: ["① 早年拼软件操作", "② 工具普及压价期", "③ 懂业务+AI吃香"],
        fitTitle: "你适合学吗？先对号入座",
        fitYesLabel: "适合谁学",
        fitNoLabel: "别抱这些想法硬上",
        rightTitle: "行情怎么变的 & 支撑结论的知乎原帖",
        contrastBoxTitle: "以前 vs 近一年的行情变化",
        contrastLeftTag: "以前纯靠软件门槛",
        contrastRightTag: "近一年真实要求"
      },
      ed03: {
        leftTitle: "去哪接活靠谱 & 渠道防坑对比",
        modeTagLabel: "常见活儿：",
        diffLabel: "接活门槛",
        rightTitle: "知乎真实原帖墙：过来人踩坑 vs 跑通经验",
        disHeading: "过来人踩坑实录原帖",
        sucHeading: "过来人跑通经验原帖"
      },
      ed04: {
        goalLabels: {
          hobby: "自己做着玩",
          side_hustle: "下班接单赚外快",
          career: "攒作品找工作"
        },
        budgetLabels: {
          zero: "0元免费软件",
          paid: "小花一点买工具"
        },
        cycleTitle: "按你时间算的上手周期",
        phaseLabels: ["摸熟软件", "做出样片", "试着接活"],
        stepsTitle: "四步实操路线（附知乎老手怎么练原帖）"
      },
      ed05: {
        tabALabel: "① 免费/常用软件 & 圈内常聊词",
        tabBLabel: "② 高赞经验原帖 & 知乎同行提问",
        portraitTabALabel: "① 软件 & 常聊词",
        portraitTabBLabel: "② 经验帖 & 提问",
        toolsTitle: "常用免费与专业软件对比（国内直连）",
        slangTitle: "行里常说的词 → 大白话解释",
        exitsCardTitle: "跟着谁学 · 去哪问同行 · 接单防坑规矩",
        exit1Title: "跟着谁学",
        exit2Title: "去哪问同行",
        exit3Title: "接单防坑规矩"
      }
    };
  }

  return {
    category,
    categoryBadge: "赚钱副业",
    mastheadMotto: "知乎过来人真话汇编 · 3 分钟摸清现在进场还能不能赚、真实投入与起步打法",
    editionFullNames: {
      "00": "00 总览",
      "01": "01 还能做吗",
      "02": "02 怎么赚",
      "03": "03 选平台",
      "04": "04 起步表",
      "05": "05 工具圈子"
    },
    editionShortTabs: {
      "00": "总览",
      "01": "还能做吗",
      "02": "怎么赚",
      "03": "选平台",
      "04": "起步表",
      "05": "工具圈子"
    },
    editionPortraitTabs: {
      "00": "总览",
      "01": "还能做",
      "02": "怎么赚",
      "03": "选平台",
      "04": "起步表",
      "05": "工具"
    },
    ed00: {
      s01Tag: "还能做吗",
      s01Title: "现在进场还能赚到钱吗？",
      s01Btn: "看 01 还能做吗 ▸",
      s02Tag: "怎么赚",
      s02Title: "大家学它主要图啥 & 新手最常栽的坑",
      s02Btn: "看 02 详情 ▸",
      s03Tag: "花多少",
      s03Title: "大概要花多少钱 · 练多久能上道",
      s03Btn: "03 选平台 ▸",
      s04Tag: "起步表",
      s04Title: "四步实操起步表 · 今天先干哪件",
      s04Btn: "去定制计划 ▸",
      s05Tag: "真话帖",
      s05Title: "知乎过来人真实回答直选"
    },
    ed01: {
      judgeTitle: "现在进场还能赚到钱吗？",
      thermoCells: ["① 早年粗放红利期", "② 百粉开通收益期", "③ 拼细分写实话期"],
      fitTitle: "你适合做吗？先对号入座",
      fitYesLabel: "适合谁做",
      fitNoLabel: "别抱这些想法硬上",
      rightTitle: "平台规则变化 & 支撑结论的知乎原帖",
      contrastBoxTitle: "以前 vs 近一年的真实变化",
      contrastLeftTag: "早年做法误区",
      contrastRightTag: "近一年真实玩法"
    },
    ed03: {
      leftTitle: "主流平台怎么选（门槛 · 赚钱方式 · 防坑）",
      modeTagLabel: "赚钱路子：",
      diffLabel: "起步门槛",
      rightTitle: "知乎真实原帖墙：过来人踩坑 vs 跑通经验",
      disHeading: "过来人踩坑实录原帖",
      sucHeading: "过来人跑通经验原帖"
    },
    ed04: {
      goalLabels: {
        hobby: "随手记录分享",
        side_hustle: "下班副业赚零花",
        career: "长期深耕当主业"
      },
      budgetLabels: {
        zero: "0元一分不花",
        paid: "小额预算试水"
      },
      cycleTitle: "按你时间算的跑通周期",
      phaseLabels: ["定准方向", "发够首月", "开通分成"],
      stepsTitle: "四步起步表（附知乎答主实操原帖）"
    },
    ed05: {
      tabALabel: "① 免费排版/运营工具 & 常聊词",
      tabBLabel: "② 高赞经验原帖 & 知乎同行提问",
      portraitTabALabel: "① 工具 & 常聊词",
      portraitTabBLabel: "② 经验帖 & 提问",
      toolsTitle: "零门槛免费起步工具（国内直连）",
      slangTitle: "圈内常说的词 → 大白话解释",
      exitsCardTitle: "跟着谁学 · 去哪找同行聊 · 开通收益防坑规矩",
      exit1Title: "跟着谁学",
      exit2Title: "去哪找同行聊",
      exit3Title: "开通收益与防坑规矩"
    }
  };
}
