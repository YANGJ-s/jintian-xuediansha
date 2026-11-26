import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export interface PbrDeskStudioBundle {
  envRenderTarget: THREE.WebGLRenderTarget;
  deskMat: THREE.MeshPhysicalMaterial;
  dispose: () => void;
}

/**
 * 构建真实室内影棚 HDR 环境反射贴图（PMREMGenerator + RoomEnvironment）
 */
export function setupStudioHdrEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene
): THREE.WebGLRenderTarget {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const roomEnv = new RoomEnvironment(renderer);
  const envRT = pmremGenerator.fromScene(roomEnv, 0.032);
  scene.environment = envRT.texture;
  roomEnv.dispose();
  pmremGenerator.dispose();
  return envRT;
}

/**
 * 高精度程序化北美黑胡桃木漫反射 + 导管棕眼微凹凸 bumpMap + 丝缎清漆 roughnessMap
 */
export function createWalnutPbrTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const W = 1024;
  const H = 1024;
  const diffCv = document.createElement("canvas");
  diffCv.width = W;
  diffCv.height = H;
  const ctx = diffCv.getContext("2d")!;

  const bumpCv = document.createElement("canvas");
  bumpCv.width = W;
  bumpCv.height = H;
  const bctx = bumpCv.getContext("2d")!;

  const roughCv = document.createElement("canvas");
  roughCv.width = 512;
  roughCv.height = 512;
  const rctx = roughCv.getContext("2d")!;

  const baseGrad = ctx.createRadialGradient(
    W * 0.44,
    H * 0.44,
    W * 0.04,
    W * 0.5,
    H * 0.5,
    W * 0.76
  );
  baseGrad.addColorStop(0, "#3B1D14");
  baseGrad.addColorStop(0.42, "#2A130D");
  baseGrad.addColorStop(0.78, "#190B07");
  baseGrad.addColorStop(1, "#0E0504");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, W, H);

  rctx.fillStyle = "#9E9E9E";
  rctx.fillRect(0, 0, 512, 512);

  let seed = 137;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 460; i++) {
    const yBase = rand() * H;
    const amp1 = 4 + rand() * 18;
    const freq1 = 0.0028 + rand() * 0.0075;
    const phase1 = rand() * Math.PI * 2;
    const isDark = rand() > 0.42;
    const alpha = isDark ? 0.022 + rand() * 0.044 : 0.016 + rand() * 0.034;
    ctx.strokeStyle = isDark
      ? `rgba(10, 4, 2, ${alpha.toFixed(3)})`
      : `rgba(112, 56, 36, ${alpha.toFixed(3)})`;
    const lw = 1.1 + rand() * 3.4;
    ctx.lineWidth = lw;
    ctx.beginPath();

    bctx.strokeStyle = isDark ? "rgba(82, 82, 82, 0.24)" : "rgba(182, 182, 182, 0.20)";
    bctx.lineWidth = lw * 0.88;
    bctx.beginPath();

    for (let x = 0; x <= W; x += 18) {
      const wy =
        yBase +
        Math.sin(x * freq1 + phase1) * amp1 +
        Math.cos(x * freq1 * 2.1 - phase1) * (amp1 * 0.35);
      if (x === 0) {
        ctx.moveTo(x, wy);
        bctx.moveTo(x, wy);
      } else {
        ctx.lineTo(x, wy);
        bctx.lineTo(x, wy);
      }
    }
    ctx.stroke();
    bctx.stroke();

    if (i % 2 === 0) {
      rctx.strokeStyle = isDark ? "rgba(220,220,220,0.13)" : "rgba(118,118,118,0.12)";
      rctx.lineWidth = 1.2 + rand() * 2.2;
      rctx.beginPath();
      for (let rx2 = 0; rx2 <= 512; rx2 += 18) {
        const rwy = yBase * 0.5 + Math.sin(rx2 * 2 * freq1 + phase1) * (amp1 * 0.5);
        if (rx2 === 0) rctx.moveTo(rx2, rwy);
        else rctx.lineTo(rx2, rwy);
      }
      rctx.stroke();
    }
  }

  for (let k = 0; k < 5800; k++) {
    const px = rand() * W;
    const py = rand() * H;
    const len = 2.0 + rand() * 6.5;
    const isWarmSpeck = k % 3 === 0;
    ctx.fillStyle = isWarmSpeck
      ? `rgba(98, 50, 32, ${(0.028 + rand() * 0.048).toFixed(3)})`
      : `rgba(8, 3, 2, ${(0.045 + rand() * 0.08).toFixed(3)})`;
    ctx.fillRect(px, py, len, 1.1);
    if (!isWarmSpeck) {
      bctx.fillStyle = "rgba(38, 38, 38, 0.36)";
      bctx.fillRect(px, py, len, 1.0);
    }
  }

  const diffTex = new THREE.CanvasTexture(diffCv);
  diffTex.colorSpace = THREE.SRGBColorSpace;
  diffTex.anisotropy = maxAniso;

  const bumpTex = new THREE.CanvasTexture(bumpCv);
  bumpTex.anisotropy = Math.min(4, maxAniso);

  const roughTex = new THREE.CanvasTexture(roughCv);
  roughTex.anisotropy = Math.min(4, maxAniso);

  return { map: diffTex, bumpMap: bumpTex, roughnessMap: roughTex };
}

/**
 * 构建纯净北美黑胡桃木暗房桌面材质与影棚 HDR 环境贴图（供 3D 刊筒展卷开场与换题选卷台使用）
 */
export function buildPbrDeskStudioAssets(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  maxAniso: number
): PbrDeskStudioBundle {
  const envRenderTarget = setupStudioHdrEnvironment(renderer, scene);
  const walnutTex = createWalnutPbrTextures(maxAniso);

  const deskMat = new THREE.MeshPhysicalMaterial({
    map: walnutTex.map,
    bumpMap: walnutTex.bumpMap,
    bumpScale: 0.018,
    roughnessMap: walnutTex.roughnessMap,
    roughness: 0.56,
    metalness: 0.02,
    clearcoat: 0.36,
    clearcoatRoughness: 0.38,
    envMapIntensity: 0.42
  });

  return {
    envRenderTarget,
    deskMat,
    dispose: () => {
      walnutTex.map.dispose();
      walnutTex.bumpMap.dispose();
      walnutTex.roughnessMap.dispose();
      deskMat.dispose();
      envRenderTarget.dispose();
    }
  };
}
