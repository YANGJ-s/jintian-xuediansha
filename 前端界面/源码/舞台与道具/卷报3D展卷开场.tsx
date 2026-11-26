import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState
} from "react";
import ReactDOM from "react-dom";
import * as THREE from "three";
import type {
  CursorCompanionMode,
  OrientMode,
  PresetTopicKey
} from "../数据类型/专刊契约";
import type { Roll3DConfigItem } from "../状态管理/专刊数据适配器";
import { buildPbrDeskStudioAssets } from "./写实器物PBR构建器";

export interface Intro3DUnrollHandle {
  playIntroAnimation: (opts?: { fromPickerPose?: boolean; freezeMs?: number }) => void;
  finishIntroSeamless: (triggerAfterglow?: boolean) => void;
  enterRollPickerMode: () => void;
  exitRollPickerMode: (immediate?: boolean) => void;
  pickRollAndUnfurl: (topicKey: PresetTopicKey) => void;
  syncMainTargets: (renderImmediate?: boolean) => void;
}

export interface Intro3DUnrollStageProps {
  topicKey: PresetTopicKey;
  coldQuery: string;
  orient: OrientMode;
  cursorMode: CursorCompanionMode;
  rollConfigs: Roll3DConfigItem[];
  skipIntroInitially: boolean;
  introFreezeMsInitially: number | null;
  deskRef: React.RefObject<HTMLDivElement>;
  scaleSlotRef: React.RefObject<HTMLDivElement>;
  tiltStageRef: React.RefObject<HTMLDivElement>;
  sheetRef: React.RefObject<HTMLElement>;
  onSelectRollToUnfurl: (nextKey: PresetTopicKey) => void;
  onRollPickerStateChange: (active: boolean) => void;
  onIntroPlayingChange?: (playing: boolean) => void;
  onHoverInteractive3DChange: (hovering: boolean) => void;
  onWebglStatusChange?: (ready: boolean) => void;
  onFallbackToNewsstand?: () => void;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

interface RollMeshRecord {
  cfg: Roll3DConfigItem;
  group: THREE.Group;
  innerSpin: THREE.Group;
  spindleGroup: THREE.Group;
  obiCanvas: HTMLCanvasElement;
  obiTex: THREE.CanvasTexture;
  obiMat: THREE.MeshStandardMaterial;
  hitMesh: THREE.Mesh;
  hoverLift: number;
}

interface CamTransitionState {
  startTime: number;
  duration: number;
  fromCam: { x: number; y: number; z: number; pitch: number; yaw: number };
  toCam: { x: number; y: number; z: number; pitch: number; yaw: number };
  fromFog: number;
  toFog: number;
  rollAnims: Array<{
    obj: RollMeshRecord;
    fromPos: { x: number; y: number; z: number };
    toPos: { x: number; y: number; z: number };
    fromYaw: number;
    toYaw: number;
    fromScale: number;
    toScale: number;
    fromSpin: number;
    toSpin: number;
  }>;
  onComplete?: () => void;
}

function createRolledPaperTexture(maxAniso: number): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 512;
  cv.height = 512;
  const ctx = cv.getContext("2d")!;

  const g = ctx.createLinearGradient(0, 0, 512, 0);
  g.addColorStop(0, "#DFD5C1");
  g.addColorStop(0.32, "#ECE4D4");
  g.addColorStop(0.68, "#E3D9C5");
  g.addColorStop(1, "#D8CCB5");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = "rgba(28, 24, 19, 0.055)";
  for (let col = 24; col < 496; col += 58) {
    ctx.fillRect(col, 18, 1.2, 476);
    for (let row = 26; row < 486; row += 7) {
      const w = 28 + ((col * 7 + row * 13) % 22);
      ctx.fillRect(col + 5, row, w, 2.2);
    }
  }

  ctx.fillStyle = "rgba(40, 32, 22, 0.22)";
  ctx.fillRect(252, 0, 2, 512);
  ctx.fillStyle = "rgba(255, 250, 240, 0.45)";
  ctx.fillRect(254, 0, 1.5, 512);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createSpiralCapTexture(maxAniso: number): THREE.CanvasTexture {
  const S = 512;
  const cv = document.createElement("canvas");
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext("2d")!;
  const cx = S * 0.5;
  const cy = S * 0.5;

  ctx.fillStyle = "#CFC1A6";
  ctx.fillRect(0, 0, S, S);

  for (let r = S * 0.49; r > S * 0.13; r -= 7.2) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = Math.floor(r / 7.2) % 2 === 0 ? "#E7DEC9" : "#D3C5AA";
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "rgba(42, 33, 23, 0.55)";
    ctx.stroke();
  }

  ctx.beginPath();
  const turns = 11.5;
  const rMin = S * 0.135;
  const rMax = S * 0.485;
  for (let a = 0; a <= Math.PI * 2 * turns; a += 0.08) {
    const prog = a / (Math.PI * 2 * turns);
    const rr = lerp(rMin, rMax, prog);
    const px = cx + Math.cos(a) * rr;
    const py = cy + Math.sin(a) * rr;
    if (a === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = "rgba(31, 24, 17, 0.62)";
  ctx.lineWidth = 2.1;
  ctx.stroke();

  const coreGrad = ctx.createRadialGradient(cx, cy, S * 0.02, cx, cy, S * 0.145);
  coreGrad.addColorStop(0, "#0E0906");
  coreGrad.addColorStop(0.76, "#1E140E");
  coreGrad.addColorStop(1, "#3D2E21");
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.14, 0, Math.PI * 2);
  ctx.fillStyle = coreGrad;
  ctx.fill();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function drawObiLabelCanvas(cv: HTMLCanvasElement, cfg: Roll3DConfigItem): void {
  const W = 1024;
  const H = 768;
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d")!;

  ctx.fillStyle = cfg.obiBg;
  ctx.fillRect(0, 0, W, H);

  const cylShade = ctx.createLinearGradient(0, 0, W, 0);
  cylShade.addColorStop(0.0, "rgba(12, 8, 5, 0.18)");
  cylShade.addColorStop(0.32, "rgba(255, 250, 240, 0.04)");
  cylShade.addColorStop(0.5, "rgba(255, 252, 244, 0.08)");
  cylShade.addColorStop(0.72, "rgba(12, 8, 5, 0.06)");
  cylShade.addColorStop(1.0, "rgba(12, 8, 5, 0.20)");
  ctx.fillStyle = cylShade;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "rgba(255, 248, 232, 0.035)";
  for (let i = 0; i < 420; i++) {
    ctx.fillRect((i * 73) % W, (i * 139) % H, 22, 1.4);
  }

  ctx.fillStyle = cfg.obiAccent;
  ctx.fillRect(0, 0, W, 24);
  ctx.fillRect(0, H - 24, W, 24);

  ctx.fillStyle = cfg.obiBorder;
  ctx.fillRect(0, 30, W, 4);
  ctx.fillRect(0, H - 34, W, 4);

  ctx.save();
  ctx.translate(W * 0.49, H * 0.5);
  ctx.rotate(Math.PI / 2);

  const titleLen = Math.max(4, cfg.title.length);
  const titlePx = Math.min(82, Math.floor(460 / titleLen));

  ctx.fillStyle = cfg.key === "self-media" ? "#8E2219" : cfg.obiInk;
  ctx.font = `900 ${titlePx}px "Noto Serif SC", "Source Han Serif SC", "Songti SC", "SimSun", serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(cfg.title, 0, -28, 540);

  ctx.strokeStyle = cfg.obiAccent;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-240, 26);
  ctx.lineTo(240, 26);
  ctx.stroke();

  ctx.fillStyle = cfg.obiInk;
  ctx.font = '700 25px "JetBrains Mono", "Noto Sans SC", monospace';
  ctx.fillText(cfg.sub, 0, 62, 540);

  ctx.font = '700 18px "Noto Sans SC", sans-serif';
  ctx.fillStyle = cfg.obiAccent;
  ctx.fillText("今天学点啥 · 知乎真话汇编", 0, -92);
  ctx.restore();

  const drawBackStamp = (cxPos: number) => {
    ctx.save();
    ctx.translate(cxPos, H * 0.5);
    ctx.rotate(Math.PI / 2);
    ctx.strokeStyle = cfg.obiAccent;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-180, -48, 360, 96);
    ctx.fillStyle = cfg.obiInk;
    ctx.font = '800 28px "Noto Serif SC", "SimSun", serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(cfg.badge, 0, -10);
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(cfg.serial, 0, 22);
    ctx.restore();
  };
  drawBackStamp(0);
  drawBackStamp(W);
}

function drawVectorCopperplate(
  ctx: CanvasRenderingContext2D,
  topicKey: PresetTopicKey,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.fillStyle = "#DFD6C3";
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = "rgba(20, 19, 17, 0.14)";
  ctx.lineWidth = 1;
  for (let hi = -h; hi < w + h; hi += 6) {
    ctx.beginPath();
    ctx.moveTo(x + hi, y);
    ctx.lineTo(x + hi - h * 0.65, y + h);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(20, 19, 17, 0.08)";
  for (let hj = 0; hj < h; hj += 5) {
    ctx.beginPath();
    ctx.moveTo(x, y + hj);
    ctx.lineTo(x + w, y + hj);
    ctx.stroke();
  }

  ctx.strokeStyle = "#141311";
  ctx.lineWidth = 1.4;
  ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);

  const cx = x + w * 0.5;
  const cy = y + h * 0.52;
  const sc = Math.min(w, h) / 240;

  ctx.strokeStyle = "#141311";
  ctx.fillStyle = "#141311";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (topicKey === "video-editing") {
    const rReel = 46 * sc;
    [-54 * sc, 54 * sc].forEach((dx) => {
      ctx.lineWidth = 2.6 * sc;
      ctx.beginPath();
      ctx.arc(cx + dx, cy - 12 * sc, rReel, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.4 * sc;
      ctx.beginPath();
      ctx.arc(cx + dx, cy - 12 * sc, rReel * 0.32, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.fillStyle = "#141311";
    ctx.fillRect(cx - 98 * sc, cy + 48 * sc, 196 * sc, 28 * sc);
    ctx.fillStyle = "#DFD6C3";
    for (let fi = -4; fi <= 4; fi++) {
      ctx.fillRect(cx + fi * 20 * sc - 7 * sc, cy + 54 * sc, 14 * sc, 16 * sc);
    }
  } else if (topicKey === "guitar") {
    ctx.lineWidth = 2.8 * sc;
    ctx.beginPath();
    ctx.arc(cx, cy - 6 * sc, 52 * sc, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(20,19,17,0.82)";
    ctx.beginPath();
    ctx.arc(cx, cy - 6 * sc, 42 * sc, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#141311";
    ctx.fillRect(cx - 56 * sc, cy + 62 * sc, 112 * sc, 16 * sc);
    for (let st = -2.5; st <= 2.5; st += 1) {
      ctx.strokeStyle = st < 0 ? "#EDE6D8" : "#941E17";
      ctx.lineWidth = (1.6 - st * 0.12) * sc;
      ctx.beginPath();
      ctx.moveTo(cx + st * 9 * sc, y + 8);
      ctx.lineTo(cx + st * 9 * sc, cy + 74 * sc);
      ctx.stroke();
    }
  } else if (topicKey === "cold") {
    ctx.lineWidth = 2.4 * sc;
    ctx.beginPath();
    ctx.arc(cx, cy, 62 * sc, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.2 * sc;
    ctx.beginPath();
    ctx.arc(cx, cy, 46 * sc, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#941E17";
    ctx.lineWidth = 2.4 * sc;
    ctx.beginPath();
    ctx.moveTo(cx - 42 * sc, cy + 28 * sc);
    ctx.lineTo(cx + 42 * sc, cy - 28 * sc);
    ctx.stroke();
  } else {
    ctx.fillStyle = "#EAE1CE";
    ctx.strokeStyle = "#141311";
    ctx.lineWidth = 2 * sc;
    ctx.fillRect(cx - 86 * sc, cy + 16 * sc, 108 * sc, 56 * sc);
    ctx.strokeRect(cx - 86 * sc, cy + 16 * sc, 108 * sc, 56 * sc);
    const mx = cx + 44 * sc;
    const my = cy - 24 * sc;
    ctx.strokeStyle = "#141311";
    ctx.lineWidth = 2.6 * sc;
    ctx.strokeRect(mx - 18 * sc, my - 34 * sc, 36 * sc, 56 * sc);
    ctx.lineWidth = 2.8 * sc;
    ctx.beginPath();
    ctx.arc(mx, my - 4 * sc, 26 * sc, 0.1, Math.PI - 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx, my + 22 * sc);
    ctx.lineTo(mx, cy + 68 * sc);
    ctx.moveTo(mx - 28 * sc, cy + 68 * sc);
    ctx.lineTo(mx + 28 * sc, cy + 68 * sc);
    ctx.stroke();
  }

  ctx.restore();
}

export const Intro3DUnrollStage = forwardRef<Intro3DUnrollHandle, Intro3DUnrollStageProps>(
  (props, ref) => {
    const {
      topicKey,
      coldQuery,
      orient,
      rollConfigs,
      deskRef,
      scaleSlotRef,
      tiltStageRef,
      sheetRef
    } = props;

    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const hoverCardRef = useRef<HTMLDivElement | null>(null);

    const [rollPickerActive, setRollPickerActive] = useState(false);
    const [hoveredRollKey, setHoveredRollKey] = useState<PresetTopicKey | null>(null);
    const [introPlaying, setIntroPlaying] = useState(false);

    const latestPropsRef = useRef(props);
    latestPropsRef.current = props;

    const engineRef = useRef<{
      ready: boolean;
      renderer: THREE.WebGLRenderer | null;
      scene: THREE.Scene | null;
      camera: THREE.PerspectiveCamera | null;
      rollWarmLight: THREE.PointLight | null;
      rolls: Record<string, RollMeshRecord>;
      rollList: RollMeshRecord[];
      ribbonGroup: THREE.Group | null;
      ribbonLitMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial> | null;
      ribbonGeom: THREE.PlaneGeometry | null;
      frontpageCanvas: HTMLCanvasElement | null;
      frontpageTex: THREE.CanvasTexture | null;
      raycaster: THREE.Raycaster | null;
      pointerNDC: THREE.Vector2;
      rollRadius: number;
      rollLength: number;
      yPaper: number;
      camTransition: CamTransitionState | null;
      hoveredPickerRoll: PresetTopicKey | null;
      pickerActive: boolean;
      introPlaying: boolean;
      introRafId: number;
      settleTimer: number;
      exitTimer: number;
      loopActive: boolean;
      loopRafId: number;
    }>({
      ready: false,
      renderer: null,
      scene: null,
      camera: null,
      rollWarmLight: null,
      rolls: {},
      rollList: [],
      ribbonGroup: null,
      ribbonLitMesh: null,
      ribbonGeom: null,
      frontpageCanvas: null,
      frontpageTex: null,
      raycaster: null,
      pointerNDC: new THREE.Vector2(-9, -9),
      rollRadius: 0.47,
      rollLength: 3.68,
      yPaper: 0.008,
      camTransition: null,
      hoveredPickerRoll: null,
      pickerActive: false,
      introPlaying: false,
      introRafId: 0,
      settleTimer: 0,
      exitTimer: 0,
      loopActive: false,
      loopRafId: 0
    });

    const computeExactMainView = useCallback(() => {
      const sheet = sheetRef.current;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const isPort = latestPropsRef.current.orient === "portrait";
      const wPaper = isPort ? 3.68 : 13.8;
      const hPaper = isPort ? 7.68 : 8.1;

      const rect = sheet
        ? sheet.getBoundingClientRect()
        : { left: vw * 0.08, top: vh * 0.08, width: vw * 0.84, height: vh * 0.84 };
      const rectH = Math.max(40, rect.height);
      const pxToWorld = hPaper / rectH;
      const visH = vh * pxToWorld;
      const visW = vw * pxToWorld;

      const fovDeg = engineRef.current.camera ? engineRef.current.camera.fov : 38;
      const halfFovRad = (fovDeg * 0.5 * Math.PI) / 180;
      const camDist = (visH * 0.5) / Math.tan(halfFovRad);

      const dxPx = rect.left + rect.width * 0.5 - vw * 0.5;
      const dyPx = rect.top + rect.height * 0.5 - vh * 0.5;
      const camX = -dxPx * pxToWorld;
      const camY = engineRef.current.yPaper + camDist;
      const camZ = -dyPx * pxToWorld;

      return {
        isPortrait: isPort,
        wPaper,
        hPaper,
        camX,
        camY,
        camZ,
        visW,
        visH,
        pLeft: -wPaper * 0.5,
        pRight: wPaper * 0.5,
        pTop: -hPaper * 0.5,
        pBot: hPaper * 0.5,
        vLeft: camX - visW * 0.5,
        vRight: camX + visW * 0.5,
        vTop: camZ - visH * 0.5,
        vBot: camZ + visH * 0.5
      };
    }, [sheetRef]);

    const computeOverviewPose = useCallback(() => {
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const aspect = vw / vh;
      const narrowFactor = aspect < 0.85 ? clamp((0.85 - aspect) * 1.9, 0, 1) : 0;
      return {
        camX: 0,
        camY: lerp(11.35, 16.8, narrowFactor),
        camZ: lerp(8.15, 11.9, narrowFactor),
        pitch: -0.955,
        yaw: 0,
        rollScale: lerp(1.0, 0.56, narrowFactor),
        xSpread: lerp(1.0, 0.64, narrowFactor),
        zSpread: lerp(1.0, 1.32, narrowFactor)
      };
    }, []);

    const bakeFrontpageCanvas = useCallback((curTopic: PresetTopicKey, isPortrait: boolean) => {
      const eng = engineRef.current;
      if (!eng.frontpageCanvas) {
        eng.frontpageCanvas = document.createElement("canvas");
      }
      const cv = eng.frontpageCanvas;
      const W = isPortrait ? 736 : 1380;
      const H = isPortrait ? 1536 : 810;
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      const ctx = cv.getContext("2d")!;

      ctx.fillStyle = "#EFE9DC";
      ctx.fillRect(0, 0, W, H);

      const edgeGrad = ctx.createRadialGradient(
        W * 0.5,
        H * 0.5,
        W * 0.25,
        W * 0.5,
        H * 0.5,
        W * 0.72
      );
      edgeGrad.addColorStop(0, "rgba(239,233,220,0)");
      edgeGrad.addColorStop(1, "rgba(198,186,162,0.22)");
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(0, 0, W, H);

      const fillSharpBox = (
        x: number,
        y: number,
        w: number,
        h: number,
        bg?: string,
        topRulePx?: number
      ) => {
        ctx.fillStyle = bg || "#F6F1E5";
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = "rgba(24,22,20,0.26)";
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, w, h);
        if (topRulePx) {
          ctx.fillStyle = "#181614";
          ctx.fillRect(x, y, w, topRulePx);
        }
      };

      if (!isPortrait) {
        ctx.fillStyle = "#181614";
        ctx.fillRect(28, 32, W - 56, 1.2);
        fillSharpBox(28, 40, 344, 92, "#F6F1E5", 0);

        ctx.save();
        ctx.fillStyle = "#181614";
        ctx.font = '900 44px "Noto Serif SC", "Source Han Serif SC", "Songti SC", "SimSun", serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("今 天 学 点 啥", W * 0.5 - 14, 78);
        // 报头右侧 L1 朱砂篆刻红印落位
        ctx.fillStyle = "#962017";
        ctx.fillRect(W * 0.5 + 148, 60, 34, 34);
        ctx.font = '700 13px "Noto Sans SC", sans-serif';
        ctx.fillStyle = "#48423B";
        ctx.fillText(
          "知乎过来人真话汇编 · 3 分钟摸清真实底线、常见踩坑与上手路线",
          W * 0.5,
          117
        );
        ctx.restore();

        fillSharpBox(1014, 40, 338, 92, "#F6F1E5", 0);
        ctx.fillStyle = "#962017";
        ctx.fillRect(1258, 86, 82, 32);

        ctx.fillStyle = "#181614";
        ctx.fillRect(28, 139, W - 56, 3);
        ctx.fillRect(28, 145, W - 56, 1.2);

        const gx = 28;
        const gy = 156;
        const wLeft = 532;
        const wCenter = 324;
        const wRight = 440;
        const xCenter = gx + wLeft + 14;
        const xRight = xCenter + wCenter + 14;

        ctx.fillStyle = "#962017";
        ctx.fillRect(gx, gy + 8, 34, 34);
        drawVectorCopperplate(ctx, curTopic, gx + wLeft - 172, gy + 48, 170, 140);
        fillSharpBox(gx, gy + 206, wLeft, 138, "#F6F1E5", 0);

        const ly2 = gy + 366;
        ctx.fillStyle = "#17496E";
        ctx.fillRect(gx, ly2 + 8, 34, 34);
        const subColW = (wLeft - 18) * 0.5;
        for (let bi = 0; bi < 3; bi++) {
          const by = ly2 + 52 + bi * 64;
          fillSharpBox(gx, by, subColW, 54, "#F6F1E5", 0);
          ctx.fillStyle = "#17496E";
          ctx.fillRect(gx + 10, by + 30, (subColW - 20) * (0.72 - bi * 0.18), 8);

          const rbx = gx + subColW + 18;
          fillSharpBox(rbx, by, subColW, 54, "#F6F1E5", 0);
          ctx.fillStyle = "#962017";
          ctx.fillRect(rbx + 10, by + 30, (subColW - 20) * (0.66 - bi * 0.15), 8);
        }

        fillSharpBox(xCenter, gy, wCenter, 264, "#E6DEC9", 2);
        const cy2 = gy + 276;
        fillSharpBox(xCenter, cy2 + 44, wCenter, 128, "rgba(150,32,23,0.07)", 0);
        fillSharpBox(xCenter, cy2 + 180, wCenter, 128, "rgba(24,86,58,0.08)", 0);

        for (let si = 0; si < 4; si++) {
          fillSharpBox(xRight, gy + 44 + si * 90, wRight, 82, "#F6F1E5", 0);
        }
        fillSharpBox(xRight, gy + 424, wRight, 202, "#F6F1E5", 0);
      } else {
        ctx.fillStyle = "#181614";
        ctx.font = '900 40px "Noto Serif SC", "SimSun", serif';
        ctx.fillText("今天学点啥", 28, 72);
        ctx.fillStyle = "#962017";
        ctx.fillRect(W - 148, 42, 120, 34);
        ctx.fillStyle = "#181614";
        ctx.fillRect(28, 92, W - 56, 4);
        fillSharpBox(28, 182, W - 56, 152, "#F6F1E5", 2);
        fillSharpBox(28, 354, W - 56, 460, "#F6F1E5", 3);
        drawVectorCopperplate(ctx, curTopic, 46, 424, W - 92, 250);
        fillSharpBox(28, 834, W - 56, 660, "#F6F1E5", 2);
      }

      if (eng.frontpageTex) {
        eng.frontpageTex.needsUpdate = true;
      }
    }, []);

    const updateRibbonWaveGeometry = useCallback(
      (params: {
        rollX: number;
        rollZ: number;
        rollOuterR: number;
        extractW: number;
        fullExtractW: number;
        pAlign: number;
        xFlatLeft: number;
        xFlatRight: number;
        zFlatPivot: number;
        hSpan: number;
        yPivot: number;
        layAngle: number;
        waveAmp: number;
        wavePhase: number;
        curlAmp: number;
        airAmp: number;
      }) => {
        const eng = engineRef.current;
        const geom = eng.ribbonGeom;
        if (!geom) return;
        const posAttr = geom.attributes.position as THREE.BufferAttribute;
        const uvAttr = geom.attributes.uv as THREE.BufferAttribute;
        const colAttr = geom.attributes.color as THREE.BufferAttribute | undefined;
        const segX = 64;
        const segZ = 32;

        const rBack = params.rollOuterR + 0.036;
        const extractW = Math.max(0, params.extractW || 0);
        const fullExtractW = Math.max(0.1, params.fullExtractW || 7.8);
        const uTailRelease = clamp((extractW / fullExtractW - 0.82) / 0.18, 0, 1);
        const tailSmooth = uTailRelease * uTailRelease * (3 - 2 * uTailRelease);
        const wrapArcAngle = 0.48 * (1 - tailSmooth);
        const arcLen = wrapArcAngle * rBack;
        const totalPeelLen = arcLen + extractW;

        const pAlign = clamp(params.pAlign || 0, 0, 1);
        const theta = clamp(params.layAngle || 0, 0, Math.PI * 0.5);
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        const minY = eng.yPaper;

        let idx = 0;
        for (let iz = 0; iz <= segZ; iz++) {
          const vNorm = iz / segZ;
          const uFromBottom = 1 - vNorm;
          const d = uFromBottom * params.hSpan;
          const vBow = Math.sin(Math.PI * uFromBottom);

          for (let ix = 0; ix <= segX; ix++) {
            const s = ix / segX;
            const dist = s * totalPeelLen;

            let peelX: number;
            let peelZ: number;
            let clearGate: number;
            if (arcLen > 0.0001 && dist <= arcLen) {
              const ang = (arcLen - dist) / rBack;
              peelX = params.rollX - rBack * Math.sin(ang);
              peelZ = params.rollZ - rBack * Math.cos(ang);
              clearGate = 0;
            } else {
              const uOut = dist - arcLen;
              peelX = params.rollX + uOut;
              const gRaw = clamp((uOut - rBack * 1.06) / (rBack * 1.38), 0, 1);
              clearGate = gRaw * gRaw * (3 - 2 * gRaw);
              peelZ = params.rollZ - rBack + clearGate * (rBack * 0.78);
            }

            const xBase = lerp(peelX, lerp(params.xFlatLeft, params.xFlatRight, s), pAlign);
            const zBase = lerp(peelZ, params.zFlatPivot, pAlign);

            const sEnv = clearGate * Math.sin(Math.PI * Math.pow(s, 0.78));
            const sWave =
              (Math.sin(s * Math.PI * 2.25 - params.wavePhase) * 0.66 +
                Math.sin(s * Math.PI * 1.1 - params.wavePhase * 0.45) * 0.26) *
              params.waveAmp *
              sEnv;
            const leadCurl = -params.curlAmp * clearGate * Math.pow(s, 2.8);
            const airBow = params.airAmp * Math.sin(Math.PI * s) * vBow;
            const nDisp = sWave + leadCurl + airBow;

            const yVal = Math.max(minY, params.yPivot + d * cosT + nDisp * sinT);
            const zVal = zBase - d * sinT + nDisp * cosT;

            posAttr.setXYZ(idx, xBase, yVal, zVal);
            const uUnfurl = clamp(1 - (totalPeelLen - dist) / fullExtractW, 0, 1);
            uvAttr.setXY(idx, lerp(uUnfurl, s, pAlign), uFromBottom);

            if (colAttr) {
              const uRoot = clamp((dist - arcLen - rBack * 0.42) / (rBack * 1.55), 0, 1);
              const rootSmooth = uRoot * uRoot * (3 - 2 * uRoot);
              const shade = lerp(lerp(0.36, 1.0, rootSmooth), 1.0, pAlign);
              colAttr.setXYZ(idx, shade, shade * 0.985, shade * 0.962);
            }
            idx++;
          }
        }
        posAttr.needsUpdate = true;
        uvAttr.needsUpdate = true;
        if (colAttr) colAttr.needsUpdate = true;
        geom.computeVertexNormals();
      },
      []
    );

    const applyMainSettled3DPose = useCallback(() => {
      const eng = engineRef.current;
      if (!eng.ready || !eng.camera || !eng.scene) return;
      const mv = computeExactMainView();

      // 主阅读态下 4 卷刊筒全部收起，纯净展示北美黑胡桃木纹台面（写实双器物由独立光影层接管）
      for (const rObj of eng.rollList) {
        rObj.group.visible = false;
      }

      if (eng.ribbonGroup) eng.ribbonGroup.visible = false;
      if (eng.ribbonLitMesh) {
        eng.ribbonLitMesh.material.opacity = 1;
        eng.ribbonLitMesh.material.emissiveIntensity = 0.16;
      }
      if (eng.rollWarmLight) eng.rollWarmLight.intensity = 0;
      if (eng.scene.fog instanceof THREE.FogExp2) {
        eng.scene.fog.density = 0.004;
      }

      eng.camera.position.set(mv.camX, mv.camY, mv.camZ);
      eng.camera.rotation.set(-Math.PI * 0.5, 0, 0, "YXZ");
    }, [computeExactMainView]);

    const updateRollHoverCardPosition = useCallback((key: PresetTopicKey) => {
      const card = hoverCardRef.current;
      const eng = engineRef.current;
      if (!card || !eng.ready || !eng.camera || !eng.rolls[key]) return;
      const rObj = eng.rolls[key];
      const worldPos = new THREE.Vector3();
      rObj.group.getWorldPosition(worldPos);
      worldPos.y += eng.rollRadius * 1.45;
      worldPos.project(eng.camera);

      let sx = (worldPos.x * 0.5 + 0.5) * window.innerWidth;
      let sy = (-worldPos.y * 0.5 + 0.5) * window.innerHeight;
      sx = clamp(sx, 148, window.innerWidth - 148);
      sy = clamp(sy, 132, window.innerHeight - 90);
      card.style.left = `${sx.toFixed(1)}px`;
      card.style.top = `${sy.toFixed(1)}px`;
    }, []);

    const wakeDeskLoop = useCallback(() => {
      const eng = engineRef.current;
      if (!eng.ready || eng.loopActive || eng.introPlaying) return;

      const stepLoop = (now: number) => {
        if (!eng.ready || eng.introPlaying || !eng.renderer || !eng.scene || !eng.camera) {
          eng.loopActive = false;
          eng.loopRafId = 0;
          return;
        }

        let keepGoing = false;

        if (eng.camTransition) {
          const tr = eng.camTransition;
          if (!tr.startTime) tr.startTime = now;
          const p = clamp((now - tr.startTime) / tr.duration, 0, 1);
          const ep = easeInOutCubic(p);

          eng.camera.position.set(
            lerp(tr.fromCam.x, tr.toCam.x, ep),
            lerp(tr.fromCam.y, tr.toCam.y, ep),
            lerp(tr.fromCam.z, tr.toCam.z, ep)
          );
          eng.camera.rotation.set(
            lerp(tr.fromCam.pitch, tr.toCam.pitch, ep),
            lerp(tr.fromCam.yaw, tr.toCam.yaw, ep),
            0,
            "YXZ"
          );
          if (eng.scene.fog instanceof THREE.FogExp2) {
            eng.scene.fog.density = lerp(tr.fromFog, tr.toFog, ep);
          }

          for (const ra of tr.rollAnims) {
            ra.obj.group.visible = true;
            ra.obj.group.position.set(
              lerp(ra.fromPos.x, ra.toPos.x, ep),
              lerp(ra.fromPos.y, ra.toPos.y, ep),
              lerp(ra.fromPos.z, ra.toPos.z, ep)
            );
            ra.obj.group.rotation.set(0, lerp(ra.fromYaw, ra.toYaw, ep), Math.PI * 0.5, "YXZ");
            ra.obj.group.scale.setScalar(lerp(ra.fromScale, ra.toScale, ep));
            ra.obj.innerSpin.rotation.y = lerp(ra.fromSpin, ra.toSpin, ep);
            ra.obj.spindleGroup.rotation.y = 0;
          }

          if (p >= 1) {
            const onDone = tr.onComplete;
            eng.camTransition = null;
            if (onDone) onDone();
          } else {
            keepGoing = true;
          }
        } else if (eng.pickerActive) {
          const ov = computeOverviewPose();
          eng.camera.position.set(ov.camX, ov.camY, ov.camZ);
          eng.camera.rotation.set(ov.pitch, 0, 0, "YXZ");

          const hovered = eng.hoveredPickerRoll;
          const activeKey = hovered || latestPropsRef.current.topicKey;

          for (const rItem of eng.rollList) {
            const isHov = rItem.cfg.key === hovered;
            const targetLift = isHov ? 1 : 0;
            rItem.hoverLift += (targetLift - rItem.hoverLift) * 0.16;
            if (Math.abs(targetLift - rItem.hoverLift) > 0.002) keepGoing = true;

            const baseX = rItem.cfg.deskX * ov.xSpread;
            const baseZ = rItem.cfg.deskZ * ov.zSpread;
            const sc = ov.rollScale * (1 + rItem.hoverLift * 0.055);
            rItem.group.position.set(
              baseX,
              eng.rollRadius * sc + rItem.hoverLift * 0.16,
              baseZ + rItem.hoverLift * 0.12
            );
            rItem.group.rotation.set(
              0,
              rItem.cfg.deskYaw + rItem.hoverLift * 0.04,
              Math.PI * 0.5,
              "YXZ"
            );
            rItem.group.scale.setScalar(sc);
            rItem.innerSpin.rotation.y = rItem.cfg.deskSpin - rItem.hoverLift * 0.14;
            rItem.spindleGroup.rotation.y = 0;

            if (rItem.cfg.key === activeKey && eng.rollWarmLight) {
              eng.rollWarmLight.position.set(baseX, 1.85, baseZ + 0.4);
              eng.rollWarmLight.intensity = hovered ? 1.35 : 0.72;
            }
          }

          if (hovered) {
            updateRollHoverCardPosition(hovered);
          }
        } else {
          // 主阅读态：单帧静置渲染，0% 持续 GPU 占用
          applyMainSettled3DPose();
        }

        eng.renderer.render(eng.scene, eng.camera);

        if (keepGoing) {
          eng.loopRafId = requestAnimationFrame(stepLoop);
        } else {
          eng.loopActive = false;
          eng.loopRafId = 0;
        }
      };

      eng.loopActive = true;
      eng.loopRafId = requestAnimationFrame(stepLoop);
    }, [applyMainSettled3DPose, computeOverviewPose, updateRollHoverCardPosition]);

    const finishIntroSeamless = useCallback(
      (triggerAfterglow = false) => {
        const eng = engineRef.current;
        if (eng.introRafId) {
          cancelAnimationFrame(eng.introRafId);
          eng.introRafId = 0;
        }
        eng.introPlaying = false;
        setIntroPlaying(false);
        latestPropsRef.current.onIntroPlayingChange?.(false);

        const desk = deskRef.current;
        const slot = scaleSlotRef.current;
        const tiltStage = tiltStageRef.current;

        if (slot) slot.style.opacity = "";
        if (tiltStage) tiltStage.style.transform = "";
        if (desk) {
          desk.classList.remove(
            "is-booting",
            "is-intro-playing",
            "is-intro-handoff",
            "is-roll-picker",
            "is-sheet-landing"
          );
          desk.classList.add("is-sheet-visible");
          if (triggerAfterglow) {
            desk.classList.remove("is-settle-afterglow");
            void desk.offsetWidth;
            desk.classList.add("is-settle-afterglow");
            if (eng.settleTimer) window.clearTimeout(eng.settleTimer);
            eng.settleTimer = window.setTimeout(() => {
              desk.classList.remove("is-settle-afterglow");
            }, 850);
          }
        }

        if (eng.ready && eng.renderer && eng.scene && eng.camera) {
          applyMainSettled3DPose();
          eng.renderer.render(eng.scene, eng.camera);
        }
      },
      [applyMainSettled3DPose, deskRef, scaleSlotRef, tiltStageRef]
    );

    const playIntroAnimation = useCallback(
      (opts?: { fromPickerPose?: boolean; freezeMs?: number; targetTopicOverride?: PresetTopicKey }) => {
        const eng = engineRef.current;
        if (!eng.ready || !eng.renderer || !eng.scene || !eng.camera) {
          finishIntroSeamless(false);
          return;
        }

        if (eng.introRafId) {
          cancelAnimationFrame(eng.introRafId);
          eng.introRafId = 0;
        }
        if (eng.loopRafId) {
          cancelAnimationFrame(eng.loopRafId);
          eng.loopRafId = 0;
        }
        eng.camTransition = null;
        eng.loopActive = false;
        eng.pickerActive = false;
        eng.hoveredPickerRoll = null;

        setRollPickerActive(false);
        setHoveredRollKey(null);
        latestPropsRef.current.onRollPickerStateChange(false);
        latestPropsRef.current.onHoverInteractive3DChange(false);

        const desk = deskRef.current;
        const slot = scaleSlotRef.current;
        const tiltStage = tiltStageRef.current;

        if (tiltStage) tiltStage.style.transform = "none";
        const activeTopic = opts?.targetTopicOverride || latestPropsRef.current.topicKey;
        const isPort = latestPropsRef.current.orient === "portrait";
        bakeFrontpageCanvas(activeTopic, isPort);

        let ov = computeOverviewPose();
        let mv = computeExactMainView();
        const targetRoll = eng.rolls[activeTopic] || eng.rollList[0];
        let measuredW = window.innerWidth;
        let measuredH = window.innerHeight;

        eng.introPlaying = true;
        setIntroPlaying(true);
        latestPropsRef.current.onIntroPlayingChange?.(true);

        if (slot) slot.style.opacity = "0";
        if (desk) {
          desk.classList.add("is-intro-playing", "is-sheet-landing");
          desk.classList.remove(
            "is-booting",
            "is-sheet-visible",
            "is-intro-handoff",
            "is-settle-afterglow",
            "is-roll-picker"
          );
        }

        const startOffsetMs = opts?.fromPickerPose ? 720 : 0;
        const totalMs = 3850;
        const R = eng.rollRadius;
        const halfL = eng.rollLength * 0.5;

        let portFlag = mv.isPortrait;
        let lowCam = { x: -0.18, y: 3.72, z: 9.55, pitch: -0.25, yaw: 0.008 };
        let standX = -3.72;
        let standZ = 0.52;
        let standRadScale = 1.32;
        let standHeightScale = 0.86;
        let standSpinY = Math.PI + 0.56;
        let fullExtractW = 7.88;

        const syncStandMetrics = () => {
          portFlag = mv.isPortrait;
          lowCam = {
            x: portFlag ? -0.02 : -0.18,
            y: portFlag ? 4.38 : 3.72,
            z: portFlag ? 11.9 : 9.55,
            pitch: portFlag ? -0.246 : -0.25,
            yaw: portFlag ? 0 : 0.008
          };
          standX = portFlag ? -1.3 : -3.72;
          standZ = portFlag ? 0.42 : 0.52;
          standRadScale = portFlag ? 0.98 : 1.32;
          standHeightScale = portFlag ? 0.78 : 0.86;
          standSpinY = portFlag ? Math.PI + 0.22 : Math.PI + 0.56;
          fullExtractW = portFlag ? 2.94 : 7.88;
        };
        syncStandMetrics();

        const getRetreatXZ = (cfg: Roll3DConfigItem) => {
          if (cfg.deskX < 0) return { x: portFlag ? -6.8 : -13.8, z: -5.4 };
          if (cfg.deskZ < 0) return { x: portFlag ? 5.8 : 12.6, z: -5.4 };
          return { x: portFlag ? 6.8 : 13.8, z: -5.4 };
        };

        const applyIntroFrame = (elapsed: number) => {
          if (
            Math.abs(window.innerWidth - measuredW) > 2 ||
            Math.abs(window.innerHeight - measuredH) > 2
          ) {
            measuredW = window.innerWidth;
            measuredH = window.innerHeight;
            const prevTf = tiltStage ? tiltStage.style.transform : "";
            if (tiltStage) tiltStage.style.transform = "none";
            ov = computeOverviewPose();
            mv = computeExactMainView();
            syncStandMetrics();
            if (tiltStage) tiltStage.style.transform = prevTf;
          }

          let camX = ov.camX;
          let camY = ov.camY;
          let camZ = ov.camZ;
          let camPitch = ov.pitch;
          let camYaw = 0;
          let fogDens = 0.012;

          for (const rItem of eng.rollList) {
            rItem.group.visible = true;
          }

          if (elapsed < 720) {
            const pA = easeInOutCubic(elapsed / 720);
            camX = ov.camX;
            camY = lerp(ov.camY + 0.52, ov.camY, pA);
            camZ = lerp(ov.camZ + 0.42, ov.camZ, pA);
            camPitch = lerp(ov.pitch - 0.02, ov.pitch, pA);
            camYaw = 0;
            fogDens = 0.012;

            for (const ra of eng.rollList) {
              const rx0 = ra.cfg.deskX * ov.xSpread;
              const rz0 = ra.cfg.deskZ * ov.zSpread;
              const rsc = ov.rollScale;
              ra.spindleGroup.rotation.y = 0;
              if (ra === targetRoll) {
                const rollNudge = Math.sin(pA * Math.PI * 0.9) * 0.13;
                ra.group.position.set(rx0 + rollNudge * 0.32, R * rsc, rz0 + rollNudge * 0.2);
                ra.group.rotation.set(0, ra.cfg.deskYaw + rollNudge * 0.06, Math.PI * 0.5, "YXZ");
                ra.group.scale.setScalar(rsc * (1 + pA * 0.03));
                ra.innerSpin.rotation.y = ra.cfg.deskSpin - pA * 0.12;
                if (eng.rollWarmLight) {
                  eng.rollWarmLight.position.set(rx0, 1.9, rz0 + 0.35);
                  eng.rollWarmLight.intensity = lerp(0.22, 1.15, pA);
                }
              } else {
                ra.group.position.set(rx0, R * rsc, rz0);
                ra.group.rotation.set(0, ra.cfg.deskYaw, Math.PI * 0.5, "YXZ");
                ra.group.scale.setScalar(rsc);
                ra.innerSpin.rotation.y = ra.cfg.deskSpin;
              }
            }

            if (eng.ribbonGroup) eng.ribbonGroup.visible = false;
            if (slot) slot.style.opacity = "0";
            if (tiltStage) tiltStage.style.transform = "none";
            if (desk) {
              desk.classList.remove("is-intro-handoff");
              desk.classList.add("is-sheet-landing");
            }
          } else if (elapsed < 1420) {
            const uB = (elapsed - 720) / 700;
            const pB = easeInOutCubic(uB);
            const swoopArcX = Math.sin(Math.PI * uB) * -0.34;
            camX = lerp(ov.camX, lowCam.x, pB) + swoopArcX;
            camY = lerp(ov.camY, lowCam.y, pB);
            camZ = lerp(ov.camZ, lowCam.z, pB);
            camPitch = lerp(ov.pitch, lowCam.pitch, pB);
            camYaw = lerp(0, lowCam.yaw, pB);
            fogDens = lerp(0.012, 0.022, pB);

            const startX = targetRoll.cfg.deskX * ov.xSpread;
            const startZ = targetRoll.cfg.deskZ * ov.zSpread;
            const curRadSc = lerp(ov.rollScale * 1.03, standRadScale, pB);
            const curHeightSc = lerp(ov.rollScale * 1.03, standHeightScale, pB);
            const tiltZ = lerp(Math.PI * 0.5, 0, pB);
            const liftArc = Math.sin(Math.PI * Math.pow(uB, 0.85)) * 0.3;
            const contactY =
              halfL * curHeightSc * Math.cos(tiltZ) + R * curRadSc * Math.sin(tiltZ) + liftArc;

            targetRoll.group.position.set(
              lerp(startX, standX, pB),
              contactY,
              lerp(startZ, standZ, pB)
            );
            targetRoll.group.rotation.set(0, lerp(targetRoll.cfg.deskYaw, 0, pB), tiltZ, "YXZ");
            targetRoll.group.scale.set(curRadSc, curHeightSc, curRadSc);
            targetRoll.innerSpin.rotation.y = lerp(targetRoll.cfg.deskSpin - 0.12, standSpinY, pB);
            targetRoll.spindleGroup.rotation.y = 0;

            if (eng.rollWarmLight) {
              eng.rollWarmLight.position.set(
                lerp(startX, standX + 0.9, pB),
                2.15,
                lerp(startZ + 0.35, standZ + 0.85, pB)
              );
              eng.rollWarmLight.intensity = lerp(1.15, 0.78, pB);
            }

            for (const rb of eng.rollList) {
              if (rb === targetRoll) continue;
              const bx0 = rb.cfg.deskX * ov.xSpread;
              const bz0 = rb.cfg.deskZ * ov.zSpread;
              const retB = getRetreatXZ(rb.cfg);
              rb.group.position.set(
                lerp(bx0, retB.x, pB),
                R * ov.rollScale,
                lerp(bz0, retB.z, pB)
              );
              rb.group.rotation.set(0, rb.cfg.deskYaw, Math.PI * 0.5, "YXZ");
              rb.group.scale.setScalar(ov.rollScale);
              rb.innerSpin.rotation.y = rb.cfg.deskSpin;
              rb.spindleGroup.rotation.y = 0;
            }

            if (eng.ribbonGroup) eng.ribbonGroup.visible = false;
            if (slot) slot.style.opacity = "0";
            if (tiltStage) tiltStage.style.transform = "none";
            if (desk) {
              desk.classList.remove("is-intro-handoff");
              desk.classList.add("is-sheet-landing");
            }
          } else {
            const uExt = clamp((elapsed - 1420) / 1260, 0, 1);
            const pExtract = 0.42 * (0.5 - 0.5 * Math.cos(Math.PI * uExt)) + 0.58 * easeOutCubic(uExt);

            const pTrackX = easeInOutCubic(uExt);
            const pCamRise = easeInOutCubic(clamp((elapsed - 2740) / 460, 0, 1));
            const lowTrackX = lerp(lowCam.x, portFlag ? 0.0 : 0.08, pTrackX);

            camX = lerp(lowTrackX, mv.camX, pCamRise);
            camY = lerp(lowCam.y + pTrackX * 0.22, mv.camY, pCamRise);
            camZ = lerp(lowCam.z - pTrackX * 0.18, mv.camZ, pCamRise);
            camPitch = lerp(lowCam.pitch - pTrackX * 0.018, -Math.PI * 0.5, pCamRise);
            camYaw = lerp(lowCam.yaw, 0, pCamRise);
            fogDens = lerp(0.022, 0.004, pCamRise);

            const pRollExit = easeOutCubic(clamp((elapsed - 2680) / 340, 0, 1));
            const curRadScale = standRadScale * lerp(1.0, 0.94, pExtract);
            const rollHeightScale = standHeightScale * lerp(1.0, 0.9, pRollExit);
            const rollCurX = lerp(standX, mv.vLeft - 2.6, pRollExit);
            const rollCurZ = lerp(standZ, standZ + 0.45, pRollExit);

            targetRoll.group.visible = pRollExit < 0.99;
            targetRoll.group.position.set(rollCurX, halfL * rollHeightScale, rollCurZ);
            targetRoll.group.rotation.set(0, 0, pRollExit * 0.14, "YXZ");
            targetRoll.group.scale.set(curRadScale, rollHeightScale, curRadScale);
            targetRoll.innerSpin.rotation.y =
              standSpinY + Math.sin(uExt * Math.PI) * 0.025 + pRollExit * 0.08;
            targetRoll.spindleGroup.rotation.y = -(0.5 - 0.5 * Math.cos(Math.PI * uExt)) * Math.PI * 5.2;

            if (eng.rollWarmLight) {
              eng.rollWarmLight.position.set(standX + 1.15, 2.2, standZ + 0.95);
              eng.rollWarmLight.intensity = lerp(0.78, 0, clamp((elapsed - 1650) / 1350, 0, 1));
            }

            const pPeriph = easeInOutCubic(clamp((elapsed - 2720) / 620, 0, 1));
            for (const rc of eng.rollList) {
              if (rc === targetRoll) continue;
              const retC = getRetreatXZ(rc.cfg);
              rc.spindleGroup.rotation.y = 0;
              rc.innerSpin.rotation.y = rc.cfg.deskSpin;
              rc.group.position.set(
                lerp(retC.x, retC.x * 1.35, pPeriph),
                R * ov.rollScale,
                lerp(retC.z, -7.2, pPeriph)
              );
              rc.group.rotation.set(0, rc.cfg.deskYaw, Math.PI * 0.5, "YXZ");
              rc.group.scale.setScalar(ov.rollScale);
              rc.group.visible = pPeriph < 0.85;
            }

            const uFall = clamp((elapsed - 2880) / 880, 0, 1);
            const remainDeg = 90 * Math.pow(1 - uFall, 3.86);
            const layAngleRad = ((90 - remainDeg) * Math.PI) / 180;

            const pAlign = easeInOutCubic(clamp((elapsed - 2880) / 320, 0, 1));
            const extractW = fullExtractW * pExtract;
            const yRollBot = eng.rollLength * standHeightScale * 0.072;
            const hRollPaper = eng.rollLength * standHeightScale * 0.856;
            const hSpan = lerp(hRollPaper, mv.hPaper, pAlign);
            const yPivot = lerp(yRollBot, eng.yPaper, pAlign);
            const rollOuterR = (R + 0.024) * curRadScale;

            const waveRise = easeOutCubic(clamp((elapsed - 1460) / 260, 0, 1));
            const waveFade = 1 - pAlign;
            const waveAmp = (portFlag ? 0.24 : 0.42) * waveRise * waveFade;
            const curlAmp = (portFlag ? 0.12 : 0.22) * waveRise * waveFade;
            const airAmp =
              (portFlag ? 0.13 : 0.2) * Math.sin(Math.PI * clamp((elapsed - 2880) / 330, 0, 1));

            if (elapsed < 3400 && eng.ribbonGroup && eng.ribbonLitMesh) {
              eng.ribbonGroup.visible = true;
              updateRibbonWaveGeometry({
                rollX: standX,
                rollZ: standZ,
                rollOuterR,
                extractW,
                fullExtractW,
                pAlign,
                xFlatLeft: mv.pLeft,
                xFlatRight: mv.pRight,
                zFlatPivot: mv.pBot,
                hSpan,
                yPivot,
                layAngle: layAngleRad,
                waveAmp,
                wavePhase: ((elapsed - 1420) / 1000) * 4.4,
                curlAmp,
                airAmp
              });

              const webglFade = clamp((elapsed - 3355) / 45, 0, 1);
              const glintBell = Math.sin(Math.PI * clamp((elapsed - 3335) / 85, 0, 1));
              eng.ribbonLitMesh.material.opacity = 1 - easeInOutCubic(webglFade);
              eng.ribbonLitMesh.material.emissiveIntensity = 0.14 + glintBell * 0.28;
            } else if (eng.ribbonGroup) {
              eng.ribbonGroup.visible = false;
            }

            if (slot && tiltStage) {
              if (elapsed >= 3350) {
                desk?.classList.add("is-intro-handoff");
                const htmlIn = easeOutCubic(clamp((elapsed - 3350) / 45, 0, 1));
                slot.style.opacity = htmlIn.toFixed(3);
                if (remainDeg > 0.04) {
                  const perspPx =
                    (Math.max(320, window.innerHeight) * 0.5) / Math.tan((19 * Math.PI) / 180);
                  tiltStage.style.transform = `perspective(${perspPx.toFixed(1)}px) rotateX(-${remainDeg.toFixed(2)}deg)`;
                } else {
                  tiltStage.style.transform = "none";
                }
              } else {
                desk?.classList.remove("is-intro-handoff");
                slot.style.opacity = "0";
                tiltStage.style.transform = "none";
              }
            }

            if (desk) {
              if (elapsed >= 3480) desk.classList.remove("is-sheet-landing");
              else desk.classList.add("is-sheet-landing");
            }
          }

          eng.camera!.position.set(camX, camY, camZ);
          eng.camera!.rotation.set(camPitch, camYaw, 0, "YXZ");
          if (eng.scene!.fog instanceof THREE.FogExp2) {
            eng.scene!.fog.density = fogDens;
          }
          eng.renderer!.render(eng.scene!, eng.camera!);
        };

        if (typeof opts?.freezeMs === "number") {
          applyIntroFrame(clamp(opts.freezeMs, 0, totalMs));
          return;
        }

        let accumMs = startOffsetMs;
        let prevNow: number | null = null;
        applyIntroFrame(accumMs);

        const stepIntro = (now: number) => {
          if (!eng.introPlaying) return;
          if (prevNow === null) prevNow = now;
          const dt = clamp(now - prevNow, 0, 56);
          prevNow = now;
          accumMs += dt;
          if (accumMs >= totalMs) {
            finishIntroSeamless(true);
            return;
          }
          applyIntroFrame(accumMs);
          eng.introRafId = requestAnimationFrame(stepIntro);
        };

        eng.introRafId = requestAnimationFrame((t0) => {
          if (!eng.introPlaying) return;
          prevNow = t0;
          eng.introRafId = requestAnimationFrame(stepIntro);
        });
      },
      [
        bakeFrontpageCanvas,
        computeExactMainView,
        computeOverviewPose,
        deskRef,
        finishIntroSeamless,
        scaleSlotRef,
        tiltStageRef,
        updateRibbonWaveGeometry
      ]
    );

    const enterRollPickerMode = useCallback(() => {
      const eng = engineRef.current;
      if (!eng.ready || !eng.camera || !eng.scene) {
        latestPropsRef.current.onFallbackToNewsstand?.();
        return;
      }
      if (eng.introPlaying) {
        finishIntroSeamless(false);
      }
      eng.hoveredPickerRoll = null;
      eng.pickerActive = true;
      setRollPickerActive(true);
      setHoveredRollKey(null);
      latestPropsRef.current.onRollPickerStateChange(true);
      latestPropsRef.current.onHoverInteractive3DChange(false);

      const desk = deskRef.current;
      if (desk) {
        desk.classList.remove(
          "is-booting",
          "is-sheet-visible",
          "is-intro-handoff",
          "is-settle-afterglow",
          "is-sheet-landing"
        );
        desk.classList.add("is-roll-picker");
      }

      const ov = computeOverviewPose();
      const rollAnims = eng.rollList.map((rObj) => {
        const wasVis = rObj.group.visible;
        const toX = rObj.cfg.deskX * ov.xSpread;
        const toZ = rObj.cfg.deskZ * ov.zSpread;
        const toY = eng.rollRadius * ov.rollScale;
        return {
          obj: rObj,
          fromPos: wasVis
            ? { x: rObj.group.position.x, y: rObj.group.position.y, z: rObj.group.position.z }
            : { x: toX * 1.85, y: toY, z: toZ * 1.85 },
          toPos: { x: toX, y: toY, z: toZ },
          fromYaw: wasVis ? rObj.group.rotation.y : rObj.cfg.deskYaw,
          toYaw: rObj.cfg.deskYaw,
          fromScale: wasVis ? rObj.group.scale.x : ov.rollScale * 0.85,
          toScale: ov.rollScale,
          fromSpin: rObj.innerSpin.rotation.y,
          toSpin: rObj.cfg.deskSpin
        };
      });

      eng.camTransition = {
        startTime: 0,
        duration: 620,
        fromCam: {
          x: eng.camera.position.x,
          y: eng.camera.position.y,
          z: eng.camera.position.z,
          pitch: eng.camera.rotation.x,
          yaw: eng.camera.rotation.y
        },
        toCam: { x: ov.camX, y: ov.camY, z: ov.camZ, pitch: ov.pitch, yaw: 0 },
        fromFog: eng.scene.fog instanceof THREE.FogExp2 ? eng.scene.fog.density : 0.004,
        toFog: 0.012,
        rollAnims,
        onComplete: () => wakeDeskLoop()
      };
      wakeDeskLoop();
    }, [computeOverviewPose, deskRef, finishIntroSeamless, wakeDeskLoop]);

    const exitRollPickerMode = useCallback(
      (immediate = false) => {
        const eng = engineRef.current;
        if (!eng.pickerActive && !eng.camTransition) return;
        eng.pickerActive = false;
        eng.hoveredPickerRoll = null;
        setRollPickerActive(false);
        setHoveredRollKey(null);
        latestPropsRef.current.onRollPickerStateChange(false);
        latestPropsRef.current.onHoverInteractive3DChange(false);

        const desk = deskRef.current;
        if (immediate || !eng.ready || !eng.camera || !eng.scene || !eng.renderer) {
          eng.camTransition = null;
          if (desk) {
            desk.classList.remove(
              "is-booting",
              "is-roll-picker",
              "is-intro-playing",
              "is-intro-handoff"
            );
            desk.classList.add("is-sheet-visible");
          }
          applyMainSettled3DPose();
          if (eng.ready && eng.renderer && eng.scene && eng.camera) {
            eng.renderer.render(eng.scene, eng.camera);
          }
          return;
        }

        const mv = computeExactMainView();
        const rollAnims = eng.rollList.map((rObj) => ({
          obj: rObj,
          fromPos: {
            x: rObj.group.position.x,
            y: rObj.group.position.y,
            z: rObj.group.position.z
          },
          toPos: {
            x: rObj.group.position.x * 2.2,
            y: eng.rollRadius * 0.38,
            z: rObj.group.position.z * 2.2
          },
          fromYaw: rObj.group.rotation.y,
          toYaw: rObj.group.rotation.y,
          fromScale: rObj.group.scale.x,
          toScale: 0.35,
          fromSpin: rObj.innerSpin.rotation.y,
          toSpin: rObj.cfg.deskSpin
        }));

        if (eng.rollWarmLight) eng.rollWarmLight.intensity = 0;
        eng.camTransition = {
          startTime: 0,
          duration: 520,
          fromCam: {
            x: eng.camera.position.x,
            y: eng.camera.position.y,
            z: eng.camera.position.z,
            pitch: eng.camera.rotation.x,
            yaw: eng.camera.rotation.y
          },
          toCam: { x: mv.camX, y: mv.camY, z: mv.camZ, pitch: -Math.PI * 0.5, yaw: 0 },
          fromFog: eng.scene.fog instanceof THREE.FogExp2 ? eng.scene.fog.density : 0.012,
          toFog: 0.004,
          rollAnims,
          onComplete: () => {
            if (desk && !eng.introPlaying) {
              desk.classList.remove("is-booting", "is-roll-picker", "is-intro-handoff");
              desk.classList.add("is-sheet-visible");
            }
            applyMainSettled3DPose();
            eng.renderer?.render(eng.scene!, eng.camera!);
          }
        };
        if (eng.exitTimer) window.clearTimeout(eng.exitTimer);
        eng.exitTimer = window.setTimeout(() => {
          if (!eng.pickerActive && !eng.introPlaying && desk) {
            desk.classList.remove("is-booting", "is-roll-picker", "is-intro-handoff");
            desk.classList.add("is-sheet-visible");
          }
        }, 280);
        wakeDeskLoop();
      },
      [applyMainSettled3DPose, computeExactMainView, deskRef, wakeDeskLoop]
    );

    const pickRollAndUnfurl = useCallback(
      (nextKey: PresetTopicKey) => {
        const eng = engineRef.current;
        eng.hoveredPickerRoll = null;
        eng.pickerActive = false;
        eng.camTransition = null;
        setRollPickerActive(false);
        setHoveredRollKey(null);
        latestPropsRef.current.onRollPickerStateChange(false);
        latestPropsRef.current.onHoverInteractive3DChange(false);

        const desk = deskRef.current;
        if (desk) {
          desk.classList.add("is-intro-playing", "is-sheet-landing");
          desk.classList.remove(
            "is-booting",
            "is-sheet-visible",
            "is-intro-handoff",
            "is-roll-picker"
          );
        }

        latestPropsRef.current.onSelectRollToUnfurl(nextKey);
        playIntroAnimation({ fromPickerPose: true, targetTopicOverride: nextKey });
      },
      [deskRef, playIntroAnimation]
    );

    const syncMainTargets = useCallback(
      (renderImmediate = true) => {
        const eng = engineRef.current;
        if (!eng.ready || eng.introPlaying || eng.pickerActive || eng.camTransition) return;
        applyMainSettled3DPose();
        if (renderImmediate && eng.renderer && eng.scene && eng.camera) {
          eng.renderer.render(eng.scene, eng.camera);
        }
      },
      [applyMainSettled3DPose]
    );

    useImperativeHandle(
      ref,
      () => ({
        playIntroAnimation,
        finishIntroSeamless,
        enterRollPickerMode,
        exitRollPickerMode,
        pickRollAndUnfurl,
        syncMainTargets
      }),
      [
        enterRollPickerMode,
        exitRollPickerMode,
        finishIntroSeamless,
        pickRollAndUnfurl,
        playIntroAnimation,
        syncMainTargets
      ]
    );

    // 初始化 Three.js r160 暗房胡桃木书桌场景与 4 卷立体亚麻刊筒（全链路 try/catch + 完整 GPU 释放 + webglcontextlost 保护）
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const eng = engineRef.current;
      let disposed = false;

      let renderer: THREE.WebGLRenderer | null = null;
      let scene: THREE.Scene | null = null;
      let pbrStudio: ReturnType<typeof buildPbrDeskStudioAssets> | null = null;
      let paperTex: THREE.CanvasTexture | null = null;
      let spiralCapTex: THREE.CanvasTexture | null = null;
      let fpTex: THREE.CanvasTexture | null = null;
      const ownedGeometries: THREE.BufferGeometry[] = [];
      const ownedMaterials: THREE.Material[] = [];

      const disposeAllGpuResources = () => {
        if (eng.introRafId) {
          cancelAnimationFrame(eng.introRafId);
          eng.introRafId = 0;
        }
        if (eng.loopRafId) {
          cancelAnimationFrame(eng.loopRafId);
          eng.loopRafId = 0;
        }
        if (eng.settleTimer) {
          window.clearTimeout(eng.settleTimer);
          eng.settleTimer = 0;
        }
        if (eng.exitTimer) {
          window.clearTimeout(eng.exitTimer);
          eng.exitTimer = 0;
        }
        eng.ready = false;
        eng.loopActive = false;
        eng.introPlaying = false;
        eng.pickerActive = false;
        eng.camTransition = null;

        for (const rec of eng.rollList) {
          rec.obiTex.dispose();
          rec.obiMat.dispose();
        }
        eng.rollList = [];
        eng.rolls = {};

        if (scene) {
          scene.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.geometry?.dispose();
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const mat of mats) {
                if (!mat) continue;
                const std = mat as THREE.MeshStandardMaterial;
                std.map?.dispose();
                std.bumpMap?.dispose();
                std.roughnessMap?.dispose();
                std.emissiveMap?.dispose();
                mat.dispose();
              }
            }
          });
          scene.environment = null;
          scene.clear();
        }

        for (const g of ownedGeometries) g.dispose();
        for (const m of ownedMaterials) m.dispose();
        paperTex?.dispose();
        spiralCapTex?.dispose();
        fpTex?.dispose();
        eng.frontpageTex = null;
        pbrStudio?.dispose();
        renderer?.dispose();

        eng.renderer = null;
        eng.scene = null;
        eng.camera = null;
        eng.rollWarmLight = null;
        eng.ribbonGroup = null;
        eng.ribbonLitMesh = null;
        eng.ribbonGeom = null;
        eng.raycaster = null;
      };

      try {
        renderer = new THREE.WebGLRenderer({
          canvas,
          antialias: true,
          alpha: false,
          powerPreference: "high-performance"
        });

        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.12;
        renderer.outputColorSpace = THREE.SRGBColorSpace;

        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x0e0604);
        scene.fog = new THREE.FogExp2(0x100705, 0.006);

        const camera = new THREE.PerspectiveCamera(
          38,
          window.innerWidth / Math.max(1, window.innerHeight),
          0.2,
          80
        );
        camera.rotation.order = "YXZ";

        const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

        // 1. 影棚级 HDR 环境反射贴图 + 高精清漆北美黑胡桃木台面（零假 3D 器物网格）
        pbrStudio = buildPbrDeskStudioAssets(renderer, scene, maxAniso);
        const deskGeom = new THREE.PlaneGeometry(54, 40);
        ownedGeometries.push(deskGeom);
        const deskMesh = new THREE.Mesh(deskGeom, pbrStudio.deskMat);
        deskMesh.rotation.x = -Math.PI * 0.5;
        deskMesh.receiveShadow = true;
        scene.add(deskMesh);

        // 2. 暗房三点立体布光 + 2048x2048 高分辨率软阴影
        const hemiLight = new THREE.HemisphereLight(0xffe0c2, 0x1b202c, 0.52);
        scene.add(hemiLight);

        const spotLight = new THREE.SpotLight(0xffe4c4, 2.72);
        spotLight.position.set(-5.2, 16.8, -6.2);
        spotLight.target.position.set(0.3, 0, 0.2);
        spotLight.angle = Math.PI * 0.38;
        spotLight.penumbra = 0.78;
        spotLight.decay = 0;
        spotLight.castShadow = true;
        spotLight.shadow.mapSize.set(2048, 2048);
        spotLight.shadow.camera.near = 6;
        spotLight.shadow.camera.far = 36;
        spotLight.shadow.bias = -0.00035;
        spotLight.shadow.normalBias = 0.018;
        spotLight.shadow.radius = 2.6;
        scene.add(spotLight);
        scene.add(spotLight.target);

        const rimLight = new THREE.DirectionalLight(0xffd7b0, 0.68);
        rimLight.position.set(7.5, 6.4, -8.8);
        scene.add(rimLight);

        const rollWarmLight = new THREE.PointLight(0xffbe7e, 0, 8.5, 1.2);
        rollWarmLight.position.set(0, 2.2, 0);
        scene.add(rollWarmLight);

        // 3. 4 卷立体亚麻刊筒（供开场展卷与「换个话题」全景选卷台使用）
        const R = eng.rollRadius;
        const L = eng.rollLength;
        paperTex = createRolledPaperTexture(maxAniso);
        spiralCapTex = createSpiralCapTexture(maxAniso);

        const bodyGeom = new THREE.CylinderGeometry(R, R, L * 0.94, 56, 1, false);
        const obiGeom = new THREE.CylinderGeometry(R + 0.008, R + 0.008, L * 0.86, 64, 1, true);
        const exitSlotGeom = new THREE.BoxGeometry(0.036, L * 0.84, 0.044);
        const velvetLipMat = new THREE.MeshStandardMaterial({
          color: 0x110b09,
          roughness: 0.94,
          metalness: 0.04
        });
        const capFlangeGeom = new THREE.CylinderGeometry(R + 0.022, R + 0.022, L * 0.068, 56);
        const darkCapMat = new THREE.MeshStandardMaterial({
          color: 0x2b211b,
          roughness: 0.46,
          metalness: 0.24
        });
        const capRingGeom = new THREE.RingGeometry(R * 0.24, R * 0.98, 48, 2);
        const capMat = new THREE.MeshStandardMaterial({
          color: 0x9e8e78,
          map: spiralCapTex,
          roughness: 0.84,
          metalness: 0.02
        });
        const coreTubeGeom = new THREE.CylinderGeometry(R * 0.24, R * 0.24, L * 0.99, 28, 1, true);
        const coreMat = new THREE.MeshStandardMaterial({
          color: 0x160f0b,
          roughness: 0.94,
          side: THREE.BackSide
        });
        const cuffGeom = new THREE.CylinderGeometry(R + 0.013, R + 0.013, 0.034, 56, 1, true);
        const brassMat = new THREE.MeshStandardMaterial({
          color: 0xd8be86,
          roughness: 0.24,
          metalness: 0.9,
          envMapIntensity: 1.45,
          side: THREE.DoubleSide
        });
        const spindleCollarGeom = new THREE.CylinderGeometry(R * 0.34, R * 0.38, 0.078, 32);
        const spindlePostGeom = new THREE.CylinderGeometry(R * 0.21, R * 0.23, 0.14, 28);
        const spindleKeyGeom = new THREE.BoxGeometry(R * 0.36, 0.032, 0.056);
        const hitGeom = new THREE.CylinderGeometry(R * 1.34, R * 1.34, L * 1.12, 20);
        const hitMat = new THREE.MeshBasicMaterial({ visible: false });

        ownedGeometries.push(
          bodyGeom,
          obiGeom,
          exitSlotGeom,
          capFlangeGeom,
          capRingGeom,
          coreTubeGeom,
          cuffGeom,
          spindleCollarGeom,
          spindlePostGeom,
          spindleKeyGeom,
          hitGeom
        );
        ownedMaterials.push(velvetLipMat, darkCapMat, capMat, coreMat, brassMat, hitMat);

        const rollsMap: Record<string, RollMeshRecord> = {};
        const rollsArr: RollMeshRecord[] = [];

        for (const cfg of latestPropsRef.current.rollConfigs) {
          const rollGroup = new THREE.Group();
          rollGroup.rotation.order = "YXZ";
          rollGroup.userData.topicKey = cfg.key;

          const innerSpin = new THREE.Group();
          rollGroup.add(innerSpin);

          const spindleGroup = new THREE.Group();
          rollGroup.add(spindleGroup);

          const bodyMat = new THREE.MeshStandardMaterial({
            map: paperTex,
            roughness: 0.84,
            metalness: 0.02,
            envMapIntensity: 0.28
          });
          ownedMaterials.push(bodyMat);
          const bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);
          bodyMesh.castShadow = true;
          bodyMesh.receiveShadow = true;
          innerSpin.add(bodyMesh);

          const obiCv = document.createElement("canvas");
          drawObiLabelCanvas(obiCv, cfg);
          const obiTex = new THREE.CanvasTexture(obiCv);
          obiTex.colorSpace = THREE.SRGBColorSpace;
          obiTex.anisotropy = maxAniso;
          const obiMat = new THREE.MeshStandardMaterial({
            map: obiTex,
            roughness: 0.66,
            metalness: 0.03,
            envMapIntensity: 0.32
          });
          const obiMesh = new THREE.Mesh(obiGeom, obiMat);
          obiMesh.castShadow = true;
          obiMesh.receiveShadow = true;
          innerSpin.add(obiMesh);

          const slotPhi = -2.06;
          const slotR = R + 0.014;
          const exitSlotMesh = new THREE.Mesh(exitSlotGeom, velvetLipMat);
          exitSlotMesh.position.set(Math.sin(slotPhi) * slotR, 0, Math.cos(slotPhi) * slotR);
          exitSlotMesh.rotation.y = slotPhi;
          exitSlotMesh.castShadow = true;
          innerSpin.add(exitSlotMesh);

          const capFlangeTop = new THREE.Mesh(capFlangeGeom, darkCapMat);
          capFlangeTop.position.y = L * 0.468;
          capFlangeTop.castShadow = true;
          spindleGroup.add(capFlangeTop);

          const capFlangeBot = new THREE.Mesh(capFlangeGeom, darkCapMat);
          capFlangeBot.position.y = -L * 0.468;
          capFlangeBot.castShadow = true;
          spindleGroup.add(capFlangeBot);

          const cuffTop = new THREE.Mesh(cuffGeom, brassMat);
          cuffTop.position.y = L * 0.432;
          innerSpin.add(cuffTop);

          const cuffBot = new THREE.Mesh(cuffGeom, brassMat);
          cuffBot.position.y = -L * 0.432;
          innerSpin.add(cuffBot);

          const capTop = new THREE.Mesh(capRingGeom, capMat);
          capTop.rotation.x = -Math.PI * 0.5;
          capTop.position.y = L * 0.502;
          spindleGroup.add(capTop);

          const capBot = new THREE.Mesh(capRingGeom, capMat);
          capBot.rotation.x = Math.PI * 0.5;
          capBot.position.y = -L * 0.502;
          spindleGroup.add(capBot);

          spindleGroup.add(new THREE.Mesh(coreTubeGeom, coreMat));

          const spindleCollar = new THREE.Mesh(spindleCollarGeom, brassMat);
          spindleCollar.position.y = L * 0.512;
          spindleGroup.add(spindleCollar);

          const spindlePost = new THREE.Mesh(spindlePostGeom, velvetLipMat);
          spindlePost.position.y = L * 0.54;
          spindleGroup.add(spindlePost);

          const spindleKeyBar = new THREE.Mesh(spindleKeyGeom, brassMat);
          spindleKeyBar.position.y = L * 0.56;
          spindleGroup.add(spindleKeyBar);

          const hitMesh = new THREE.Mesh(hitGeom, hitMat);
          hitMesh.userData.topicKey = cfg.key;
          rollGroup.add(hitMesh);

          const rec: RollMeshRecord = {
            cfg: { ...cfg },
            group: rollGroup,
            innerSpin,
            spindleGroup,
            obiCanvas: obiCv,
            obiTex,
            obiMat,
            hitMesh,
            hoverLift: 0
          };
          rollsMap[cfg.key] = rec;
          rollsArr.push(rec);
          scene.add(rollGroup);
        }

        // 4. 64x32 可变形三维大报波浪网格
        bakeFrontpageCanvas(
          latestPropsRef.current.topicKey,
          latestPropsRef.current.orient === "portrait"
        );
        fpTex = new THREE.CanvasTexture(eng.frontpageCanvas!);
        fpTex.colorSpace = THREE.SRGBColorSpace;
        fpTex.anisotropy = maxAniso;
        eng.frontpageTex = fpTex;

        const ribbonGeom = new THREE.PlaneGeometry(1, 1, 64, 32);
        ownedGeometries.push(ribbonGeom);
        const vCount = 65 * 33;
        const colorArr = new Float32Array(vCount * 3).fill(1.0);
        ribbonGeom.setAttribute("color", new THREE.BufferAttribute(colorArr, 3));
        const litMat = new THREE.MeshStandardMaterial({
          map: fpTex,
          vertexColors: true,
          emissive: new THREE.Color(0xede6d8),
          emissiveMap: fpTex,
          emissiveIntensity: 0.14,
          roughness: 0.82,
          metalness: 0.01,
          envMapIntensity: 0.24,
          transparent: true,
          opacity: 1,
          side: THREE.DoubleSide
        });
        ownedMaterials.push(litMat);
        const litMesh = new THREE.Mesh(ribbonGeom, litMat);
        litMesh.castShadow = true;
        litMesh.receiveShadow = true;
        litMesh.frustumCulled = false;
        const ribbonGroup = new THREE.Group();
        ribbonGroup.visible = false;
        ribbonGroup.add(litMesh);
        scene.add(ribbonGroup);

        eng.renderer = renderer;
        eng.scene = scene;
        eng.camera = camera;
        eng.rollWarmLight = rollWarmLight;
        eng.rolls = rollsMap;
        eng.rollList = rollsArr;
        eng.ribbonGroup = ribbonGroup;
        eng.ribbonLitMesh = litMesh;
        eng.ribbonGeom = ribbonGeom;
        eng.raycaster = new THREE.Raycaster();
        eng.ready = true;

        applyMainSettled3DPose();
        renderer.render(scene, camera);
        latestPropsRef.current.onWebglStatusChange?.(true);
      } catch {
        disposeAllGpuResources();
        latestPropsRef.current.onWebglStatusChange?.(false);
        finishIntroSeamless(false);
        return;
      }

      const reduceMotion =
        window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (latestPropsRef.current.introFreezeMsInitially !== null) {
        playIntroAnimation({ freezeMs: latestPropsRef.current.introFreezeMsInitially });
      } else if (!latestPropsRef.current.skipIntroInitially && !reduceMotion) {
        playIntroAnimation({ fromPickerPose: false });
      } else {
        finishIntroSeamless(false);
      }

      // 字体就绪后按需重绘 3D 刊筒腰封与头版贴图，保证老宋字体清晰锐利
      if (typeof document !== "undefined" && document.fonts?.ready) {
        void document.fonts.ready.then(() => {
          if (disposed || !eng.ready) return;
          for (const rec of eng.rollList) {
            drawObiLabelCanvas(rec.obiCanvas, rec.cfg);
            rec.obiTex.needsUpdate = true;
          }
          bakeFrontpageCanvas(
            latestPropsRef.current.topicKey,
            latestPropsRef.current.orient === "portrait"
          );
          if (!eng.introPlaying && eng.renderer && eng.scene && eng.camera) {
            eng.renderer.render(eng.scene, eng.camera);
          }
        });
      }

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        eng.ready = false;
        if (eng.introRafId) {
          cancelAnimationFrame(eng.introRafId);
          eng.introRafId = 0;
        }
        if (eng.loopRafId) {
          cancelAnimationFrame(eng.loopRafId);
          eng.loopRafId = 0;
        }
        setRollPickerActive(false);
        latestPropsRef.current.onRollPickerStateChange(false);
        latestPropsRef.current.onWebglStatusChange?.(false);
        finishIntroSeamless(false);
      };

      const handleResize = () => {
        if (!eng.ready || !eng.renderer || !eng.camera) return;
        const wPx = Math.max(1, window.innerWidth);
        const hPx = Math.max(1, window.innerHeight);
        eng.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        eng.renderer.setSize(wPx, hPx, false);
        eng.camera.aspect = wPx / hPx;
        eng.camera.updateProjectionMatrix();
        if (!eng.introPlaying) {
          if (eng.pickerActive) {
            wakeDeskLoop();
          } else {
            applyMainSettled3DPose();
            eng.renderer.render(eng.scene!, eng.camera);
          }
        }
      };

      const raycastRollKey = (clientX: number, clientY: number): PresetTopicKey | null => {
        if (!eng.ready || !eng.raycaster || !eng.camera) return null;
        const vw = Math.max(1, window.innerWidth);
        const vh = Math.max(1, window.innerHeight);
        eng.pointerNDC.set((clientX / vw) * 2 - 1, -(clientY / vh) * 2 + 1);
        eng.raycaster.setFromCamera(eng.pointerNDC, eng.camera);
        const activeHits: THREE.Object3D[] = [];
        for (const r of eng.rollList) {
          if (r.group.visible) {
            r.group.updateWorldMatrix(true, true);
            activeHits.push(r.hitMesh);
          }
        }
        const hits = eng.raycaster.intersectObjects(activeHits, false);
        if (hits.length > 0) {
          return (hits[0].object.userData.topicKey as PresetTopicKey) || null;
        }
        return null;
      };

      const onWindowMouseMove = (e: MouseEvent) => {
        if (eng.introPlaying) return;
        if (eng.pickerActive && !eng.camTransition) {
          const el = e.target instanceof Element ? e.target : null;
          const overHud = Boolean(el?.closest(".roll-picker-footer, .brass-desk-plate"));
          const hitKey = overHud ? null : raycastRollKey(e.clientX, e.clientY);
          if (eng.hoveredPickerRoll !== hitKey) {
            eng.hoveredPickerRoll = hitKey;
            setHoveredRollKey(hitKey);
            latestPropsRef.current.onHoverInteractive3DChange(Boolean(hitKey));
            canvas.style.cursor = hitKey ? "pointer" : "";
            wakeDeskLoop();
          } else if (hitKey) {
            updateRollHoverCardPosition(hitKey);
          }
        } else if (!eng.pickerActive && canvas.style.cursor !== "") {
          canvas.style.cursor = "";
        }
      };

      const onCanvasClick = (e: MouseEvent) => {
        if (eng.introPlaying || !eng.pickerActive) return;
        const hitKey = raycastRollKey(e.clientX, e.clientY);
        if (hitKey) {
          pickRollAndUnfurl(hitKey);
        }
      };

      window.addEventListener("resize", handleResize);
      window.addEventListener("mousemove", onWindowMouseMove, { passive: true });
      canvas.addEventListener("click", onCanvasClick);
      canvas.addEventListener("webglcontextlost", handleContextLost, false);

      return () => {
        disposed = true;
        window.removeEventListener("resize", handleResize);
        window.removeEventListener("mousemove", onWindowMouseMove);
        canvas.removeEventListener("click", onCanvasClick);
        canvas.removeEventListener("webglcontextlost", handleContextLost, false);
        disposeAllGpuResources();
      };
    }, [
      applyMainSettled3DPose,
      bakeFrontpageCanvas,
      deskRef,
      finishIntroSeamless,
      pickRollAndUnfurl,
      playIntroAnimation,
      updateRollHoverCardPosition,
      wakeDeskLoop
    ]);

    // 当 rollConfigs 变化时动态重绘 3D 刊筒铭牌
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng.ready) return;
      for (const cfg of rollConfigs) {
        const rec = eng.rolls[cfg.key];
        if (rec) {
          rec.cfg = { ...cfg };
          drawObiLabelCanvas(rec.obiCanvas, rec.cfg);
          rec.obiTex.needsUpdate = true;
        }
      }
      if (!eng.introPlaying) {
        syncMainTargets(true);
      }
    }, [rollConfigs, coldQuery, topicKey, orient, syncMainTargets]);

    const hoveredCfg = hoveredRollKey
      ? rollConfigs.find((c) => c.key === hoveredRollKey) || null
      : null;

    const topFixedOverlays = (
      <>
        {/* 3D 话题卷轴选择台 HUD */}
        <div
          className={`roll-picker-hud${rollPickerActive ? "" : " is-hidden"}`}
          id="rollPickerHud"
          role="region"
          aria-label="选择想了解的话题卷轴"
        >
          <div className="roll-picker-header">
            <h2 className="roll-picker-title">想看哪个方向？点选一卷展开</h2>
            <p className="roll-picker-sub">
              点击任意立体话题卷轴，3 分钟看懂知乎过来人真话与上手路线
            </p>
          </div>
          <div className="roll-picker-footer">
            <div className="roll-picker-quick-pills" id="rollQuickPills" aria-label="快捷切换话题">
              {rollConfigs.map((rc, idx) => {
                const circled = ["①", "②", "③", "④"][idx] || `${idx + 1}`;
                const isCur = rc.key === topicKey;
                const isHov = rc.key === hoveredRollKey;
                return (
                  <button
                    key={rc.key}
                    type="button"
                    className={`roll-quick-pill${isCur ? " is-current" : ""}${isHov ? " is-hovered" : ""}`}
                    data-pick-3d-roll={rc.key}
                    onMouseEnter={() => {
                      if (engineRef.current.pickerActive) {
                        engineRef.current.hoveredPickerRoll = rc.key;
                        setHoveredRollKey(rc.key);
                        updateRollHoverCardPosition(rc.key);
                        wakeDeskLoop();
                      }
                    }}
                    onMouseLeave={() => {
                      if (engineRef.current.pickerActive) {
                        engineRef.current.hoveredPickerRoll = null;
                        setHoveredRollKey(null);
                        wakeDeskLoop();
                      }
                    }}
                    onClick={() => pickRollAndUnfurl(rc.key)}
                  >
                    {circled} {rc.title}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="roll-picker-return-btn"
              id="btnExitRollPicker"
              onClick={() => exitRollPickerMode(false)}
            >
              ← 回到当前页
            </button>
          </div>
        </div>

        {/* 3D 话题卷轴悬停浮签（仅全景选卷模式显示） */}
        <div
          className={`roll-hover-card${hoveredCfg ? " is-visible" : ""}`}
          id="rollHoverCard"
          ref={hoverCardRef}
          aria-hidden="true"
        >
          <div className="roll-hover-serial">
            <span id="rollHoverSerial">{hoveredCfg?.serial || "ROLL 01"}</span>
            <span id="rollHoverSample">{hoveredCfg?.sample || "15 篇知乎真帖"}</span>
          </div>
          <div className="roll-hover-title" id="rollHoverTitle">
            {hoveredCfg?.hoverTitle || "做自媒体"}
          </div>
          <div className="roll-hover-desc" id="rollHoverDesc">
            {hoveredCfg?.hoverDesc || "点击展开卷轴 · 3 分钟看清真实情况与上手路线"}
          </div>
        </div>

        {/* 3D 开场动画期间透明点击加速层 + 底部铜金呼吸跳过引导 */}
        <div
          className={`intro-click-layer${introPlaying ? " is-active" : " is-hidden"}`}
          id="intro3dStage"
          role="button"
          tabIndex={introPlaying ? 0 : -1}
          aria-hidden={!introPlaying}
          aria-label="点击任意位置跳过动画直接阅读"
          onClick={() => {
            if (engineRef.current.introPlaying) {
              finishIntroSeamless(true);
            }
          }}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && engineRef.current.introPlaying) {
              e.preventDefault();
              finishIntroSeamless(true);
            }
          }}
        >
          <span className="intro-skip-pill" aria-hidden="true">
            <span className="intro-skip-dot" />
            <span>轻点任意处 · 立即展卷阅读</span>
          </span>
        </div>
      </>
    );

    return (
      <>
        <canvas className="desk-3d-canvas" id="desk3dCanvas" ref={canvasRef} aria-hidden="true" />
        {typeof document !== "undefined" ? ReactDOM.createPortal(topFixedOverlays, document.body) : null}
      </>
    );
  }
);

Intro3DUnrollStage.displayName = "Intro3DUnrollStage";
