import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import type {
  AnimDirection,
  AuthMeResponse,
  BrandLogoKey,
  CursorCompanionMode,
  EditionCode,
  OrientMode,
  SubSpreadType,
  TopicCategory
} from "../数据类型/专刊契约";
import { GlobalSvgDefsAndLinenOverlay } from "../样式与资源/内联矢量印章与图标";
import { DogEarCurlButtons, MarginFileTabs } from "./书口牛皮索引签与折角";
import { BackClipAndDossierBag } from "./回形针回退与原声存根袋";
import { RealisticDeskPropsLayer } from "./写实桌面双器物层";
import { MobileThumbDockAndSheet } from "./移动端工具抽屉与导航坞";
import { CURSOR_MODE_LABELS, CursorFourModesCanvas } from "./鼠标四态动画画布";

const THREE_REVISION = "160";
export const THREE_ENGINE_VERSION = `r${THREE_REVISION}`;

const LazyBrandLogoPickerModal = React.lazy(() =>
  import("../样式与资源/品牌徽标选型看板").then((m) => ({ default: m.BrandLogoPickerModal }))
);

export interface WalnutDeskStageProps {
  orient: OrientMode;
  onToggleOrient: () => void;
  cursorMode: CursorCompanionMode;
  onChangeCursorMode: (mode: CursorCompanionMode) => void;
  brandLogo: BrandLogoKey;
  logoPickerOpen: boolean;
  onOpenLogoPicker: () => void;
  onCloseLogoPicker: () => void;
  onSelectBrandLogo: (key: BrandLogoKey) => void;
  rollPickerActive: boolean;
  introPlaying: boolean;
  onToggleRollPicker: () => void;
  onReplayIntro: () => void;
  isHovering3DInteractive: boolean;
  onHoverPropChange: (hovering: boolean) => void;
  sampleSize: number;
  cleanTopicName: string;
  topicCategory: TopicCategory;
  activeEdition: EditionCode;
  activeSubType: SubSpreadType;
  hasHistory: boolean;
  animDir: AnimDirection;
  animSeq: number;
  authState: AuthMeResponse | null;
  onLoginDemoJudge: () => void;
  onLogout: () => void;
  toastMessage: string;
  onJumpEdition: (ed: EditionCode) => void;
  onFlipPrevNext: (delta: -1 | 1) => void;
  onToggleDossierRoom: () => void;
  onGoBack: () => void;
  aiAskOpen: boolean;
  onToggleAiAsk: () => void;
  deskRef: React.RefObject<HTMLDivElement>;
  scaleSlotRef: React.RefObject<HTMLDivElement>;
  tiltStageRef: React.RefObject<HTMLDivElement>;
  rigRef: React.RefObject<HTMLDivElement>;
  sheetRef: React.RefObject<HTMLElement>;
  desk3DLayer: React.ReactNode;
  children: React.ReactNode;
}

export const WalnutDeskStage: React.FC<WalnutDeskStageProps> = ({
  orient,
  onToggleOrient,
  cursorMode,
  onChangeCursorMode,
  brandLogo,
  logoPickerOpen,
  onOpenLogoPicker,
  onCloseLogoPicker,
  onSelectBrandLogo,
  rollPickerActive,
  introPlaying,
  onToggleRollPicker,
  onReplayIntro,
  isHovering3DInteractive,
  onHoverPropChange,
  sampleSize,
  cleanTopicName,
  topicCategory,
  activeEdition,
  activeSubType,
  hasHistory,
  animDir,
  animSeq,
  authState,
  onLoginDemoJudge,
  onLogout,
  toastMessage,
  onJumpEdition,
  onFlipPrevNext,
  onToggleDossierRoom,
  onGoBack,
  aiAskOpen,
  onToggleAiAsk,
  deskRef,
  scaleSlotRef,
  tiltStageRef,
  rigRef,
  sheetRef,
  desk3DLayer,
  children
}) => {
  const [cursorMenuOpen, setCursorMenuOpen] = useState(false);
  const [authMenuOpen, setAuthMenuOpen] = useState(false);
  const [logoModalEverOpened, setLogoModalEverOpened] = useState(logoPickerOpen);
  const [narrowLabel, setNarrowLabel] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth <= 768 : false
  );

  useEffect(() => {
    if (logoPickerOpen && !logoModalEverOpened) {
      setLogoModalEverOpened(true);
    }
  }, [logoPickerOpen, logoModalEverOpened]);

  useEffect(() => {
    if (!cursorMenuOpen && !authMenuOpen) return;
    const onEscMenu = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setCursorMenuOpen(false);
        setAuthMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onEscMenu, true);
    return () => window.removeEventListener("keydown", onEscMenu, true);
  }, [cursorMenuOpen, authMenuOpen]);

  const swipeStartRef = useRef<{
    x: number;
    y: number;
    t: number;
    blocked: boolean;
  } | null>(null);

  const isPortrait = orient === "portrait";
  const pinholeCount = isPortrait ? 11 : 13;

  const updateScaleLayout = useCallback(() => {
    const slot = scaleSlotRef.current;
    const rig = rigRef.current;
    if (!slot || !rig) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setNarrowLabel(vw <= 640);
    setIsMobileViewport(vw <= 768);

    // 真机移动视口（vw <= 768px）下的竖版早报：解除 375x775 缩微死框，100vw x 100dvh 满幅原生排布
    if (isPortrait && vw <= 768) {
      slot.style.width = "100%";
      slot.style.height = "100%";
      rig.style.transform = "none";
      return;
    }

    // 桌面端「手机竖版预览」或「电脑横版双页大报」
    const baseW = isPortrait ? 404 : 1389;
    const baseH = isPortrait ? 812 : 819;

    const horizReserve = isPortrait ? 32 : Math.max(216, Math.round(vw * 0.168));
    const vertReserve = isPortrait ? 92 : Math.max(98, Math.round(vh * 0.124));

    const availW = Math.max(160, vw - horizReserve);
    const availH = Math.max(180, vh - vertReserve);

    const maxAllowedScale = isPortrait ? 1.03 : 1.1;
    const rawScale = Math.min(availW / baseW, availH / baseH, maxAllowedScale);
    const scale = Math.max(0.22, rawScale);

    slot.style.width = `${Math.round(baseW * scale)}px`;
    slot.style.height = `${Math.round(baseH * scale)}px`;
    const shiftX = !isPortrait && vw > 960 ? Math.round(-6 * scale) : 0;
    const shiftY = isPortrait
      ? Math.round(-12 * scale)
      : Math.round((vh < 800 ? -8 : -2) * scale);
    rig.style.transform = `translate(${shiftX}px, ${shiftY}px) scale(${scale.toFixed(4)})`;
  }, [isPortrait, rigRef, scaleSlotRef]);

  useEffect(() => {
    updateScaleLayout();
    window.addEventListener("resize", updateScaleLayout);
    return () => window.removeEventListener("resize", updateScaleLayout);
  }, [updateScaleLayout]);

  // 守护书桌可见性与内联残余状态：当不在开场动画与选卷态时，确保报纸可见且无残余隐藏状态
  useEffect(() => {
    if (introPlaying || rollPickerActive) return;
    const desk = deskRef.current;
    if (desk) {
      desk.classList.remove(
        "is-booting",
        "is-intro-playing",
        "is-intro-handoff",
        "is-roll-picker",
        "is-sheet-landing"
      );
      desk.classList.add("is-sheet-visible");
    }
    if (scaleSlotRef.current) {
      scaleSlotRef.current.style.opacity = "";
    }
    if (tiltStageRef.current) {
      tiltStageRef.current.style.transform = "";
    }
  }, [deskRef, introPlaying, orient, rollPickerActive, scaleSlotRef, tiltStageRef]);

  // 手机/竖版早报区原生左右轻滑翻版（避开输入框、底部导航坞与横向滚动区）
  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      if (!isPortrait || e.touches.length !== 1) {
        swipeStartRef.current = null;
        return;
      }
      const touch = e.touches[0];
      // 预留系统侧滑返回安全区
      if (touch.clientX < 18 || touch.clientX > window.innerWidth - 18) {
        swipeStartRef.current = null;
        return;
      }
      let blocked = false;
      let node = e.target as HTMLElement | null;
      while (node && node !== e.currentTarget) {
        const tag = node.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          node.dataset.noSwipe === "1"
        ) {
          blocked = true;
          break;
        }
        if (node.scrollWidth > node.clientWidth + 6) {
          const ox = window.getComputedStyle(node).overflowX;
          if (ox === "auto" || ox === "scroll") {
            blocked = true;
            break;
          }
        }
        node = node.parentElement;
      }
      swipeStartRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        t: Date.now(),
        blocked
      };
    },
    [isPortrait]
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const start = swipeStartRef.current;
      swipeStartRef.current = null;
      if (!isPortrait || !start || start.blocked || e.changedTouches.length !== 1) return;
      const end = e.changedTouches[0];
      const dx = end.clientX - start.x;
      const dy = end.clientY - start.y;
      const dt = Date.now() - start.t;
      if (dt <= 720 && Math.abs(dx) > 58 && Math.abs(dx) > Math.abs(dy) * 1.85) {
        onFlipPrevNext(dx < 0 ? 1 : -1);
      }
    },
    [isPortrait, onFlipPrevNext]
  );

  useEffect(() => {
    const closeMenusOnOutside = (e: MouseEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (cursorMenuOpen && !el?.closest("#cursorSwitcherWrap")) {
        setCursorMenuOpen(false);
      }
      if (authMenuOpen && !el?.closest("#authSwitcherWrap")) {
        setAuthMenuOpen(false);
      }
    };
    document.addEventListener("click", closeMenusOnOutside);
    return () => document.removeEventListener("click", closeMenusOnOutside);
  }, [authMenuOpen, cursorMenuOpen]);

  const pinholes = Array.from({ length: pinholeCount }, (_, idx) => (
    <svg key={idx} className="pinhole-dot" viewBox="0 0 8 8" aria-hidden="true">
      <circle cx="4" cy="4" r="2.5" fill="#1E1813" stroke="#857A69" strokeWidth="0.9" />
    </svg>
  ));

  const isAuthed = Boolean(authState?.authenticated && authState.user);
  const animParity = animSeq % 2;
  const animCls = animDir ? ` anim-${animDir}-${animParity}` : "";

  return (
    <>
      <GlobalSvgDefsAndLinenOverlay />

      {/* Three.js 3D 胡桃木书桌舞台（注意：className 必须保持静态常量，严禁放动态表达式覆盖命令式 classList） */}
      <div
        className="walnut-review-desk is-booting"
        id="walnutDesk"
        ref={deskRef}
        data-orient={orient}
        data-three-revision={THREE_ENGINE_VERSION}
      >
        {desk3DLayer}
        <div className="walnut-desk-grain" aria-hidden="true" />
        {typeof document !== "undefined"
          ? ReactDOM.createPortal(<div className="darkroom-vignette-frame" aria-hidden="true" />, document.body)
          : null}

        {/* 左上写实绿罩银行家台灯 + 右下写实黑金钢笔物理光影交互层 */}
        <RealisticDeskPropsLayer
          orient={orient}
          rollPickerActive={rollPickerActive}
          introPlaying={introPlaying}
          deskRef={deskRef}
          onHoverPropChange={onHoverPropChange}
        />

        {/* 中央物理双页缩放槽 */}
        <div className="newspaper-scale-slot" id="newspaperScaleSlot" ref={scaleSlotRef}>
          <div className="newspaper-tilt-stage" id="newspaperTiltStage" ref={tiltStageRef}>
            <div
              className={`newspaper-physical-rig ${isPortrait ? "is-portrait" : "is-landscape"}`}
              id="newspaperRig"
              ref={rigRef}
            >
              <BackClipAndDossierBag
                sampleSize={sampleSize}
                activeEdition={activeEdition}
                activeSubType={activeSubType}
                hasHistory={hasHistory}
                onToggleDossierRoom={onToggleDossierRoom}
                onGoBack={onGoBack}
              />

              {!isPortrait && (
                <MarginFileTabs
                  activeEdition={activeEdition}
                  activeSubType={activeSubType}
                  orient={orient}
                  topicCategory={topicCategory}
                  onJumpEdition={onJumpEdition}
                />
              )}

              {/* 三层底层叠报纸页 */}
              <div className="stacked-underlay layer-3" aria-hidden="true" />
              <div className="stacked-underlay layer-2" aria-hidden="true" />
              <div className="stacked-underlay layer-1" aria-hidden="true" />

              {/* 主亚麻实体宽幅大报画布 */}
              <article
                className="newspaper-sheet"
                id="newspaperSheet"
                ref={sheetRef}
                aria-label="今天学点啥知乎过来人真话汇编"
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
              >
                <div className="broadsheet-fold-crease" aria-hidden="true" />
                <div className="serrated-edge edge-top" aria-hidden="true" />
                <div className="serrated-edge edge-bottom" aria-hidden="true" />
                <div className="serrated-edge edge-left" aria-hidden="true" />
                <div className="serrated-edge edge-right" aria-hidden="true" />

                <svg className="reg-mark reg-tl" aria-hidden="true">
                  <use href="#svg-reg-mark" />
                </svg>
                <svg className="reg-mark reg-tr" aria-hidden="true">
                  <use href="#svg-reg-mark" />
                </svg>
                <svg className="reg-mark reg-bl" aria-hidden="true">
                  <use href="#svg-reg-mark" />
                </svg>
                <svg className="reg-mark reg-br" aria-hidden="true">
                  <use href="#svg-reg-mark" />
                </svg>

                <div className="cmyk-margin-bars pos-tl" aria-hidden="true">
                  <span style={{ background: "#181614" }} />
                  <span style={{ background: "#9E241B" }} />
                  <span style={{ background: "#17496E" }} />
                  <span style={{ background: "#1B5E3F" }} />
                </div>
                <div className="cmyk-margin-bars pos-tr" aria-hidden="true">
                  <span style={{ background: "#1B5E3F" }} />
                  <span style={{ background: "#17496E" }} />
                  <span style={{ background: "#9E241B" }} />
                  <span style={{ background: "#181614" }} />
                </div>

                <div className="margin-pinholes is-left" id="pinholesLeft" aria-hidden="true">
                  {pinholes}
                </div>
                <div className="margin-pinholes is-right" id="pinholesRight" aria-hidden="true">
                  {pinholes}
                </div>

                {!isPortrait && (
                  <DogEarCurlButtons
                    activeEdition={activeEdition}
                    topicCategory={topicCategory}
                    onFlipPrevNext={onFlipPrevNext}
                  />
                )}

                {/* 版心动态渲染舞台 */}
                <div
                  className={`plate-content-stage${animCls}`}
                  id="plateContentStage"
                >
                  {children}
                </div>

                {/* 竖版/手机端底部流光拇指导航坞 + 亚麻胡桃木书房工具抽屉 */}
                {isPortrait && (
                  <MobileThumbDockAndSheet
                    activeEdition={activeEdition}
                    activeSubType={activeSubType}
                    topicCategory={topicCategory}
                    cleanTopicName={cleanTopicName}
                    sampleSize={sampleSize}
                    brandLogo={brandLogo}
                    authState={authState}
                    isMobileViewport={isMobileViewport}
                    onJumpEdition={onJumpEdition}
                    onToggleDossierRoom={onToggleDossierRoom}
                    onSelectBrandLogo={onSelectBrandLogo}
                    onOpenLogoPicker={onOpenLogoPicker}
                    onLoginDemoJudge={onLoginDemoJudge}
                    onLogout={onLogout}
                    onToggleRollPicker={onToggleRollPicker}
                    onReplayIntro={onReplayIntro}
                    onToggleOrient={onToggleOrient}
                    aiAskOpen={aiAskOpen}
                    onToggleAiAsk={onToggleAiAsk}
                  />
                )}
              </article>
            </div>
          </div>
        </div>
      </div>

      {/* 右下角黄铜控制牌 */}
      <aside
        className="brass-desk-plate"
        id="brassDeskPlate"
        data-orient={orient}
        aria-label="页面辅助控制栏"
      >
        <svg className="brass-screw" aria-hidden="true">
          <use href="#svg-brass-screw" />
        </svg>

        {/* 鼠标四态动效切换器 */}
        <div className="cursor-switcher-wrap" id="cursorSwitcherWrap">
          <button
            type="button"
            className="brass-plate-btn"
            id="btnCursorCompanion"
            aria-expanded={cursorMenuOpen}
            title="切换鼠标样式"
            onClick={(e) => {
              e.stopPropagation();
              setAuthMenuOpen(false);
              setCursorMenuOpen((v) => !v);
            }}
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden="true"
            >
              <path d="M2.5 2.5 L16.5 8 L11.5 11.5 L8 16.5 Z" />
              <line x1="2.8" y1="2.8" x2="9.6" y2="9.6" />
            </svg>
            <span id="cursorModeLabel">鼠标：{CURSOR_MODE_LABELS[cursorMode]}</span>
          </button>

          <div
            className={`cursor-mode-menu${cursorMenuOpen ? " is-open" : ""}`}
            id="cursorModeMenu"
            role="menu"
            aria-hidden={!cursorMenuOpen}
            aria-label="选择鼠标样式"
          >
            <div className="cursor-menu-head">
              <span>鼠标样式（4 套书房游标）</span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: "11px", opacity: 0.84 }}>
                ?cursor=
              </span>
            </div>
            {(
              [
                {
                  key: "nib",
                  title: "A · 黄铜蘸水金笔",
                  tag: "推荐",
                  desc: "斜执笔尖 + 随速墨迹呼吸拖尾"
                },
                {
                  key: "seal",
                  title: "B · 黄铜双环印章",
                  tag: "落印",
                  desc: "朱砂芯 + 弹簧追随环 + 点击落印反馈"
                },
                {
                  key: "loupe",
                  title: "C · 光学对焦镜",
                  tag: "合焦",
                  desc: "测距透镜 + 悬停旋转合焦波纹"
                },
                {
                  key: "typeset",
                  title: "D · 印刷十字准星",
                  tag: "套准",
                  desc: "双色十字准星 + 悬停锁定框"
                },
                {
                  key: "off",
                  title: "关闭 · 系统原生鼠标",
                  tag: "OFF",
                  desc: "恢复浏览器默认光标"
                }
              ] as Array<{ key: CursorCompanionMode; title: string; tag: string; desc: string }>
            ).map((opt) => {
              const sel = cursorMode === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  className={`cursor-mode-opt${sel ? " is-selected" : ""}`}
                  data-cursor-opt={opt.key}
                  role="menuitemradio"
                  aria-checked={sel}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChangeCursorMode(opt.key);
                    setCursorMenuOpen(false);
                  }}
                >
                  <span className="cursor-opt-title">
                    <span>{opt.title}</span>
                    <span
                      style={{
                        color: opt.key === "nib" ? "#E89B8C" : undefined,
                        fontSize: "11px",
                        opacity: opt.key === "nib" ? 1 : 0.82
                      }}
                    >
                      {opt.tag}
                    </span>
                  </span>
                  <span className="cursor-opt-desc">{opt.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        <span className="brass-plate-sep cursor-switcher-sep" aria-hidden="true" />

        {/* 报角批注签 · 问总编（知乎直答 AI 追问） */}
        <button
          type="button"
          className={`brass-plate-btn is-ai-ask${aiAskOpen ? " is-active" : ""}`}
          id="btnBrassAiAsk"
          title="打开报角批注签 · 结合当前课题与五维条件向知乎直答 AI 追问"
          onClick={() => {
            setCursorMenuOpen(false);
            setAuthMenuOpen(false);
            onToggleAiAsk();
          }}
        >
          <span className="brass-ai-dot" aria-hidden="true" />
          <span>{narrowLabel ? "问总编" : "问总编 · AI"}</span>
        </button>

        <span className="brass-plate-sep" aria-hidden="true" />

        {/* 桌面选卷 */}
        <button
          type="button"
          className={`brass-plate-btn${rollPickerActive ? " is-active" : ""}`}
          id="btnPickRolls"
          title="打开桌面卷轴切换其他话题"
          onClick={onToggleRollPicker}
        >
          <svg
            width="13"
            height="12"
            viewBox="0 0 15 13"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            aria-hidden="true"
          >
            <ellipse cx="4" cy="6.5" rx="2.3" ry="4.5" />
            <path d="M4 2 H11.5 C12.8 2 13.8 4 13.8 6.5 C13.8 9 12.8 11 11.5 11 H4" />
          </svg>
          <span>换个话题</span>
        </button>

        <span className="brass-plate-sep" aria-hidden="true" />

        {/* 横竖开本切换 */}
        <button
          type="button"
          className="brass-plate-btn"
          id="btnToggleOrient"
          title="切换电脑横版与手机竖版"
          onClick={onToggleOrient}
        >
          <svg
            width="13"
            height="11"
            viewBox="0 0 14 11"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            aria-hidden="true"
          >
            <rect x="1" y="1" width="12" height="9" />
            <line x1="7" y1="1" x2="7" y2="10" />
          </svg>
          <span id="orientToggleText">
            {narrowLabel
              ? isPortrait
                ? "切换横版"
                : "切换竖版"
              : isPortrait
                ? "当前竖版 · 切横版"
                : "当前横版 · 切竖版"}
          </span>
        </button>

        <span className="brass-plate-sep" aria-hidden="true" />

        {/* 重播 3D 展卷 */}
        <button
          type="button"
          className="brass-plate-btn"
          id="btnReplayIntro"
          title="重播 3D 卷轴展开动画"
          onClick={onReplayIntro}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <path d="M3 8 A5 5 0 1 1 5 12" />
            <polyline points="3,4 3,8 7,8" />
          </svg>
          <span>重播展卷</span>
        </button>

        <span className="brass-plate-sep" aria-hidden="true" />

        {/* 登录与评委测试体验号 */}
        <div className="auth-switcher-wrap" id="authSwitcherWrap">
          <button
            type="button"
            className={`brass-plate-btn${isAuthed ? " is-active" : ""}`}
            id="btnJudgeAuthEntry"
            aria-expanded={authMenuOpen}
            title="评委测试账号与知乎登录"
            onClick={(e) => {
              e.stopPropagation();
              setCursorMenuOpen(false);
              setAuthMenuOpen((v) => !v);
            }}
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden="true"
            >
              <circle cx="8" cy="5.2" r="2.8" />
              <path d="M2.6 13.8 C2.6 10.9 5 9.4 8 9.4 C11 9.4 13.4 10.9 13.4 13.8" />
            </svg>
            <span>
              {isAuthed
                ? narrowLabel
                  ? "已登录"
                  : authState?.user?.displayName || "体验号"
                : narrowLabel
                  ? "登录"
                  : "登录/体验号"}
            </span>
          </button>

          <div
            className={`auth-plate-menu${authMenuOpen ? " is-open" : ""}`}
            id="authPlateMenu"
            role="dialog"
            aria-hidden={!authMenuOpen}
            aria-label="知乎登录与免密体验账号"
          >
            <div className="cursor-menu-head">
              <span>保存学习打卡进度</span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: "10.5px", opacity: 0.84 }}>
                HttpOnly
              </span>
            </div>
            {isAuthed && authState?.user ? (
              <>
                <div style={{ fontSize: "11.5px", color: "#EADBC0", lineHeight: 1.4, padding: "2px 4px" }}>
                  当前账号：<strong>{authState.user.displayName}</strong>
                  <div style={{ fontSize: "10.8px", color: "#CBB898" }}>
                    {authState.user.headline}（打卡进度已自动同步保存）
                  </div>
                </div>
                <button
                  type="button"
                  className="cursor-mode-opt"
                  id="btnPlateLogout"
                  onClick={(e) => {
                    e.stopPropagation();
                    onLogout();
                    setAuthMenuOpen(false);
                  }}
                >
                  <span className="cursor-opt-title">
                    <span>退出登录</span>
                    <span style={{ fontSize: "11px", opacity: 0.8 }}>LOGOUT</span>
                  </span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="cursor-mode-opt is-selected"
                  id="btnPlateDemoJudge"
                  onClick={(e) => {
                    e.stopPropagation();
                    onLoginDemoJudge();
                    setAuthMenuOpen(false);
                  }}
                >
                  <span className="cursor-opt-title">
                    <span>一键启用免密体验账号</span>
                    <span style={{ color: "#E89B8C", fontSize: "11px" }}>推荐</span>
                  </span>
                  <span className="cursor-opt-desc">
                    不用输密码即可单独保存你的定制条件与打卡进度
                  </span>
                </button>
                <a
                  href="/api/auth/zhihu/login"
                  className="cursor-mode-opt"
                  style={{ textDecoration: "none" }}
                >
                  <span className="cursor-opt-title">
                    <span>用知乎账号授权登录</span>
                    <span style={{ fontSize: "11px", opacity: 0.82 }}>ZHIHU</span>
                  </span>
                  <span className="cursor-opt-desc">
                    跳转知乎开放平台完成真实账号登录
                  </span>
                </a>
              </>
            )}
          </div>
        </div>

        <svg className="brass-screw" aria-hidden="true">
          <use href="#svg-brass-screw" />
        </svg>
      </aside>

      {/* 品牌徽标 5 款实机选型对比看板（按需懒加载独立分包） */}
      {(logoPickerOpen || logoModalEverOpened) && (
        <Suspense fallback={null}>
          <LazyBrandLogoPickerModal
            open={logoPickerOpen}
            activeLogo={brandLogo}
            onSelectLogo={onSelectBrandLogo}
            onClose={onCloseLogoPicker}
          />
        </Suspense>
      )}

      {/* 四态鼠标粒子与双层游标画布 */}
      <CursorFourModesCanvas
        mode={cursorMode}
        orient={orient}
        isHovering3DInteractive={isHovering3DInteractive}
      />

      {/* 顶部轻提示 Toast */}
      <div
        className={`ink-seal-toast${toastMessage ? " is-visible" : ""}`}
        id="inkToast"
        role="status"
        aria-live="polite"
      >
        {toastMessage}
      </div>
    </>
  );
};
