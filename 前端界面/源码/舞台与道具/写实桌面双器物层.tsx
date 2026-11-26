import React, { useCallback, useEffect, useRef, useState } from "react";
import type { OrientMode } from "../数据类型/专刊契约";

export interface RealisticDeskPropsLayerProps {
  orient: OrientMode;
  rollPickerActive: boolean;
  introPlaying: boolean;
  deskRef: React.RefObject<HTMLDivElement>;
  onHoverPropChange?: (hovering: boolean) => void;
}

const LAMP_OFF_SRC = "/配图/写实器物_绿罩台灯_关灯.webp";
const LAMP_ON_SRC = "/配图/写实器物_绿罩台灯_开灯.webp";
const PEN_SRC = "/配图/写实器物_黑金钢笔.webp";

let sharedAudioCtx: AudioContext | null = null;

/**
 * 合成极轻柔真实的物理声学微反馈：
 * - lamp: 古董黄铜拉珠链两段微“咔-哒”机械开关声
 * - pen: 指尖轻拨起旋与落回北美黑胡桃木桌面的温润木质轻叩声
 */
function playRealisticPropAudio(kind: "lamp" | "pen", lampNextLit = true): void {
  try {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtor();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
    const now = ctx.currentTime;

    if (kind === "lamp") {
      [0, 0.062].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        const baseFreq = idx === 0 ? 1240 : lampNextLit ? 1620 : 960;
        osc.frequency.setValueAtTime(baseFreq, now + offset);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.44, now + offset + 0.034);
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.linearRampToValueAtTime(0.044, now + offset + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.038);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.042);
      });
    } else {
      // 起旋轻拨声
      const flickOsc = ctx.createOscillator();
      const flickGain = ctx.createGain();
      flickOsc.type = "sine";
      flickOsc.frequency.setValueAtTime(760, now);
      flickOsc.frequency.exponentialRampToValueAtTime(380, now + 0.028);
      flickGain.gain.setValueAtTime(0.0001, now);
      flickGain.gain.linearRampToValueAtTime(0.018, now + 0.003);
      flickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
      flickOsc.connect(flickGain);
      flickGain.connect(ctx.destination);
      flickOsc.start(now);
      flickOsc.stop(now + 0.034);

      // 0.64s 钢笔落回胡桃木桌面的木质轻叩声
      const tapTime = now + 0.64;
      const woodOsc = ctx.createOscillator();
      const woodGain = ctx.createGain();
      woodOsc.type = "triangle";
      woodOsc.frequency.setValueAtTime(460, tapTime);
      woodOsc.frequency.exponentialRampToValueAtTime(185, tapTime + 0.068);
      woodGain.gain.setValueAtTime(0.0001, tapTime);
      woodGain.gain.linearRampToValueAtTime(0.038, tapTime + 0.005);
      woodGain.gain.exponentialRampToValueAtTime(0.0001, tapTime + 0.075);
      woodOsc.connect(woodGain);
      woodGain.connect(ctx.destination);
      woodOsc.start(tapTime);
      woodOsc.stop(tapTime + 0.082);
    }
  } catch {
    // 浏览器音频策略受限时静默降级
  }
}

export const RealisticDeskPropsLayer: React.FC<RealisticDeskPropsLayerProps> = ({
  orient,
  rollPickerActive,
  introPlaying,
  deskRef,
  onHoverPropChange
}) => {
  const [lampLit, setLampLit] = useState<boolean>(false);
  const [lampOnMounted, setLampOnMounted] = useState<boolean>(false);
  const [lampTugging, setLampTugging] = useState<boolean>(false);
  const [penSpinning, setPenSpinning] = useState<boolean>(false);
  const [viewportWideEnough, setViewportWideEnough] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1080 : true
  );

  const lampTimerRef = useRef<number>(0);
  const penTimerRef = useRef<number>(0);

  useEffect(() => {
    const onResize = () => {
      setViewportWideEnough(window.innerWidth >= 1080);
    };
    onResize();
    window.addEventListener("resize", onResize, { passive: true });
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // 同步舞台顶层胡桃木漫反射环境光类名
  useEffect(() => {
    const desk = deskRef.current;
    if (!desk) return;
    const shouldGlow =
      lampLit && orient !== "portrait" && viewportWideEnough && !rollPickerActive && !introPlaying;
    desk.classList.toggle("is-lamp-lit", shouldGlow);
  }, [deskRef, introPlaying, lampLit, orient, rollPickerActive, viewportWideEnough]);

  useEffect(() => {
    return () => {
      if (lampTimerRef.current) window.clearTimeout(lampTimerRef.current);
      if (penTimerRef.current) window.clearTimeout(penTimerRef.current);
      onHoverPropChange?.(false);
    };
  }, [onHoverPropChange]);

  const handleToggleLamp = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      setLampOnMounted(true);
      const nextLit = !lampLit;
      setLampLit(nextLit);
      playRealisticPropAudio("lamp", nextLit);

      setLampTugging(false);
      if (lampTimerRef.current) window.clearTimeout(lampTimerRef.current);
      requestAnimationFrame(() => {
        setLampTugging(true);
        lampTimerRef.current = window.setTimeout(() => {
          setLampTugging(false);
        }, 460);
      });
    },
    [lampLit]
  );

  const handleSpinPen = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    playRealisticPropAudio("pen");

    setPenSpinning(false);
    if (penTimerRef.current) window.clearTimeout(penTimerRef.current);
    requestAnimationFrame(() => {
      setPenSpinning(true);
      penTimerRef.current = window.setTimeout(() => {
        setPenSpinning(false);
      }, 820);
    });
  }, []);

  const isHiddenMode = orient === "portrait" || !viewportWideEnough || rollPickerActive || introPlaying;

  if (isHiddenMode) {
    return null;
  }

  return (
    <div
      className={`realistic-desk-props-stage${lampLit ? " is-lamp-on" : ""}`}
      id="realisticDeskPropsStage"
      data-lamp-lit={lampLit ? "1" : "0"}
      data-pen-spinning={penSpinning ? "1" : "0"}
    >
      {/* 1. 桌面底层多层径向暖琥珀色真实台灯光晕池（柔和照亮胡桃木纹理与报纸左上边缘，静止态 0% GPU） */}
      <div className="realistic-lamp-desk-glow" id="realisticLampDeskGlow" aria-hidden="true" />
      <div className="realistic-lamp-paper-wash" id="realisticLampPaperWash" aria-hidden="true" />

      {/* 2. 左上角：写实古董绿罩黄铜银行家台灯 */}
      <button
        type="button"
        className={`realistic-prop-lamp-btn${lampLit ? " is-lit" : ""}${
          lampTugging ? " is-tugging" : ""
        }`}
        id="realisticBankerLamp"
        aria-pressed={lampLit}
        aria-label={lampLit ? "关闭左上角复古绿罩银行家台灯" : "点亮左上角复古绿罩银行家台灯"}
        title={lampLit ? "点击拉动珠链关灯" : "点击拉动珠链点亮暖光台灯"}
        onMouseEnter={() => {
          setLampOnMounted(true);
          onHoverPropChange?.(true);
        }}
        onMouseLeave={() => onHoverPropChange?.(false)}
        onFocus={() => setLampOnMounted(true)}
        onClick={handleToggleLamp}
      >
        <span className="realistic-lamp-cord-rig">
          {/* 关灯底图常驻 100% 实心底座，防止叠化中间态出现半透明透底 */}
          <img
            src={LAMP_OFF_SRC}
            alt=""
            width={480}
            height={412}
            draggable={false}
            decoding="async"
            className="realistic-lamp-img is-off-base"
          />
          {/* 开灯图层按需延迟至 hover/focus 或开灯时才挂载加载（默认关灯态 0 请求） */}
          {(lampOnMounted || lampLit) && (
            <img
              src={LAMP_ON_SRC}
              alt=""
              width={480}
              height={412}
              draggable={false}
              decoding="async"
              className="realistic-lamp-img is-on-overlay"
            />
          )}
        </span>
      </button>

      {/* 3. 右下角：写实黑金大班钢笔（双层真实接触阴影 + 点击腾空 360° 转笔花） */}
      <button
        type="button"
        className={`realistic-prop-pen-btn${penSpinning ? " is-spinning" : ""}`}
        id="realisticFountainPen"
        aria-label="轻拨旋转右下角黑金钢笔"
        title="点击轻拨钢笔旋转 360° 笔花"
        onMouseEnter={() => onHoverPropChange?.(true)}
        onMouseLeave={() => onHoverPropChange?.(false)}
        onClick={handleSpinPen}
      >
        <span className="realistic-pen-pose-wrap">
          {/* 远距柔影 + 贴桌近距实影（腾空时柔和放大变淡） */}
          <span className="realistic-pen-shadow-layer" aria-hidden="true">
            <img
              src={PEN_SRC}
              alt=""
              width={480}
              height={359}
              draggable={false}
              decoding="async"
              className="realistic-pen-shadow-img"
            />
          </span>
          {/* 钢笔高精实拍主体（重心居中，360° 零偏心旋转） */}
          <span className="realistic-pen-body-layer">
            <img
              src={PEN_SRC}
              alt=""
              width={480}
              height={359}
              draggable={false}
              decoding="async"
              className="realistic-pen-img"
            />
          </span>
        </span>
      </button>
    </div>
  );
};
