import type { TopicWorkspace } from "../数据类型/专刊契约";
import { getAiRefinementBadge } from "./专刊数据适配器";
import type { FiveDimCustomizationState } from "./本地定制与计量引擎";
import {
  applyLocalCustomization,
  BUDGET_LABELS,
  GOAL_LABELS,
  LEVEL_LABELS,
  SESSION_SLICE_LABELS,
  stripExampleTag
} from "./本地定制与计量引擎";
import { getCategoryUiCopy, resolveTopicCategory } from "./课题分类文案字典";

/**
 * 1. 生成干净可读的五维定制学习课表 Markdown（含真实知乎出处）
 */
export function buildStudyPlanMarkdown(
  workspace: TopicWorkspace,
  fiveDim: FiveDimCustomizationState,
  checkedNodeIds: Set<string>
): string {
  const topicTitle = stripExampleTag(workspace.meta.query || workspace.routing.primaryNode.label);
  const category = resolveTopicCategory(workspace);
  const copy = getCategoryUiCopy(category, topicTitle);
  const cd = workspace.understand.feedbackPanel.costAndDuration;
  const nodes = workspace.enter.knowledgeNodes || [];
  const schedule = applyLocalCustomization(cd, nodes, fiveDim);

  const levelLabel = LEVEL_LABELS[fiveDim.level];
  const goalLabel = copy.ed04.goalLabels[fiveDim.goal] || GOAL_LABELS[fiveDim.goal];
  const budgetLabel = copy.ed04.budgetLabels[fiveDim.budget] || BUDGET_LABELS[fiveDim.budget];
  const sliceLabel = SESSION_SLICE_LABELS[fiveDim.sessionSlice];
  const badge = getAiRefinementBadge(workspace.meta);

  const lines: string[] = [
    `# 今天学点啥 ·「${topicTitle}」个人上手课表`,
    "",
    `> 来源：汇总 ${workspace.meta.sampleSize} 篇知乎过来人真实问答与专栏（${badge.label}）`,
    "",
    "## 我的五维条件画像",
    `- **当前水平**：${levelLabel}`,
    `- **目标方向**：${goalLabel}`,
    `- **每周投入**：每周 ${fiveDim.weeklyHours} 小时（单次习惯：${sliceLabel}）`,
    `- **预算范围**：${budgetLabel}`,
    schedule.isDurationAvailable
      ? `- **预计上手周期**：**${schedule.estimatedWeeksMin} – ${schedule.estimatedWeeksMax} 周**（累计约 ${schedule.adjustedHoursMin}–${schedule.adjustedHoursMax} 小时）`
      : "- **预计上手周期**：样本暂缺（拒绝编造统一周期，按四步节奏稳步推进）",
    "",
    "## 四步上手路线与微行动清单",
    ""
  ];

  const referencedIds = new Set<string>();
  schedule.matchedNodes.forEach((node, idx) => {
    const done = checkedNodeIds.has(node.id);
    const mark = done ? "x" : " ";
    const priorityTag = node.priority === "core_80" ? "必练重点" : "进阶选练";
    const quick10 = stripExampleTag(node.microActionByTime?.["10min"] || "");
    const activeAct = stripExampleTag(node.activeMicroAction || quick10);
    const cids = (node.citationIds || []).filter((id) => Boolean(workspace.citations[id]));
    cids.slice(0, 2).forEach((id) => referencedIds.add(id));

    lines.push(`- [${mark}] **第 ${idx + 1} 步 · ${stripExampleTag(node.title)}**（${priorityTag}）`);
    if (fiveDim.sessionSlice !== "10min" && quick10) {
      lines.push(`  - 今日 10 分钟微行动：${quick10}`);
      lines.push(`  - 当前档位（${sliceLabel}）：${activeAct}`);
    } else {
      lines.push(`  - 今日 10 分钟微行动：${activeAct}`);
    }
    if (cids.length > 0) {
      lines.push(`  - 对应知乎出处：${cids.slice(0, 3).map((id) => `[${id}]`).join(" ")}`);
    }
  });

  const citeList = Array.from(referencedIds)
    .map((id) => workspace.citations[id])
    .filter(Boolean)
    .slice(0, 6);

  if (citeList.length === 0) {
    Object.values(workspace.citations || {})
      .slice(0, 4)
      .forEach((c) => citeList.push(c));
  }

  if (citeList.length > 0) {
    lines.push("", "## 知乎真实原帖出处");
    citeList.forEach((c) => {
      const cleanTitle = stripExampleTag(c.title).replace(/\s*-\s*知乎\s*$/i, "");
      const votes = c.upvotes > 0 ? ` · ${c.upvotes}赞` : "";
      lines.push(`- [${c.id}] [${cleanTitle}](${c.url})（@${stripExampleTag(c.authorName)}${votes}）`);
    });
  }

  lines.push("", "---", "由「今天学点啥 · 知乎过来人真话汇编」导出");
  return lines.join("\n");
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  const lines: string[] = [];
  let cur = "";

  for (let i = 0; i < chars.length; i += 1) {
    const next = cur + chars[i];
    if (ctx.measureText(next).width > maxWidth && cur.length > 0) {
      lines.push(cur);
      cur = chars[i];
      if (lines.length >= maxLines) {
        const last = lines[maxLines - 1];
        lines[maxLines - 1] = last.length > 1 ? `${last.slice(0, -1)}…` : `${last}…`;
        return lines;
      }
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawCinnabarSeal(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#962017";
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = "#FAF4E6";
  ctx.lineWidth = Math.max(2, size * 0.045);
  const pad = size * 0.1;
  ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  ctx.fillStyle = "#FAF4E6";
  ctx.font = `900 ${Math.round(size * 0.31)}px "Noto Serif SC", "Source Han Serif SC", "Songti SC", "SimSun", serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("实证", size * 0.5, size * 0.34);
  ctx.fillText("剪报", size * 0.5, size * 0.69);
  ctx.restore();
}

/**
 * 2. 离屏 Canvas 2D 绘制高颜值复古亚麻竖版学习剪报卡 PNG 并触发下载
 */
export async function exportStudyClippingPng(
  workspace: TopicWorkspace,
  fiveDim: FiveDimCustomizationState,
  checkedNodeIds: Set<string>
): Promise<string> {
  const W = 1080;
  const H = 1580;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("当前浏览器不支持 Canvas 2D 剪报绘制");
  }

  const topicTitle = stripExampleTag(workspace.meta.query || workspace.routing.primaryNode.label);
  const category = resolveTopicCategory(workspace);
  const copy = getCategoryUiCopy(category, topicTitle);
  const cd = workspace.understand.feedbackPanel.costAndDuration;
  const nodes = workspace.enter.knowledgeNodes || [];
  const schedule = applyLocalCustomization(cd, nodes, fiveDim);
  const badge = getAiRefinementBadge(workspace.meta);

  const levelLabel = LEVEL_LABELS[fiveDim.level];
  const goalLabel = copy.ed04.goalLabels[fiveDim.goal] || GOAL_LABELS[fiveDim.goal];
  const budgetLabel = copy.ed04.budgetLabels[fiveDim.budget] || BUDGET_LABELS[fiveDim.budget];
  const sliceLabel = SESSION_SLICE_LABELS[fiveDim.sessionSlice];
  const stampedCount = nodes.filter((n) => checkedNodeIds.has(n.id)).length;

  const serifFont = '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif';
  const sansFont = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  const monoFont = '"JetBrains Mono", Consolas, monospace';

  // 1. 复古亚麻新闻纸底色与四周微晕影
  ctx.fillStyle = "#EFE9DC";
  ctx.fillRect(0, 0, W, H);

  const vignette = ctx.createRadialGradient(W * 0.5, H * 0.45, W * 0.25, W * 0.5, H * 0.5, H * 0.72);
  vignette.addColorStop(0, "rgba(246, 241, 229, 0.22)");
  vignette.addColorStop(1, "rgba(182, 166, 138, 0.28)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);

  // 轻微亚麻纤维点纹
  ctx.fillStyle = "rgba(42, 34, 24, 0.032)";
  for (let i = 0; i < 650; i += 1) {
    const rx = (i * 197 + 43) % W;
    const ry = (i * 313 + 71) % H;
    ctx.fillRect(rx, ry, 14 + (i % 18), 1.4);
  }

  // 外围套印细线框 + 四角裁切十字
  const M = 46;
  ctx.strokeStyle = "rgba(24, 22, 20, 0.28)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(M, M, W - M * 2, H - M * 2);

  // 2. 报头栏
  const padX = 78;
  const contentW = W - padX * 2;
  let y = 84;

  ctx.fillStyle = "#4E463D";
  ctx.font = `700 20px ${monoFont}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("EDITION 04 · PERSONAL STUDY CLIPPING", padX, y);

  ctx.textAlign = "right";
  ctx.fillStyle = "#962017";
  ctx.font = `700 20px ${sansFont}`;
  ctx.fillText(`共 ${workspace.meta.sampleSize} 篇知乎真帖核验 · ${badge.label}`, W - padX, y);

  y += 18;
  ctx.fillStyle = "#181614";
  ctx.fillRect(padX, y, contentW, 2);

  y += 66;
  ctx.textAlign = "left";
  ctx.fillStyle = "#181614";
  ctx.font = `900 54px ${serifFont}`;
  ctx.fillText("今 天 学 点 啥", padX, y);

  drawCinnabarSeal(ctx, W - padX - 82, y - 52, 82);

  y += 38;
  ctx.fillStyle = "#4E463D";
  ctx.font = `600 22px ${sansFont}`;
  ctx.fillText("知乎过来人真话汇编 · 个人定制学习剪报卡", padX, y);

  y += 22;
  ctx.fillStyle = "#181614";
  ctx.fillRect(padX, y, contentW, 4);
  ctx.fillRect(padX, y + 8, contentW, 1.5);

  // 3. 课题主标题与五维条件条
  y += 64;
  ctx.fillStyle = "#962017";
  ctx.font = `800 22px ${sansFont}`;
  ctx.fillText("定制课题", padX, y);

  y += 50;
  ctx.fillStyle = "#181614";
  const titleLines = wrapCanvasText(ctx, `「${topicTitle}」四步起步路线`, contentW, 2);
  ctx.font = `900 44px ${serifFont}`;
  titleLines.forEach((ln, idx) => {
    ctx.fillText(ln, padX, y + idx * 54);
  });
  y += (titleLines.length - 1) * 54 + 34;

  // 五维画像浅卡
  const dimBoxH = 128;
  ctx.fillStyle = "#F6F1E5";
  ctx.fillRect(padX, y, contentW, dimBoxH);
  ctx.strokeStyle = "rgba(24, 22, 20, 0.24)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(padX, y, contentW, dimBoxH);
  ctx.fillStyle = "#181614";
  ctx.fillRect(padX, y, contentW, 4);

  const cycleText = schedule.isDurationAvailable
    ? `${schedule.estimatedWeeksMin} – ${schedule.estimatedWeeksMax} 周`
    : "样本暂缺";
  const hoursNote = schedule.isDurationAvailable
    ? `约 ${schedule.adjustedHoursMin}–${schedule.adjustedHoursMax}h ÷ 每周 ${fiveDim.weeklyHours}h`
    : "拒绝编造统一周数 · 按四步稳推";

  ctx.fillStyle = "#4E463D";
  ctx.font = `700 20px ${sansFont}`;
  ctx.fillText("五维定制条件", padX + 24, y + 36);

  ctx.fillStyle = "#181614";
  ctx.font = `700 24px ${sansFont}`;
  const dimSummary = `${levelLabel} · ${goalLabel} · 每周 ${fiveDim.weeklyHours}h`;
  ctx.fillText(dimSummary, padX + 24, y + 74);

  ctx.fillStyle = "#4E463D";
  ctx.font = `600 21px ${sansFont}`;
  ctx.fillText(`单次节奏：${sliceLabel}   |   预算：${budgetLabel}`, padX + 24, y + 108);

  // 右侧预计周期高亮
  ctx.strokeStyle = "rgba(24, 22, 20, 0.16)";
  ctx.beginPath();
  ctx.moveTo(W - padX - 255, y + 20);
  ctx.lineTo(W - padX - 255, y + dimBoxH - 18);
  ctx.stroke();

  ctx.textAlign = "right";
  ctx.fillStyle = "#962017";
  ctx.font = `900 40px ${monoFont}`;
  ctx.fillText(cycleText, W - padX - 24, y + 66);
  ctx.fillStyle = "#4E463D";
  ctx.font = `600 18px ${sansFont}`;
  ctx.fillText(hoursNote, W - padX - 24, y + 102);
  ctx.textAlign = "left";

  y += dimBoxH + 38;

  // 4. 四步微行动清单
  ctx.fillStyle = "#181614";
  ctx.font = `900 28px ${serifFont}`;
  ctx.fillText("四步 10 分钟起步微行动清单", padX, y);

  ctx.textAlign = "right";
  ctx.fillStyle = "#18563A";
  ctx.font = `800 21px ${monoFont}`;
  ctx.fillText(`已打卡 ${stampedCount} / ${nodes.length} 步`, W - padX, y);
  ctx.textAlign = "left";

  y += 18;
  ctx.fillStyle = "rgba(24, 22, 20, 0.25)";
  ctx.fillRect(padX, y, contentW, 1.5);
  y += 22;

  const steps = schedule.matchedNodes.slice(0, 4);
  const stepBoxH = 186;
  const stepGap = 18;

  steps.forEach((node, idx) => {
    const done = checkedNodeIds.has(node.id);
    const boxY = y + idx * (stepBoxH + stepGap);

    ctx.fillStyle = done ? "#EAEFE8" : "#F6F1E5";
    ctx.fillRect(padX, boxY, contentW, stepBoxH);
    ctx.strokeStyle = done ? "rgba(24, 86, 58, 0.45)" : "rgba(24, 22, 20, 0.22)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(padX, boxY, contentW, stepBoxH);

    // 左侧朱砂/森绿竖条
    ctx.fillStyle = done ? "#18563A" : "#962017";
    ctx.fillRect(padX, boxY, 7, stepBoxH);

    // 序号与标题
    ctx.fillStyle = done ? "#18563A" : "#962017";
    ctx.font = `900 28px ${monoFont}`;
    ctx.fillText(`0${idx + 1}`, padX + 26, boxY + 46);

    ctx.fillStyle = "#181614";
    ctx.font = `900 27px ${serifFont}`;
    const stepTitle = wrapCanvasText(ctx, stripExampleTag(node.title), contentW - 230, 1)[0] || "";
    ctx.fillText(stepTitle, padX + 80, boxY + 46);

    // 右上状态签
    const tagTxt = done ? "已盖章打卡" : node.priority === "core_80" ? "必练重点" : "进阶选练";
    ctx.textAlign = "right";
    ctx.fillStyle = done ? "#18563A" : "#962017";
    ctx.font = `800 20px ${sansFont}`;
    ctx.fillText(tagTxt, W - padX - 22, boxY + 44);
    ctx.textAlign = "left";

    // 微行动正文（自动换行，最多 3 行）
    const actionPrefix =
      fiveDim.sessionSlice === "10min"
        ? "今日 10 分钟："
        : fiveDim.sessionSlice === "30min"
          ? "下班 30 分钟："
          : "周末 1 小时：";
    const actionBody = `${actionPrefix}${stripExampleTag(node.activeMicroAction)}`;
    ctx.fillStyle = "#26221E";
    ctx.font = `500 22px ${sansFont}`;
    const actionLines = wrapCanvasText(ctx, actionBody, contentW - 56, 3);
    actionLines.forEach((ln, li) => {
      ctx.fillText(ln, padX + 28, boxY + 88 + li * 34);
    });
  });

  // 5. 底部知乎原帖核验栏与落款
  const footerY = H - 186;
  ctx.fillStyle = "rgba(24, 22, 20, 0.25)";
  ctx.fillRect(padX, footerY, contentW, 2);

  const topCites = Object.values(workspace.citations || {})
    .sort((a, b) => (b.upvotes || 0) - (a.upvotes || 0))
    .slice(0, 2);

  ctx.fillStyle = "#4E463D";
  ctx.font = `700 19px ${sansFont}`;
  ctx.fillText("知乎高赞实证出处摘录：", padX, footerY + 34);

  if (topCites.length > 0) {
    topCites.forEach((c, idx) => {
      const cleanT = stripExampleTag(c.title).replace(/\s*-\s*知乎\s*$/i, "");
      const line = `[${c.id}] @${stripExampleTag(c.authorName)}（${c.upvotes}赞）· ${cleanT}`;
      ctx.fillStyle = "#26221E";
      ctx.font = `500 19px ${sansFont}`;
      const wrapped = wrapCanvasText(ctx, line, contentW, 1)[0] || "";
      ctx.fillText(wrapped, padX, footerY + 66 + idx * 30);
    });
  } else {
    ctx.fillStyle = "#962017";
    ctx.font = `600 19px ${sansFont}`;
    ctx.fillText("当前冷门话题无编造样本，可随时前往知乎站内核验真实经验。", padX, footerY + 68);
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  ctx.fillStyle = "#4E463D";
  ctx.font = `700 18px ${monoFont}`;
  ctx.fillText(`JINTIAN XUEDIANSHA · ${todayStr}`, padX, H - 68);
  ctx.textAlign = "right";
  ctx.font = `700 19px ${sansFont}`;
  ctx.fillText("那件一直想学的事，随时都能开始", W - padX, H - 68);

  // 6. 导出 PNG 并触发下载
  const safeFileTopic = topicTitle.replace(/[\\/:*?"<>|\s]+/g, "").slice(0, 16) || "学习课表";
  const filename = `今天学点啥_剪报_${safeFileTopic}.png`;

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  const link = document.createElement("a");
  link.download = filename;
  if (blob) {
    const objectUrl = URL.createObjectURL(blob);
    link.href = objectUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  } else {
    link.href = canvas.toDataURL("image/png");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
  return filename;
}
