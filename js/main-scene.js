// main-scene.js —— 渲染入口：深空基座、统一粒子材质、粒子文字与各阶段调度
import * as THREE from "three";

import { createClockScene } from "./clock.js";
import { createMeteorScene } from "./meteor.js";
import {
  createButterflyScene,
  sampleButterflyPoints,
  sampleFlowerPoints,
} from "./butterfly.js";
import { createFireworkScene } from "./fireworks.js";
import { GLYPHS, GLYPH_UPEM } from "./glyphs.js";

// ============================================================
// CONFIG：所有可调参数集中在这里，避免魔法数字散落
// ============================================================
const CONFIG = {
  render: {
    dprCap: 2, // 高分屏最多 2 倍像素比，兼顾清晰度与性能
    fov: 45, // 垂直视场角
    longExposure: 0.28, // 每帧覆盖的深空色比例，形成长曝光残影
    exposure: 0.64, // 全局粒子亮度补偿，避免残影累积过曝
  },
  starfield: {
    count: 16000, // 背景星点数量
    radiusMin: 140,
    radiusMax: 320,
    bandRatio: 0.0, // 星点均匀分布，银河用柔和光带表现
  },
  ambientDust: {
    count: 460, // 前景漂浮星尘
    speed: 1.35,
  },
  text: {
    worldWidth: 14.8, // 一行粒子文字的基准世界宽度
    counts: [4000, 4000, 4000, 4400],
    duration: 1.75, // 粒子聚合成文字所需时间（秒）
    size: 0.17, // 单个文字粒子基准尺寸
  },
  silhouette: {
    scale: 2.9, // 女孩剪影相对画布高度的缩放
    offsetX: -13.2,
    offsetY: -9.4,
    depthZ: -2.6,
  },
};

// ============================================================
// 基础场景
// ============================================================
const canvas = document.getElementById("canvas");
const bgm = document.getElementById("bgm");
let bgmLevel = 0;
if (bgm) {
  bgm.volume = 0;
  const startBgm = () => {
    if (!bgm.paused) return;
    const attempt = bgm.play();
    if (attempt && typeof attempt.catch === "function") {
      attempt.catch(() => {});
    }
  };
  // 先尝试自动播放；浏览器/Electron 拦截时，第一次点击会自动开始
  startBgm();
  window.addEventListener("pointerdown", startBgm);
}
const renderer = new THREE.WebGLRenderer({
  canvas,
  alpha: true,
  antialias: true,
  powerPreference: "high-performance",
});
const pixelRatio = Math.min(window.devicePixelRatio || 1, CONFIG.render.dprCap);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 0); // 深空底色由残影缓冲 / CSS 渐变共同提供
renderer.autoClear = false;

const scene = new THREE.Scene();

// ============================================================
// 长曝光残影缓冲：不每帧清屏，而是用半透明深空色覆盖上一帧
// 等价于 Canvas 2D 的 rgba(5,6,15,0.15) 覆盖 + lighter 叠加
// ============================================================
const fadeQuad = new THREE.Mesh(
  new THREE.PlaneGeometry(2, 2),
  new THREE.ShaderMaterial({
    uniforms: {
      uFade: { value: CONFIG.render.longExposure },
      uColorA: { value: new THREE.Color(0x010103) },
      uColorB: { value: new THREE.Color(0x06080f) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uFade;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      void main() {
        float d = distance(vUv, vec2(0.5));
        // 中心是略带冷灰的近黑，向四周沉到更深；不是死黑，有微弱层次
        vec3 col = mix(uColorB, uColorA, smoothstep(0.12, 0.82, d));
        col += vec3(0.005, 0.007, 0.012) * smoothstep(0.62, 0.0, d);
        // 极细噪点打散 8bit 渐变的色带
        float n = fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453);
        col += (n - 0.5) * 0.0025;
        gl_FragColor = vec4(col, uFade);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.NormalBlending,
  }),
);
fadeQuad.frustumCulled = false;
fadeQuad.renderOrder = -10000;
scene.add(fadeQuad);

const camera = new THREE.PerspectiveCamera(
  CONFIG.render.fov,
  window.innerWidth / window.innerHeight,
  0.1,
  2000,
);
camera.position.set(0, 0, 38);
camera.lookAt(0, 0, 0);

// 竖屏 / 窄屏时适当增大垂直视场，保证构图不被裁切
function fovForAspect(aspect) {
  const base = CONFIG.render.fov;
  if (aspect >= 1.25) return base;
  const hFov = 2 * Math.atan(Math.tan((base * Math.PI) / 360) * 1.72);
  const vFov = 2 * Math.atan(Math.tan(hFov / 2) / Math.max(0.5, aspect));
  return Math.min(70, (vFov * 180) / Math.PI);
}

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
  parallax: new THREE.Vector2(0, 0),
  parallaxTarget: new THREE.Vector2(0, 0),
  mouseNDC: new THREE.Vector2(0, 0),
  mouseWorld: new THREE.Vector3(999, 999, 0),
  mouseActive: false,
  lastMouseMove: -999,
  mouseTrail: [],
  advanceRequested: false,
  setHint: null,
  endRequested: false,
  endFade: 0,
  closed: false,
  endFadeEl: null,
  aspect: window.innerWidth / window.innerHeight,
};

// 鼠标 / 陀螺仪视差：近处元素移动幅度更大
const parallax3 = new THREE.Vector3();
const mouseWorldDir = new THREE.Vector3();
window.addEventListener("pointermove", (e) => {
  const nx = (e.clientX / window.innerWidth) * 2 - 1;
  const ny = (e.clientY / window.innerHeight) * 2 - 1;
  STATE.parallaxTarget.set(nx * 1.35, -ny * 0.95);
  STATE.mouseNDC.set(nx, -ny);
  STATE.mouseActive = true;
  STATE.lastMouseMove = performance.now() * 0.001;
});
window.addEventListener("pointerleave", () => {
  STATE.mouseActive = false;
});
window.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  if (STATE.phase === PHASE.FIREWORK_AND_FIREWORK_TEXT) {
    STATE.endRequested = true;
    STATE.setHint?.(false);
  } else {
    STATE.advanceRequested = true;
  }
});

const clickHint = document.createElement("div");
clickHint.id = "click-hint";
clickHint.textContent = "点击继续";
document.body.appendChild(clickHint);
STATE.setHint = (visible, text) => {
  if (text) clickHint.textContent = text;
  clickHint.classList.toggle("show", !!visible);
};

const endFadeEl = document.createElement("div");
endFadeEl.id = "end-fade";
document.body.appendChild(endFadeEl);
STATE.endFadeEl = endFadeEl;
window.addEventListener("deviceorientation", (e) => {
  if (e.gamma == null && e.beta == null) return;
  const gx = clamp((e.gamma || 0) / 45, -1, 1);
  const gy = clamp(((e.beta || 0) - 45) / 45, -1, 1);
  STATE.parallaxTarget.set(gx * 1.1, gy * 0.8);
});

// ============================================================
// 工具函数
// ============================================================
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeInOutSine = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));

// 鼠标斥力：供文字、流星、女孩、繁花、蝴蝶共用
function mouseRepel(x, y, radius = 2.6, strength = 2.6) {
  if (!STATE.mouseActive) return null;
  const dx = x - STATE.mouseWorld.x;
  const dy = y - STATE.mouseWorld.y;
  const dist = Math.hypot(dx, dy);
  if (dist >= radius) return null;
  const f = 1 - dist / radius;
  const push = f * f * strength;
  const inv = 1 / (dist + 0.0001);
  return {
    x: dx * inv * push,
    y: dy * inv * push,
    z: push * 0.22,
  };
}

// 所有发光粒子共享的时间 / 屏幕缩放 uniform，避免逐材质逐帧同步
const sharedUniforms = {
  uTime: { value: 0 },
  uScale: { value: (window.innerHeight * pixelRatio) / 2 },
  uPixel: { value: pixelRatio },
  uExposure: { value: CONFIG.render.exposure },
};

// ============================================================
// 统一发光粒子材质：圆形柔光 + 核心 + 闪烁 + 十字星芒
// 支持逐点尺寸、亮度与 glint（星芒）标记
// ============================================================
const CLOUD_VERT = `
attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;
attribute float aBright;
attribute float aGlint;
uniform float uTime;
uniform float uScale;
uniform float uOpacity;
varying vec3 vColor;
varying float vB;
varying float vGlint;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float tw = 0.72 + 0.28 * sin(uTime * 2.3 + aPhase);
  float spike = pow(max(0.0, sin(uTime * 2.7 + aPhase * 2.3)), 18.0) * aGlint;
  vColor = aColor;
  vB = aBright * (tw + spike * 1.9) * uOpacity;
  vGlint = aGlint * (0.25 + spike * 1.1);
  float ps = aSize * uScale / max(0.001, -mv.z);
  gl_PointSize = ps * (0.86 + 0.32 * tw + spike * 0.9);
  gl_Position = projectionMatrix * mv;
}
`;

const CLOUD_FRAG = `
varying vec3 vColor;
varying float vB;
varying float vGlint;
uniform float uExposure;
void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv) * 2.0;
  if (d > 1.0) discard;
  float glow = exp(-d * d * 3.3);
  float core = smoothstep(0.52, 0.0, d);
  float ax = abs(uv.x);
  float ay = abs(uv.y);
  float flare = 0.0;
  flare += smoothstep(0.05, 0.0, ax) * smoothstep(0.5, 0.05, ay);
  flare += smoothstep(0.05, 0.0, ay) * smoothstep(0.5, 0.05, ax);
  flare *= vGlint;
  // 星芒的亮度跟随粒子自身颜色：淡出时不会残留白色十字鬼影
  float lum = clamp(max(max(vColor.r, vColor.g), vColor.b), 0.0, 1.0);
  flare *= lum;
  vec3 col = vColor * (glow * 1.08 + core * 0.95) + vec3(1.0) * flare * 0.85;
  // alpha 也跟随颜色亮度，淡出时不会在透明画布上留下黑色剪影
  float alpha = vB * (glow * 0.78 + core * 0.46) * clamp(lum * 1.6, 0.0, 1.0) + flare * 0.5;
  gl_FragColor = vec4(col, alpha * uExposure);
}
`;

// 常用径向柔光纹理（供 Sprite / 烟花闪光使用）
function makeSoftTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d");
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.18, "rgba(255,255,255,0.85)");
  g.addColorStop(0.45, "rgba(255,255,255,0.28)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}

const SOFT_TEX = makeSoftTexture();

function makeGlowSprite(color, opacity = 0.5, scale = 8) {
  const mat = new THREE.SpriteMaterial({
    map: SOFT_TEX,
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });
  const s = new THREE.Sprite(mat);
  s.scale.set(scale, scale, 1);
  return s;
}

// 动态发光粒子云：begin / add / end 一次性写入缓冲区，不产生逐帧对象
class GlowCloud {
  constructor(max, size = 0.16, opacity = 0.95) {
    this.max = max;
    this.baseSize = size;
    this._i = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.sizeArr = new Float32Array(max);
    this.phaseArr = new Float32Array(max);
    this.brightArr = new Float32Array(max);
    this.glintArr = new Float32Array(max);
    this.geo = new THREE.BufferGeometry();
    const attach = (name, arr, itemSize) => {
      const a = new THREE.BufferAttribute(arr, itemSize);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, a);
    };
    attach("position", this.pos, 3);
    attach("aColor", this.col, 3);
    attach("aSize", this.sizeArr, 1);
    attach("aPhase", this.phaseArr, 1);
    attach("aBright", this.brightArr, 1);
    attach("aGlint", this.glintArr, 1);
    this.geo.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedUniforms.uTime,
        uScale: sharedUniforms.uScale,
        uExposure: sharedUniforms.uExposure,
        uOpacity: { value: opacity },
      },
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Points(this.geo, this.material);
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  begin() {
    this._i = 0;
  }

  add(x, y, z, r, g, b, sizeMul = 1, bright = 1, glint = 0) {
    const i = this._i;
    if (i < this.max) {
      const i3 = i * 3;
      this.pos[i3] = x;
      this.pos[i3 + 1] = y;
      this.pos[i3 + 2] = z;
      this.col[i3] = r;
      this.col[i3 + 1] = g;
      this.col[i3 + 2] = b;
      this.sizeArr[i] = this.baseSize * sizeMul;
      this.phaseArr[i] = Math.random() * Math.PI * 2;
      this.brightArr[i] = bright;
      this.glintArr[i] = glint;
    }
    this._i++;
  }

  end() {
    const n = Math.min(this._i, this.max);
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aPhase.needsUpdate = true;
    this.geo.attributes.aBright.needsUpdate = true;
    this.geo.attributes.aGlint.needsUpdate = true;
    this.mesh.visible = n > 0;
    return n;
  }

  setOpacity(v) {
    this.material.uniforms.uOpacity.value = v;
  }

  dispose() {
    this.geo.dispose();
    this.material.dispose();
    scene.remove(this.mesh);
  }
}

// 旧的 PointsMaterial 光点材质，保留给简单点集使用
function makeGlowMaterial(size, opacity) {
  return new THREE.PointsMaterial({
    size,
    map: SOFT_TEX,
    transparent: true,
    opacity,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

// ============================================================
// 粒子聚合文字：固定缓冲区 + 缓动 + 逐点闪烁，无逐帧分配
// ============================================================
class GatherPoints {
  constructor({
    targetPoints = [],
    offsetX = 0,
    offsetY = 0,
    colorA = new THREE.Color(0xbfe4ff),
    colorB = new THREE.Color(0xffffff),
    size = CONFIG.text.size,
    scale = 1,
    opacity = 0.95,
    startFrom = "random",
    duration = CONFIG.text.duration,
    glow = null,
    glowStrength = 0.17,
  } = {}) {
    this.targetPoints = targetPoints;
    this.offsetX = offsetX;
    this.offsetY = offsetY;
    this.colorA = colorA;
    this.colorB = colorB;
    this.size = size;
    this.scale = scale;
    this.baseOpacity = opacity;
    this.startFrom = startFrom;
    this.duration = duration;
    this.glow = glow;
    this.glowStrength = glowStrength;
    this.progress = 0;
    this.finished = false;
    this.fading = false;
    this.dead = false;
    this.fade = 1;
    this._disposed = false;
    this._items = [];
    this._uploadPending = true;

    this.geometry = new THREE.BufferGeometry();
    this.mesh = null;
    this.material = null;
  }

  init() {
    const n = this.targetPoints.length;
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.sizeArr = new Float32Array(n);
    this.phaseArr = new Float32Array(n);
    this.brightArr = new Float32Array(n);
    this.glintArr = new Float32Array(n);

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of this.targetPoints) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const spanX = Math.max(1e-4, maxX - minX);
    const tmp = new THREE.Color();

    for (let i = 0; i < n; i++) {
      const p = this.targetPoints[i];
      let sx, sy, sz;
      if (this.startFrom === "meteor") {
        sx = 10 + Math.random() * 24;
        sy = 7 + Math.random() * 18;
        sz = (Math.random() - 0.5) * 12;
      } else if (this.startFrom === "girl") {
        sx = -9 + (Math.random() - 0.5) * 7;
        sy = -4 + (Math.random() - 0.5) * 9;
        sz = 2 + (Math.random() - 0.5) * 4;
      } else if (this.startFrom === "flower") {
        sx = 4.2 + (Math.random() - 0.5) * 9;
        sy = -1.8 + (Math.random() - 0.5) * 9;
        sz = (Math.random() - 0.5) * 7;
      } else {
        sx = (Math.random() - 0.5) * 42;
        sy = (Math.random() - 0.5) * 30;
        sz = (Math.random() - 0.5) * 14;
      }

      const tx = p.x * this.scale + this.offsetX;
      const ty = p.y * this.scale + this.offsetY;
      const tz = p.z;

      // 聚合路径带一点弧线，像被星风卷过来
      const arc = 0.35 + Math.random() * 1.1;
      const a = Math.random() * Math.PI * 2;
      const delay = Math.random() * 0.45;
      const glint = Math.random() < 0.055 ? 1 : 0;

      this._items.push({
        sx,
        sy,
        sz,
        tx,
        ty,
        tz,
        delay,
        arcX: Math.cos(a) * arc,
        arcY: Math.sin(a) * arc * 0.7,
        arcZ: (Math.random() - 0.5) * arc,
        ox: 0,
        oy: 0,
        oz: 0,
        mPhase: Math.random() * Math.PI * 2,
      });

      const k = clamp((p.x - minX) / spanX, 0, 1);
      tmp.copy(this.colorA).lerp(this.colorB, k);
      // 少量白色高光点，让文字像星光拼成
      if (Math.random() < 0.06) tmp.lerp(new THREE.Color(1, 1, 1), 0.55);
      const bright = 0.68 + Math.random() * 0.42;
      const s = this.size * (0.72 + Math.random() * 0.8) * (glint ? 1.6 : 1);

      const i3 = i * 3;
      this.pos[i3] = sx;
      this.pos[i3 + 1] = sy;
      this.pos[i3 + 2] = sz;
      this.col[i3] = tmp.r;
      this.col[i3 + 1] = tmp.g;
      this.col[i3 + 2] = tmp.b;
      this.sizeArr[i] = s;
      this.phaseArr[i] = Math.random() * Math.PI * 2;
      this.brightArr[i] = bright;
      this.glintArr[i] = glint;
    }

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
    this.geometry.setDrawRange(0, n);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedUniforms.uTime,
        uScale: sharedUniforms.uScale,
        uExposure: sharedUniforms.uExposure,
        uOpacity: { value: this.baseOpacity },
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

    // 文字底层的柔光层：既保证可读性，也让粒子文字像悬挂的星辉
    this.glowSprite = null;
    if (this.glow) {
      const textW = Math.max(0.001, maxX - minX) * this.scale;
      const sx = textW * (this.glow.canvasW / this.glow.glyphWidthPx);
      const sy = sx * (this.glow.canvasH / this.glow.canvasW);
      const tint = this.colorA.clone().lerp(this.colorB, 0.35);
      this.glowSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glow.texture,
          color: tint,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: true,
        }),
      );
      this.glowSprite.position.set(this.offsetX, this.offsetY, -0.38);
      this.glowSprite.scale.set(sx, sy, 1);
      this.glowSprite.renderOrder = -1;
      scene.add(this.glowSprite);
    }

    this.progress = 0;
    this.finished = false;
    this.fading = false;
    this.fade = 1;
    this.dead = false;
    this._uploadPending = true;
  }

  fadeOut() {
    if (this.dead || this.fading) return;
    this.fading = true;
    this.fade = 1;
  }

  update(dt) {
    if (this.dead || !this.mesh) return;

    if (this.fading) {
      this.fade = Math.max(0, this.fade - dt * 1.7);
      this.material.uniforms.uOpacity.value = this.baseOpacity * this.fade;
      if (this.fade <= 0) {
        this.dead = true;
        this.dispose();
        return;
      }
    }

    if (!this.finished) {
      this.progress = Math.min(1, this.progress + dt / this.duration);
      if (this.progress >= 1) this.finished = true;
    }

    // 文字粒子对鼠标产生排斥，鼠标离开后缓回原位
    const p = this.progress;
    const mouseActive = STATE.mouseActive;
    const mouse = STATE.mouseWorld;
    const ease = 1 - Math.pow(0.0015, dt);
    for (let i = 0; i < this.n; i++) {
      const it = this._items[i];
      const local = clamp((p - it.delay) / (1 - it.delay), 0, 1);
      const e = easeOutCubic(local);
      const wave = Math.sin(Math.PI * e);
      const bx = it.sx + (it.tx - it.sx) * e + it.arcX * wave;
      const by = it.sy + (it.ty - it.sy) * e + it.arcY * wave;
      const bz = it.sz + (it.tz - it.sz) * e + it.arcZ * wave;

      let ox = 0;
      let oy = 0;
      let oz = 0;
      if (mouseActive) {
        const dx = bx - mouse.x;
        const dy = by - mouse.y;
        const dist = Math.hypot(dx, dy);
        const radius = 2.35;
        if (dist < radius) {
          const f = 1 - dist / radius;
          const push = f * f * 2.6;
          const inv = 1 / (dist + 0.0001);
          ox = dx * inv * push + Math.cos(it.mPhase) * push * 0.2;
          oy = dy * inv * push + Math.sin(it.mPhase) * push * 0.2;
          oz = Math.sin(it.mPhase * 1.7) * push * 0.25;
        }
      }
      it.ox += (ox - it.ox) * ease;
      it.oy += (oy - it.oy) * ease;
      it.oz += (oz - it.oz) * ease;

      const i3 = i * 3;
      this.pos[i3] = bx + it.ox;
      this.pos[i3 + 1] = by + it.oy;
      this.pos[i3 + 2] = bz + it.oz;
    }
    this.geometry.attributes.position.needsUpdate = true;

    if (this.glowSprite) {
      const gp = easeOutCubic(clamp((this.progress - 0.05) / 0.95, 0, 1));
      this.glowSprite.material.opacity =
        this.glowStrength * gp * (this.fading ? this.fade : 1);
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.geometry.dispose();
    this.material.dispose();
    scene.remove(this.mesh);
    if (this.glowSprite) {
      scene.remove(this.glowSprite);
      this.glowSprite.material.dispose();
      this.glowSprite = null;
    }
  }
}

// ============================================================
// 文字采样
// 直接使用内嵌的汉字轮廓绘制（不依赖系统字体 / typeface.json），
// 从根源上避免中文显示成问号；再按“边缘优先”的网格取点。
// ============================================================
// 计算一行内嵌字形排版的尺寸（字体坐标 → 画布像素）
function computeTextLayout(text, fontSize) {
  const glyphScale = fontSize / GLYPH_UPEM;
  const chars = Array.from(text);
  let totalUnits = 0;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const ch of chars) {
    const gl = GLYPHS[ch];
    if (!gl) continue;
    totalUnits += gl.w;
    yMin = Math.min(yMin, gl.y0);
    yMax = Math.max(yMax, gl.y1);
  }
  return {
    chars,
    glyphScale,
    totalUnits,
    yMin,
    yMax,
    textWidth: Math.max(1, Math.ceil(totalUnits * glyphScale)),
    textHeight: Math.max(1, Math.ceil((yMax - yMin) * glyphScale)),
  };
}

// 按字形轮廓顺序绘制一行字（不依赖系统字体）
function drawGlyphRun(g, layout, centerX, baselineY) {
  const { chars, glyphScale, totalUnits } = layout;
  g.save();
  g.translate(centerX, baselineY);
  g.scale(glyphScale, -glyphScale);
  let ux = -totalUnits / 2;
  for (const ch of chars) {
    const gl = GLYPHS[ch];
    if (!gl) {
      ux += GLYPH_UPEM;
      continue;
    }
    g.save();
    g.translate(ux, 0);
    g.fill(new Path2D(gl.d));
    g.restore();
    ux += gl.w;
  }
  g.restore();
}

// 文字柔光贴图：给粒子文字垫一层可读的星辉底
function makeTextGlowTexture(text) {
  const layout = computeTextLayout(text, 240);
  const pad = 64;
  const w = layout.textWidth + pad * 2;
  const h = layout.textHeight + pad * 2;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  const baseline = h / 2 + ((layout.yMin + layout.yMax) / 2) * layout.glyphScale;

  g.fillStyle = "rgba(255,255,255,0.55)";
  g.shadowColor = "rgba(255,255,255,0.95)";
  g.shadowBlur = 26;
  drawGlyphRun(g, layout, w / 2, baseline);

  g.shadowBlur = 6;
  g.fillStyle = "rgba(255,255,255,0.93)";
  drawGlyphRun(g, layout, w / 2, baseline);

  // 最后一层无模糊的实心字形，保证放大后笔画仍然清晰
  g.shadowBlur = 0;
  g.fillStyle = "rgba(255,255,255,0.6)";
  drawGlyphRun(g, layout, w / 2, baseline);

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return {
    texture: tex,
    canvasW: w,
    canvasH: h,
    glyphWidthPx: layout.textWidth,
  };
}

function sampleTextPoints(text, worldWidth = CONFIG.text.worldWidth, count = 2000) {
  const fontSize = 160;
  const layout = computeTextLayout(text, fontSize);
  if (!Number.isFinite(layout.yMin)) return [];
  const { glyphScale, totalUnits, yMin, yMax, textWidth, textHeight } = layout;

  const pad = 18;
  const w = textWidth + pad * 2;
  const h = textHeight + pad * 2;

  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#ffffff";
  // 字体坐标 y 向上，Canvas y 向下，这里整体翻转绘制
  drawGlyphRun(g, layout, w / 2, h / 2 + ((yMin + yMax) / 2) * glyphScale);

  const { data } = g.getImageData(0, 0, w, h);
  const alphaAt = (x, y) => data[(y * w + x) * 4 + 3];

  // 2px 网格取点；靠近字形边缘的点权重更高，保证笔画清晰可读
  const step = 2;
  const px = [];
  const py = [];
  const pw = [];
  let totalW = 0;
  for (let y = pad; y < h - pad; y += step) {
    for (let x = pad; x < w - pad; x += step) {
      const a = alphaAt(x, y);
      if (a < 58) continue;
      const edge =
        alphaAt(Math.min(w - 1, x + 2), y) < 58 ||
        alphaAt(Math.max(0, x - 2), y) < 58 ||
        alphaAt(x, Math.min(h - 1, y + 2)) < 58 ||
        alphaAt(x, Math.max(0, y - 2)) < 58;
      const weight = edge ? 1.9 : 1;
      px.push(x + (Math.random() - 0.5) * step * 0.8);
      py.push(y + (Math.random() - 0.5) * step * 0.8);
      pw.push(weight);
      totalW += weight;
    }
  }

  const points = [];
  if (!px.length) return points;

  const cum = new Float32Array(pw.length);
  let acc = 0;
  for (let i = 0; i < pw.length; i++) {
    acc += pw[i];
    cum[i] = acc;
  }

  const scale = worldWidth / textWidth;
  for (let i = 0; i < count; i++) {
    const r = Math.random() * totalW;
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < r) lo = mid + 1;
      else hi = mid;
    }
    points.push(
      new THREE.Vector3(
        (px[lo] - w / 2) * scale + (Math.random() - 0.5) * 0.012,
        (h / 2 - py[lo]) * scale + (Math.random() - 0.5) * 0.012,
        (Math.random() - 0.5) * 0.16,
      ),
    );
  }
  return points;
}

// ============================================================
// 背景深空：星场 + 星云 + 前景星尘
// ============================================================
const STAR_VERT = `
attribute float aSize;
attribute vec3 aColor;
attribute float aPhase;
attribute float aGlint;
uniform float uTime;
uniform float uPixel;
uniform float uOpacity;
varying vec3 vColor;
varying float vB;
varying float vGlint;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float tw = 0.7 + 0.3 * sin(uTime * 1.7 + aPhase);
  float spike = pow(max(0.0, sin(uTime * 2.1 + aPhase * 1.7)), 20.0) * aGlint;
  vColor = aColor;
  vB = (0.42 + 0.58 * tw + spike * 1.4) * uOpacity;
  vGlint = aGlint * (0.3 + spike * 1.3);
  gl_PointSize = aSize * uPixel * (0.8 + 0.4 * tw + spike * 1.6);
  gl_Position = projectionMatrix * mv;
}
`;

const STAR_FRAG = `
varying vec3 vColor;
varying float vB;
varying float vGlint;
uniform float uExposure;
void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv) * 2.0;
  if (d > 1.0) discard;
  float glow = exp(-d * d * 3.6);
  float core = smoothstep(0.34, 0.0, d);
  float ax = abs(uv.x);
  float ay = abs(uv.y);
  float flare = 0.0;
  flare += smoothstep(0.05, 0.0, ax) * smoothstep(0.5, 0.02, ay);
  flare += smoothstep(0.05, 0.0, ay) * smoothstep(0.5, 0.02, ax);
  flare *= vGlint;
  vec3 col = vColor * (glow + core * 1.4) + vec3(1.0) * flare * 0.9;
  float lum = clamp(max(max(vColor.r, vColor.g), vColor.b), 0.0, 1.0);
  float alpha = vB * (glow * 0.8 + core * 0.6) * clamp(lum * 1.7, 0.0, 1.0) + flare * 0.5;
  gl_FragColor = vec4(col, alpha * uExposure);
}
`;

function createStarfield() {
  const count = CONFIG.starfield.count;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const glints = new Float32Array(count);

  // 银河带与普通星场混合，形成疏密层次
  const bandNormal = new THREE.Vector3(0.28, 0.62, 0.88).normalize();
  const bandA = new THREE.Vector3(1, 0, 0)
    .sub(bandNormal.clone().multiplyScalar(bandNormal.x))
    .normalize();
  const bandB = new THREE.Vector3().crossVectors(bandNormal, bandA).normalize();
  const palette = [
    new THREE.Color(0xbfd9ff),
    new THREE.Color(0x8fb6ff),
    new THREE.Color(0xdfe9ff),
    new THREE.Color(0xffefcf),
    new THREE.Color(0xd6c4ff),
  ];

  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const r =
      CONFIG.starfield.radiusMin +
      Math.random() * (CONFIG.starfield.radiusMax - CONFIG.starfield.radiusMin);
    if (Math.random() < CONFIG.starfield.bandRatio) {
      const a = Math.random() * Math.PI * 2;
      const off = (Math.random() + Math.random() + Math.random() - 1.5) * 62;
      p.copy(bandA).multiplyScalar(Math.cos(a) * r);
      p.addScaledVector(bandB, Math.sin(a) * r);
      p.addScaledVector(bandNormal, off);
    } else {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      p.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.sin(phi) * Math.sin(theta),
        r * Math.cos(phi) - 80,
      );
    }
    positions[i * 3] = p.x;
    positions[i * 3 + 1] = p.y;
    positions[i * 3 + 2] = p.z;

    const col = palette[(Math.random() * palette.length) | 0];
    const inBand = Math.random() < CONFIG.starfield.bandRatio;
    const bright = (0.55 + Math.random() * 0.45) * (inBand ? 0.72 : 1);
    colors[i * 3] = col.r * bright;
    colors[i * 3 + 1] = col.g * bright;
    colors[i * 3 + 2] = col.b * bright;

    const big = Math.random() < 0.035;
    sizes[i] = big ? 2.2 + Math.random() * 2.4 : 0.55 + Math.random() * 1.15;
    phases[i] = Math.random() * Math.PI * 2;
    glints[i] = big ? 1 : 0;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  geo.setAttribute("aGlint", new THREE.BufferAttribute(glints, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uPixel: sharedUniforms.uPixel,
      uExposure: sharedUniforms.uExposure,
      uOpacity: { value: 0.92 },
    },
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = -20;
  scene.add(points);
  return points;
}

function makeNebulaTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d");
  x.globalCompositeOperation = "lighter";
  for (let i = 0; i < 14; i++) {
    const cx = 70 + Math.random() * 116;
    const cy = 70 + Math.random() * 116;
    const r = 26 + Math.random() * 70;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    const a = 0.05 + Math.random() * 0.12;
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.55, `rgba(255,255,255,${a * 0.42})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.beginPath();
    x.arc(cx, cy, r, 0, Math.PI * 2);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}

const nebulaSprites = [];
function createNebulae() {
  const nearTex = makeNebulaTexture();
  const bandTex = makeNebulaTexture();
  const defs = [
    { x: 52, y: 8, z: -120, s: 150, color: 0x3f6bd8, o: 0.045 },
    { x: -62, y: -26, z: -130, s: 160, color: 0x8a4bd8, o: 0.035 },
    { x: 18, y: -54, z: -150, s: 210, color: 0x2a4a9a, o: 0.025 },
    { x: -18, y: 55, z: -110, s: 130, color: 0x9b5bb8, o: 0.03 },
    { x: 88, y: -48, z: -140, s: 180, color: 0x2c7fbf, o: 0.02 },
  ];
  for (const d of defs) {
    const mat = new THREE.SpriteMaterial({
      map: d.tex || nearTex,
      color: d.color,
      transparent: true,
      opacity: d.o,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(d.x, d.y, d.z);
    sp.scale.set(d.s, d.s * 0.72, 1);
    sp.renderOrder = -100;
    scene.add(sp);
    nebulaSprites.push({ sp, baseX: d.x, baseY: d.y, phase: Math.random() * 6.28 });
  }

  // 一条斜向的银河光带
  const bandMat = new THREE.SpriteMaterial({
    map: bandTex,
    color: 0x6f93ff,
    transparent: true,
    opacity: 0.028,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
  });
  const band = new THREE.Sprite(bandMat);
  band.position.set(-10, 10, -170);
  band.scale.set(340, 120, 1);
  band.material.rotation = -0.52;
  band.renderOrder = -101;
  scene.add(band);
  nebulaSprites.push({ sp: band, baseX: -10, baseY: 10, phase: 2.1 });
}

const starfield = createStarfield();
createNebulae();

// 前景漂浮星尘：让深空有纵深感
const dust = new GlowCloud(CONFIG.ambientDust.count, 0.075, 0.5);
const dustParticles = [];
for (let i = 0; i < CONFIG.ambientDust.count; i++) {
  dustParticles.push({
    x: (Math.random() - 0.5) * 64,
    y: (Math.random() - 0.5) * 42,
    z: -6 + Math.random() * 18,
    speed: 0.3 + Math.random() * 1.1,
    phase: Math.random() * Math.PI * 2,
    warm: Math.random() < 0.12,
  });
}

function updateDust(dt, time) {
  const c = dust;
  c.begin();
  for (const p of dustParticles) {
    p.x -= Math.cos(0.92) * p.speed * dt; // 与流星倾角一致的低速漂移
    p.y -= Math.sin(0.92) * p.speed * dt;
    if (p.x < -34) p.x += 68;
    if (p.y < -23) p.y += 46;
    const tw = 0.5 + 0.5 * Math.sin(time * 1.3 + p.phase);
    const b = 0.18 + tw * 0.24;
    if (p.warm) c.add(p.x, p.y, p.z, b * 1.0, b * 0.86, b * 0.62, 0.8 + tw * 0.8, 0.7);
    else c.add(p.x, p.y, p.z, b * 0.66, b * 0.82, b * 1.0, 0.8 + tw * 0.8, 0.7);
  }
  c.end();
}

// ============================================================
// 目标点资源（文字直接用 Canvas 采样，无需联网字体）
// ============================================================
const DEFAULT_TEXT_STRINGS = [
  "愿遇星流，所愿皆赴",
  "愿如繁花，静绽芳华",
  "愿如彩蝶，乘风而舞",
  "烟火漫空，节日快乐",
];
const configuredTexts =
  typeof window !== "undefined" &&
  window.wishApp &&
  Array.isArray(window.wishApp.texts?.lines)
    ? window.wishApp.texts.lines.filter((t) => typeof t === "string")
    : [];
const TEXT_STRINGS =
  configuredTexts.length >= 4
    ? configuredTexts.slice(0, 4)
    : DEFAULT_TEXT_STRINGS;
const TEXT_GLOWS = TEXT_STRINGS.map((t) => makeTextGlowTexture(t));

const assets = {
  ready: true,
  text: TEXT_STRINGS.map((t, i) =>
    sampleTextPoints(t, CONFIG.text.worldWidth, CONFIG.text.counts[i]),
  ),
  textGlow: TEXT_GLOWS,
  flower: sampleFlowerPoints(12500),
  butterfly: sampleButterflyPoints(5400, 9.6),
  butterflySmall: sampleButterflyPoints(2800, 4.4),
};

// ============================================================
// 阶段控制
// ============================================================
function gotoPhase(next) {
  STATE.phase = next;
  STATE.phaseTime = 0;
  STATE.advanceRequested = false;
  STATE.setHint?.(false);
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

const resizeHandlers = [];

// ============================================================
// 场景上下文：把共享的场景 / 状态 / 工具交给各阶段模块
// ============================================================
const ctx = {
  scene,
  camera,
  state: STATE,
  PHASE,
  gotoPhase,
  assets,
  CONFIG,
  shared: sharedUniforms,
  fx: {
    clamp,
    lerp,
    easeOutCubic,
    easeInOutSine,
    makeGlowMaterial,
    makeGlowSprite,
    SOFT_TEX,
    CLOUD_VERT,
    CLOUD_FRAG,
    GlowCloud,
    GatherPoints,
    fadeOut,
    mouseRepel,
  },
  view: {
    get aspect() {
      return STATE.aspect;
    },
    halfHeightAt(z) {
      return Math.tan((camera.fov * Math.PI) / 360) * Math.abs(z - camera.position.z);
    },
    onResize(fn) {
      resizeHandlers.push(fn);
    },
  },
  scenes: {},
};

const scenes = ctx.scenes;
scenes.clock = createClockScene(ctx);
scenes.meteor = createMeteorScene(ctx);
scenes.butterfly = createButterflyScene(ctx);
scenes.firework = createFireworkScene(ctx);

// 调试入口：在 URL 后加 ?debug 后可在控制台快速跳段
if (new URLSearchParams(location.search).has("debug")) {
  window.__wish = { STATE, PHASE, gotoPhase, scenes, assets, ctx, CONFIG };
}

// ============================================================
// 主循环
// ============================================================
let lastT = performance.now();

function animate(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  STATE.phaseTime += dt;
  const t = now * 0.001;

  sharedUniforms.uTime.value = t;
  sharedUniforms.uExposure.value = CONFIG.render.exposure;

  STATE.parallax.lerp(STATE.parallaxTarget, 1 - Math.pow(0.004, dt));

  starfield.rotation.y += dt * 0.012;
  starfield.rotation.x += dt * 0.0025;
  for (let i = 0; i < nebulaSprites.length; i++) {
    const n = nebulaSprites[i];
    n.sp.position.x = n.baseX + Math.sin(t * 0.03 + n.phase) * 3.5;
    n.sp.position.y = n.baseY + Math.cos(t * 0.026 + n.phase) * 2.2;
  }
  updateDust(dt, t);

  STATE.cameraCurrent.lerp(
    STATE.cameraTarget,
    1 - Math.pow(0.0015, dt),
  );
  parallax3.set(STATE.parallax.x, STATE.parallax.y, 0);
  camera.position.copy(STATE.cameraCurrent).add(parallax3);
  camera.lookAt(
    STATE.lookCurrent.lerp(STATE.lookTarget, 1 - Math.pow(0.0015, dt)),
  );

  if (STATE.mouseActive) {
    mouseWorldDir
      .set(STATE.mouseNDC.x, STATE.mouseNDC.y, 0.5)
      .unproject(camera)
      .sub(camera.position)
      .normalize();
    if (Math.abs(mouseWorldDir.z) > 1e-4) {
      const distToPlane = -camera.position.z / mouseWorldDir.z;
      STATE.mouseWorld
        .copy(camera.position)
        .addScaledVector(mouseWorldDir, distToPlane);
    }
    if (STATE.mouseWorld.x < 100) {
      STATE.mouseTrail.push({
        x: STATE.mouseWorld.x,
        y: STATE.mouseWorld.y,
        t,
      });
      if (STATE.mouseTrail.length > 140) STATE.mouseTrail.shift();
      while (
        STATE.mouseTrail.length > 0 &&
        STATE.mouseTrail[0].t < t - 2.2
      ) {
        STATE.mouseTrail.shift();
      }
    }
  } else {
    STATE.mouseWorld.set(999, 999, 0);
  }

  // 各阶段模块按顺序接管自己负责的阶段，并推进阶段切换
  scenes.clock.update(dt, t);
  scenes.meteor.update(dt, t);
  scenes.butterfly.update(dt, t);
  scenes.firework.update(dt, t);

  if (bgm && !bgm.paused) {
    bgmLevel = Math.min(0.32, Math.max(0, bgmLevel + Math.max(0, dt) * 0.12));
    bgm.volume = bgmLevel;
  }

  if (STATE.endRequested) {
    STATE.endFade = Math.min(1, STATE.endFade + dt / 0.9);
    if (STATE.endFadeEl) {
      STATE.endFadeEl.style.opacity = String(STATE.endFade);
    }
    if (STATE.endFade >= 1 && !STATE.closed) {
      STATE.closed = true;
      if (window.wishApp && typeof window.wishApp.close === "function") {
        window.wishApp.close();
      } else {
        window.close();
      }
    }
  }

  // 正在淡出的旧元素继续演算，完全透明后自动销毁
  for (let i = fading.length - 1; i >= 0; i--) {
    const item = fading[i];
    item.update(dt, t);
    if (item.dead) fading.splice(i, 1);
  }

  // 只清深度，颜色缓冲保留上一帧 → 长曝光残影
  renderer.clearDepth();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);

// 窗口自适应：重新计算像素比 / 视场 / 剪影布局
function handleResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  STATE.aspect = w / h;
  camera.aspect = STATE.aspect;
  camera.fov = fovForAspect(STATE.aspect);
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CONFIG.render.dprCap));
  renderer.setSize(w, h);
  renderer.clear();
  sharedUniforms.uScale.value = renderer.domElement.height / 2;
  sharedUniforms.uPixel.value = renderer.getPixelRatio();
  for (const fn of resizeHandlers) fn(STATE.aspect, w, h);
}

window.addEventListener("resize", handleResize);
handleResize();
