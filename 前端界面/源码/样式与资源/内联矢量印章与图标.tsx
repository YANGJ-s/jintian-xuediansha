import React from "react";

/**
 * 全局内联矢量图库（100% 零 Emoji、零外部字体图标依赖）
 * 严格移植自定稿原型《页面原型_报纸1_复古亚麻号外版.html》
 */
export const GlobalSvgDefsAndLinenOverlay: React.FC = () => (
  <>
    <svg
      width="0"
      height="0"
      style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}
      aria-hidden="true"
    >
      <defs>
        <filter id="linen-fiber-filter" x="0%" y="0%" width="100%" height="100%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.82"
            numOctaves={3}
            stitchTiles="stitch"
            result="noise"
          />
          <feColorMatrix
            type="matrix"
            values="0.33 0.33 0.33 0 0  0.31 0.30 0.28 0 0  0.26 0.24 0.20 0 0  0 0 0 1 0"
            in="noise"
          />
        </filter>

        <symbol id="svg-reg-mark" viewBox="0 0 14 14">
          <circle cx="7" cy="7" r="4.2" fill="none" stroke="#181614" strokeWidth="0.9" />
          <line x1="7" y1="0.5" x2="7" y2="13.5" stroke="#181614" strokeWidth="0.9" />
          <line x1="0.5" y1="7" x2="13.5" y2="7" stroke="#181614" strokeWidth="0.9" />
        </symbol>

        <symbol id="svg-hollow-cinnabar" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="29.5" fill="none" stroke="#962017" strokeWidth="2.2" />
          <circle
            cx="32"
            cy="32"
            r="24.5"
            fill="none"
            stroke="#962017"
            strokeWidth="1"
            strokeDasharray="3 2"
          />
          <text
            x="32"
            y="28"
            textAnchor="middle"
            fill="#962017"
            fontFamily="Noto Serif SC, serif"
            fontWeight="900"
            fontSize="10.5"
          >
            样本暂缺
          </text>
          <text
            x="32"
            y="43"
            textAnchor="middle"
            fill="#962017"
            fontFamily="Noto Serif SC, serif"
            fontWeight="900"
            fontSize="10.5"
          >
            拒绝编造
          </text>
        </symbol>

        <symbol id="svg-vermilion-seal" viewBox="0 0 44 44">
          <rect
            x="2.5"
            y="2.5"
            width="39"
            height="39"
            fill="rgba(150,32,23,0.08)"
            stroke="#962017"
            strokeWidth="2.4"
          />
          <rect x="6" y="6" width="32" height="32" fill="none" stroke="#962017" strokeWidth="0.9" />
          <line
            x1="22"
            y1="6.5"
            x2="22"
            y2="37.5"
            stroke="#962017"
            strokeWidth="0.8"
            strokeDasharray="2 1.5"
          />
          <line
            x1="6.5"
            y1="22"
            x2="37.5"
            y2="22"
            stroke="#962017"
            strokeWidth="0.8"
            strokeDasharray="2 1.5"
          />
          <text
            x="14"
            y="18"
            textAnchor="middle"
            fill="#962017"
            fontFamily="Noto Serif SC, serif"
            fontWeight="900"
            fontSize="10.5"
          >
            实
          </text>
          <text
            x="30"
            y="18"
            textAnchor="middle"
            fill="#962017"
            fontFamily="Noto Serif SC, serif"
            fontWeight="900"
            fontSize="10.5"
          >
            证
          </text>
          <text
            x="14"
            y="33.5"
            textAnchor="middle"
            fill="#962017"
            fontFamily="Noto Serif SC, serif"
            fontWeight="900"
            fontSize="10.5"
          >
            核
          </text>
          <text
            x="30"
            y="33.5"
            textAnchor="middle"
            fill="#962017"
            fontFamily="Noto Serif SC, serif"
            fontWeight="900"
            fontSize="10.5"
          >
            讫
          </text>
        </symbol>

        <symbol id="svg-iron-scissors" viewBox="0 0 24 20">
          <circle cx="5.2" cy="5.2" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.7" />
          <circle cx="5.2" cy="14.8" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.7" />
          <line
            x1="8.2"
            y1="6.8"
            x2="22.5"
            y2="14.2"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <line
            x1="8.2"
            y1="13.2"
            x2="22.5"
            y2="5.8"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="13.2" cy="10" r="1.1" fill="currentColor" />
        </symbol>

        <symbol id="svg-quote-mark" viewBox="0 0 24 18">
          <path
            d="M2 15 C2 9.5 5 5 10.5 3 L11.5 5.2 C8.2 6.8 6.8 9 6.8 11.2 H10.5 V16.5 H2 Z M13.5 15 C13.5 9.5 16.5 5 22 3 L23 5.2 C19.7 6.8 18.3 9 18.3 11.2 H22 V16.5 H13.5 Z"
            fill="currentColor"
          />
        </symbol>

        <radialGradient id="loupe-amber-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFE0A3" stopOpacity="0.34" />
          <stop offset="68%" stopColor="#E7B96E" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#E7B96E" stopOpacity="0" />
        </radialGradient>

        <symbol id="svg-prop-pen" viewBox="0 0 20 20">
          <path
            d="M13.8 2.5 L17.5 6.2 L7.2 16.5 L2.5 17.5 L3.5 12.8 Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <line x1="11.5" y1="4.8" x2="15.2" y2="8.5" stroke="currentColor" strokeWidth="1.4" />
        </symbol>

        <symbol id="svg-prop-ruler" viewBox="0 0 20 20">
          <rect x="2" y="6.5" width="16" height="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <line x1="5.5" y1="6.5" x2="5.5" y2="9.8" stroke="currentColor" strokeWidth="1.2" />
          <line x1="9" y1="6.5" x2="9" y2="10.8" stroke="currentColor" strokeWidth="1.2" />
          <line x1="12.5" y1="6.5" x2="12.5" y2="9.8" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="15.5" cy="10" r="1.2" fill="currentColor" />
        </symbol>

        <symbol id="svg-prop-loupe" viewBox="0 0 20 20">
          <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <line
            x1="12.6"
            y1="12.6"
            x2="17.5"
            y2="17.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </symbol>

        <symbol id="svg-prop-roll" viewBox="0 0 20 20">
          <ellipse cx="5.5" cy="10" rx="2.8" ry="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M5.5 4 H14.5 C16.2 4 17.5 6.7 17.5 10 C17.5 13.3 16.2 16 14.5 16 H5.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <circle cx="5.5" cy="10" r="1" fill="currentColor" />
        </symbol>

        <symbol id="svg-brass-screw" viewBox="0 0 10 10">
          <circle cx="5" cy="5" r="4.2" fill="#9D845B" stroke="#19130E" strokeWidth="0.9" />
          <line x1="2.2" y1="3.5" x2="7.8" y2="6.5" stroke="#241B13" strokeWidth="1.1" />
        </symbol>
      </defs>
    </svg>

    <svg className="linen-grain-overlay" aria-hidden="true">
      <rect width="100%" height="100%" filter="url(#linen-fiber-filter)" />
    </svg>
  </>
);

export const RegistrationCrossMark: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
    style={{ verticalAlign: "middle", flexShrink: 0 }}
  >
    <circle cx="8" cy="8" r="5.2" stroke="currentColor" strokeWidth="1.1" />
    <line x1="8" y1="1" x2="8" y2="15" stroke="currentColor" strokeWidth="1.1" />
    <line x1="1" y1="8" x2="15" y2="8" stroke="currentColor" strokeWidth="1.1" />
  </svg>
);

export const CinnabarSealIcon: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
    style={{ verticalAlign: "middle", flexShrink: 0 }}
  >
    <rect x="1.5" y="1.5" width="13" height="13" stroke="currentColor" strokeWidth="1.4" />
    <rect x="3.5" y="3.5" width="9" height="9" stroke="currentColor" strokeWidth="0.9" />
    <path d="M5.5 8H10.5M8 5.5V10.5" stroke="currentColor" strokeWidth="1.2" />
  </svg>
);

export const ScissorsCutMark: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
    style={{ verticalAlign: "middle", flexShrink: 0 }}
  >
    <circle cx="4" cy="4.5" r="2.1" stroke="currentColor" strokeWidth="1.2" />
    <circle cx="4" cy="11.5" r="2.1" stroke="currentColor" strokeWidth="1.2" />
    <line x1="5.8" y1="5.4" x2="14.2" y2="12" stroke="currentColor" strokeWidth="1.2" />
    <line x1="5.8" y1="10.6" x2="14.2" y2="4" stroke="currentColor" strokeWidth="1.2" />
  </svg>
);

export const ArrowRightIcon: React.FC = () => (
  <svg
    width="11"
    height="11"
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polyline points="4.2,2.2 8.2,6 4.2,9.8" />
  </svg>
);

export const ArrowLeftIcon: React.FC = () => (
  <svg
    width="11"
    height="11"
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polyline points="7.8,2.2 3.8,6 7.8,9.8" />
  </svg>
);

export const ReturnArrowIcon: React.FC = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polyline points="6,3 2,7 6,11" />
    <path d="M2 7 H11 C13 7 14 8.2 14 10 C14 11.8 13 13 11 13 H7.5" />
  </svg>
);

export const ExtLinkIcon: React.FC = () => (
  <svg
    width="10"
    height="10"
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ verticalAlign: "-1px", marginLeft: 3 }}
    aria-hidden="true"
  >
    <path d="M4.2 2.2 H9.8 V7.8" />
    <line x1="9.8" y1="2.2" x2="2.4" y2="9.6" />
  </svg>
);

export const CopyDocIcon: React.FC = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="5" y="5" width="9" height="9" rx="1.5" />
    <path d="M11 5 V3.2 C11 2.5 10.5 2 9.8 2 H3.2 C2.5 2 2 2.5 2 3.2 V9.8 C2 10.5 2.5 11 3.2 11 H5" />
  </svg>
);

export const SearchLensIcon: React.FC = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <circle cx="7" cy="7" r="4.6" />
    <line x1="10.4" y1="10.4" x2="14" y2="14" />
  </svg>
);

export const CheckTickIcon: React.FC = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polyline points="2.8,8.5 6.4,12 13.2,4.2" />
  </svg>
);

export const CrossMarkIcon: React.FC = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.1"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <line x1="4" y1="4" x2="12" y2="12" />
    <line x1="12" y1="4" x2="4" y2="12" />
  </svg>
);

export const BoltActionIcon: React.FC = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 16 16"
    fill="currentColor"
    style={{ verticalAlign: "-1.5px", color: "#B85D0C" }}
    aria-hidden="true"
  >
    <polygon points="9.2,1.2 3.2,9 7.6,9 6.6,14.8 12.8,7 8.4,7" />
  </svg>
);

export const WalletCostIcon: React.FC = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="1.8" y="3.5" width="12.4" height="9.5" rx="1.8" />
    <path d="M10.5 8.2 H14.2" />
    <circle cx="11.2" cy="8.2" r="0.8" fill="currentColor" />
  </svg>
);

export const ClockTimeIcon: React.FC = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="8" cy="8" r="6" />
    <polyline points="8,4.6 8,8.2 10.6,9.8" />
  </svg>
);

export const CalendarWeekIcon: React.FC = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="2" y="3.2" width="12" height="10.8" rx="1.6" />
    <line x1="2" y1="6.6" x2="14" y2="6.6" />
    <line x1="5.2" y1="1.8" x2="5.2" y2="4.4" />
    <line x1="10.8" y1="1.8" x2="10.8" y2="4.4" />
  </svg>
);

export const WarnTriangleIcon: React.FC = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ verticalAlign: "-2px" }}
    aria-hidden="true"
  >
    <polygon points="8,2 14.5,13.5 1.5,13.5" />
    <line x1="8" y1="6.2" x2="8" y2="9.6" />
    <circle cx="8" cy="11.6" r="0.6" fill="currentColor" />
  </svg>
);

export const ThumbUpVoteIcon: React.FC = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ verticalAlign: "-2px" }}
    aria-hidden="true"
  >
    <path d="M5.5 7.2 L8.2 2.2 C9 2.2 9.6 2.8 9.5 3.6 L9 6.5 H13 C13.8 6.5 14.3 7.2 14.1 8 L13 12.8 C12.8 13.4 12.3 13.8 11.6 13.8 H5.5 V7.2 Z" />
    <rect x="2.2" y="7.2" width="3.3" height="6.6" rx="0" />
  </svg>
);

export const TargetGoalIcon: React.FC = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    style={{ verticalAlign: "-2px" }}
    aria-hidden="true"
  >
    <circle cx="8" cy="8" r="6" />
    <circle cx="8" cy="8" r="2.6" />
    <circle cx="8" cy="8" r="0.8" fill="currentColor" />
  </svg>
);

export const ScissorsFloatingIcon: React.FC = () => (
  <svg className="fp-scissors-icon" viewBox="0 0 24 20" aria-hidden="true">
    <use href="#svg-iron-scissors" />
  </svg>
);

export const QuoteOrnamentIcon: React.FC = () => (
  <svg
    width="15"
    height="11"
    viewBox="0 0 24 18"
    style={{ color: "var(--seal-red)", opacity: 0.86, flexShrink: 0 }}
    aria-hidden="true"
  >
    <use href="#svg-quote-mark" />
  </svg>
);

export const HollowCinnabarSealSvg: React.FC<{ size?: number }> = ({ size = 48 }) => (
  <svg width={size} height={size} style={{ flexShrink: 0 }} aria-hidden="true">
    <use href="#svg-hollow-cinnabar" />
  </svg>
);

export const VermilionSealSvg: React.FC<{ className?: string }> = ({
  className = "masthead-seal-svg"
}) => (
  <svg className={className} aria-hidden="true">
    <use href="#svg-vermilion-seal" />
  </svg>
);

export const RefreshCycleIcon: React.FC<{
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}> = ({ size = 12, className, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.65"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    style={{ verticalAlign: "-1.5px", flexShrink: 0, ...style }}
    aria-hidden="true"
  >
    <path d="M13.2 5.2 A5.5 5.5 0 0 0 3.4 5.4" />
    <polyline points="13.5 2.2 13.5 5.5 10.2 5.5" />
    <path d="M2.8 10.8 A5.5 5.5 0 0 0 12.6 10.6" />
    <polyline points="2.5 13.8 2.5 10.5 5.8 10.5" />
  </svg>
);

export const StudyDrawerIcon: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    style={{ flexShrink: 0 }}
  >
    <rect x="2.2" y="2.8" width="5.6" height="5.6" rx="1" />
    <rect x="10.2" y="2.8" width="5.6" height="5.6" rx="1" />
    <rect x="2.2" y="10.2" width="5.6" height="5.2" rx="1" />
    <line x1="10.4" y1="11.4" x2="15.8" y2="11.4" />
    <line x1="10.4" y1="14.4" x2="15.8" y2="14.4" />
  </svg>
);
