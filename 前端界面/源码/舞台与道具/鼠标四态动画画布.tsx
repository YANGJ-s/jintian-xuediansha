import React, { useEffect, useRef } from "react";
import type { CursorCompanionMode, OrientMode } from "../数据类型/专刊契约";

export const CURSOR_MODE_LABELS: Record<CursorCompanionMode, string> = {
  nib: "蘸水金笔",
  seal: "黄铜双环",
  loupe: "暗房对焦",
  typeset: "印刷套准",
  off: "原生光标"
};

interface InkPoint {
  x: number;
  y: number;
  t: number;
  speed: number;
}

interface CursorParticle {
  kind: "mote" | "fleck" | "inkdrop" | "crossspark";
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot?: number;
  vrot?: number;
  color: string;
  born: number;
  life: number;
}

interface CursorRipple {
  x: number;
  y: number;
  r0: number;
  r1: number;
  w: number;
  color: string;
  born: number;
  life: number;
  square: boolean;
}

interface SealStampImpression {
  x: number;
  y: number;
  angle: number;
  born: number;
  life: number;
}

export interface CursorFourModesCanvasProps {
  mode: CursorCompanionMode;
  orient: OrientMode;
  isHovering3DInteractive?: boolean;
}

function isCoarseOrPortraitDisabled(orient: OrientMode): boolean {
  if (orient === "portrait" || window.innerWidth <= 860) return true;
  if (window.matchMedia && window.matchMedia("(hover: none), (pointer: coarse)").matches) {
    return true;
  }
  return false;
}

function drawSealImpression(
  ctx: CanvasRenderingContext2D,
  st: SealStampImpression,
  now: number
): boolean {
  const age = now - st.born;
  if (age < 0 || age >= st.life) return false;
  const p = age / st.life;
  const alpha = (1 - p) * (1 - p * 0.45) * 0.68;
  const sc = p < 0.14 ? 1.16 - (p / 0.14) * 0.16 : 1.0;

  ctx.save();
  ctx.translate(st.x, st.y);
  ctx.rotate(st.angle);
  ctx.scale(sc, sc);
  ctx.strokeStyle = `rgba(150, 32, 23, ${alpha.toFixed(3)})`;
  ctx.fillStyle = `rgba(150, 32, 23, ${(alpha * 0.09).toFixed(3)})`;
  ctx.lineWidth = 1.75;
  ctx.fillRect(-13, -13, 26, 26);
  ctx.strokeRect(-13, -13, 26, 26);
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-10.2, -10.2, 20.4, 20.4);

  ctx.beginPath();
  ctx.lineWidth = 1.35;
  ctx.moveTo(-6.5, -4.5);
  ctx.lineTo(-1.2, -4.5);
  ctx.moveTo(-3.8, -7.6);
  ctx.lineTo(-3.8, 7.4);
  ctx.moveTo(-3.8, -1.2);
  ctx.lineTo(-6.8, 4.2);
  ctx.moveTo(1.2, -6.8);
  ctx.lineTo(6.8, -6.8);
  ctx.moveTo(4.0, -8.0);
  ctx.lineTo(4.0, -4.2);
  ctx.moveTo(1.0, -2.0);
  ctx.lineTo(7.0, -2.0);
  ctx.moveTo(4.0, -2.0);
  ctx.lineTo(0.8, 4.0);
  ctx.moveTo(6.6, 0.8);
  ctx.lineTo(1.2, 7.2);
  ctx.moveTo(3.6, 4.2);
  ctx.lineTo(7.2, 7.2);
  ctx.stroke();
  ctx.restore();
  return true;
}

export const CursorFourModesCanvas: React.FC<CursorFourModesCanvasProps> = ({
  mode,
  orient,
  isHovering3DInteractive = false
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const coreRef = useRef<HTMLDivElement | null>(null);
  const followerRef = useRef<HTMLDivElement | null>(null);

  const modeRef = useRef<CursorCompanionMode>(mode);
  const orientRef = useRef<OrientMode>(orient);
  const hover3DRef = useRef<boolean>(isHovering3DInteractive);

  modeRef.current = mode;
  orientRef.current = orient;
  hover3DRef.current = isHovering3DInteractive;

  useEffect(() => {
    const anim = {
      seeded: false,
      outside: false,
      interactive: false,
      textInput: false,
      pressed: false,
      rafActive: false,
      rafId: 0,
      dpr: 1,
      cw: 0,
      ch: 0,
      x: -200,
      y: -200,
      fx: -200,
      fy: -200,
      vx: 0,
      vy: 0,
      nibTilt: 0,
      lastMoveTs: 0,
      lastMoteTs: 0,
      flashTimer: 0,
      inkPoints: [] as InkPoint[],
      particles: [] as CursorParticle[],
      ripples: [] as CursorRipple[],
      stamps: [] as SealStampImpression[]
    };

    (window as unknown as Record<string, unknown>).__CURSOR_ANIM__ = anim;

    const resizeCanvas = () => {
      const cvs = canvasRef.current;
      if (!cvs) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      anim.dpr = dpr;
      anim.cw = w;
      anim.ch = h;
      cvs.width = Math.round(w * dpr);
      cvs.height = Math.round(h * dpr);
    };

    const clearArtifacts = () => {
      anim.inkPoints.length = 0;
      anim.particles.length = 0;
      anim.ripples.length = 0;
      anim.stamps.length = 0;
      const cvs = canvasRef.current;
      const ctx = cvs?.getContext("2d");
      if (cvs && ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, cvs.width, cvs.height);
      }
    };

    const stopLoop = () => {
      if (anim.rafId) {
        cancelAnimationFrame(anim.rafId);
        anim.rafId = 0;
      }
      anim.rafActive = false;
    };

    const stepLoop = (now: number) => {
      const curMode = modeRef.current;
      if (curMode === "off" || isCoarseOrPortraitDisabled(orientRef.current)) {
        stopLoop();
        return;
      }

      const core = coreRef.current;
      const follower = followerRef.current;
      const cvs = canvasRef.current;
      const ctx = cvs ? cvs.getContext("2d") : null;

      const lerpFactor =
        curMode === "seal"
          ? 0.22
          : curMode === "loupe"
            ? 0.28
            : curMode === "typeset"
              ? 0.18
              : 0.26;
      let dx = anim.x - anim.fx;
      let dy = anim.y - anim.fy;
      let dist = Math.hypot(dx, dy);

      if (dist < 0.12) {
        anim.fx = anim.x;
        anim.fy = anim.y;
        dx = 0;
        dy = 0;
        dist = 0;
      } else {
        anim.fx += dx * lerpFactor;
        anim.fy += dy * lerpFactor;
      }

      const targetTilt =
        curMode === "nib" ? Math.max(-11, Math.min(11, anim.vx * 5.2)) : 0;
      anim.nibTilt += (targetTilt - anim.nibTilt) * 0.24;
      anim.vx *= 0.82;
      anim.vy *= 0.82;
      if (Math.abs(anim.nibTilt) < 0.08) anim.nibTilt = 0;

      if (core && anim.seeded) {
        if (curMode === "nib" && anim.nibTilt !== 0) {
          core.style.transform = `translate3d(${anim.x.toFixed(1)}px,${anim.y.toFixed(1)}px,0) rotate(${anim.nibTilt.toFixed(2)}deg)`;
        } else {
          core.style.transform = `translate3d(${anim.x.toFixed(1)}px,${anim.y.toFixed(1)}px,0)`;
        }
      }

      if (follower && anim.seeded) {
        if (curMode === "seal" && dist > 0.6 && !anim.interactive && !anim.pressed) {
          const stretch = Math.min(0.36, dist * 0.011);
          const ang = Math.atan2(dy, dx);
          const deg = (ang * 180) / Math.PI;
          follower.style.transform =
            `translate3d(${anim.fx.toFixed(1)}px,${anim.fy.toFixed(1)}px,0) ` +
            `rotate(${deg.toFixed(1)}deg) scale(${(1 + stretch).toFixed(3)},${(1 - stretch * 0.45).toFixed(3)}) rotate(${(-deg).toFixed(1)}deg)`;
        } else {
          follower.style.transform = `translate3d(${anim.fx.toFixed(1)}px,${anim.fy.toFixed(1)}px,0)`;
        }
      }

      if (ctx && cvs) {
        ctx.setTransform(anim.dpr, 0, 0, anim.dpr, 0, 0);
        ctx.clearRect(0, 0, anim.cw, anim.ch);

        // 2a. 蘸水金笔挥毫贝塞尔墨迹游丝
        const pts = anim.inkPoints;
        while (pts.length && now - pts[0].t > 340) {
          pts.shift();
        }
        if (pts.length >= 2) {
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          for (let i = 1; i < pts.length; i++) {
            const p0 = pts[i - 1];
            const p1 = pts[i];
            const age = now - p1.t;
            const lifeRatio = Math.max(0, 1 - age / 340);
            const mix = 1 - lifeRatio;
            const r = Math.round(24 + (150 - 24) * mix);
            const g = Math.round(22 + (32 - 22) * mix);
            const b = Math.round(20 + (23 - 20) * mix);
            const w = Math.max(
              1.05,
              (3.25 - Math.min(1.9, p1.speed * 0.58)) * (0.35 + 0.65 * lifeRatio)
            );
            const mx0 = i === 1 ? p0.x : (pts[i - 2].x + p0.x) * 0.5;
            const my0 = i === 1 ? p0.y : (pts[i - 2].y + p0.y) * 0.5;
            const mx1 = (p0.x + p1.x) * 0.5;
            const my1 = (p0.y + p1.y) * 0.5;

            ctx.beginPath();
            ctx.strokeStyle = `rgba(${r},${g},${b},${(lifeRatio * 0.78).toFixed(3)})`;
            ctx.lineWidth = w;
            ctx.moveTo(mx0, my0);
            ctx.quadraticCurveTo(p0.x, p0.y, mx1, my1);
            ctx.stroke();
          }
        }

        // 2b. 朱砂落印方章残影
        for (let s = anim.stamps.length - 1; s >= 0; s--) {
          if (!drawSealImpression(ctx, anim.stamps[s], now)) {
            anim.stamps.splice(s, 1);
          }
        }

        // 2c. 光学同心波纹与套准冲击环
        for (let rIdx = anim.ripples.length - 1; rIdx >= 0; rIdx--) {
          const rp = anim.ripples[rIdx];
          const rAge = now - rp.born;
          if (rAge < 0) continue;
          if (rAge >= rp.life) {
            anim.ripples.splice(rIdx, 1);
            continue;
          }
          const tR = rAge / rp.life;
          const easeR = 1 - Math.pow(1 - tR, 3);
          const curR = rp.r0 + (rp.r1 - rp.r0) * easeR;
          const alphaR = (1 - tR) * 0.76;
          ctx.save();
          ctx.strokeStyle = `rgba(${rp.color},${alphaR.toFixed(3)})`;
          ctx.lineWidth = rp.w * (1 - tR * 0.35);
          if (rp.square) {
            ctx.strokeRect(rp.x - curR, rp.y - curR, curR * 2, curR * 2);
          } else {
            ctx.beginPath();
            ctx.arc(rp.x, rp.y, curR, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }

        // 2d. 飞白墨滴、暗房琥珀微尘、活字金粉与十字星火
        for (let pIdx = anim.particles.length - 1; pIdx >= 0; pIdx--) {
          const pt = anim.particles[pIdx];
          const pAge = now - pt.born;
          if (pAge >= pt.life) {
            anim.particles.splice(pIdx, 1);
            continue;
          }
          const tP = pAge / pt.life;
          const alphaP = (1 - tP) * 0.86;
          pt.x += pt.vx;
          pt.y += pt.vy;
          pt.vx *= 0.93;
          pt.vy *= 0.93;

          ctx.save();
          if (pt.kind === "fleck") {
            pt.rot = (pt.rot || 0) + (pt.vrot || 0);
            ctx.translate(pt.x, pt.y);
            ctx.rotate(pt.rot);
            ctx.fillStyle = `rgba(${pt.color},${alphaP.toFixed(3)})`;
            const half = pt.size * (1 - tP * 0.25) * 0.5;
            ctx.fillRect(-half, -half, half * 2, half * 2);
          } else if (pt.kind === "crossspark") {
            ctx.translate(pt.x, pt.y);
            ctx.strokeStyle = `rgba(${pt.color},${alphaP.toFixed(3)})`;
            ctx.lineWidth = 1.25;
            const arm = pt.size * (1 - tP * 0.3);
            ctx.beginPath();
            ctx.moveTo(-arm, 0);
            ctx.lineTo(arm, 0);
            ctx.moveTo(0, -arm);
            ctx.lineTo(0, arm);
            ctx.stroke();
          } else {
            ctx.fillStyle = `rgba(${pt.color},${alphaP.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, Math.max(0.5, pt.size * (1 - tP * 0.35)), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // 3. Idle 0% GPU 自动休眠检测
      const allEmpty =
        anim.inkPoints.length === 0 &&
        anim.particles.length === 0 &&
        anim.ripples.length === 0 &&
        anim.stamps.length === 0;
      if (allEmpty && dist === 0 && anim.nibTilt === 0) {
        if (ctx && cvs) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, cvs.width, cvs.height);
        }
        anim.rafId = 0;
        anim.rafActive = false;
        return;
      }

      anim.rafId = requestAnimationFrame(stepLoop);
    };

    const wakeLoop = () => {
      if (modeRef.current === "off" || isCoarseOrPortraitDisabled(orientRef.current)) return;
      if (anim.rafActive) return;
      anim.rafActive = true;
      anim.rafId = requestAnimationFrame(stepLoop);
    };

    const updateStageFlags = (targetEl: EventTarget | null) => {
      const stage = stageRef.current;
      if (!stage) return;
      const el = targetEl instanceof Element ? targetEl : null;
      const inText = Boolean(
        el?.closest('input[type="text"], input[type="search"], input:not([type]), textarea')
      );
      const inter =
        !inText &&
        (hover3DRef.current ||
          Boolean(el?.closest("#intro3dStage")) ||
          Boolean(el?.closest('button, a[href], [role="button"], label')));

      if (inText !== anim.textInput) {
        anim.textInput = inText;
        stage.classList.toggle("is-text-input", inText);
      }
      if (inter !== anim.interactive) {
        anim.interactive = inter;
        stage.classList.toggle("is-interactive", inter);
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      const curMode = modeRef.current;
      if (curMode === "off" || isCoarseOrPortraitDisabled(orientRef.current)) return;
      const stage = stageRef.current;
      const core = coreRef.current;
      const follower = followerRef.current;
      if (!stage || !core || !follower) return;

      const now = performance.now();
      const x = e.clientX;
      const y = e.clientY;

      if (!anim.seeded) {
        anim.seeded = true;
        anim.x = x;
        anim.y = y;
        anim.fx = x;
        anim.fy = y;
        anim.lastMoveTs = now;
        stage.classList.remove("is-unseeded");
        follower.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      }

      if (anim.outside) {
        anim.outside = false;
        stage.classList.remove("is-outside");
      }

      const dt = Math.max(8, now - (anim.lastMoveTs || now));
      const dx = x - anim.x;
      const dy = y - anim.y;
      const speed = Math.hypot(dx, dy) / dt;
      anim.vx = dx / dt;
      anim.vy = dy / dt;
      anim.x = x;
      anim.y = y;
      anim.lastMoveTs = now;

      if (curMode === "nib" && anim.nibTilt !== 0) {
        core.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${anim.nibTilt.toFixed(2)}deg)`;
      } else {
        core.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      }

      updateStageFlags(e.target);

      if (curMode === "nib") {
        const last = anim.inkPoints.length ? anim.inkPoints[anim.inkPoints.length - 1] : null;
        if (!last || Math.hypot(x - last.x, y - last.y) >= 2.2) {
          anim.inkPoints.push({ x, y, t: now, speed });
          if (anim.inkPoints.length > 46) anim.inkPoints.shift();
        }
      } else if (curMode === "loupe" && speed > 0.16 && now - anim.lastMoteTs > 26) {
        anim.lastMoteTs = now;
        const angL = Math.random() * Math.PI * 2;
        const radL = Math.random() * 11;
        anim.particles.push({
          kind: "mote",
          x: x + Math.cos(angL) * radL,
          y: y + Math.sin(angL) * radL,
          vx: (Math.random() - 0.5) * 0.36,
          vy: -0.22 - Math.random() * 0.38,
          size: 1.35 + Math.random() * 1.55,
          color: Math.random() > 0.35 ? "231,185,110" : "255,228,168",
          born: now,
          life: 420
        });
      } else if (curMode === "typeset" && speed > 0.18 && now - anim.lastMoteTs > 24) {
        anim.lastMoteTs = now;
        const palette = ["24,22,20", "182,151,96", "150,32,23"];
        anim.particles.push({
          kind: "fleck",
          x: x + (Math.random() - 0.5) * 9,
          y: y + (Math.random() - 0.5) * 9,
          vx: (Math.random() - 0.5) * 0.65,
          vy: 0.16 + Math.random() * 0.45,
          size: 2.0 + Math.random() * 1.4,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 0.14,
          color: palette[Math.floor(Math.random() * palette.length)],
          born: now,
          life: 380
        });
      }

      wakeLoop();
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const curMode = modeRef.current;
      if (curMode === "off" || isCoarseOrPortraitDisabled(orientRef.current)) return;

      anim.pressed = true;
      const stage = stageRef.current;
      if (stage) stage.classList.add("is-pressed");

      const now = performance.now();
      const x = e.clientX;
      const y = e.clientY;
      if (!anim.seeded) {
        anim.seeded = true;
        anim.x = x;
        anim.y = y;
        anim.fx = x;
        anim.fy = y;
        stage?.classList.remove("is-unseeded");
      }

      if (curMode === "nib") {
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6 + (Math.random() - 0.5) * 0.42;
          const sp = 1.4 + Math.random() * 2.1;
          anim.particles.push({
            kind: "inkdrop",
            x,
            y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 1.5 + Math.random() * 1.5,
            color: i % 2 === 0 ? "150,32,23" : "24,22,20",
            born: now,
            life: 390
          });
        }
        anim.ripples.push({
          x,
          y,
          r0: 3,
          r1: 24,
          w: 1.5,
          color: "150,32,23",
          born: now,
          life: 410,
          square: false
        });
      } else if (curMode === "seal") {
        anim.stamps.push({
          x,
          y,
          angle: (Math.random() - 0.5) * 0.28,
          born: now,
          life: 550
        });
        anim.ripples.push({
          x,
          y,
          r0: 11,
          r1: 28,
          w: 1.35,
          color: "150,32,23",
          born: now,
          life: 430,
          square: true
        });
      } else if (curMode === "loupe") {
        if (stage) {
          stage.classList.add("is-shutter-flash");
          if (anim.flashTimer) window.clearTimeout(anim.flashTimer);
          anim.flashTimer = window.setTimeout(() => {
            stage.classList.remove("is-shutter-flash");
          }, 220);
        }
        anim.ripples.push({
          x,
          y,
          r0: 6,
          r1: 30,
          w: 1.6,
          color: "150,32,23",
          born: now,
          life: 460,
          square: false
        });
        anim.ripples.push({
          x,
          y,
          r0: 12,
          r1: 46,
          w: 1.25,
          color: "212,168,94",
          born: now + 35,
          life: 510,
          square: false
        });
      } else if (curMode === "typeset") {
        if (stage) {
          stage.classList.add("is-ratchet-flash");
          if (anim.flashTimer) window.clearTimeout(anim.flashTimer);
          anim.flashTimer = window.setTimeout(() => {
            stage.classList.remove("is-ratchet-flash");
          }, 220);
        }
        for (let k = 0; k < 8; k++) {
          const ak = (Math.PI * 2 * k) / 8;
          const vk = (k % 2 === 0 ? 2.4 : 1.65) + Math.random() * 0.55;
          anim.particles.push({
            kind: "crossspark",
            x,
            y,
            vx: Math.cos(ak) * vk,
            vy: Math.sin(ak) * vk,
            size: 3.1,
            color: k % 2 === 0 ? "150,32,23" : "24,22,20",
            born: now,
            life: 430
          });
        }
        anim.ripples.push({
          x,
          y,
          r0: 8,
          r1: 27,
          w: 1.25,
          color: "24,22,20",
          born: now,
          life: 390,
          square: true
        });
      }

      wakeLoop();
    };

    const onMouseUp = () => {
      anim.pressed = false;
      stageRef.current?.classList.remove("is-pressed");
    };

    const onMouseLeave = () => {
      anim.outside = true;
      anim.pressed = false;
      const stage = stageRef.current;
      if (stage) {
        stage.classList.add("is-outside");
        stage.classList.remove("is-pressed");
      }
    };

    (window as unknown as Record<string, unknown>).__CURSOR_FX_DEBUG__ = anim;
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("mousedown", onMouseDown, { passive: true });
    window.addEventListener("mouseup", onMouseUp, { passive: true });
    document.addEventListener("mouseleave", onMouseLeave);

    return () => {
      stopLoop();
      clearArtifacts();
      if (anim.flashTimer) window.clearTimeout(anim.flashTimer);
      document.documentElement.classList.remove("has-custom-cursor");
      window.removeEventListener("resize", resizeCanvas);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("mouseleave", onMouseLeave);
      const win = window as unknown as Record<string, unknown>;
      delete win.__CURSOR_ANIM__;
      delete win.__CURSOR_FX_DEBUG__;
    };
  }, []);

  useEffect(() => {
    const syncTakeover = () => {
      const active = mode !== "off" && !isCoarseOrPortraitDisabled(orient);
      document.documentElement.classList.toggle("has-custom-cursor", active);
      stageRef.current?.classList.toggle("is-off", !active);
      canvasRef.current?.classList.toggle("is-off", !active);
    };
    syncTakeover();
    window.addEventListener("resize", syncTakeover);
    return () => window.removeEventListener("resize", syncTakeover);
  }, [mode, orient]);

  useEffect(() => {
    stageRef.current?.classList.toggle("is-interactive", isHovering3DInteractive);
  }, [isHovering3DInteractive]);

  return (
    <>
      <canvas className="cursor-fx-canvas" id="cursorFxCanvas" ref={canvasRef} aria-hidden="true" />
      <div
        className="custom-cursor-stage is-unseeded"
        id="customCursorStage"
        data-mode={mode}
        ref={stageRef}
        aria-hidden="true"
      >
        <div className="cursor-follower" id="cursorFollower" ref={followerRef}>
          {mode === "nib" && (
            <div className="cursor-follower-inner nib-focus-ring">
              <svg viewBox="0 0 30 30" width="30" height="30" fill="none" aria-hidden="true">
                <circle
                  cx="15"
                  cy="15"
                  r="12.5"
                  stroke="#962017"
                  strokeWidth="1.3"
                  strokeDasharray="3.2 2.6"
                />
                <circle
                  cx="15"
                  cy="15"
                  r="9.2"
                  stroke="#181614"
                  strokeOpacity="0.34"
                  strokeWidth="0.8"
                />
              </svg>
            </div>
          )}
          {mode === "seal" && (
            <div className="cursor-follower-inner seal-ring-box">
              <svg viewBox="0 0 44 44" width="100%" height="100%" fill="none" aria-hidden="true">
                <circle
                  className="seal-ring-main"
                  cx="22"
                  cy="22"
                  r="16.5"
                  stroke="#B69760"
                  strokeWidth="1.55"
                />
                <circle
                  cx="22"
                  cy="22"
                  r="19.5"
                  stroke="#181614"
                  strokeOpacity="0.3"
                  strokeWidth="0.8"
                  strokeDasharray="2.6 2.6"
                />
                <g className="seal-ring-ticks" stroke="#962017" strokeWidth="1.65" strokeLinecap="round">
                  <path d="M7 13 V7 H13" />
                  <path d="M31 7 H37 V13" />
                  <path d="M37 31 V37 H31" />
                  <path d="M13 37 H7 V31" />
                </g>
              </svg>
            </div>
          )}
          {mode === "loupe" && (
            <div className="cursor-follower-inner loupe-body-wrap">
              <svg viewBox="0 0 56 56" width="56" height="56" fill="none" aria-hidden="true">
                <circle cx="24" cy="24" r="18.6" fill="url(#loupe-amber-glow)" />
                <g
                  className="loupe-shutter-blades"
                  stroke="#241811"
                  strokeWidth="1.15"
                  fill="rgba(24,22,20,0.14)"
                >
                  <path d="M24 6.5 L31 19 L17 16 Z" />
                  <path d="M39.2 15.2 L29 27 L25 14 Z" />
                  <path d="M39.2 32.8 L24 29 L33 19 Z" />
                  <path d="M24 41.5 L17 29 L31 32 Z" />
                  <path d="M8.8 32.8 L19 21 L23 34 Z" />
                  <path d="M8.8 15.2 L24 19 L15 29 Z" />
                </g>
                <circle cx="24" cy="24" r="19" stroke="#C5A875" strokeWidth="2.15" />
                <circle
                  cx="24"
                  cy="24"
                  r="20.4"
                  stroke="#181614"
                  strokeOpacity="0.58"
                  strokeWidth="0.95"
                />
                <g className="loupe-dial-ring" stroke="#8C6D3F" strokeWidth="1.35">
                  <circle cx="24" cy="24" r="15.4" strokeDasharray="2.2 3.9" />
                  <line x1="24" y1="6.2" x2="24" y2="9.6" strokeWidth="1.7" />
                  <line x1="24" y1="38.4" x2="24" y2="41.8" strokeWidth="1.7" />
                  <line x1="6.2" y1="24" x2="9.6" y2="24" strokeWidth="1.7" />
                  <line x1="38.4" y1="24" x2="41.8" y2="24" strokeWidth="1.7" />
                </g>
                <path
                  d="M13.2 16.2 A13 13 0 0 1 29.2 11.4"
                  stroke="#FFFDF9"
                  strokeOpacity="0.55"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                />
                <line
                  x1="37.6"
                  y1="37.6"
                  x2="42.4"
                  y2="42.4"
                  stroke="#DECBA8"
                  strokeWidth="3.4"
                  strokeLinecap="round"
                />
                <line
                  x1="41.8"
                  y1="41.8"
                  x2="52.6"
                  y2="52.6"
                  stroke="#23160F"
                  strokeWidth="4.8"
                  strokeLinecap="round"
                />
                <line
                  x1="42.3"
                  y1="42.3"
                  x2="51.8"
                  y2="51.8"
                  stroke="#9D8051"
                  strokeWidth="1.15"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          )}
          {mode === "typeset" && (
            <div className="cursor-follower-inner typeset-red-plate">
              <svg viewBox="0 0 40 40" width="40" height="40" fill="none" aria-hidden="true">
                <circle
                  cx="20"
                  cy="20"
                  r="7.4"
                  stroke="#962017"
                  strokeWidth="1.2"
                  strokeOpacity="0.88"
                />
                <line
                  x1="20"
                  y1="9.6"
                  x2="20"
                  y2="30.4"
                  stroke="#962017"
                  strokeWidth="1.15"
                  strokeOpacity="0.88"
                />
                <line
                  x1="9.6"
                  y1="20"
                  x2="30.4"
                  y2="20"
                  stroke="#962017"
                  strokeWidth="1.15"
                  strokeOpacity="0.88"
                />
              </svg>
            </div>
          )}
        </div>

        <div className="cursor-core" id="cursorCore" ref={coreRef}>
          {mode === "nib" && (
            <div className="cursor-core-inner nib-svg-wrap">
              <svg viewBox="0 0 34 34" width="34" height="34" fill="none" aria-hidden="true">
                <path
                  d="M17.8 14.2 L24.8 21.2 L32.2 28.6 L28.6 32.2 L21.2 24.8 L14.2 17.8 Z"
                  fill="#231710"
                  stroke="#181614"
                  strokeWidth="1.15"
                  strokeLinejoin="round"
                />
                <path
                  d="M15.4 11.8 L21.2 17.6 L17.6 21.2 L11.8 15.4 Z"
                  fill="#DECBA8"
                  stroke="#181614"
                  strokeWidth="1.1"
                />
                <path
                  d="M1.1 1.1 L13.8 5.1 L19.1 13.5 L13.5 19.1 L5.1 13.8 Z"
                  fill="#D5B986"
                  stroke="#181614"
                  strokeWidth="1.25"
                  strokeLinejoin="round"
                />
                <path d="M1.1 1.1 L13.8 5.1 L16.4 9.3 L8.6 8.6 Z" fill="#F1E3C6" />
                <line
                  x1="1.3"
                  y1="1.3"
                  x2="10.3"
                  y2="10.3"
                  stroke="#181614"
                  strokeWidth="1.15"
                  strokeLinecap="round"
                />
                <circle cx="10.7" cy="10.7" r="1.75" fill="#962017" stroke="#181614" strokeWidth="0.9" />
                <circle cx="1.45" cy="1.45" r="1.25" fill="#962017" />
              </svg>
            </div>
          )}
          {mode === "seal" && <div className="cursor-core-inner seal-core-dot" />}
          {mode === "loupe" && (
            <div className="cursor-core-inner loupe-core-pin">
              <svg viewBox="0 0 14 14" width="14" height="14" fill="none" aria-hidden="true">
                <line x1="7" y1="1" x2="7" y2="4.8" stroke="#962017" strokeWidth="1.25" />
                <line x1="7" y1="9.2" x2="7" y2="13" stroke="#962017" strokeWidth="1.25" />
                <line x1="1" y1="7" x2="4.8" y2="7" stroke="#962017" strokeWidth="1.25" />
                <line x1="9.2" y1="7" x2="13" y2="7" stroke="#962017" strokeWidth="1.25" />
                <circle cx="7" cy="7" r="1.3" fill="#962017" />
              </svg>
            </div>
          )}
          {mode === "typeset" && (
            <div className="cursor-core-inner typeset-black-plate">
              <svg viewBox="0 0 40 40" width="40" height="40" fill="none" aria-hidden="true">
                <g className="typeset-crop-corners" stroke="#181614" strokeWidth="1.55">
                  <path d="M6 13 V6 H13" />
                  <path d="M27 6 H34 V13" />
                  <path d="M34 27 V34 H27" />
                  <path d="M13 34 H6 V27" />
                </g>
                <g className="typeset-cross-inner" stroke="#181614" strokeWidth="1.25">
                  <circle cx="20" cy="20" r="7.4" />
                  <line x1="20" y1="8.2" x2="20" y2="31.8" />
                  <line x1="8.2" y1="20" x2="31.8" y2="20" />
                </g>
              </svg>
            </div>
          )}
        </div>
      </div>
    </>
  );
};
