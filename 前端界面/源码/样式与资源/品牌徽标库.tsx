import React, { useEffect, useId, useState } from "react";
import ReactDOM from "react-dom";
import type { BrandLogoKey } from "../数据类型/专刊契约";

export interface BrandLogoSpec {
  key: BrandLogoKey;
  name: string;
  shortName: string;
  conceptTag: string;
  desc: string;
  palette: [string, string, string];
}

export const BRAND_LOGO_ORDER: BrandLogoKey[] = ["L1", "L2", "L3", "L4", "L5"];

export const DEFAULT_BRAND_LOGO: BrandLogoKey = "L1";

export const LEGACY_BRAND_LOGO_STORAGE_KEY = "zhihu_linen_broadsheet_v3_brand_logo";
export const BRAND_LOGO_STORAGE_KEY = "zhihu_linen_broadsheet_v4_brand_logo";

export const BRAND_LOGO_SPECS: Record<BrandLogoKey, BrandLogoSpec> = {
  L1: {
    key: "L1",
    name: "朱砂篆刻书印",
    shortName: "篆刻书印",
    conceptTag: "金石刀痕 · 正式主标",
    desc: "手工微缺口刀痕朱砂方印，阳刻屋脊翻页与阴刻「今学」篆意合一，纸面印鉴感最浓。",
    palette: ["#962017", "#FAF4E6", "#181614"]
  },
  L2: {
    key: "L2",
    name: "绿罩台灯映书页",
    shortName: "台灯映书",
    conceptTag: "负空间光束 · 备选款",
    desc: "上方翡翠绿银行家灯罩配黄铜包边，洒下的暖金三角光束在底部化作对称翻开的亚麻大报。",
    palette: ["#1E563B", "#E6C682", "#FFFBF0"]
  },
  L3: {
    key: "L3",
    name: "金笔尖问号火花",
    shortName: "金笔问号",
    conceptTag: "探索发问 · 锐利几何",
    desc: "直立双面折光黄铜蘸水笔尖，中缝与呼吸孔演化为灵动问号「?」与朱砂墨点，紧扣好奇发问。",
    palette: ["#E6C376", "#962017", "#141820"]
  },
  L4: {
    key: "L4",
    name: "微斜展卷报筒章",
    shortName: "展卷报筒",
    conceptTag: "立体卷轴 · 呼应开场",
    desc: "微斜亚麻卷报筒配黄铜端盖与朱砂腰封，向右展开一角精印老宋粗体「学」字折页。",
    palette: ["#EAE0CC", "#962017", "#C9A45C"]
  },
  L5: {
    key: "L5",
    name: "撞色活字铅块",
    shortName: "活字铅块",
    conceptTag: "重磅撞色 · 极高辨识",
    desc: "深炭黑立体倒角活字铅块精铸纯白「学」字，右上叠错位朱砂问号角标，标签栏极醒目。",
    palette: ["#181715", "#C9271B", "#FFFDF9"]
  }
};

export function normalizeBrandLogoKey(raw: string | null | undefined): BrandLogoKey | null {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  if (upper === "L1" || upper === "L2" || upper === "L3" || upper === "L4" || upper === "L5") {
    return upper;
  }
  return null;
}

export function loadSavedBrandLogo(): BrandLogoKey {
  try {
    // 清理旧版临时挑款期的 L2 残留缓存，正式锁定 L1 朱砂篆刻书印为默认唯一主标
    localStorage.removeItem(LEGACY_BRAND_LOGO_STORAGE_KEY);
    const saved = localStorage.getItem(BRAND_LOGO_STORAGE_KEY);
    if (!saved || saved === "L2") {
      localStorage.setItem(BRAND_LOGO_STORAGE_KEY, DEFAULT_BRAND_LOGO);
      return DEFAULT_BRAND_LOGO;
    }
    return normalizeBrandLogoKey(saved) || DEFAULT_BRAND_LOGO;
  } catch {
    return DEFAULT_BRAND_LOGO;
  }
}

export function saveBrandLogo(key: BrandLogoKey): void {
  try {
    localStorage.setItem(BRAND_LOGO_STORAGE_KEY, key);
  } catch {
    // 忽略无痕模式写入限制
  }
}

/**
 * 生成纯矢量自包含 SVG 字符串（零外部字体依赖，16px 浏览器标签栏与 96px 大图 100% 像素一致）
 */
export function buildBrandLogoSvgMarkup(
  key: BrandLogoKey,
  mode: "favicon" | "display" | "paper" = "favicon"
): string {
  const isPaper = mode === "paper";

  switch (key) {
    case "L1": {
      // L1 · 朱砂篆刻书印：手工刀痕方印 + 翻开书脊屋顶「今」+ 对称展页「学」
      return [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">`,
        `<path d="M5 4 H45 L48 7.2 L50.8 4 H59 C59.6 4 60 4.4 60 5 V43 L56.8 45.5 L60 48.2 V59 C60 59.6 59.6 60 59 60 H19 L16.5 57 L14 60 H5 C4.4 60 4 59.6 4 59 V21 L7.2 18.5 L4 16 V5 C4 4.4 4.4 4 5 4 Z" fill="#962017"/>`,
        `<path d="M9 9 H39 M44 9 H55 V38 M55 43 V55 H24 M19 55 H9 V26 M9 21 V9" stroke="#FAF4E6" stroke-width="2" stroke-linecap="square"/>`,
        // 上部：篆意「今」人字屋脊兼翻开书页顶沿
        `<path d="M14 25.5 L32 12.5 L50 25.5" stroke="#FAF4E6" stroke-width="4.2" stroke-linecap="square" stroke-linejoin="miter"/>`,
        `<path d="M23.5 24 H40.5" stroke="#FAF4E6" stroke-width="3.2" stroke-linecap="square"/>`,
        `<path d="M20 30.5 H44 L38.5 36" stroke="#FAF4E6" stroke-width="3.1" stroke-linecap="square" stroke-linejoin="miter"/>`,
        // 下部：对称翻开大报双翼 + 中轴篆骨「学/子」
        `<path d="M13.5 38.5 L27.5 42 V51.5 L13.5 48 Z" fill="#FAF4E6"/>`,
        `<path d="M50.5 38.5 L36.5 42 V51.5 L50.5 48 Z" fill="#FAF4E6"/>`,
        `<path d="M32 34.5 V52.5" stroke="#FAF4E6" stroke-width="3.6" stroke-linecap="square"/>`,
        `<path d="M23 44.5 H41" stroke="#FAF4E6" stroke-width="3" stroke-linecap="square"/>`,
        `</svg>`
      ].join("");
    }

    case "L2": {
      // L2 · 绿罩台灯映书页：翡翠绿银行家灯罩 + 暖金三角光束负空间化作翻开亚麻大报
      const bgFill = isPaper ? "#1D1713" : "#16120E";
      const rimColor = isPaper ? "#962017" : "#D8B774";
      return [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">`,
        `<rect x="2.5" y="2.5" width="59" height="59" rx="${isPaper ? 6 : 12}" fill="${bgFill}" stroke="${rimColor}" stroke-width="2.6"/>`,
        // 顶部黄铜灯头帽与散热颈
        `<rect x="25" y="7.5" width="14" height="3.5" rx="1" fill="#E8C985"/>`,
        // 翡翠绿双层玻璃梯形弧罩
        `<path d="M16.5 11 H47.5 L53.5 25 H10.5 Z" fill="#1B6E47"/>`,
        `<path d="M16.5 11 H47.5 L49.8 16.5 H14.2 Z" fill="#25895A"/>`,
        // 吹制玻璃斜向高光条
        `<path d="M19.5 13 H25.5 L22 22.8 H16 Z" fill="#B6F5D4" fill-opacity="0.72"/>`,
        // 黄铜灯罩底沿包边
        `<rect x="9.5" y="24" width="45" height="3.2" rx="1.2" fill="#E2C078"/>`,
        // 向下倾泻的暖金三角光束
        `<path d="M15 27.2 H49 L56 46.5 L32 54.5 L8 46.5 Z" fill="#F6C866"/>`,
        `<path d="M21 27.2 H43 L48 45 L32 51.5 L16 45 Z" fill="#FFE39B"/>`,
        // 暖白钨丝灯泡微珠
        `<path d="M27 27.2 A5 5 0 0 0 37 27.2 Z" fill="#FFFDF6"/>`,
        // 右侧黄铜珠链与水滴坠头
        `<line x1="48" y1="27.5" x2="48" y2="35.2" stroke="#E8C985" stroke-width="2" stroke-dasharray="2 1.6"/>`,
        `<circle cx="48" cy="37.4" r="2.3" fill="#F5D996"/>`,
        // 底部负空间对称翻开的亚麻大报双页
        `<path d="M8 40.8 L30.6 47.2 V56.2 L8 49.8 Z" fill="#FFFBF2"/>`,
        `<path d="M56 40.8 L33.4 47.2 V56.2 L56 49.8 Z" fill="#F2E6CE"/>`,
        `<path d="M12.5 45.2 L27.5 49.4 M51.5 45.2 L36.5 49.4" stroke="#962017" stroke-width="1.8" stroke-linecap="round"/>`,
        `</svg>`
      ].join("");
    }

    case "L3": {
      // L3 · 金笔尖问号火花：直立双折面复古蘸水金笔尖 + 问号中缝 + 朱砂墨点
      const bgFill = isPaper ? "#191715" : "#13171F";
      return [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">`,
        `<rect x="2.5" y="2.5" width="59" height="59" rx="${isPaper ? 6 : 12}" fill="${bgFill}" stroke="#CFA962" stroke-width="2.5"/>`,
        // 左右探索星芒火花
        `<path d="M14.5 13 L16 16.5 L19.5 18 L16 19.5 L14.5 23 L13 19.5 L9.5 18 L13 16.5 Z" fill="#FFE39E"/>`,
        `<path d="M49.5 13 L51 16.5 L54.5 18 L51 19.5 L49.5 23 L48 19.5 L44.5 18 L48 16.5 Z" fill="#F2C872"/>`,
        // 笔尖左受光金翼与右背光古铜翼
        `<path d="M32 6.5 L14.5 31.5 L20 50 H32 Z" fill="#F3D896"/>`,
        `<path d="M32 6.5 L49.5 31.5 L44 50 H32 Z" fill="#C99B49"/>`,
        // 笔颈双金环底座
        `<path d="M19.5 50 H44.5 L46.5 57 H17.5 Z" fill="#9E742B"/>`,
        `<rect x="18.5" y="49" width="27" height="3" rx="1" fill="#FCE7B2"/>`,
        // 笔尖中缝演化为灵动负空间问号「?」
        `<line x1="32" y1="6.8" x2="32" y2="16.5" stroke="${bgFill}" stroke-width="2.4"/>`,
        `<path d="M26.2 23.2 C26.2 18.2 38 18.2 38 24.5 C38 28.4 32 29.6 32 34.2" stroke="${bgFill}" stroke-width="4.6" stroke-linecap="round" fill="none"/>`,
        // 问号底部朱砂红墨点呼吸孔
        `<circle cx="32" cy="41.8" r="4.1" fill="#C9261B" stroke="#FFF9EC" stroke-width="1.4"/>`,
        `</svg>`
      ].join("");
    }

    case "L4": {
      // L4 · 微斜展卷报筒章：立体微斜亚麻卷报筒 + 向右展开「学」字报头折页
      const outerBg = isPaper ? "#F6F0E2" : "#1E1611";
      const outerStroke = isPaper ? "#181614" : "#C9A668";
      return [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">`,
        `<rect x="2.5" y="2.5" width="59" height="59" rx="${isPaper ? 4 : 11}" fill="${outerBg}" stroke="${outerStroke}" stroke-width="2.4"/>`,
        // 向右展开的亚麻大报折页（带右下折角）
        `<path d="M20 13 H56 V43.5 L47.5 52 H20 Z" fill="#FCF7EB" stroke="#181614" stroke-width="2" stroke-linejoin="round"/>`,
        `<path d="M47.5 52 V43.5 H56 Z" fill="#D5C5A8" stroke="#181614" stroke-width="1.6" stroke-linejoin="round"/>`,
        // 报头朱砂红双栏线
        `<rect x="25.5" y="17.5" width="25" height="3.2" fill="#962017"/>`,
        // 展开报面上的定制老宋粗体「学」字矢量笔画
        `<path d="M31 23.2 L32.8 26.2 M38 22.6 L39.2 26 M46.2 23 L44.2 26.2" stroke="#181614" stroke-width="2.5" stroke-linecap="round"/>`,
        `<path d="M27.5 27.5 H49.5 V32.2" stroke="#181614" stroke-width="2.7" stroke-linecap="square" stroke-linejoin="miter"/>`,
        `<path d="M32 32 H44 L38.5 36.8 V45.5 H35" stroke="#181614" stroke-width="2.8" stroke-linecap="square" stroke-linejoin="round"/>`,
        `<path d="M28 39.5 H49" stroke="#181614" stroke-width="2.7" stroke-linecap="square"/>`,
        // 左侧微斜 -9 度立体亚麻卷报筒（带黄铜端盖与朱砂腰封）
        `<g transform="rotate(-9 16 33)">`,
        `<rect x="9" y="10" width="13.5" height="45" rx="2.5" fill="#E8DEC8" stroke="#181614" stroke-width="1.8"/>`,
        `<rect x="17.5" y="10.8" width="4.2" height="43.4" fill="#CFC0A3"/>`,
        `<rect x="8.5" y="9.5" width="14.5" height="5" rx="1.4" fill="#DFBC74" stroke="#181614" stroke-width="1.5"/>`,
        `<rect x="8.5" y="50.5" width="14.5" height="5" rx="1.4" fill="#B99149" stroke="#181614" stroke-width="1.5"/>`,
        `<rect x="9" y="25.5" width="13.5" height="13" fill="#962017"/>`,
        `<line x1="11" y1="28.5" x2="20.5" y2="28.5" stroke="#FAF4E6" stroke-width="1.6"/>`,
        `<line x1="11" y1="35.5" x2="20.5" y2="35.5" stroke="#FAF4E6" stroke-width="1.6"/>`,
        `</g>`,
        `</svg>`
      ].join("");
    }

    case "L5":
    default: {
      // L5 · 撞色活字铅块：深炭黑立体倒角活字铅块 + 纯白重磅「学」字 + 右上微错位朱砂问号角标
      return [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">`,
        // 活字铅块立体倒角底座
        `<rect x="3.5" y="11.5" width="49" height="49" rx="7" fill="#141312" stroke="#8F8578" stroke-width="2"/>`,
        `<path d="M5.5 58.5 L10 54 H46 L50.5 58.5" fill="#090808"/>`,
        `<rect x="8.5" y="16.5" width="39" height="39" rx="3.5" fill="#201E1C" stroke="#575048" stroke-width="1.4"/>`,
        // 活字铅块底部校准导槽（Nick）
        `<rect x="22" y="56.5" width="12" height="3.5" rx="1" fill="#C9A86A"/>`,
        // 铅块正中纯白重磅几何「学」字
        `<path d="M19 21.5 L21.2 25.2 M28 20.8 L29.4 25 M37.5 21.5 L35 25.2" stroke="#FFFDF9" stroke-width="3.2" stroke-linecap="round"/>`,
        `<path d="M14.5 27 H41.5 V32.8" stroke="#FFFDF9" stroke-width="3.4" stroke-linecap="square" stroke-linejoin="miter"/>`,
        `<path d="M20.5 32.2 H35 L28.2 38 V49 H23.8" stroke="#FFFDF9" stroke-width="3.6" stroke-linecap="square" stroke-linejoin="round"/>`,
        `<path d="M15 41.2 H41" stroke="#FFFDF9" stroke-width="3.4" stroke-linecap="square"/>`,
        // 右上角微错位朱砂红对话问号角标
        `<path d="M43 3 H56 C58.8 3 61 5.2 61 8 V21 C61 23.8 58.8 26 56 26 H44 L38.5 29.5 V22.5 C37.6 21.5 37 20.1 37 18.5 V8 C37 5.2 39.2 3 42 3 Z" fill="#CC271B" stroke="#FFFDF9" stroke-width="2.2" stroke-linejoin="round"/>`,
        `<path d="M45.6 10.6 C45.6 7.8 52.6 7.8 52.6 11.4 C52.6 13.6 49.1 14.3 49.1 16.6" stroke="#FFFDF9" stroke-width="2.8" stroke-linecap="round" fill="none"/>`,
        `<circle cx="49.1" cy="20.8" r="1.7" fill="#FFFDF9"/>`,
        `</svg>`
      ].join("");
    }
  }
}

export function buildBrandLogoDataUri(key: BrandLogoKey): string {
  const svg = buildBrandLogoSvgMarkup(key, "favicon");
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * 0ms 同步更新真实浏览器标签栏 Favicon 与纯五字标题「今天学点啥」
 */
export function syncBrowserBrandIdentity(key: BrandLogoKey): void {
  if (typeof document === "undefined") return;
  if (document.title !== "今天学点啥") {
    document.title = "今天学点啥";
  }
  const uri = buildBrandLogoDataUri(key);
  let link = document.querySelector<HTMLLinkElement>("link#siteFavicon, link[rel='icon']");
  if (!link) {
    link = document.createElement("link");
    link.id = "siteFavicon";
    link.rel = "icon";
    document.head.appendChild(link);
  }
  link.type = "image/svg+xml";
  link.href = uri;
}

export interface BrandLogoSvgProps {
  logoKey: BrandLogoKey;
  size?: number;
  mode?: "favicon" | "display" | "paper";
  className?: string;
  style?: React.CSSProperties;
}

/**
 * React 内联矢量品牌徽标组件（支持 96px 高精展示、16px 仿真标签栏与浅色报头印鉴）
 */
export const BrandLogoSvg: React.FC<BrandLogoSvgProps> = ({
  logoKey,
  size = 36,
  mode = "display",
  className,
  style
}) => {
  const uid = useId().replace(/:/g, "");
  const isPaper = mode === "paper";

  if (logoKey === "L1") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        className={className}
        style={{ flexShrink: 0, display: "block", ...style }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`l1g-${uid}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#A6241A" />
            <stop offset="100%" stopColor="#851A12" />
          </linearGradient>
        </defs>
        <path
          d="M5 4 H45 L48 7.2 L50.8 4 H59 C59.6 4 60 4.4 60 5 V43 L56.8 45.5 L60 48.2 V59 C60 59.6 59.6 60 59 60 H19 L16.5 57 L14 60 H5 C4.4 60 4 59.6 4 59 V21 L7.2 18.5 L4 16 V5 C4 4.4 4.4 4 5 4 Z"
          fill={`url(#l1g-${uid})`}
        />
        <path
          d="M9 9 H39 M44 9 H55 V38 M55 43 V55 H24 M19 55 H9 V26 M9 21 V9"
          stroke="#FAF4E6"
          strokeWidth="2"
          strokeLinecap="square"
        />
        <path
          d="M14 25.5 L32 12.5 L50 25.5"
          stroke="#FAF4E6"
          strokeWidth="4.2"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        <path d="M23.5 24 H40.5" stroke="#FAF4E6" strokeWidth="3.2" strokeLinecap="square" />
        <path
          d="M20 30.5 H44 L38.5 36"
          stroke="#FAF4E6"
          strokeWidth="3.1"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        <path d="M13.5 38.5 L27.5 42 V51.5 L13.5 48 Z" fill="#FAF4E6" />
        <path d="M50.5 38.5 L36.5 42 V51.5 L50.5 48 Z" fill="#FAF4E6" />
        <path d="M32 34.5 V52.5" stroke="#FAF4E6" strokeWidth="3.6" strokeLinecap="square" />
        <path d="M23 44.5 H41" stroke="#FAF4E6" strokeWidth="3" strokeLinecap="square" />
      </svg>
    );
  }

  if (logoKey === "L2") {
    const bgFill = isPaper ? "#1D1713" : "#16120E";
    const rimColor = isPaper ? "#962017" : "#D8B774";
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        className={className}
        style={{ flexShrink: 0, display: "block", ...style }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`l2sh-${uid}`} x1="12" y1="11" x2="52" y2="25" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#278E5D" />
            <stop offset="55%" stopColor="#1B6E47" />
            <stop offset="100%" stopColor="#104A2F" />
          </linearGradient>
          <linearGradient id={`l2bm-${uid}`} x1="32" y1="27" x2="32" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFEAAB" />
            <stop offset="100%" stopColor="#EEB952" />
          </linearGradient>
        </defs>
        <rect
          x="2.5"
          y="2.5"
          width="59"
          height="59"
          rx={isPaper ? 6 : 12}
          fill={bgFill}
          stroke={rimColor}
          strokeWidth="2.6"
        />
        <rect x="25" y="7.5" width="14" height="3.5" rx="1" fill="#E8C985" />
        <path d="M16.5 11 H47.5 L53.5 25 H10.5 Z" fill={`url(#l2sh-${uid})`} />
        <path d="M19.5 13 H25.5 L22 22.8 H16 Z" fill="#BFF8DA" fillOpacity="0.72" />
        <rect x="9.5" y="24" width="45" height="3.2" rx="1.2" fill="#E2C078" />
        <path d="M15 27.2 H49 L56 46.5 L32 54.5 L8 46.5 Z" fill={`url(#l2bm-${uid})`} />
        <path d="M27 27.2 A5 5 0 0 0 37 27.2 Z" fill="#FFFDF6" />
        <line
          x1="48"
          y1="27.5"
          x2="48"
          y2="35.2"
          stroke="#E8C985"
          strokeWidth="2"
          strokeDasharray="2 1.6"
        />
        <circle cx="48" cy="37.4" r="2.3" fill="#F5D996" />
        <path d="M8 40.8 L30.6 47.2 V56.2 L8 49.8 Z" fill="#FFFBF2" />
        <path d="M56 40.8 L33.4 47.2 V56.2 L56 49.8 Z" fill="#F2E6CE" />
        <path
          d="M12.5 45.2 L27.5 49.4 M51.5 45.2 L36.5 49.4"
          stroke="#962017"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (logoKey === "L3") {
    const bgFill = isPaper ? "#191715" : "#13171F";
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        className={className}
        style={{ flexShrink: 0, display: "block", ...style }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`l3l-${uid}`} x1="16" y1="8" x2="32" y2="50" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F9E4AC" />
            <stop offset="100%" stopColor="#DDAFD4" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect
          x="2.5"
          y="2.5"
          width="59"
          height="59"
          rx={isPaper ? 6 : 12}
          fill={bgFill}
          stroke="#CFA962"
          strokeWidth="2.5"
        />
        <path d="M14.5 13 L16 16.5 L19.5 18 L16 19.5 L14.5 23 L13 19.5 L9.5 18 L13 16.5 Z" fill="#FFE39E" />
        <path d="M49.5 13 L51 16.5 L54.5 18 L51 19.5 L49.5 23 L48 19.5 L44.5 18 L48 16.5 Z" fill="#F2C872" />
        <path d="M32 6.5 L14.5 31.5 L20 50 H32 Z" fill="#F3D896" />
        <path d="M32 6.5 L14.5 31.5 L20 50 H32 Z" fill={`url(#l3l-${uid})`} fillOpacity="0.25" />
        <path d="M32 6.5 L49.5 31.5 L44 50 H32 Z" fill="#C99B49" />
        <path d="M19.5 50 H44.5 L46.5 57 H17.5 Z" fill="#9E742B" />
        <rect x="18.5" y="49" width="27" height="3" rx="1" fill="#FCE7B2" />
        <line x1="32" y1="6.8" x2="32" y2="16.5" stroke={bgFill} strokeWidth="2.4" />
        <path
          d="M26.2 23.2 C26.2 18.2 38 18.2 38 24.5 C38 28.4 32 29.6 32 34.2"
          stroke={bgFill}
          strokeWidth="4.6"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="32" cy="41.8" r="4.1" fill="#C9261B" stroke="#FFF9EC" strokeWidth="1.4" />
      </svg>
    );
  }

  if (logoKey === "L4") {
    const outerBg = isPaper ? "#F6F0E2" : "#1E1611";
    const outerStroke = isPaper ? "#181614" : "#C9A668";
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        className={className}
        style={{ flexShrink: 0, display: "block", ...style }}
        aria-hidden="true"
      >
        <rect
          x="2.5"
          y="2.5"
          width="59"
          height="59"
          rx={isPaper ? 4 : 11}
          fill={outerBg}
          stroke={outerStroke}
          strokeWidth="2.4"
        />
        <path
          d="M20 13 H56 V43.5 L47.5 52 H20 Z"
          fill="#FCF7EB"
          stroke="#181614"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M47.5 52 V43.5 H56 Z"
          fill="#D5C5A8"
          stroke="#181614"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <rect x="25.5" y="17.5" width="25" height="3.2" fill="#962017" />
        <path
          d="M31 23.2 L32.8 26.2 M38 22.6 L39.2 26 M46.2 23 L44.2 26.2"
          stroke="#181614"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M27.5 27.5 H49.5 V32.2"
          stroke="#181614"
          strokeWidth="2.7"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        <path
          d="M32 32 H44 L38.5 36.8 V45.5 H35"
          stroke="#181614"
          strokeWidth="2.8"
          strokeLinecap="square"
          strokeLinejoin="round"
        />
        <path d="M28 39.5 H49" stroke="#181614" strokeWidth="2.7" strokeLinecap="square" />
        <g transform="rotate(-9 16 33)">
          <rect
            x="9"
            y="10"
            width="13.5"
            height="45"
            rx="2.5"
            fill="#E8DEC8"
            stroke="#181614"
            strokeWidth="1.8"
          />
          <rect x="17.5" y="10.8" width="4.2" height="43.4" fill="#CFC0A3" />
          <rect
            x="8.5"
            y="9.5"
            width="14.5"
            height="5"
            rx="1.4"
            fill="#DFBC74"
            stroke="#181614"
            strokeWidth="1.5"
          />
          <rect
            x="8.5"
            y="50.5"
            width="14.5"
            height="5"
            rx="1.4"
            fill="#B99149"
            stroke="#181614"
            strokeWidth="1.5"
          />
          <rect x="9" y="25.5" width="13.5" height="13" fill="#962017" />
          <line x1="11" y1="28.5" x2="20.5" y2="28.5" stroke="#FAF4E6" strokeWidth="1.6" />
          <line x1="11" y1="35.5" x2="20.5" y2="35.5" stroke="#FAF4E6" strokeWidth="1.6" />
        </g>
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      style={{ flexShrink: 0, display: "block", ...style }}
      aria-hidden="true"
    >
      <rect
        x="3.5"
        y="11.5"
        width="49"
        height="49"
        rx="7"
        fill="#141312"
        stroke="#8F8578"
        strokeWidth="2"
      />
      <path d="M5.5 58.5 L10 54 H46 L50.5 58.5" fill="#090808" />
      <rect
        x="8.5"
        y="16.5"
        width="39"
        height="39"
        rx="3.5"
        fill="#201E1C"
        stroke="#575048"
        strokeWidth="1.4"
      />
      <rect x="22" y="56.5" width="12" height="3.5" rx="1" fill="#C9A86A" />
      <path
        d="M19 21.5 L21.2 25.2 M28 20.8 L29.4 25 M37.5 21.5 L35 25.2"
        stroke="#FFFDF9"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M14.5 27 H41.5 V32.8"
        stroke="#FFFDF9"
        strokeWidth="3.4"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M20.5 32.2 H35 L28.2 38 V49 H23.8"
        stroke="#FFFDF9"
        strokeWidth="3.6"
        strokeLinecap="square"
        strokeLinejoin="round"
      />
      <path d="M15 41.2 H41" stroke="#FFFDF9" strokeWidth="3.4" strokeLinecap="square" />
      <path
        d="M43 3 H56 C58.8 3 61 5.2 61 8 V21 C61 23.8 58.8 26 56 26 H44 L38.5 29.5 V22.5 C37.6 21.5 37 20.1 37 18.5 V8 C37 5.2 39.2 3 42 3 Z"
        fill="#CC271B"
        stroke="#FFFDF9"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M45.6 10.6 C45.6 7.8 52.6 7.8 52.6 11.4 C52.6 13.6 49.1 14.3 49.1 16.6"
        stroke="#FFFDF9"
        strokeWidth="2.8"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="49.1" cy="20.8" r="1.7" fill="#FFFDF9" />
    </svg>
  );
};

export interface BrandLogoPickerModalProps {
  open: boolean;
  activeLogo: BrandLogoKey;
  onSelectLogo: (key: BrandLogoKey) => void;
  onClose: () => void;
}

/**
 * 《「今天学点啥」5 款品牌 Logo 实机选型对比看板》零滚动条全视口模态层
 */
export const BrandLogoPickerModal: React.FC<BrandLogoPickerModalProps> = ({
  open,
  activeLogo,
  onSelectLogo,
  onClose
}) => {
  const [rendered, setRendered] = useState<boolean>(open);
  const [closing, setClosing] = useState<boolean>(false);

  useEffect(() => {
    if (open) {
      setClosing(false);
      setRendered(true);
      return;
    }
    if (rendered) {
      setClosing(true);
      const timer = window.setTimeout(() => {
        setRendered(false);
        setClosing(false);
      }, 180);
      return () => window.clearTimeout(timer);
    }
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  if (!rendered || typeof document === "undefined") return null;

  const activeSpec = BRAND_LOGO_SPECS[activeLogo];

  return ReactDOM.createPortal(
    <div
      className={`logo-picker-backdrop${closing ? " is-closing" : " is-open"}`}
      id="brandLogoPickerModal"
      role="dialog"
      aria-modal="true"
      aria-hidden={closing}
      aria-labelledby="logoPickerBoardHeading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="logo-picker-sheet" onClick={(e) => e.stopPropagation()}>
        <header className="logo-picker-header">
          <div className="logo-picker-title-wrap">
            <h2 className="logo-picker-title" id="logoPickerBoardHeading">
              「今天学点啥」5 款品牌 Logo 实机选型对比看板
            </h2>
            <p className="logo-picker-subtitle">
              点选任意方案即刻 0ms 同步更换浏览器真实顶部标签栏图标与报头印鉴（自动记忆于本地并支持 ?logo=L1..L5）
            </p>
          </div>

          <div className="logo-picker-head-actions">
            <span className="logo-picker-live-pill">
              <BrandLogoSvg logoKey={activeLogo} size={18} mode="favicon" />
              <span>
                当前生效：{activeSpec.key} · {activeSpec.name}
              </span>
            </span>
            <button
              type="button"
              className="logo-picker-close-btn"
              id="btnCloseLogoPicker"
              onClick={onClose}
            >
              关闭看板 [Esc]
            </button>
          </div>
        </header>

        <div className="logo-specimen-grid" role="radiogroup" aria-label="选择品牌徽标款式">
          {BRAND_LOGO_ORDER.map((code) => {
            const spec = BRAND_LOGO_SPECS[code];
            const isSelected = code === activeLogo;
            return (
              <div
                key={code}
                className={`logo-specimen-col${isSelected ? " is-selected" : ""}`}
                data-logo-specimen={code}
                role="radio"
                aria-checked={isSelected}
                tabIndex={0}
                onClick={() => onSelectLogo(code)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectLogo(code);
                  }
                }}
              >
                {/* 栏头：代号 + 名称 + 状态签 */}
                <div className="logo-col-head">
                  <div className="logo-col-title-row">
                    <span className={`logo-code-stamp${isSelected ? " is-active" : ""}`}>
                      {spec.key}
                    </span>
                    <h3 className="logo-col-name">{spec.name}</h3>
                  </div>
                  <div className="logo-col-meta-row">
                    <span className="logo-concept-tag">{spec.conceptTag}</span>
                    <span className="logo-swatches" aria-hidden="true">
                      {spec.palette.map((hex) => (
                        <i key={hex} style={{ backgroundColor: hex }} />
                      ))}
                    </span>
                  </div>
                </div>

                {/* ① 高清徽标大图（96x96 光学网格标尺台） */}
                <div className="logo-stage-hero">
                  <div className="logo-hero-plinth">
                    <BrandLogoSvg logoKey={code} size={96} mode="display" />
                  </div>
                  <span className="logo-band-caption">① 96px 高清原图结构与负空间</span>
                </div>

                {/* ② 1:1 仿真深色 Chrome 浏览器标签栏（真实 16x16px 图标 + 纯五字标题） */}
                <div className="logo-stage-chrome">
                  <div className="chrome-dark-strip" aria-label={`${spec.name} 16px 浏览器标签预览`}>
                    <div className="chrome-window-dots" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </div>
                    <div className="chrome-active-tab">
                      <BrandLogoSvg logoKey={code} size={16} mode="favicon" />
                      <span className="chrome-tab-title">今天学点啥</span>
                      <svg
                        className="chrome-tab-close"
                        width="10"
                        height="10"
                        viewBox="0 0 12 12"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        aria-hidden="true"
                      >
                        <line x1="3" y1="3" x2="9" y2="9" />
                        <line x1="9" y1="3" x2="3" y2="9" />
                      </svg>
                    </div>
                    <div className="chrome-newtab-plus" aria-hidden="true">
                      +
                    </div>
                  </div>

                  <div className="chrome-light-strip" aria-hidden="true">
                    <div className="chrome-light-tab">
                      <BrandLogoSvg logoKey={code} size={16} mode="favicon" />
                      <span className="chrome-light-title">今天学点啥</span>
                      <span className="chrome-light-x">×</span>
                    </div>
                  </div>
                  <span className="logo-band-caption">② 1:1 浏览器深/浅色标签栏（16px 实寸）</span>
                </div>

                {/* ③ 浅色亚麻纸面报头印鉴预览 */}
                <div className="logo-stage-masthead">
                  <div className="mini-paper-masthead">
                    <div className="mini-masthead-row">
                      <span className="mini-masthead-wordmark">今 天 学 点 啥</span>
                      <BrandLogoSvg logoKey={code} size={28} mode="paper" />
                    </div>
                    <div className="mini-masthead-rule" />
                  </div>
                  <span className="logo-band-caption">③ 浅色亚麻报头印鉴落版预览</span>
                </div>

                {/* 设计说明与一键切换动作 */}
                <div className="logo-col-foot">
                  <p className="logo-col-desc">{spec.desc}</p>
                  <button
                    type="button"
                    className={`logo-pick-action-btn${isSelected ? " is-current" : ""}`}
                    data-pick-logo-btn={code}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectLogo(code);
                    }}
                  >
                    {isSelected ? `当前已挂载（${code}）` : `立即换用 ${code} · ${spec.shortName}`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>,
    document.body
  );
};
