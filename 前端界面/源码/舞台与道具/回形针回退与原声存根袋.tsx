import React from "react";
import type { EditionCode, SubSpreadType } from "../数据类型/专刊契约";

export interface BackClipAndDossierBagProps {
  sampleSize: number;
  activeEdition: EditionCode;
  activeSubType: SubSpreadType;
  hasHistory: boolean;
  onToggleDossierRoom: () => void;
  onGoBack: () => void;
}

export const BackClipAndDossierBag: React.FC<BackClipAndDossierBagProps> = ({
  sampleSize,
  activeEdition,
  activeSubType,
  hasHistory,
  onToggleDossierRoom,
  onGoBack
}) => {
  const isDossierOpen = activeSubType === "dossier-room";
  const isAtRoot = activeEdition === "00" && !activeSubType && !hasHistory;

  return (
    <>
      {/* 右上角牛皮纸原声存根袋：查看 N 条真实知乎原回答 */}
      <button
        type="button"
        className={`kraft-dossier-prop${isDossierOpen ? " is-active" : ""}`}
        id="kraftDossierProp"
        aria-label="查看知乎原回答"
        onClick={onToggleDossierRoom}
      >
        <svg width="16" height="15" viewBox="0 0 20 18" fill="none" aria-hidden="true">
          <path
            d="M3 3 H17 V13 H7 L3 16 V3 Z"
            fill="#9E241B"
            stroke="#241B14"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <line
            x1="6.5"
            y1="6.5"
            x2="13.5"
            y2="6.5"
            stroke="#FFFDF9"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <line
            x1="6.5"
            y1="9.5"
            x2="11.5"
            y2="9.5"
            stroke="#FFFDF9"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
        <span id="kraftDossierLabel">查看全部 {sampleSize} 篇知乎原帖</span>
      </button>

      {/* 左上角黄铜回形针朱砂回退书签条 */}
      <button
        type="button"
        className={`brass-back-clip${isAtRoot ? " is-hidden" : ""}`}
        id="brassBackClip"
        aria-label="返回上一页"
        onClick={onGoBack}
      >
        <svg className="brass-paperclip-svg" viewBox="0 0 18 40" fill="none" aria-hidden="true">
          <path
            d="M5 32 V9 C5 4.5, 13 4.5, 13 9 V34 C13 37.5, 3 37.5, 3 34 V13 C3 10, 9.5 10, 9.5 13 V29"
            stroke="#DECBA8"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
        <span id="brassBackLabel">{activeSubType ? "← 返回上一页" : "← 回到总览"}</span>
      </button>
    </>
  );
};
