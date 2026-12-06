// butterfly.js —— 晶莹繁花与星空蝴蝶的粒子变形，以及两段对应文字
import * as THREE from "three";

const TAU = Math.PI * 2;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// ============================================================
// 花朵形状采样：三层尖瓣 + 花瓣脉络 + 花心星芒 + 漂浮微尘
// 每个点带颜色 / 尺寸 / 星芒标记，供着色器逐点渲染
// ============================================================
export function sampleFlowerPoints(count = 4200) {
  const points = [];
  const layers = [
    {
      petals: 6,
      rot: 0,
      R: 10.2,
      w: 0.74,
      z: 0,
      share: 0.5,
      kind: "outer",
    },
    {
      petals: 6,
      rot: Math.PI / 6,
      R: 7.55,
      w: 0.64,
      z: 0.18,
      share: 0.29,
      kind: "inner",
    },
    {
      petals: 5,
      rot: 0.42,
      R: 4.9,
      w: 0.7,
      z: 0.36,
      share: 0.13,
      kind: "core",
    },
  ];

  const cA = new THREE.Color();
  const cB = new THREE.Color();
  const cC = new THREE.Color();
  const col = new THREE.Color();

  const push = (layer, petal, u, offRatio, edge, vein) => {
    const halfW =
      layer.w * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.88)), 0.85) + 0.035;
    const off = offRatio * halfW;
    const ang = layer.rot + (petal / layer.petals) * TAU + off;
    const rr = 0.18 + u * (layer.R - 0.18);
    const x = Math.cos(ang) * rr;
    const y = Math.sin(ang) * rr;
    const z =
      layer.z +
      Math.sin(u * Math.PI) * 0.3 +
      (Math.random() - 0.5) * 0.07;

    // 花心暖金 / 中层金粉 / 外层粉紫到冰蓝
    if (layer.kind === "core") {
      cA.setRGB(1.0, 0.98, 0.72);
      cB.setRGB(1.0, 0.7, 0.16);
      cC.setRGB(0.45, 1.0, 1.0);
      col.copy(cA).lerp(cB, clamp01(u * 0.85 + Math.random() * 0.15));
      if (Math.random() < 0.16) col.lerp(cC, 0.62);
    } else if (layer.kind === "inner") {
      cA.setRGB(1.0, 0.58, 0.06);
      cB.setRGB(1.0, 0.14, 0.48);
      cC.setRGB(0.55, 0.4, 1.0);
      if (u < 0.55) col.copy(cA).lerp(cB, u / 0.55);
      else col.copy(cB).lerp(cC, (u - 0.55) / 0.45);
    } else {
      cA.setRGB(1.0, 0.18, 0.52);
      cB.setRGB(0.58, 0.2, 1.0);
      cC.setRGB(0.12, 0.92, 1.0);
      if (u < 0.5) col.copy(cA).lerp(cB, u / 0.5);
      else col.copy(cB).lerp(cC, (u - 0.5) / 0.5);
    }

    if (edge) col.lerp(new THREE.Color(1, 1, 1), 0.1);
    if (vein) col.lerp(new THREE.Color(1, 1, 1), 0.08);

    const brightBase =
      layer.kind === "core" ? 0.92 : layer.kind === "inner" ? 0.78 : 0.68;
    const bright = brightBase + (edge ? 0.18 : 0) + (vein ? 0.12 : 0) + Math.random() * 0.12;
    const glint = Math.random() < (u > 0.88 ? 0.16 : edge ? 0.05 : 0.015) ? 1 : 0;
    const size =
      (layer.kind === "core" ? 0.18 : layer.kind === "inner" ? 0.15 : 0.13) +
      Math.random() * 0.07 +
      (edge ? 0.06 : 0) +
      (glint ? 0.14 : 0);

    points.push({
      x,
      y,
      z,
      tint: { r: col.r, g: col.g, b: col.b },
      size,
      bright,
      glint,
      kind: layer.kind,
      orbit: 0,
      pulse: Math.random() * TAU,
    });
  };

  for (const layer of layers) {
    const n = Math.round(count * layer.share);
    for (let i = 0; i < n; i++) {
      const petal = (Math.random() * layer.petals) | 0;
      const u = Math.pow(Math.random(), 0.88);
      const roll = Math.random();
      let offRatio;
      let edge = false;
      let vein = false;
      if (roll < 0.3) {
        offRatio = (Math.random() < 0.5 ? -1 : 1) * (0.86 + Math.random() * 0.16);
        edge = true;
      } else if (roll < 0.5) {
        offRatio = (Math.random() - 0.5) * 0.18;
        vein = true;
      } else {
        offRatio = (Math.random() * 2 - 1) * 0.92;
      }
      push(layer, petal, u, offRatio, edge, vein);
    }
  }

  // 花瓣轮廓：沿每片花瓣的两侧边缘勾一圈亮线，让层叠关系更清楚
  for (const layer of layers) {
    for (let petal = 0; petal < layer.petals; petal++) {
      const a0 = layer.rot + (petal / layer.petals) * TAU;
      for (const side of [-1, 1]) {
        const N = 30;
        for (let i = 0; i < N; i++) {
          const u = 0.1 + (i / (N - 1)) * 0.9;
          const halfW =
            layer.w *
              Math.pow(Math.sin(Math.PI * Math.pow(u, 0.88)), 0.85) +
            0.035;
          const ang = a0 + side * halfW * 1.01;
          const rr = 0.18 + u * (layer.R - 0.18);
          const x = Math.cos(ang) * rr;
          const y = Math.sin(ang) * rr;
          const z = layer.z + Math.sin(u * Math.PI) * 0.3 + 0.04;
          const tip = u > 0.92;
          const c = new THREE.Color();
          if (layer.kind === "outer") {
            c.setRGB(1.0, 0.34, 0.74).lerp(new THREE.Color(0.34, 0.98, 1.0), u);
          } else if (layer.kind === "inner") {
            c.setRGB(1.0, 0.62, 0.12).lerp(new THREE.Color(1.0, 0.16, 0.54), u);
          } else {
            c.setRGB(1.0, 0.92, 0.5).lerp(new THREE.Color(0.5, 0.98, 1.0), u);
          }
          points.push({
            x,
            y,
            z,
            tint: { r: c.r, g: c.g, b: c.b },
            size: 0.15 + Math.random() * 0.08 + (tip ? 0.1 : 0),
            bright: 0.95 + Math.random() * 0.2,
            glint: tip || Math.random() < 0.04 ? 1 : 0,
            kind: layer.kind,
            orbit: 0,
            pulse: Math.random() * TAU,
          });
        }
      }
    }
  }

  // 花心：密集的暖金核心 + 六道短星芒
  const coreN = Math.round(count * 0.035);
  for (let i = 0; i < coreN; i++) {
    const a = Math.random() * TAU;
    const rr = Math.pow(Math.random(), 0.55) * 0.62;
    const col2 = new THREE.Color(1.0, 0.94, 0.76).lerp(
      new THREE.Color(1.0, 0.72, 0.34),
      Math.random(),
    );
    points.push({
      x: Math.cos(a) * rr,
      y: Math.sin(a) * rr,
      z: 0.42 + (Math.random() - 0.5) * 0.1,
      tint: { r: col2.r, g: col2.g, b: col2.b },
      size: 0.12 + Math.random() * 0.12,
      bright: 0.78 + Math.random() * 0.22,
      glint: Math.random() < 0.1 ? 1 : 0,
      kind: "core",
      orbit: 0,
      pulse: Math.random() * TAU,
    });
  }
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU + 0.2;
    for (let i = 0; i < 22; i++) {
      const f = i / 21;
      const rr = 0.35 + f * 0.95;
      points.push({
        x: Math.cos(a) * rr,
        y: Math.sin(a) * rr,
        z: 0.45,
        tint: { r: 1.0, g: 0.92, b: 0.68 },
        size: 0.1 + (1 - f) * 0.1,
        bright: 1.0 - f * 0.45,
        glint: i === 21 ? 1 : 0,
        kind: "core",
        orbit: 0,
        pulse: Math.random() * TAU,
      });
    }
  }

  // 花瓣之外漂浮的微光尘埃
  const dustN = Math.round(count * 0.08);
  for (let i = 0; i < dustN; i++) {
    const a = Math.random() * TAU;
    const rr = 3.4 + Math.random() * 1.8;
    const c = new THREE.Color(0.62, 0.78, 1.0).lerp(
      new THREE.Color(1.0, 0.66, 0.86),
      Math.random(),
    );
    points.push({
      x: Math.cos(a) * rr,
      y: Math.sin(a) * rr,
      z: (Math.random() - 0.5) * 1.8,
      tint: { r: c.r, g: c.g, b: c.b },
      size: 0.08 + Math.random() * 0.12,
      bright: 0.3 + Math.random() * 0.4,
      glint: Math.random() < 0.1 ? 1 : 0,
      kind: "dust",
      orbit: 0.2 + Math.random() * 0.4,
      pulse: Math.random() * TAU,
    });
  }

  return points;
}

// ============================================================
// 蝴蝶形状采样：Canvas 绘制双翅轮廓 → 边缘 / 翅脉 / 内部星尘
// ============================================================
export function sampleButterflyPoints(count = 3000, worldWidth = 4.5) {
  const W = 700;
  const H = 700;
  const CX = W / 2;
  const CY = 392;
  const U = 150; // 每只蝴蝶单位对应的像素

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#000";
  g.strokeStyle = "#000";
  g.lineCap = "round";
  g.lineJoin = "round";

  g.save();
  g.translate(CX, CY);
  g.scale(U, -U);

  const drawWing = (s) => {
    g.save();
    g.scale(s, 1);
    // 上翅
    g.beginPath();
    g.moveTo(0.07, 0.44);
    g.bezierCurveTo(0.52, 1.32, 1.28, 1.48, 1.54, 1.06);
    g.bezierCurveTo(1.7, 0.72, 1.34, 0.3, 0.94, 0.24);
    g.bezierCurveTo(0.64, 0.19, 0.29, 0.17, 0.07, 0.44);
    g.closePath();
    g.fill();
    // 下翅
    g.beginPath();
    g.moveTo(0.06, 0.3);
    g.bezierCurveTo(0.58, 0.16, 1.22, -0.06, 1.32, -0.52);
    g.bezierCurveTo(1.38, -0.92, 0.94, -1.16, 0.54, -0.86);
    g.bezierCurveTo(0.29, -0.66, 0.1, -0.22, 0.06, 0.3);
    g.closePath();
    g.fill();
    g.restore();
  };
  drawWing(1);
  drawWing(-1);

  // 身体与头部
  g.beginPath();
  g.ellipse(0, 0.04, 0.085, 0.6, 0, 0, TAU);
  g.fill();
  g.beginPath();
  g.arc(0, 0.73, 0.13, 0, TAU);
  g.fill();

  // 触角
  g.lineWidth = 0.032;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(0, 0.8);
    g.bezierCurveTo(s * 0.12, 1.18, s * 0.34, 1.44, s * 0.5, 1.5);
    g.stroke();
  }
  g.restore();

  const { data } = g.getImageData(0, 0, W, H);
  const alphaAt = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return 0;
    return data[(y * W + x) * 4 + 3];
  };

  const edge = [];
  const inner = [];
  const step = 3;
  for (let y = 2; y < H - 2; y += step) {
    for (let x = 2; x < W - 2; x += step) {
      if (alphaAt(x, y) < 120) continue;
      const isEdge =
        alphaAt(x + step, y) < 120 ||
        alphaAt(x - step, y) < 120 ||
        alphaAt(x, y + step) < 120 ||
        alphaAt(x, y - step) < 120;
      const wx = (x - CX) / U;
      const wy = (CY - y) / U;
      if (isEdge) edge.push([wx, wy]);
      else inner.push([wx, wy]);
    }
  }

  const pick = (arr, n) => {
    if (arr.length <= n) return arr.slice();
    const idx = new Array(arr.length);
    for (let i = 0; i < arr.length; i++) idx[i] = i;
    for (let i = arr.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      const t = idx[i];
      idx[i] = idx[j];
      idx[j] = t;
    }
    const out = [];
    for (let i = 0; i < n; i++) out.push(arr[idx[i]]);
    return out;
  };

  const scale = worldWidth / 3.05;
  const points = [];
  const addPt = (x, y, opts) => {
    points.push({
      x: x * scale,
      y: y * scale,
      z: (opts.z == null ? (Math.random() - 0.5) * 0.3 : opts.z) * scale,
      tint: opts.tint,
      size: opts.size * scale,
      bright: opts.bright,
      glint: opts.glint || 0,
      kind: opts.kind,
    });
  };

  // 轮廓：冰蓝光边
  for (const [x, y] of pick(edge, Math.round(count * 0.34))) {
    const b = 0.8 + Math.random() * 0.35;
    addPt(x, y, {
      tint: { r: 0.68 * b, g: 0.88 * b, b: 1.0 * b },
      size: 0.13 + Math.random() * 0.08,
      bright: 0.85 + Math.random() * 0.3,
      glint: Math.random() < 0.07 ? 1 : 0,
      kind: "edge",
    });
  }

  // 内部：深蓝紫星尘 + 少量白色星点
  for (const [x, y] of pick(inner, Math.round(count * 0.5))) {
    const star = Math.random() < 0.1;
    const b = star ? 1.0 : 0.55 + Math.random() * 0.45;
    addPt(x, y, {
      tint: star
        ? { r: 1.0, g: 1.0, b: 1.0 }
        : { r: 0.42 * b, g: 0.58 * b, b: 1.0 * b },
      size: star ? 0.17 + Math.random() * 0.12 : 0.085 + Math.random() * 0.07,
      bright: star ? 1.0 : 0.55 + Math.random() * 0.35,
      glint: star ? 1 : 0,
      kind: star ? "star" : "inner",
    });
  }

  // 翅脉：从身体放射到翅缘的亮线
  const veins = [
    [
      [0.09, 0.42],
      [0.48, 0.78],
      [0.96, 0.92],
      [1.38, 0.88],
    ],
    [
      [0.09, 0.3],
      [0.6, 0.55],
      [1.12, 0.5],
      [1.5, 0.36],
    ],
    [
      [0.08, 0.16],
      [0.5, 0.0],
      [0.92, -0.2],
      [1.22, -0.46],
    ],
    [
      [0.06, -0.08],
      [0.4, -0.34],
      [0.72, -0.55],
      [1.02, -0.76],
    ],
    [
      [0.06, 0.52],
      [0.35, 0.9],
      [0.7, 1.16],
      [1.0, 1.25],
    ],
  ];
  const perVein = Math.max(6, Math.round((count * 0.14) / (veins.length * 2) / 1));
  for (const s of [-1, 1]) {
    for (const v of veins) {
      for (let i = 0; i < perVein; i++) {
        const t = i / (perVein - 1);
        const u = 1 - t;
        const x =
          u * u * u * v[0][0] +
          3 * u * u * t * v[1][0] +
          3 * u * t * t * v[2][0] +
          t * t * t * v[3][0];
        const y =
          u * u * u * v[0][1] +
          3 * u * u * t * v[1][1] +
          3 * u * t * t * v[2][1] +
          t * t * t * v[3][1];
        const b = 0.6 + Math.random() * 0.4;
        addPt(s * (x + (Math.random() - 0.5) * 0.008), y, {
          tint: { r: 0.72 * b, g: 0.9 * b, b: 1.0 * b },
          size: 0.09 + Math.random() * 0.05,
          bright: 0.7 + Math.random() * 0.3,
          glint: t > 0.9 ? 1 : 0,
          kind: "vein",
        });
      }
    }
  }

  // 身体与触角尖端
  for (let i = 0; i < Math.round(count * 0.06); i++) {
    const t = Math.random();
    addPt(
      (Math.random() - 0.5) * 0.12,
      -0.6 + t * 1.35,
      {
        tint: { r: 1.0, g: 0.86, b: 0.62 },
        size: 0.08 + Math.random() * 0.06,
        bright: 0.65 + Math.random() * 0.3,
        kind: "body",
      },
    );
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < Math.round(count * 0.02); i++) {
      const t = Math.random();
      const x = s * (0.04 + t * 0.46);
      const y = 0.8 + t * 0.7 - t * t * 0.12;
      addPt(x, y, {
        tint: { r: 0.78, g: 0.9, b: 1.0 },
        size: 0.06 + Math.random() * 0.05,
        bright: 0.7,
        kind: "antenna",
      });
    }
    // 触角尖端星芒
    for (let k = 0; k < 6; k++) {
      addPt(s * (0.5 + (Math.random() - 0.5) * 0.03), 1.5, {
        tint: { r: 1, g: 1, b: 1 },
        size: 0.16 + Math.random() * 0.08,
        bright: 1.0,
        glint: 1,
        kind: "antennaTip",
      });
    }
  }

  let maxAbsX = 0.001;
  for (const p of points) maxAbsX = Math.max(maxAbsX, Math.abs(p.x));
  for (const p of points) p.wingF = clamp01(Math.abs(p.x) / maxAbsX);
  points.maxAbsX = maxAbsX;
  return points;
}

// ============================================================
// 花 / 蝶共用：粒子云缓动变形 + 呼吸 / 振翅 + 淡出
// ============================================================
export function createButterflyScene(ctx) {
  const { scene, state, PHASE, gotoPhase, assets, scenes } = ctx;
  const {
    clamp,
    lerp,
    easeOutCubic,
    GlowCloud,
    GatherPoints,
    makeGlowSprite,
    CLOUD_VERT,
    CLOUD_FRAG,
    fadeOut,
  } = ctx.fx;

  class GlowEffect {
    constructor({
      targetPoints = [],
      offsetX = 0,
      offsetY = 0,
      offsetZ = 0,
      mode = "flower",
      startFrom = "random",
      flapSpeed = 5.2,
      flapPhase = 0,
      pathAmpX = 0.5,
      pathAmpY = 0.35,
      pathSpeed = 1,
      followMouse = false,
      followSpeed = 4.6,
      haloColor = 0x9fb8ff,
      haloOpacity = 0.14,
      haloScale = 9,
    } = {}) {
      this.offsetX = offsetX;
      this.offsetY = offsetY;
      this.offsetZ = offsetZ;
      this.depthAlpha = clamp(1 + offsetZ * 0.015, 0.72, 1.12);
      this.mode = mode;
      this.flapSpeed = flapSpeed;
      this.flapPhase = flapPhase;
      this.pathAmpX = pathAmpX;
      this.pathAmpY = pathAmpY;
      this.pathSpeed = pathSpeed;
      this.followMouse = followMouse;
      this.followSpeed = followSpeed;
      this.followX = offsetX;
      this.followY = offsetY;
      this.followZ = offsetZ;
      this.followVX = 0;
      this.followVY = 0;
      this.lastHeading = null;
      this.wanderTimer = 0;
      this.wanderTX = offsetX;
      this.wanderTY = offsetY;
      this.progress = 0;
      this.pulse = Math.random() * TAU;
      this.haloOpacity = haloOpacity;
      this.haloScale = haloScale;
      this.fading = false;
      this.dead = false;
      this.fade = 1;
      this._disposed = false;
      this.speed = mode === "flower" ? 0.55 : 0.26;

      const n = targetPoints.length;
      this.n = n;
      this.pos = new Float32Array(n * 3);
      this.col = new Float32Array(n * 3);
      this.sizeArr = new Float32Array(n);
      this.phaseArr = new Float32Array(n);
      this.brightArr = new Float32Array(n);
      this.glintArr = new Float32Array(n);
      this.items = [];

      let maxAbsX = 0.001;
      for (const p of targetPoints) maxAbsX = Math.max(maxAbsX, Math.abs(p.x));
      this.maxAbsX = maxAbsX;
      this.span = maxAbsX * 0.9;

      for (let i = 0; i < n; i++) {
        const p = targetPoints[i];
        let start;
        if (startFrom === "meteor") {
          start = new THREE.Vector3(
            12 + Math.random() * 26,
            10 + Math.random() * 18,
            (Math.random() - 0.5) * 14,
          );
        } else if (startFrom === "girl") {
          // 从右侧女孩（girl-cutout）所在的粒子区域飞出
          start = new THREE.Vector3(
            12 + (Math.random() - 0.5) * 14,
            -5 + (Math.random() - 0.5) * 13,
            -1 + (Math.random() - 0.5) * 6,
          );
        } else if (startFrom === "flower") {
          start = new THREE.Vector3(
            4 + (Math.random() - 0.5) * 8,
            -1 + (Math.random() - 0.5) * 8,
            (Math.random() - 0.5) * 7,
          );
        } else {
          start = new THREE.Vector3(
            (Math.random() - 0.5) * 42,
            (Math.random() - 0.5) * 30,
            (Math.random() - 0.5) * 14,
          );
        }
        const arc = 0.4 + Math.random() * 1.4;
        const aa = Math.random() * TAU;
        this.items.push({
          lx: p.x,
          ly: p.y,
          lz: p.z,
          start,
          tx: p.x + offsetX,
          ty: p.y + offsetY,
          tz: p.z + offsetZ,
          delay: Math.random() * 0.38,
          arcX: Math.cos(aa) * arc,
          arcY: Math.sin(aa) * arc * 0.7,
          arcZ: (Math.random() - 0.5) * arc,
          wingF: p.wingF || 0,
          orbit: p.orbit || 0,
          pulse: p.pulse || Math.random() * TAU,
          kind: p.kind,
        });

        const i3 = i * 3;
        this.pos[i3] = start.x;
        this.pos[i3 + 1] = start.y;
        this.pos[i3 + 2] = start.z;
        this.col[i3] = p.tint.r;
        this.col[i3 + 1] = p.tint.g;
        this.col[i3 + 2] = p.tint.b;
        this.sizeArr[i] = p.size;
        this.phaseArr[i] = Math.random() * TAU;
        this.brightArr[i] = p.bright;
        this.glintArr[i] = p.glint || 0;
      }

      this.geometry = new THREE.BufferGeometry();
      const attach = (name, arr, itemSize) => {
        const a = new THREE.BufferAttribute(arr, itemSize);
        a.setUsage(THREE.DynamicDrawUsage);
        this.geometry.setAttribute(name, a);
      };
      attach("position", this.pos, 3);
      attach("aColor", this.col, 3);
      attach("aSize", this.sizeArr, 1);
      attach("aPhase", this.phaseArr, 1);
      attach("aBright", this.brightArr, 1);
      attach("aGlint", this.glintArr, 1);

      this.material = new THREE.ShaderMaterial({
        uniforms: {
          uTime: ctx.shared.uTime,
          uScale: ctx.shared.uScale,
          uExposure: ctx.shared.uExposure,
          uOpacity: { value: this.depthAlpha },
        },
        vertexShader: CLOUD_VERT,
        fragmentShader: CLOUD_FRAG,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
      });
      this.mesh = new THREE.Points(this.geometry, this.material);
      this.mesh.frustumCulled = false;
      scene.add(this.mesh);

      this.halo = makeGlowSprite(haloColor, haloOpacity, haloScale);
      this.halo.position.set(offsetX, offsetY, offsetZ - 1.4);
      scene.add(this.halo);

      this.writePos();
    }

    writePos() {
      this.geometry.attributes.position.needsUpdate = true;
    }

    fadeOut() {
      if (this.dead || this.fading) return;
      this.fading = true;
      this.fade = 1;
    }

    update(dt, time) {
      if (this.dead) return;

      if (this.fading) {
        this.fade = Math.max(0, this.fade - dt * 1.55);
        this.material.uniforms.uOpacity.value = this.depthAlpha * this.fade;
        if (this.halo)
          this.halo.material.opacity =
            this.haloOpacity * this.depthAlpha * this.fade;
        if (this.fade <= 0) {
          this.dead = true;
          this.dispose();
          return;
        }
      }

      this.material.uniforms.uOpacity.value = this.depthAlpha;
      if (this.progress < 1) {
        this.progress = Math.min(1, this.progress + dt * this.speed);
      }
      const e = easeOutCubic(this.progress);
      const flap =
        this.mode === "butterfly"
          ? Math.sin(time * this.flapSpeed + this.flapPhase)
          : 0;
      const bloom = 0.3 + 0.7 * e;
      const pulse = 1 + Math.sin(time * 1.1 + this.pulse) * 0.025;
      const rot = time * 0.05 + Math.sin(time * 0.3) * 0.06;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      const driftX = Math.sin(time * 0.25 + this.flapPhase) * this.pathAmpX;
      const driftY = Math.sin(time * 0.38 + this.flapPhase * 1.4) * this.pathAmpY;
      this.flightX = this.offsetX;
      this.flightY = this.offsetY;
      this.flightZ = this.offsetZ;
      if (this.followMouse) this._updateFollower(dt, time);

      for (let i = 0; i < this.n; i++) {
        const it = this.items[i];
        const local = clamp01((this.progress - it.delay) / (1 - it.delay));
        const k = easeOutCubic(local);
        const wave = Math.sin(Math.PI * k);

        let fx, fy, fz;
        if (this.mode === "butterfly") {
          // 大范围 S 形游走：主正弦 + 次正弦叠加，并按瞬时速度方向倾斜
          const tSpeed = this.pathSpeed * (1 + this.offsetZ * 0.02);
          const dxPhase = time * 0.22 * tSpeed + this.flapPhase;
          const dyPhase = time * 0.31 * tSpeed + this.flapPhase * 1.4;
          const flyX =
            Math.sin(dxPhase) * this.pathAmpX +
            Math.sin(dxPhase * 0.57 + 1.3) * this.pathAmpX * 0.28;
          const flyY =
            Math.sin(dyPhase) * this.pathAmpY +
            Math.cos(dyPhase * 0.63 + 0.7) * this.pathAmpY * 0.24;
          const vx =
            (Math.cos(dxPhase) +
              Math.cos(dxPhase * 0.57 + 1.3) * 0.57 * 0.28) *
            this.pathAmpX *
            0.22 *
            tSpeed;
          const vy =
            (Math.cos(dyPhase) * 0.31 -
              Math.sin(dyPhase * 0.63 + 0.7) * 0.63 * 0.24 * 0.31) *
            this.pathAmpY *
            tSpeed;
          let heading = Math.atan2(vy, vx);
          if (this.followMouse) {
            const fvx = this.followVX || 0;
            const fvy = this.followVY || 0;
            if (Math.hypot(fvx, fvy) > 0.03) {
              heading = Math.atan2(fvy, fvx);
            } else if (this.lastHeading != null) {
              heading = this.lastHeading;
            }
          } else if (Math.hypot(vx, vy) < 0.03 && this.lastHeading != null) {
            heading = this.lastHeading;
          }
          if (this.lastHeading == null) this.lastHeading = heading;
          const headingDiff = Math.atan2(
            Math.sin(heading - this.lastHeading),
            Math.cos(heading - this.lastHeading),
          );
          this.lastHeading += headingDiff * Math.min(1, dt * 8);
          // 本地头朝 +Y，转到速度方向
          const bodyAngle = this.lastHeading - Math.PI / 2;
          const yaw = 0.24 + Math.sin(time * 0.42 + this.flapPhase) * 0.32;
          const pitch = 0.1 + Math.cos(time * 0.33 + this.flapPhase) * 0.17;
          const flyZ = Math.sin(time * 0.3 + this.flapPhase) * 2.6;
          this.flightX = this.offsetX + flyX;
          this.flightY = this.offsetY + flyY;
          this.flightZ = this.offsetZ + flyZ;
          const cb = Math.cos(bodyAngle);
          const sb = Math.sin(bodyAngle);
          const cyw = Math.cos(yaw);
          const syw = Math.sin(yaw);
          const cp = Math.cos(pitch);
          const sp = Math.sin(pitch);

          const ang = flap * 1.05 * it.wingF;
          const wc = Math.cos(ang);
          const ws = Math.sin(ang);
          const orbit = it.orbit
            ? Math.sin(time * 0.9 + it.pulse) * it.orbit
            : 0;
          const lx2 = it.lx * wc;
          const ly2 =
            it.ly +
            Math.sin(time * 0.8 + it.pulse) * 0.05 +
            (1 - wc) * 0.18;
          const lz2 = it.lz + Math.abs(it.lx) * ws * 0.65;
          const bx = lx2 * cb - ly2 * sb;
          const by = lx2 * sb + ly2 * cb;
          const x3 = bx * cyw + lz2 * syw;
          const z3 = -bx * syw + lz2 * cyw;
          const y3 = by * cp - z3 * sp;
          const z4 = by * sp + z3 * cp;
          if (this.followMouse) {
            fx = x3 + this.followX + orbit;
            fy = y3 + this.followY;
            fz = z4 + this.followZ + flyZ * 0.35;
          } else {
            fx = x3 + this.offsetX + flyX + orbit;
            fy = y3 + this.offsetY + flyY;
            fz = z4 + this.offsetZ + flyZ;
          }
        } else if (this.mode === "flower" && it.kind === "dust") {
          const orbit = it.orbit ? Math.sin(time * 0.7 + it.pulse) * it.orbit : 0;
          fx = it.lx * (0.85 + 0.15 * bloom) + this.offsetX + orbit;
          fy = it.ly * (0.85 + 0.15 * bloom) + this.offsetY + orbit * 0.6;
          fz = it.lz + this.offsetZ + Math.sin(time * 0.8 + it.pulse) * 0.2;
        } else {
          // 花瓣整体做俯视倾斜：Y 轴压缩、Z 轴展开，形成立体层叠
          const rr = bloom * pulse;
          const xr = (it.lx * cosR - it.ly * sinR) * rr;
          const yr = (it.lx * sinR + it.ly * cosR) * rr;
          const tilt = 0.3;
          const yaw = 0.62 + Math.sin(time * 0.18) * 0.1;
          const yT = yr * Math.cos(tilt);
          const zT = yr * Math.sin(tilt) + it.lz;
          fx = xr * Math.cos(yaw) + zT * Math.sin(yaw) + this.offsetX;
          fy = yT + this.offsetY;
          fz =
            -xr * Math.sin(yaw) +
            zT * Math.cos(yaw) +
            this.offsetZ +
            Math.sin(time * 0.9 + it.pulse) * 0.05;
        }

        const i3 = i * 3;
        this.pos[i3] = it.start.x + (fx - it.start.x) * k + it.arcX * wave;
        this.pos[i3 + 1] =
          it.start.y + (fy - it.start.y) * k + it.arcY * wave;
        this.pos[i3 + 2] =
          it.start.z + (fz - it.start.z) * k + it.arcZ * wave;
      }
      this.writePos();

      if (this.followMouse) {
        this.flightX = this.followX;
        this.flightY = this.followY;
        this.flightZ = this.followZ;
      }

      if (this.halo) {
        this.halo.position.set(
          this.flightX,
          this.flightY,
          this.flightZ - 1.4,
        );
        this.halo.material.opacity =
          this.haloOpacity *
          this.depthAlpha *
          (0.72 + 0.28 * Math.sin(time * 0.7 + this.flapPhase)) *
          this.fade *
          Math.min(1, this.progress * 2.5);
        this.halo.scale.setScalar(
          this.haloScale * (0.94 + 0.06 * Math.sin(time * 0.6)),
        );
      }
    }

    _updateFollower(dt, time) {
      const idle = time - (state.lastMouseMove ?? -999);
      const hasMouse =
        state.mouseActive &&
        state.mouseWorld &&
        state.mouseWorld.x < 100;
      let tx;
      let ty;

      if (hasMouse && idle < 0.85) {
        tx = state.mouseWorld.x;
        ty = state.mouseWorld.y;
        const trail = state.mouseTrail;
        if (trail && trail.length > 8) {
          const wanted = time - 0.2;
          for (let i = trail.length - 1; i >= 0; i--) {
            if (trail[i].t <= wanted) {
              tx = trail[i].x;
              ty = trail[i].y;
              break;
            }
          }
        }
        this.wanderTimer = 0;
      } else {
        this.wanderTimer -= dt;
        if (this.wanderTimer <= 0) {
          this.wanderTimer = 1.2 + Math.random() * 1.6;
          this.wanderTX = this.followX + (Math.random() - 0.5) * 10;
          this.wanderTY = this.followY + (Math.random() - 0.5) * 6;
        }
        tx = this.wanderTX;
        ty = this.wanderTY;
      }

      const dx = tx - this.followX;
      const dy = ty - this.followY;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.02) {
        const step = Math.min(this.followSpeed * dt, dist);
        this.followX += (dx / dist) * step;
        this.followY += (dy / dist) * step;
        if (dt > 1e-5) {
          this.followVX = ((dx / dist) * step) / dt;
          this.followVY = ((dy / dist) * step) / dt;
        }
      } else {
        this.followVX *= 0.85;
        this.followVY *= 0.85;
      }
      this.followZ = this.offsetZ + Math.sin(time * 0.7 + this.flapPhase) * 1.0;
    }

    dispose() {
      if (this._disposed) return;
      this._disposed = true;
      this.geometry.dispose();
      this.material.dispose();
      scene.remove(this.mesh);
      if (this.halo) {
        scene.remove(this.halo);
        this.halo.material.dispose();
        this.halo = null;
      }
    }
  }

  let flowerGather = null;
  let text1Gather = null;
  let butterflies = [];
  let butterfliesSpawned = false;
  let text2Gather = null;
  let starTrail = null;
  let trailFade = 1;
  let flowerHalo = null;
  let flowerCore = null;

  // 蝴蝶飞过留下的星尘拖尾
  class ButterflyTrails {
    constructor() {
      this.cloud = new GlowCloud(2600, 0.2, 1);
      this.particles = [];
      this.acc = 0;
    }
    emit(x, y, z, color, size) {
      if (this.particles.length >= 1500) return;
      this.particles.push({
        x,
        y,
        z,
        vx: (Math.random() - 0.5) * 0.25,
        vy: (Math.random() - 0.5) * 0.25,
        vz: (Math.random() - 0.5) * 0.15,
        life: 1,
        decay: 0.4 + Math.random() * 0.35,
        size: size * (0.7 + Math.random() * 0.8),
        phase: Math.random() * TAU,
        color,
      });
    }
    update(dt, time, emitList) {
      if (emitList) {
        this.acc += dt;
        if (this.acc > 0.018) {
          this.acc = 0;
          for (const b of emitList) {
            const span = b.span;
            const side = Math.random() < 0.5 ? -1 : 1;
            this.emit(
              b.x + side * span * (0.45 + Math.random() * 0.1),
              b.y + (Math.random() - 0.5) * 0.5,
              b.z + (Math.random() - 0.5) * 0.6,
              side > 0
                ? { r: 0.64, g: 0.88, b: 1.0 }
                : { r: 0.82, g: 0.74, b: 1.0 },
              1.2 + Math.random() * 1.1,
            );
          }
        }
      }
      const c = this.cloud;
      c.begin();
      let w = 0;
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vx *= Math.pow(0.99, dt * 60);
        p.vy = p.vy * Math.pow(0.99, dt * 60) - 0.08 * dt;
        p.life -= p.decay * dt;
        if (p.life > 0) {
          this.particles[w++] = p;
          const a = p.life * trailFade;
          const tw = 0.7 + 0.3 * Math.sin(time * 2.6 + p.phase);
          c.add(
            p.x,
            p.y,
            p.z,
            p.color.r * a * tw,
            p.color.g * a * tw,
            p.color.b * a * tw,
            p.size,
            0.8,
            p.life > 0.85 ? 1 : 0,
          );
        }
      }
      this.particles.length = w;
      c.end();
      c.setOpacity(trailFade);
    }
    dispose() {
      this.cloud.dispose();
    }
  }

  // 流星雨段落结束 → 繁花与「愿如繁花」入场
  function enter() {
    flowerGather = new GlowEffect({
      targetPoints: assets.flower,
      offsetX: -8.6,
      offsetY: 3.6,
      offsetZ: -3.5,
      mode: "flower",
      startFrom: "meteor",
      haloColor: 0xff8ad8,
      haloOpacity: 0.075,
      haloScale: 9.4,
    });
    flowerHalo = makeGlowSprite(0xffb8d8, 0.075, 9.4);
    flowerHalo.position.set(-8.6, 3.6, -4.4);
    scene.add(flowerHalo);
    flowerCore = makeGlowSprite(0xffd27a, 0.52, 1.45);
    flowerCore.position.set(-8.6, 3.6, -2.7);
    scene.add(flowerCore);

    text1Gather = new GatherPoints({
      targetPoints: assets.text[1],
      offsetX: -8.5,
      offsetY: -10.4,
      colorA: new THREE.Color(0xffc15c),
      colorB: new THREE.Color(0xff6ec4),
      size: ctx.CONFIG.text.size,
      opacity: 1.0,
      startFrom: "flower",
      glow: assets.textGlow[1],
      glowStrength: 0.28,
    });
    text1Gather.init();
  }

  // 繁花段落结束 → 女孩化作星空蝴蝶（一主三伴）
  function enterButterflies() {
    butterflies.push(
      new GlowEffect({
        targetPoints: assets.butterfly,
        offsetX: -6.2,
        offsetY: -0.3,
        offsetZ: 3.0,
        mode: "butterfly",
        startFrom: "girl",
        followMouse: true,
        followSpeed: 4.6,
        flapSpeed: 4.6,
        flapPhase: 0.4,
        pathAmpX: 8.8,
        pathAmpY: 5.0,
        pathSpeed: 1.05,
        haloColor: 0x7bd8ff,
        haloOpacity: 0.1,
        haloScale: 6.5,
      }),
    );
    butterflies.push(
      new GlowEffect({
        targetPoints: assets.butterflySmall,
        offsetX: 1.5,
        offsetY: 2.8,
        offsetZ: -2.5,
        mode: "butterfly",
        startFrom: "girl",
        flapSpeed: 5.8,
        flapPhase: 1.9,
        pathAmpX: 9.2,
        pathAmpY: 5.2,
        pathSpeed: 1.25,
        haloColor: 0x9fb8ff,
        haloOpacity: 0.07,
        haloScale: 4.2,
      }),
    );
    butterflies.push(
      new GlowEffect({
        targetPoints: assets.butterflySmall,
        offsetX: 4.8,
        offsetY: -1.0,
        offsetZ: 3.0,
        mode: "butterfly",
        startFrom: "girl",
        flapSpeed: 5.2,
        flapPhase: 3.4,
        pathAmpX: 8.6,
        pathAmpY: 4.8,
        pathSpeed: 0.95,
        haloColor: 0xb99bff,
        haloOpacity: 0.065,
        haloScale: 4.0,
      }),
    );
    butterflies.push(
      new GlowEffect({
        targetPoints: assets.butterflySmall,
        offsetX: 6.8,
        offsetY: 3.0,
        offsetZ: -5.5,
        mode: "butterfly",
        startFrom: "girl",
        flapSpeed: 4.2,
        flapPhase: 5.1,
        pathAmpX: 9.8,
        pathAmpY: 5.4,
        pathSpeed: 1.35,
        haloColor: 0x8fe6ff,
        haloOpacity: 0.06,
        haloScale: 3.6,
      }),
    );
    butterflies.push(
      new GlowEffect({
        targetPoints: assets.butterflySmall,
        offsetX: -2.4,
        offsetY: 4.4,
        offsetZ: 1.8,
        mode: "butterfly",
        startFrom: "girl",
        flapSpeed: 5.0,
        flapPhase: 2.6,
        pathAmpX: 7.8,
        pathAmpY: 4.6,
        pathSpeed: 1.12,
        haloColor: 0xd0a8ff,
        haloOpacity: 0.06,
        haloScale: 3.8,
      }),
    );
    butterflies.push(
      new GlowEffect({
        targetPoints: assets.butterflySmall,
        offsetX: 9.6,
        offsetY: -3.6,
        offsetZ: -3.2,
        mode: "butterfly",
        startFrom: "girl",
        flapSpeed: 5.6,
        flapPhase: 4.2,
        pathAmpX: 8.4,
        pathAmpY: 4.8,
        pathSpeed: 1.3,
        haloColor: 0x74dfff,
        haloOpacity: 0.055,
        haloScale: 3.6,
      }),
    );
    butterflies.push(
      new GlowEffect({
        targetPoints: assets.butterflySmall,
        offsetX: 0.2,
        offsetY: -5.2,
        offsetZ: 4.2,
        mode: "butterfly",
        startFrom: "girl",
        flapSpeed: 4.4,
        flapPhase: 0.7,
        pathAmpX: 7.2,
        pathAmpY: 4.2,
        pathSpeed: 1.0,
        haloColor: 0x9fb8ff,
        haloOpacity: 0.05,
        haloScale: 3.4,
      }),
    );
    starTrail = new ButterflyTrails();
    trailFade = 1;
  }

  // ============================================================
  // 阶段 3 ~ 5：繁花 → 蝴蝶变形，以及两段文字
  // ============================================================
  function update(dt, time) {
    // 蝴蝶段落结束后，让残留星尘继续淡出
    if (state.phase === PHASE.ALL_TO_SILENCE && starTrail) {
      starTrail.update(dt, time, []);
    }

    // ---- 阶段 3：繁花 + 愿如繁花 ----
    if (state.phase === PHASE.FLOWER_AND_FLOWER_TEXT) {
      if (flowerGather) flowerGather.update(dt, time);
      if (text1Gather) text1Gather.update(dt);
      if (flowerHalo) {
        flowerHalo.material.opacity =
          0.04 + 0.018 * Math.sin(time * 1.4) + 0.012 * Math.sin(time * 0.7);
        flowerHalo.scale.setScalar(9.2 + 0.65 * Math.sin(time * 1.1));
      }
      if (flowerCore) {
        flowerCore.material.opacity = 0.3 + 0.12 * Math.sin(time * 3.1);
        flowerCore.scale.setScalar(1.45 + 0.17 * Math.sin(time * 3.1));
      }
      state.cameraTarget.set(-0.4, 0.4, 34);
      state.lookTarget.set(0.4, 0.2, 0);
      if (state.phaseTime >= 2.8) {
        state.setHint?.(true);
        if (state.advanceRequested) {
          state.advanceRequested = false;
          state.setHint?.(false);
          if (text1Gather) {
            fadeOut(text1Gather);
            text1Gather = null;
          }
          gotoPhase(PHASE.GIRL_TO_BUTTERFLY);
        }
      }
    }

    // ---- 阶段 4：女孩消散 → 蝴蝶 ----
    if (state.phase === PHASE.GIRL_TO_BUTTERFLY) {
      if (flowerGather) flowerGather.update(dt, time);
      if (!butterfliesSpawned && state.phaseTime >= 0.55) {
        enterButterflies();
        butterfliesSpawned = true;
      }
      const emitList4 = [];
      for (const b of butterflies) {
        b.update(dt, time);
        emitList4.push({
          x: b.flightX || b.offsetX,
          y: b.flightY || b.offsetY,
          z: b.flightZ || b.offsetZ || 0,
          span: b.span,
        });
      }
      if (starTrail) starTrail.update(dt, time, state.phaseTime > 1.8 ? emitList4 : []);
      if (flowerHalo) {
        flowerHalo.material.opacity = Math.max(
          0,
          flowerHalo.material.opacity - dt * 0.12,
        );
      }
      if (flowerCore) {
        flowerCore.material.opacity = Math.max(
          0,
          flowerCore.material.opacity - dt * 0.4,
        );
      }
      state.cameraTarget.set(-0.6, 0.6, 34);
      state.lookTarget.set(-0.6, 0.4, 0);
      if (state.phaseTime >= 3.6) {
        text2Gather = new GatherPoints({
          targetPoints: assets.text[2],
          offsetX: 1.4,
          offsetY: -6.6,
          colorA: new THREE.Color(0xd8c8ff),
          colorB: new THREE.Color(0xd8f8ff),
          size: ctx.CONFIG.text.size,
          opacity: 1.0,
          startFrom: "flower",
          glow: assets.textGlow[2],
          glowStrength: 0.38,
        });
        text2Gather.init();
        if (flowerGather) {
          fadeOut(flowerGather);
          flowerGather = null;
        }
        gotoPhase(PHASE.BUTTERFLY_AND_BUTTERFLY_TEXT);
      }
    }

    // ---- 阶段 5：蝴蝶 + 愿如彩蝶 ----
    if (state.phase === PHASE.BUTTERFLY_AND_BUTTERFLY_TEXT) {
      const emitList = [];
      for (const b of butterflies) {
        b.update(dt, time);
        emitList.push({
          x: b.flightX || b.offsetX,
          y: b.flightY || b.offsetY,
          z: b.flightZ || b.offsetZ || 0,
          span: b.span,
        });
      }
      if (starTrail) starTrail.update(dt, time, emitList);
      if (text2Gather) text2Gather.update(dt);
      if (flowerHalo) flowerHalo.material.opacity = 0;
      if (flowerCore) flowerCore.material.opacity = 0;
      state.cameraTarget.set(0, 0.8, 33);
      state.lookTarget.set(0, 0.4, 0);
      if (state.phaseTime >= 2.8) {
        state.setHint?.(true);
        if (state.advanceRequested) {
          state.advanceRequested = false;
          state.setHint?.(false);
          if (flowerGather) fadeOut(flowerGather);
          if (text1Gather) fadeOut(text1Gather);
          if (text2Gather) fadeOut(text2Gather);
          for (const b of butterflies) fadeOut(b);
          trailFade = 0;
          flowerGather = null;
          text1Gather = null;
          text2Gather = null;
          butterflies = [];
          if (flowerHalo) {
            scene.remove(flowerHalo);
            flowerHalo.material.dispose();
            flowerHalo = null;
          }
          if (flowerCore) {
            scene.remove(flowerCore);
            flowerCore.material.dispose();
            flowerCore = null;
          }
          gotoPhase(PHASE.ALL_TO_SILENCE);
        }
      }
    }
  }

  return {
    enter,
    update,
    _debug: () => ({ flowerGather, butterflies, starTrail, text2Gather }),
  };
}
