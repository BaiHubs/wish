// main-scene.js —— 渲染入口：初始化场景、相机、渲染器，构建目标点，调度各阶段模块
import * as THREE from "three";

import { createClockScene } from "./clock.js";
import { createMeteorScene } from "./meteor.js";
import {
  createButterflyScene,
  sampleButterflyPoints,
  sampleFlowerPoints,
} from "./butterfly.js";
import { createFireworkScene } from "./fireworks.js";

// ============================================================
// 基础场景
// ============================================================
const canvas = document.getElementById("canvas");
const renderer = new THREE.WebGLRenderer({
  canvas,
  alpha: true,
  antialias: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x05070d, 0.012);

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  2000,
);
camera.position.set(0, 0, 38);
camera.lookAt(0, 0, 0);

// ============================================================
// 全局状态
// ============================================================
const PHASE = {
  CLOCK_COUNTDOWN: 0,
  CLOCK_TO_METEOR: 1,
  METEOR_GIRL_POEM: 2,
  FLOWER_AND_FLOWER_TEXT: 3,
  GIRL_TO_BUTTERFLY: 4,
  BUTTERFLY_AND_BUTTERFLY_TEXT: 5,
  ALL_TO_SILENCE: 6,
  FIREWORK_AND_FIREWORK_TEXT: 7,
};

const STATE = {
  phase: PHASE.CLOCK_COUNTDOWN,
  phaseTime: 0,
  transition: 0,
  cameraTarget: new THREE.Vector3(0, 0, 38),
  cameraCurrent: new THREE.Vector3(0, 0, 38),
  lookTarget: new THREE.Vector3(0, 0, 0),
  lookCurrent: new THREE.Vector3(0, 0, 0),
};

// ============================================================
// 工具函数
// ============================================================
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ============================================================
// 通用发光粒子（圆形柔光精灵）
// ============================================================
const GLOW_TEX = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.3, "rgba(255,255,255,0.6)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
})();

function makeGlowMaterial(size, opacity) {
  return new THREE.PointsMaterial({
    size,
    map: GLOW_TEX,
    transparent: true,
    opacity,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

// 动态粒子云：begin/add/end 一次性写入缓冲区，避免每帧重建几何体
class GlowCloud {
  constructor(max, size, opacity) {
    this.max = max;
    this._i = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.geo = new THREE.BufferGeometry();
    const pa = new THREE.BufferAttribute(this.pos, 3);
    pa.setUsage(THREE.DynamicDrawUsage);
    const ca = new THREE.BufferAttribute(this.col, 3);
    ca.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("position", pa);
    this.geo.setAttribute("color", ca);
    this.geo.setDrawRange(0, 0);
    this.mesh = new THREE.Points(this.geo, makeGlowMaterial(size, opacity));
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }
  begin() {
    this._i = 0;
  }
  add(x, y, z, r, g, b) {
    const i = this._i;
    if (i < this.max) {
      this.pos[i * 3] = x;
      this.pos[i * 3 + 1] = y;
      this.pos[i * 3 + 2] = z;
      this.col[i * 3] = r;
      this.col[i * 3 + 1] = g;
      this.col[i * 3 + 2] = b;
    }
    this._i++;
  }
  end() {
    const n = Math.min(this._i, this.max);
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.mesh.visible = n > 0;
  }
}

function makeBufferMaterial({
  color = 0xffffff,
  size = 0.14,
  opacity = 0.9,
  depthTest = true,
} = {}) {
  return new THREE.PointsMaterial({
    size,
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest,
  });
}

// ============================================================
// 粒子汇聚文字 / 图形通用类
// ============================================================
class GatherPoints {
  constructor({
    targetPoints = [],
    offsetX = 0,
    offsetY = 0,
    color = 0xffffff,
    size = 0.14,
    opacity = 0.9,
    startFrom = "random",
  } = {}) {
    this.targetPoints = targetPoints;
    this.offsetX = offsetX;
    this.offsetY = offsetY;
    this.color = color;
    this.size = size;
    this.opacity = opacity;
    this.startFrom = startFrom;
    this.particles = [];
    this.progress = 0;
    this.finished = false;
    this.baseOpacity = opacity;
    this.fading = false;
    this.dead = false;
    this.fade = 1;
    this._disposed = false;

    this.geometry = new THREE.BufferGeometry();
    this.material = makeBufferMaterial({ color, size, opacity });
    this.mesh = new THREE.Points(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  init() {
    this.particles = this.targetPoints.map((p) => {
      let start;
      if (this.startFrom === "meteor") {
        start = new THREE.Vector3(
          -14 - Math.random() * 10,
          10 + Math.random() * 8,
          (Math.random() - 0.5) * 10,
        );
      } else if (this.startFrom === "girl") {
        start = new THREE.Vector3(
          -6.8 + (Math.random() - 0.5) * 3,
          -5.4 + (Math.random() - 0.5) * 3,
          3 + (Math.random() - 0.5) * 2,
        );
      } else if (this.startFrom === "flower") {
        const t = Math.random() * Math.PI * 2;
        const r = 2.2 + Math.sin(6 * t) * 0.6;
        start = new THREE.Vector3(
          Math.cos(t) * r + 4,
          Math.sin(t) * r - 2,
          (Math.random() - 0.5) * 4,
        );
      } else {
        start = new THREE.Vector3(
          (Math.random() - 0.5) * 40,
          (Math.random() - 0.5) * 30,
          (Math.random() - 0.5) * 14,
        );
      }

      return {
        start,
        target: new THREE.Vector3(p.x + this.offsetX, p.y + this.offsetY, p.z),
        now: start.clone(),
        speed: 0.04 + Math.random() * 0.08,
      };
    });

    this.progress = 0;
    this.finished = false;
    this.rebuild();
  }

  // 缓慢淡出，用于画面之间的自然衔接（由主循环的淡出列表驱动）
  fadeOut() {
    if (this.dead || this.fading) return;
    this.fading = true;
    this.fade = 1;
  }

  update(dt) {
    if (this.dead) return;

    if (this.fading) {
      this.fade = Math.max(0, this.fade - dt * 1.8);
      this.material.opacity = this.baseOpacity * this.fade;
      if (this.fade <= 0) {
        this.dead = true;
        this.dispose();
        return;
      }
    }

    if (this.finished) return;

    this.progress = Math.min(1, this.progress + dt * 0.12);

    for (const p of this.particles) {
      p.now.lerp(p.target, clamp(this.progress * 1.4, 0, 1));
    }

    this.rebuild();

    if (this.progress >= 1) {
      this.finished = true;
    }
  }

  rebuild() {
    const count = this.particles.length;
    const positions = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = this.particles[i].now.x;
      positions[i * 3 + 1] = this.particles[i].now.y;
      positions[i * 3 + 2] = this.particles[i].now.z;
    }

    this.geometry.dispose();
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3),
    );
    this.mesh.geometry = this.geometry;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.geometry.dispose();
    this.material.dispose();
    scene.remove(this.mesh);
  }
}

// ============================================================
// 文字采样
// 直接用 Canvas 2D 绘制中文（走系统字体），再按像素取点。
// 这样不依赖只含拉丁字形的 typeface.json，中文不会再变成问号。
// ============================================================
function sampleTextPoints(text, worldWidth = 10.5, count = 3000) {
  const fontSize = 120;
  const fontFamily =
    '"Microsoft YaHei","PingFang SC","Noto Sans SC","Source Han Sans SC","Hiragino Sans GB",sans-serif';
  const fontSpec = `600 ${fontSize}px ${fontFamily}`;

  const probe = document.createElement("canvas").getContext("2d");
  probe.font = fontSpec;
  const textWidth = Math.max(1, Math.ceil(probe.measureText(text).width));

  const padX = 16;
  const padY = 18;
  const w = textWidth + padX * 2;
  const h = Math.ceil(fontSize * 1.3) + padY * 2;

  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.font = fontSpec;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#ffffff";
  g.fillText(text, w / 2, h / 2);

  const { data } = g.getImageData(0, 0, w, h);
  const lit = [];
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (data[(row + x) * 4 + 3] > 150) lit.push(x, y);
    }
  }

  const points = [];
  const n = lit.length >> 1;
  if (n === 0) return points;

  const scale = worldWidth / textWidth;
  for (let i = 0; i < count; i++) {
    const k = (Math.random() * n) | 0;
    points.push(
      new THREE.Vector3(
        (lit[k * 2] - w / 2) * scale + (Math.random() - 0.5) * 0.012,
        (h / 2 - lit[k * 2 + 1]) * scale + (Math.random() - 0.5) * 0.012,
        (Math.random() - 0.5) * 0.14,
      ),
    );
  }
  return points;
}

// ============================================================
// 背景深空与星场
// ============================================================
function createStarfield() {
  const count = 9000;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const r = 180 + Math.random() * 120;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi) - 80;
    sizes[i] = Math.random();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x9fc7ff) },
    },
    vertexShader: `
        attribute float aSize;
        uniform float uPixelRatio;
        varying float vSize;
        void main() {
          vSize = aSize;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * 180.0 * uPixelRatio / -mvPosition.z;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
    fragmentShader: `
        uniform vec3 uColor;
        uniform float uTime;
        varying float vSize;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          float twinkle = 0.55 + 0.45 * sin(uTime * 2.4 + vSize * 13.0);
          float alpha = smoothstep(0.5, 0.0, d) * twinkle;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const points = new THREE.Points(geo, mat);
  scene.add(points);
  return points;
}

// ============================================================
// 氛围光晕
// ============================================================
function createGlow() {
  const geo = new THREE.SphereGeometry(22, 48, 48);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColorInner: { value: new THREE.Color(0x1b3b66) },
      uColorOuter: { value: new THREE.Color(0x07081a) },
    },
    vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
    fragmentShader: `
        uniform vec3 uColorInner;
        uniform vec3 uColorOuter;
        varying vec3 vNormal;
        void main() {
          float facing = abs(dot(vNormal, vec3(0.0, 0.0, 1.0)));
          float glow = pow(facing, 1.2);
          vec3 color = mix(uColorOuter, uColorInner, glow);
          gl_FragColor = vec4(color, glow * 0.8);
        }
      `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);
  return mesh;
}

const starfield = createStarfield();
const glow = createGlow();

// ============================================================
// 目标点资源（直接用 Canvas 采样文字，无需联网加载字体）
// ============================================================
const assets = {
  ready: true,
  text: [
    sampleTextPoints("愿遇星流，所愿皆赴", 10.5, 4200),
    sampleTextPoints("愿如繁花，静绽芳华", 10.5, 4200),
    sampleTextPoints("愿如彩蝶，乘风而舞", 10.5, 4200),
    sampleTextPoints("烟火漫空，节日快乐", 10.5, 4600),
  ],
  flower: sampleFlowerPoints(3200), // 繁花图形
  butterfly: sampleButterflyPoints(3000, 1.4), // 蝴蝶图形
  butterflySmall: sampleButterflyPoints(1000, 0.8), // 伴飞的小蝴蝶
};

// ============================================================
// 阶段控制
// ============================================================
function gotoPhase(next) {
  STATE.phase = next;
  STATE.phaseTime = 0;
}

// ============================================================
// 淡出队列：切换段落时旧元素淡出，而不是瞬间消失
// ============================================================
const fading = [];

function fadeOut(obj) {
  if (!obj || obj.dead || obj.fading) return;
  obj.fadeOut();
  fading.push(obj);
}

// ============================================================
// 场景上下文：把共享的场景 / 状态 / 工具交给各阶段模块
// ============================================================
const ctx = {
  scene,
  state: STATE,
  PHASE,
  gotoPhase,
  assets,
  fx: {
    clamp,
    lerp,
    makeGlowMaterial,
    GlowCloud,
    GatherPoints,
    fadeOut,
  },
  scenes: {},
};

const scenes = ctx.scenes;
scenes.clock = createClockScene(ctx);
scenes.meteor = createMeteorScene(ctx);
scenes.butterfly = createButterflyScene(ctx);
scenes.firework = createFireworkScene(ctx);

// ============================================================
// 主循环
// ============================================================
let lastT = performance.now();

function animate(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  STATE.phaseTime += dt;
  const t = now * 0.001;

  starfield.rotation.y += dt * 0.015;
  starfield.rotation.x += dt * 0.003;
  if (starfield.material.uniforms)
    starfield.material.uniforms.uTime.value += dt;
  glow.scale.setScalar(1 + Math.sin(now * 0.0006) * 0.03);

  camera.position.lerp(STATE.cameraTarget, 1 - Math.pow(0.001, dt));
  camera.lookAt(
    STATE.lookCurrent.lerp(STATE.lookTarget, 1 - Math.pow(0.001, dt)),
  );

  // 各阶段模块按顺序接管自己负责的阶段，并推进阶段切换
  scenes.clock.update(dt);
  scenes.meteor.update(dt, t);
  scenes.butterfly.update(dt, t);
  scenes.firework.update(dt);

  // 正在淡出的旧元素继续演算，完全透明后自动销毁
  for (let i = fading.length - 1; i >= 0; i--) {
    const item = fading[i];
    item.update(dt, t);
    if (item.dead) fading.splice(i, 1);
  }

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);

// 窗口自适应
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
