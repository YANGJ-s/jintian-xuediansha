import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom";
import type { BrandLogoKey } from "../数据类型/专刊契约";
import { BRAND_LOGO_ORDER, BRAND_LOGO_SPECS, BrandLogoSvg } from "./品牌徽标库";

export interface BrandLogoPickerModalProps {
  open: boolean;
  activeLogo: BrandLogoKey;
  onSelectLogo: (key: BrandLogoKey) => void;
  onClose: () => void;
}

/**
 * 《「今天学点啥」5 款品牌 Logo 实机选型对比看板》零滚动条全视口模态层（路由/按需懒加载独立分包）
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

                <div className="logo-stage-hero">
                  <div className="logo-hero-plinth">
                    <BrandLogoSvg logoKey={code} size={96} mode="display" />
                  </div>
                  <span className="logo-band-caption">① 96px 高清原图结构与负空间</span>
                </div>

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
