// butterfly.js —— 晶莹繁花与星空蝴蝶的粒子变形，以及两段对应文字
import * as THREE from "three";

// 发光粒子着色器（繁花 / 星空蝴蝶共用，带整体淡出 uniform）
const GLOW_VERT = [
  "attribute vec3 aColor;",
  "attribute float aSize;",
  "attribute float aPhase;",
  "attribute float aBright;",
  "uniform float uTime;",
  "uniform float uPixel;",
  "varying vec3 vColor;",
  "varying float vB;",
  "void main(){",
  "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
  "  float tw = 0.66 + 0.34 * sin(uTime * 2.4 + aPhase);",
  "  vColor = aColor;",
  "  vB = aBright * tw;",
  "  float ps = aSize * (860.0 / max(0.001, -mv.z)) * (0.8 + 0.5 * tw) * uPixel;",
  "  gl_PointSize = ps;",
  "  gl_Position = projectionMatrix * mv;",
  "}",
].join("\n");

const GLOW_FRAG = [
  "varying vec3 vColor;",
  "varying float vB;",
  "uniform float uFade;",
  "void main(){",
  "  vec2 uv = gl_PointCoord - 0.5;",
  "  float d = length(uv) * 2.0;",
  "  if (d > 1.0) discard;",
  "  float glow = exp(-d * d * 3.4);",
  "  float core = smoothstep(0.55, 0.0, d);",
  "  vec3 col = vColor * (glow * 0.9 + core * 1.15);",
  "  float alpha = vB * (glow * 0.75 + core * 0.5) * uFade;",
  "  gl_FragColor = vec4(col, alpha);",
  "}",
].join("\n");

// ============================================================
// 花朵形状采样：六片尖瓣 + 花心星点 + 外围微光尘埃
// ============================================================
export function sampleFlowerPoints(count = 3200) {
  const points = [];
  const petals = 6;

  for (let i = 0; i < count; i++) {
    const pick = Math.random();

    if (pick < 0.12) {
      // 花心：密集晶亮
      const rr = Math.pow(Math.random(), 0.65) * 0.62;
      const a = Math.random() * Math.PI * 2;
      points.push(
        new THREE.Vector3(
          Math.cos(a) * rr,
          Math.sin(a) * rr,
          (Math.random() - 0.5) * 0.45 + 0.25,
        ),
      );
    } else if (pick < 0.17) {
      // 花瓣之外漂浮的微光尘埃
      const a = Math.random() * Math.PI * 2;
      const rr = 2.5 + Math.random() * 1.0;
      points.push(
        new THREE.Vector3(
          Math.cos(a) * rr,
          Math.sin(a) * rr,
          (Math.random() - 0.5) * 1.4,
        ),
      );
    } else {
      // 花瓣：由花心向外舒展，越靠近尖端越收窄
      const petal = Math.floor(Math.random() * petals);
      const base = (petal / petals) * Math.PI * 2;
      const u = Math.random();
      const spread = (Math.random() - 0.5) * 2;
      const halfWidth = 0.42 * (1 - u * u) + 0.05;
      const ang = base + spread * halfWidth;
      const rr = 0.3 + u * 2.7;
      points.push(
        new THREE.Vector3(
          Math.cos(ang) * rr,
          Math.sin(ang) * rr,
          Math.sin(u * Math.PI) * 0.45 + (Math.random() - 0.5) * 0.18,
        ),
      );
    }
  }
  return points;
}

// ============================================================
// 蝴蝶形状采样：左右对称的上下翅（椭圆翼面，边缘加密）+ 身体 + 触角
// ============================================================
export function sampleButterflyPoints(count = 2600, scale = 1) {
  const points = [];

  for (let i = 0; i < count; i++) {
    const pick = Math.random();
    let x, y, z;

    if (pick < 0.06) {
      // 身体：细长纺锤
      const t = Math.random();
      y = -0.95 + t * 2.0;
      const r = 0.075 * Math.sin(t * Math.PI) + 0.02;
      const a = Math.random() * Math.PI * 2;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r * 0.7;
    } else if (pick < 0.1) {
      // 触角
      const s = Math.random() < 0.5 ? -1 : 1;
      const t = Math.random();
      x = s * (0.02 + t * 0.55);
      y = 1.0 + t * 0.7 - t * t * 0.28;
      z = (Math.random() - 0.5) * 0.05;
    } else {
      // 上翅 / 下翅：在椭圆翼面内取点，靠近边缘处更密，勾出清晰轮廓
      const s = Math.random() < 0.5 ? -1 : 1;
      const upper = Math.random() < 0.62;
      const cx = upper ? 1.0 : 0.78;
      const cy = upper ? 0.62 : -0.62;
      const rx = upper ? 1.0 : 0.7;
      const ry = upper ? 0.62 : 0.5;
      const rot = upper ? 0.3 : -0.25;

      const a = Math.random() * Math.PI * 2;
      const edge = Math.random() < 0.32;
      const r = edge
        ? 0.86 + Math.random() * 0.14
        : Math.sqrt(Math.random());
      const ex = Math.cos(a) * r * rx;
      const ey = Math.sin(a) * r * ry;
      const cr = Math.cos(rot);
      const sr = Math.sin(rot);

      x = s * (cx + ex * cr - ey * sr);
      y = cy + ex * sr + ey * cr;
      z = Math.sin(r * Math.PI) * 0.18 + (Math.random() - 0.5) * 0.1;
    }

    points.push(new THREE.Vector3(x * scale, y * scale, z * scale));
  }
  return points;
}

export function createButterflyScene(ctx) {
  const { scene, state, PHASE, gotoPhase, assets, scenes } = ctx;
  const { clamp, lerp, GatherPoints, fadeOut } = ctx.fx;

  class GlowEffect {
    constructor({
      targetPoints = [],
      offsetX = 0,
      offsetY = 0,
      mode = "flower",
      startFrom = "random",
      flapSpeed = 5.2,
      flapPhase = 0,
    } = {}) {
      this.offsetX = offsetX;
      this.offsetY = offsetY;
      this.mode = mode;
      this.flapSpeed = flapSpeed;
      this.flapPhase = flapPhase;
      this.progress = 0;
      this.fading = false;
      this.dead = false;
      this.fade = 1;
      this._disposed = false;

      const n = targetPoints.length;
      this.n = n;
      this.pos = new Float32Array(n * 3);
      this.col = new Float32Array(n * 3);
      this.sizeArr = new Float32Array(n);
      this.phase = new Float32Array(n);
      this.bright = new Float32Array(n);
      this.particles = [];

      const maxR = mode === "flower" ? 3.2 : 2.0;
      let maxAbsX = 0.001;
      for (const p of targetPoints) {
        maxAbsX = Math.max(maxAbsX, Math.abs(p.x));
      }

      const warmColor = new THREE.Color(1.0, 0.78, 0.32);
      const midColor = new THREE.Color(1.0, 0.38, 0.72);
      const coolColor = new THREE.Color(0.32, 0.72, 1.0);
      const c = new THREE.Color();

      for (let i = 0; i < n; i++) {
        const p = targetPoints[i];
        let start;
        if (startFrom === "meteor") {
          start = new THREE.Vector3(
            -14 - Math.random() * 10,
            10 + Math.random() * 8,
            (Math.random() - 0.5) * 10,
          );
        } else if (startFrom === "girl") {
          start = new THREE.Vector3(
            -6.8 + (Math.random() - 0.5) * 3,
            -5.4 + (Math.random() - 0.5) * 3,
            3 + (Math.random() - 0.5) * 2,
          );
        } else {
          start = new THREE.Vector3(
            (Math.random() - 0.5) * 40,
            (Math.random() - 0.5) * 30,
            (Math.random() - 0.5) * 14,
          );
        }

        let sz, br;
        const r = Math.sqrt(p.x * p.x + p.y * p.y);
        const rn = clamp(r / maxR, 0, 1);

        if (mode === "flower") {
          // 花心暖金 → 花瓣粉紫 → 瓣尖冰蓝，另加少量钻石高光
          if (Math.random() < 0.09) {
            if (Math.random() < 0.5) c.setRGB(0.82, 0.97, 1.0);
            else c.setRGB(1.0, 0.95, 0.86);
            sz = 0.1 + Math.random() * 0.1;
            br = 0.95 + Math.random() * 0.05;
          } else {
            if (rn < 0.4) c.copy(warmColor).lerp(midColor, rn / 0.4);
            else c.copy(midColor).lerp(coolColor, (rn - 0.4) / 0.6);
            sz = 0.05 + (1 - rn) * 0.055 + Math.random() * 0.03;
            br = 0.45 + Math.random() * 0.25;
          }
        } else {
          // 星空碎片：以冰蓝 / 蓝紫为主，缀少量亮白星点
          const pick = Math.random();
          if (pick < 0.07) {
            c.setRGB(1.0, 1.0, 1.0);
            sz = 0.11 + Math.random() * 0.08;
            br = 0.95 + Math.random() * 0.05;
          } else if (pick < 0.5) {
            c.setRGB(0.78, 0.92, 1.0);
            sz = 0.05 + Math.random() * 0.07;
            br = 0.55 + Math.random() * 0.4;
          } else if (pick < 0.85) {
            c.setRGB(0.72, 0.66, 1.0);
            sz = 0.045 + Math.random() * 0.06;
            br = 0.5 + Math.random() * 0.4;
          } else {
            c.setRGB(0.95, 0.98, 1.0);
            sz = 0.06 + Math.random() * 0.08;
            br = 0.7 + Math.random() * 0.3;
          }
        }

        this.col[i * 3] = c.r;
        this.col[i * 3 + 1] = c.g;
        this.col[i * 3 + 2] = c.b;
        this.sizeArr[i] = sz;
        this.phase[i] = Math.random() * Math.PI * 2;
        this.bright[i] = br;

        this.particles.push({
          start,
          target: new THREE.Vector3(p.x + offsetX, p.y + offsetY, p.z),
          now: start.clone(),
          lx: p.x,
          ly: p.y,
          phase: this.phase[i],
          wingF:
            mode === "butterfly" ? clamp(Math.abs(p.x) / maxAbsX, 0, 1) : 0,
        });
      }

      this.geometry = new THREE.BufferGeometry();
      this.geometry.setAttribute(
        "position",
        new THREE.BufferAttribute(this.pos, 3),
      );
      this.geometry.setAttribute(
        "aColor",
        new THREE.BufferAttribute(this.col, 3),
      );
      this.geometry.setAttribute(
        "aSize",
        new THREE.BufferAttribute(this.sizeArr, 1),
      );
      this.geometry.setAttribute(
        "aPhase",
        new THREE.BufferAttribute(this.phase, 1),
      );
      this.geometry.setAttribute(
        "aBright",
        new THREE.BufferAttribute(this.bright, 1),
      );

      this.uniforms = {
        uTime: { value: 0 },
        uPixel: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uFade: { value: 1 },
      };
      this.material = new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: GLOW_VERT,
        fragmentShader: GLOW_FRAG,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
      });
      this.mesh = new THREE.Points(this.geometry, this.material);
      this.mesh.frustumCulled = false;
      scene.add(this.mesh);
      this.writePos();
    }

    writePos() {
      const arr = this.pos;
      for (let i = 0; i < this.n; i++) {
        const q = this.particles[i];
        arr[i * 3] = q.now.x;
        arr[i * 3 + 1] = q.now.y;
        arr[i * 3 + 2] = q.now.z;
      }
      this.geometry.attributes.position.needsUpdate = true;
    }

    // 缓慢淡出，用于画面之间的自然衔接（由主循环的淡出列表驱动）
    fadeOut() {
      if (this.dead || this.fading) return;
      this.fading = true;
      this.fade = 1;
    }

    update(dt, time) {
      if (this.dead) return;

      if (this.fading) {
        this.fade = Math.max(0, this.fade - dt * 1.6);
        this.uniforms.uFade.value = this.fade;
        if (this.fade <= 0) {
          this.dead = true;
          this.dispose();
          return;
        }
      }

      if (this.progress < 1) {
        this.progress = Math.min(
          1,
          this.progress + dt * (this.mode === "flower" ? 0.24 : 0.2),
        );
      }
      this.uniforms.uTime.value = time;
      const k = clamp(this.progress * 1.5, 0, 1);
      const flap =
        this.mode === "butterfly"
          ? Math.sin(time * this.flapSpeed + this.flapPhase)
          : 0;
      const sway = Math.sin(time * 0.32 + 0.6) * 0.07;
      const cosS = Math.cos(sway);
      const sinS = Math.sin(sway);
      const drift = Math.sin(time * 0.45 + 1.2) * 0.18;

      for (let i = 0; i < this.n; i++) {
        const q = this.particles[i];
        let fx, fy, fz;
        if (this.mode === "butterfly") {
          const ang = flap * 0.7 * q.wingF;
          fx = q.lx * Math.cos(ang) + this.offsetX + drift;
          fz = q.target.z + Math.abs(q.lx) * Math.sin(ang) * 0.6;
          fy = q.target.y + Math.sin(time * 0.9 + q.phase) * 0.08;
        } else {
          const pulse = 1 + Math.sin(time * 1.1) * 0.03;
          fx = (q.lx * cosS - q.ly * sinS) * pulse + this.offsetX;
          fy = (q.lx * sinS + q.ly * cosS) * pulse + this.offsetY;
          fz = q.target.z + Math.sin(time * 0.8 + q.phase) * 0.06;
        }
        q.now.x = lerp(q.now.x, fx, k);
        q.now.y = lerp(q.now.y, fy, k);
        q.now.z = lerp(q.now.z, fz, k);
      }
      this.writePos();
    }

    dispose() {
      if (this._disposed) return;
      this._disposed = true;
      this.geometry.dispose();
      this.material.dispose();
      scene.remove(this.mesh);
    }
  }

  let flowerGather = null;
  let text1Gather = null;
  let butterflyGather = null;
  let butterflyGatherSmall = null;
  let text2Gather = null;

  // 流星雨段落结束 → 繁花与「愿如繁花」入场
  function enter() {
    flowerGather = new GlowEffect({
      targetPoints: assets.flower,
      offsetX: 4.2,
      offsetY: -1.8,
      mode: "flower",
      startFrom: "meteor",
    });
    text1Gather = new GatherPoints({
      targetPoints: assets.text[1],
      offsetX: 0,
      offsetY: -7.6,
      color: 0xffa8d6,
      size: 0.12,
      opacity: 0.9,
      startFrom: "random",
    });
    text1Gather.init();
  }

  // 繁花段落结束 → 女孩化作星空蝴蝶（一主一伴）
  function enterButterflies() {
    butterflyGather = new GlowEffect({
      targetPoints: assets.butterfly,
      offsetX: -4.4,
      offsetY: -1.4,
      mode: "butterfly",
      startFrom: "girl",
      flapSpeed: 5.2,
    });
    butterflyGatherSmall = new GlowEffect({
      targetPoints: assets.butterflySmall,
      offsetX: -0.8,
      offsetY: 2.9,
      mode: "butterfly",
      startFrom: "girl",
      flapSpeed: 4.3,
      flapPhase: 1.7,
    });
  }

  // ============================================================
  // 阶段 3 ~ 5：繁花 → 蝴蝶变形，以及两段文字
  // ============================================================
  function update(dt, time) {
    // ---- 阶段 3：繁花 + 愿如繁花 ----
    if (state.phase === PHASE.FLOWER_AND_FLOWER_TEXT) {
      if (flowerGather) flowerGather.update(dt, time);
      if (text1Gather) text1Gather.update(dt);
      state.cameraTarget.set(-0.4, 0.4, 34);
      state.lookTarget.set(0.4, 0.2, 0);
      if (state.phaseTime >= 4.6) {
        scenes.meteor.hideGirl();
        if (text1Gather) {
          fadeOut(text1Gather);
          text1Gather = null;
        }
        enterButterflies();
        gotoPhase(PHASE.GIRL_TO_BUTTERFLY);
      }
    }

    // ---- 阶段 4：女孩消散 → 蝴蝶 ----
    if (state.phase === PHASE.GIRL_TO_BUTTERFLY) {
      if (flowerGather) flowerGather.update(dt, time);
      if (butterflyGather) butterflyGather.update(dt, time);
      if (butterflyGatherSmall) butterflyGatherSmall.update(dt, time);
      state.cameraTarget.set(-0.6, 0.6, 34);
      state.lookTarget.set(-0.6, 0.4, 0);
      if (state.phaseTime >= 3.6) {
        text2Gather = new GatherPoints({
          targetPoints: assets.text[2],
          offsetX: 0,
          offsetY: -7.6,
          color: 0xcaa8ff,
          size: 0.12,
          opacity: 0.9,
          startFrom: "flower",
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
      if (butterflyGather) butterflyGather.update(dt, time);
      if (butterflyGatherSmall) butterflyGatherSmall.update(dt, time);
      if (text2Gather) text2Gather.update(dt);
      state.cameraTarget.set(0, 0.8, 33);
      state.lookTarget.set(0, 0.4, 0);
      if (state.phaseTime >= 4.2) {
        if (flowerGather) fadeOut(flowerGather);
        if (text1Gather) fadeOut(text1Gather);
        if (butterflyGather) fadeOut(butterflyGather);
        if (butterflyGatherSmall) fadeOut(butterflyGatherSmall);
        if (text2Gather) fadeOut(text2Gather);
        flowerGather = null;
        text1Gather = null;
        butterflyGather = null;
        butterflyGatherSmall = null;
        text2Gather = null;
        gotoPhase(PHASE.ALL_TO_SILENCE);
      }
    }
  }

  return { enter, update };
}
