import React from "react";
import type {
  EditionCode,
  OrientMode,
  SubSpreadType,
  TopicCategory
} from "../数据类型/专刊契约";
import { EDITION_ORDER } from "../状态管理/专刊数据适配器";
import { getCategoryUiCopy } from "../状态管理/课题分类文案字典";

export interface MarginFileTabsProps {
  activeEdition: EditionCode;
  activeSubType: SubSpreadType;
  orient: OrientMode;
  topicCategory?: TopicCategory;
  onJumpEdition: (edition: EditionCode) => void;
}

export const MarginFileTabs: React.FC<MarginFileTabsProps> = ({
  activeEdition,
  activeSubType,
  orient,
  topicCategory = "monetize_industry",
  onJumpEdition
}) => {
  const isPortrait = orient === "portrait";
  const copy = getCategoryUiCopy(topicCategory);
  const tabLabels = isPortrait ? copy.editionPortraitTabs : copy.editionShortTabs;

  return (
    <nav className="margin-file-tabs" id="marginFileTabs" aria-label="页面章节切换">
      {EDITION_ORDER.map((code) => {
        const isActive = code === activeEdition && !activeSubType;
        return (
          <button
            key={code}
            type="button"
            className={`margin-tab-btn${isActive ? " is-active" : ""}`}
            data-edition-jump={code}
            onClick={() => onJumpEdition(code)}
          >
            <span className="margin-tab-idx">{code}</span>
            <span className="margin-tab-txt">{tabLabels[code]}</span>
          </button>
        );
      })}
    </nav>
  );
};

export interface DogEarCurlButtonsProps {
  activeEdition: EditionCode;
  topicCategory?: TopicCategory;
  onFlipPrevNext: (delta: -1 | 1) => void;
}

export const DogEarCurlButtons: React.FC<DogEarCurlButtonsProps> = ({
  activeEdition,
  topicCategory = "monetize_industry",
  onFlipPrevNext
}) => {
  const copy = getCategoryUiCopy(topicCategory);
  const curIdx = Math.max(0, EDITION_ORDER.indexOf(activeEdition));
  const prevCode = EDITION_ORDER[(curIdx - 1 + EDITION_ORDER.length) % EDITION_ORDER.length];
  const nextCode = EDITION_ORDER[(curIdx + 1) % EDITION_ORDER.length];

  return (
    <>
      <button
        type="button"
        className="dog-ear-curl is-left"
        id="dogEarPrev"
        title="上一页（也可按键盘左方向键）"
        aria-label="上一页"
        onClick={() => onFlipPrevNext(-1)}
      >
        <svg className="dog-ear-triangle" viewBox="0 0 36 36" aria-hidden="true">
          <polygon points="0,36 0,0 36,36" fill="#C7BA9E" />
          <polygon points="0,0 36,36 28,8" fill="#DFD3BA" stroke="#181614" strokeWidth="0.9" />
          <line x1="5" y1="29" x2="15" y2="29" stroke="#181614" strokeWidth="1.4" />
          <polyline points="9,25 4,29 9,33" fill="none" stroke="#181614" strokeWidth="1.4" />
        </svg>
        <span className="dog-ear-peek-label" id="dogEarPrevLabel">
          上一页 · {copy.editionFullNames[prevCode]}
        </span>
      </button>

      <button
        type="button"
        className="dog-ear-curl is-right"
        id="dogEarNext"
        title="下一页（也可按键盘右方向键）"
        aria-label="下一页"
        onClick={() => onFlipPrevNext(1)}
      >
        <span className="dog-ear-peek-label" id="dogEarNextLabel">
          {copy.editionFullNames[nextCode]} · 下一页
        </span>
        <svg className="dog-ear-triangle" viewBox="0 0 36 36" aria-hidden="true">
          <polygon points="36,36 36,0 0,36" fill="#C7BA9E" />
          <polygon points="36,0 0,36 8,8" fill="#DFD3BA" stroke="#181614" strokeWidth="0.9" />
          <line x1="21" y1="29" x2="31" y2="29" stroke="#181614" strokeWidth="1.4" />
          <polyline points="27,25 32,29 27,33" fill="none" stroke="#181614" strokeWidth="1.4" />
        </svg>
      </button>
    </>
  );
};
