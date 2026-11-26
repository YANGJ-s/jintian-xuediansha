import React, { useEffect, useState } from "react";
import type {
  AuthMeResponse,
  BrandLogoKey,
  EditionCode,
  SubSpreadType,
  TopicCategory
} from "../数据类型/专刊契约";
import {
  BRAND_LOGO_ORDER,
  BRAND_LOGO_SPECS,
  BrandLogoSvg
} from "../样式与资源/品牌徽标库";
import {
  ArrowRightIcon,
  CrossMarkIcon,
  ExtLinkIcon,
  StudyDrawerIcon
} from "../样式与资源/内联矢量印章与图标";
import { EDITION_ORDER } from "../状态管理/专刊数据适配器";
import { getCategoryUiCopy } from "../状态管理/课题分类文案字典";

export interface MobileThumbDockAndSheetProps {
  activeEdition: EditionCode;
  activeSubType: SubSpreadType;
  topicCategory: TopicCategory;
  cleanTopicName: string;
  sampleSize: number;
  brandLogo: BrandLogoKey;
  authState: AuthMeResponse | null;
  isMobileViewport: boolean;
  onJumpEdition: (ed: EditionCode) => void;
  onToggleDossierRoom: () => void;
  onSelectBrandLogo: (key: BrandLogoKey) => void;
  onOpenLogoPicker: () => void;
  onLoginDemoJudge: () => void;
  onLogout: () => void;
  onToggleRollPicker: () => void;
  onReplayIntro: () => void;
  onToggleOrient: () => void;
  aiAskOpen: boolean;
  onToggleAiAsk: () => void;
}

export const MobileThumbDockAndSheet: React.FC<MobileThumbDockAndSheetProps> = ({
  activeEdition,
  activeSubType,
  topicCategory,
  cleanTopicName,
  sampleSize,
  brandLogo,
  authState,
  isMobileViewport,
  onJumpEdition,
  onToggleDossierRoom,
  onSelectBrandLogo,
  onOpenLogoPicker,
  onLoginDemoJudge,
  onLogout,
  onToggleRollPicker,
  onReplayIntro,
  onToggleOrient,
  aiAskOpen,
  onToggleAiAsk
}) => {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetRendered, setSheetRendered] = useState(false);
  const [sheetClosing, setSheetClosing] = useState(false);

  const openSheet = () => {
    setSheetClosing(false);
    setSheetRendered(true);
    requestAnimationFrame(() => {
      setSheetOpen(true);
    });
  };

  const closeSheet = () => {
    setSheetOpen(false);
    setSheetClosing(true);
  };

  useEffect(() => {
    if (!sheetClosing) return;
    const t = window.setTimeout(() => {
      setSheetRendered(false);
      setSheetClosing(false);
    }, 220);
    return () => window.clearTimeout(t);
  }, [sheetClosing]);

  useEffect(() => {
    if (!sheetRendered) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeSheet();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [sheetRendered]);

  const copy = getCategoryUiCopy(topicCategory, cleanTopicName);
  const tabLabels = copy.editionPortraitTabs;
  const activeIdx = Math.max(0, EDITION_ORDER.indexOf(activeEdition));
  const isAuthed = Boolean(authState?.authenticated && authState.user);
  const isDossierOpen = activeSubType === "dossier-room";

  return (
    <>
      <nav
        className="mobile-thumb-dock"
        id="mobileThumbDock"
        aria-label="早报版次与书房工具导航栏"
        data-no-swipe="1"
      >
        <div
          className="mobile-dock-tabs"
          style={{ ["--active-ed-idx" as string]: String(activeIdx) }}
        >
          <span
            className={`mobile-dock-slider${activeSubType ? " is-sub-muted" : ""}`}
            aria-hidden="true"
          />
          {EDITION_ORDER.map((code) => {
            const isActive = code === activeEdition && !activeSubType;
            const isParentOfSub = code === activeEdition && Boolean(activeSubType);
            return (
              <button
                key={code}
                type="button"
                className={`mobile-dock-tab-btn${isActive ? " is-active" : ""}${
                  isParentOfSub ? " is-parent-ed" : ""
                }`}
                data-edition-jump={code}
                aria-current={isActive ? "page" : undefined}
                onClick={() => {
                  if (sheetOpen) closeSheet();
                  onJumpEdition(code);
                }}
              >
                <span className="mobile-dock-idx">{code}</span>
                <span className="mobile-dock-txt">{tabLabels[code]}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className={`mobile-dock-more-btn${sheetOpen ? " is-open" : ""}${
            isAuthed ? " is-authed" : ""
          }`}
          id="btnMobileToolsSheet"
          aria-expanded={sheetOpen}
          aria-haspopup="dialog"
          aria-label="打开书房工具与设置抽屉"
          onClick={() => {
            if (sheetOpen) closeSheet();
            else openSheet();
          }}
        >
          <StudyDrawerIcon size={15} />
          <span className="mobile-dock-txt">书房</span>
          {isAuthed && <span className="mobile-dock-auth-dot" aria-hidden="true" />}
        </button>
      </nav>

      {sheetRendered && (
        <div
          className={`mobile-tools-sheet-backdrop${sheetOpen && !sheetClosing ? " is-open" : ""}${
            sheetClosing ? " is-closing" : ""
          }`}
          id="mobileToolsSheetModal"
          role="dialog"
          aria-modal="true"
          aria-label="书房工具与早报选项"
          data-no-swipe="1"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeSheet();
          }}
        >
          <section className="mobile-tools-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="mobile-sheet-grabber" aria-hidden="true" />

            <header className="mobile-sheet-head">
              <div className="mobile-sheet-title-group">
                <BrandLogoSvg logoKey={brandLogo} size={24} mode="paper" />
                <div>
                  <h2 className="mobile-sheet-title">书房工具箱 · 今天学点啥</h2>
                  <p className="mobile-sheet-sub">
                    当前课题：{cleanTopicName}（共 {sampleSize} 篇知乎真帖）
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="mobile-sheet-close-btn"
                aria-label="关闭书房工具抽屉"
                onClick={closeSheet}
              >
                <CrossMarkIcon />
                <span>收起</span>
              </button>
            </header>

            <div className="mobile-sheet-body">
              {/* 0. 问总编 · 知乎直答 AI 追问 */}
              <button
                type="button"
                className={`mobile-sheet-action-row is-featured${aiAskOpen ? " is-active" : ""}`}
                onClick={() => {
                  closeSheet();
                  onToggleAiAsk();
                }}
              >
                <div className="mobile-sheet-row-main">
                  <span className="mobile-sheet-row-title">
                    {aiAskOpen ? "收起报角批注签 · 问总编" : "问总编 · AI 追问（知乎直答）"}
                  </span>
                  <span className="mobile-sheet-row-desc">
                    自动带入当前课题与五维条件，回答附带可点击知乎原帖角标
                  </span>
                </div>
                <span className="mobile-sheet-row-badge">
                  <span>AI 追问</span>
                  <ArrowRightIcon />
                </span>
              </button>

              {/* 1. 查看当前课题全部 N 篇知乎原帖库 */}
              <button
                type="button"
                className={`mobile-sheet-action-row is-featured${isDossierOpen ? " is-active" : ""}`}
                onClick={() => {
                  closeSheet();
                  onToggleDossierRoom();
                }}
              >
                <div className="mobile-sheet-row-main">
                  <span className="mobile-sheet-row-title">
                    {isDossierOpen
                      ? "返回当前早报正文版面"
                      : `翻阅全部 ${sampleSize} 篇知乎真实原帖存根`}
                  </span>
                  <span className="mobile-sheet-row-desc">
                    每条结论均有真实答主出处与原帖直跳核验
                  </span>
                </div>
                <span className="mobile-sheet-row-badge num-tab">
                  <span>{isDossierOpen ? "返回" : `${sampleSize} 篇`}</span>
                  <ArrowRightIcon />
                </span>
              </button>

              {/* 2. 评委免密体验专席登录 / 当前身份状态 */}
              <div className="mobile-sheet-group">
                <div className="mobile-sheet-group-head">
                  <span>学习进度同步与评委体验专席</span>
                  <span className="num-tab">HttpOnly 隔离会话</span>
                </div>
                {isAuthed && authState?.user ? (
                  <div className="mobile-sheet-auth-card">
                    <div className="mobile-sheet-auth-info">
                      <strong>已登录：{authState.user.displayName}</strong>
                      <span>{authState.user.headline || "定制条件与打卡记录已自动同步"}</span>
                    </div>
                    <button
                      type="button"
                      className="action-btn"
                      onClick={() => {
                        closeSheet();
                        onLogout();
                      }}
                    >
                      退出登录
                    </button>
                  </div>
                ) : (
                  <div className="mobile-sheet-dual-btns">
                    <button
                      type="button"
                      className="mobile-sheet-btn is-primary"
                      onClick={() => {
                        closeSheet();
                        onLoginDemoJudge();
                      }}
                    >
                      <span>评委免密体验专席</span>
                    </button>
                    <a
                      href="/api/auth/zhihu/login"
                      className="mobile-sheet-btn"
                      style={{ textDecoration: "none" }}
                    >
                      <span>知乎账号授权登录</span>
                      <ExtLinkIcon />
                    </a>
                  </div>
                )}
              </div>

              {/* 3. 切换品牌印鉴徽标（L1–L5） */}
              <div className="mobile-sheet-group">
                <div className="mobile-sheet-group-head">
                  <span>切换报头与标签栏朱砂印鉴（L1–L5）</span>
                  <button
                    type="button"
                    className="crumb-link-btn"
                    onClick={() => {
                      closeSheet();
                      onOpenLogoPicker();
                    }}
                  >
                    全屏对比看板 ▸
                  </button>
                </div>
                <div className="mobile-sheet-logo-strip" role="radiogroup" aria-label="选择品牌印鉴徽标">
                  {BRAND_LOGO_ORDER.map((code) => {
                    const spec = BRAND_LOGO_SPECS[code];
                    const selected = code === brandLogo;
                    return (
                      <button
                        key={code}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`mobile-logo-chip${selected ? " is-selected" : ""}`}
                        onClick={() => onSelectBrandLogo(code)}
                      >
                        <BrandLogoSvg logoKey={code} size={26} mode="paper" />
                        <span className="mobile-logo-chip-code">{code}</span>
                        <span className="mobile-logo-chip-name">{spec.shortName}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4. 进入 3D 刊筒选卷台 / 重播 3D 展卷开场 */}
              <div className="mobile-sheet-group">
                <div className="mobile-sheet-group-head">
                  <span>3D 胡桃木书桌刊筒与展卷仪式</span>
                  <span>WebGL 零常驻功耗</span>
                </div>
                <div className="mobile-sheet-dual-btns">
                  <button
                    type="button"
                    className="mobile-sheet-btn"
                    onClick={() => {
                      closeSheet();
                      onToggleRollPicker();
                    }}
                  >
                    <span>进入 3D 刊筒选卷台</span>
                  </button>
                  <button
                    type="button"
                    className="mobile-sheet-btn"
                    onClick={() => {
                      closeSheet();
                      onReplayIntro();
                    }}
                  >
                    <span>重播 3D 展卷开场</span>
                  </button>
                </div>
              </div>

              {/* 5. 切换回电脑双页对开预览 */}
              <button
                type="button"
                className="mobile-sheet-action-row"
                onClick={() => {
                  closeSheet();
                  onToggleOrient();
                }}
              >
                <div className="mobile-sheet-row-main">
                  <span className="mobile-sheet-row-title">
                    {isMobileViewport ? "切换电脑双页对开预览" : "切回电脑横版双页对开大报"}
                  </span>
                  <span className="mobile-sheet-row-desc">
                    {isMobileViewport
                      ? "供平板横屏或想预览全幅三栏大报版式的读者切换"
                      : "展开 1380×810 全幅亚麻新闻纸双页对开版面"}
                  </span>
                </div>
                <span className="mobile-sheet-row-badge">
                  <span>双页版</span>
                  <ArrowRightIcon />
                </span>
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
};
