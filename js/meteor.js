// meteor.js —— 流星雨、许愿女孩剪影（粒子聚合 + 星空适配）与第一段文字
import * as THREE from "three";

export function createMeteorScene(ctx) {
  const { scene, state, PHASE, gotoPhase, assets, scenes, CONFIG } = ctx;
  const {
    clamp,
    lerp,
    easeOutCubic,
    GlowCloud,
    GatherPoints,
    makeGlowSprite,
    fadeOut,
  } = ctx.fx;

  const TAU = Math.PI * 2;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  // ============================================================
  // 女孩剪影：Canvas 2D 绘制侧影 → 像素采样 → 轮廓星芒 + 内部星流
  // ============================================================
  // 参考图 cutout 的世界矩形（Girl.jpg 的裁剪、蒙版已烘焙进 girl-cutout.png）
  const REF_RECT = {
    left: 4.5,
    top: 6.5,
    width: 23.0,
    height: 23.0,
  };

  class GirlSilhouette {
    constructor() {
      this.cloud = new GlowCloud(24000, 0.12, 1.0);
      this.particles = [];
      this.n = 0;
      this.opacity = 0;
      this.targetOpacity = 0;
      this.gather = 0;
      this.active = false;
      this.scale = CONFIG.silhouette.scale;
      this.offsetX = CONFIG.silhouette.offsetX;
      this.offsetY = CONFIG.silhouette.offsetY;
      this.depthZ = CONFIG.silhouette.depthZ || 0;
      this.imageDim = 1.0;
      this.imageMorph = 1.0;
      this.morphing = false;
      this.morphT = 0;
      this.morphDuration = 1.35;
      this.imageCenterX = REF_RECT.left + REF_RECT.width / 2;
      this.imageCenterY = REF_RECT.top - REF_RECT.height / 2;
      this.imageSprite = null;

      this.halo = makeGlowSprite(0x6d7fff, 0.17, 28);
      this.halo.position.set(15.5, -4.8, this.depthZ - 1.8);
      scene.add(this.halo);
      this.haloWarm = makeGlowSprite(0x9fe6ff, 0.09, 18);
      this.haloWarm.position.set(17.0, -1.4, this.depthZ - 1.2);
      scene.add(this.haloWarm);

      // 时钟阶段先彻底隐藏，等 girl.show() 再出现
      this.cloud.mesh.visible = false;
      this.halo.visible = false;
      this.haloWarm.visible = false;

      this._loadReferenceImage();
    }

    _loadReferenceImage() {
      if (typeof Image === "undefined") return;
      const img = new Image();
      img.onload = () => {
        try {
          this._applyReferenceImage(img);
        } catch (e) {
          console.warn("[girl] cutout processing failed", e);
        }
      };
      img.onerror = () => {
        console.warn("[girl] assets/girl-cutout.png not found");
      };
      img.src = "assets/girl-cutout.png";
    }

    _applyReferenceImage(img) {
      const W = 800;
      const H = 800;
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(img, 0, 0, W, H);
      const imageData = g.getImageData(0, 0, W, H);
      const d = imageData.data;
      const candidates = [];
      const faceEdge = [];

      for (let y = 0; y < H; y++) {
        let edgeX = -1;
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          const ma = d[i + 3];
          d[i] = Math.min(255, Math.round(d[i] * 1.24));
          d[i + 1] = Math.min(255, Math.round(d[i + 1] * 1.24));
          d[i + 2] = Math.min(255, Math.round(d[i + 2] * 1.24));
          if (ma > 38 && x % 3 === 0 && y % 3 === 0) {
            const r = d[i];
            const gg = d[i + 1];
            const bb = d[i + 2];
            const lum = 0.2126 * r + 0.7152 * gg + 0.0722 * bb;
            candidates.push({ x, y, r, g: gg, b: bb, lum });
          }
          if (ma > 60 && x < 320 && x > 60 && edgeX < 0) edgeX = x;
        }
        if (edgeX >= 0 && y % 4 === 0) faceEdge.push({ x: edgeX, y });
      }
      g.putImageData(imageData, 0, 0);

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;

      // 模糊 alpha 形成头像体积，亮度细节形成鼻梁、唇线、发丝与雪花
      const blurCanvas = document.createElement("canvas");
      blurCanvas.width = W;
      blurCanvas.height = H;
      const bg = blurCanvas.getContext("2d", { willReadFrequently: true });
      bg.filter = "blur(18px)";
      bg.drawImage(img, 0, 0, W, H);
      bg.filter = "none";
      const blurData = bg.getImageData(0, 0, W, H).data;

      const SEG = 150;
      const geo = new THREE.PlaneGeometry(
        REF_RECT.width,
        REF_RECT.height,
        SEG,
        SEG,
      );
      const pa = geo.attributes.position;
      const uv = geo.attributes.uv;
      for (let i = 0; i < pa.count; i++) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        const ix = Math.min(W - 1, Math.max(0, Math.round(u * (W - 1))));
        const iy = Math.min(H - 1, Math.max(0, Math.round((1 - v) * (H - 1))));
        const bi = (iy * W + ix) * 4;
        const aBlur = blurData[bi + 3] / 255;
        const lumBlur =
          (0.2126 * blurData[bi] +
            0.7152 * blurData[bi + 1] +
            0.0722 * blurData[bi + 2]) /
          255;
        const h = Math.min(1, Math.max(0, aBlur * 0.74 + lumBlur * 0.26));
        pa.setZ(i, h * 0.9);
      }
      geo.computeVertexNormals();

      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.045,
        roughness: 0.68,
        metalness: 0.08,
        emissive: new THREE.Color(0x0b2038),
        emissiveIntensity: 0.55,
        side: THREE.FrontSide,
        depthWrite: false,
      });
      this.imageSprite = new THREE.Mesh(geo, mat);
      this.imageSprite.position.set(
        REF_RECT.left + REF_RECT.width / 2,
        REF_RECT.top - REF_RECT.height / 2,
        this.depthZ - 0.9,
      );
      this.imageSprite.renderOrder = -1;
      this.imageSprite.visible = false;
      scene.add(this.imageSprite);

      for (let i = candidates.length - 1; i > 0; i--) {
        const j = (Math.random() * (i + 1)) | 0;
        const t = candidates[i];
        candidates[i] = candidates[j];
        candidates[j] = t;
      }
      const target = Math.min(12000, candidates.length);
      const parts = [];
      for (let n = 0; n < target; n++) {
        const p = candidates[n];
        const worldX = REF_RECT.left + (p.x / W) * REF_RECT.width;
        const worldY = REF_RECT.top - (p.y / H) * REF_RECT.height;
        const nx = (worldX - this.offsetX) / this.scale;
        const ny = (worldY - this.offsetY) / this.scale;
        const glint = p.lum > 190 && Math.random() < 0.4 ? 1 : 0;
        const ang = Math.random() * TAU;
        const rad = 1.2 + Math.random() * 4.5;
        parts.push({
          nx,
          ny,
          nz: (Math.random() - 0.5) * 0.7,
          r: Math.pow(p.r / 255, 0.72) * 0.95,
          g: Math.pow(p.g / 255, 0.72) * 0.95,
          b: Math.pow(p.b / 255, 0.72) * 0.95,
          size: (0.8 + (p.lum / 255) * 1.2) * (glint ? 1.45 : 1),
          bright: 0.7 + (p.lum / 255) * 0.5,
          glint,
          sway: 0.003 + Math.random() * 0.006,
          flowAmp: 0.004,
          phase: Math.random() * TAU,
          delay: Math.random() * 0.5,
          sx: worldX + Math.cos(ang) * 10 + 6,
          sy: worldY + Math.sin(ang) * 8 + 5,
          sz: (Math.random() - 0.5) * 14,
          arcX: Math.cos(ang) * rad,
          arcY: Math.sin(ang) * rad * 0.8,
          arcZ: (Math.random() - 0.5) * 2,
        });
      }

      for (const e of faceEdge) {
        const worldX = REF_RECT.left + (e.x / W) * REF_RECT.width;
        const worldY = REF_RECT.top - (e.y / H) * REF_RECT.height;
        const nx = (worldX - this.offsetX) / this.scale;
        const ny = (worldY - this.offsetY) / this.scale;
        const ang = Math.random() * TAU;
        const rad = 1.2 + Math.random() * 4.5;
        parts.push({
          nx,
          ny,
          nz: (Math.random() - 0.5) * 0.5,
          r: 0.82,
          g: 0.95,
          b: 1.0,
          size: 1.3 + Math.random() * 0.9,
          bright: 0.95,
          glint: Math.random() < 0.06 ? 1 : 0,
          sway: 0.003 + Math.random() * 0.005,
          flowAmp: 0.003,
          phase: Math.random() * TAU,
          delay: Math.random() * 0.5,
          sx: worldX + Math.cos(ang) * 10 + 6,
          sy: worldY + Math.sin(ang) * 8 + 5,
          sz: (Math.random() - 0.5) * 14,
          arcX: Math.cos(ang) * rad,
          arcY: Math.sin(ang) * rad * 0.8,
          arcZ: (Math.random() - 0.5) * 2,
        });
      }

      this.particles = parts;
      this.n = parts.length;
      this.gather = 0;
      this.cloud.mesh.visible = this.active;
    }

    show() {
      this.active = true;
      this.targetOpacity = 1.0;
      this.gather = 0;
      this.cloud.mesh.visible = true;
    }

    beginMorph() {
      if (this.morphing) return;
      this.morphing = true;
      this.morphT = 0;
    }

    hide() {
      this.targetOpacity = 0;
    }

    forceHide() {
      this.active = false;
      this.targetOpacity = 0;
      this.opacity = 0;
      this.gather = 0;
      this.cloud.mesh.visible = false;
      this.halo.visible = false;
      this.haloWarm.visible = false;
      if (this.imageSprite) this.imageSprite.visible = false;
    }

    update(dt, time) {
      if (!this.active && this.opacity <= 0.001) {
        this.cloud.mesh.visible = false;
        this.halo.visible = false;
        this.haloWarm.visible = false;
        if (this.imageSprite) this.imageSprite.visible = false;
        return;
      }

      if (this.morphing) {
        this.morphT = Math.min(this.morphDuration, this.morphT + dt);
        const mt = this.morphT / this.morphDuration;
        this.imageMorph = 1 - easeOutCubic(mt);
        if (mt > 0.42) {
          this.targetOpacity = 1 - clamp((mt - 0.42) / 0.58, 0, 1);
        }
        if (mt >= 1) {
          this.morphing = false;
          this.active = false;
          this.targetOpacity = 0;
        }
      }

      this.opacity = lerp(
        this.opacity,
        this.targetOpacity,
        1 - Math.pow(0.0018, dt),
      );
      if (this.gather < 1) this.gather = Math.min(1, this.gather + dt * 0.42);
      const gp = easeOutCubic(this.gather);

      this.halo.visible = this.opacity > 0.01;
      this.haloWarm.visible = this.opacity > 0.01;
      this.halo.material.opacity = this.opacity * 0.18;
      this.haloWarm.material.opacity = this.opacity * 0.1;
      if (this.imageSprite) {
        this.imageSprite.visible = this.opacity > 0.01;
        this.imageSprite.material.opacity =
          this.opacity * gp * this.imageDim * this.imageMorph;
        this.imageSprite.rotation.y = Math.sin(time * 0.28) * 0.05;
        this.imageSprite.rotation.x = Math.sin(time * 0.2 + 1.3) * 0.018;
      }

      const c = this.cloud;
      c.begin();
      const bodyBob = Math.sin(time * 0.42) * 0.025;
      for (let i = 0; i < this.n; i++) {
        const p = this.particles[i];
        const local = clamp((this.gather - p.delay) / (1 - p.delay), 0, 1);
        const e = easeOutCubic(local);
        const wave = Math.sin(Math.PI * e);

        const swayX =
          Math.sin(time * 0.85 + p.phase) * p.sway +
          Math.sin(time * 0.31 + p.phase * 1.7) * p.flowAmp;
        const swayY =
          Math.cos(time * 0.66 + p.phase) * p.sway * 0.55 +
          Math.cos(time * 0.42 + p.phase * 1.3) * p.flowAmp;

        const tx = p.nx * this.scale + this.offsetX + swayX;
        const ty = p.ny * this.scale + this.offsetY + swayY + bodyBob;
        const tz = p.nz + this.depthZ;

        const x = p.sx + (tx - p.sx) * e + p.arcX * wave;
        const y = p.sy + (ty - p.sy) * e + p.arcY * wave;
        const z = p.sz + (tz - p.sz) * e + p.arcZ * wave;

        let bx = 0;
        let by = 0;
        let bz = 0;
        if (this.morphing) {
          const mt = clamp(this.morphT / this.morphDuration, 0, 1);
          const burst = Math.sin(Math.PI * mt) * 3.0;
          const dx = tx - this.imageCenterX;
          const dy = ty - this.imageCenterY;
          const dist = Math.hypot(dx, dy) || 1;
          bx = (dx / dist) * burst;
          by = (dy / dist) * burst * 0.85;
          bz = (Math.random() - 0.5) * burst * 0.9;
        }

        const a = this.opacity * (0.72 + 0.28 * Math.sin(time * 2.1 + p.phase));
        c.add(
          x + bx,
          y + by,
          z + bz,
          p.r * a,
          p.g * a,
          p.b * a,
          p.size,
          p.bright,
          p.glint,
        );
      }
      c.end();
      c.setOpacity(1);
    }
  }

  // 女孩浮雕的冷主光 / 暖补光 / 冷轮廓光
  const girlKey = new THREE.DirectionalLight(0xd8edff, 2.4);
  girlKey.position.set(10, 10, 14);
  girlKey.target.position.set(16, -3, 0);
  scene.add(girlKey, girlKey.target);

  const girlFill = new THREE.DirectionalLight(0xffc98a, 0.9);
  girlFill.position.set(32, -5, 10);
  girlFill.target.position.set(16, -3, 0);
  scene.add(girlFill, girlFill.target);

  const girlRim = new THREE.DirectionalLight(0x8fc8ff, 1.7);
  girlRim.position.set(34, 7, -12);
  girlRim.target.position.set(16, -3, 0);
  scene.add(girlRim, girlRim.target);

  scene.add(new THREE.AmbientLight(0x4f628c, 1.35));

  const girl = new GirlSilhouette();

  // ============================================================
  // 流星雨：统一倾角，主流星 + 远景流星，异步重生
  // ============================================================
  const METEOR = {
    pool: 54,
    angle: (53 * Math.PI) / 180,
    spread: (7 * Math.PI) / 180,
    primaryTarget: 18,
    distantTarget: 34,
  };

  const METEOR_COOL = [
    { r: 0.84, g: 0.93, b: 1.0 },
    { r: 0.77, g: 0.88, b: 1.0 },
    { r: 1.0, g: 0.93, b: 0.8 },
    { r: 0.86, g: 0.82, b: 1.0 },
  ];

  class Meteor {
    constructor() {
      this.active = false;
      this.delay = Math.random() * 0.8;
      this.start = new THREE.Vector3();
      this.dir = new THREE.Vector3();
      this.tint = { r: 1, g: 1, b: 1 };
    }

    reset(primary) {
      this.primary = primary;
      const sx = primary
        ? -(5 + Math.random() * 26)
        : -(8 + Math.random() * 32);
      const sy = primary
        ? 9 + Math.random() * 16
        : 13 + Math.random() * 20;
      this.start.set(sx, sy, (Math.random() - 0.5) * 18);
      const ang =
        METEOR.angle + (Math.random() - 0.5) * 2 * METEOR.spread;
      this.dir
        .set(Math.cos(ang), -Math.sin(ang), (Math.random() - 0.5) * 0.05)
        .normalize();
      this.travel = primary
        ? 48 + Math.random() * 34
        : 34 + Math.random() * 30;
      this.trailLen = primary
        ? 18 + Math.random() * 18
        : 10 + Math.random() * 12;
      this.progress = 0;
      this.speed = primary
        ? 0.3 + Math.random() * 0.28
        : 0.38 + Math.random() * 0.34;
      this.width = primary ? 1.2 + Math.random() * 0.6 : 0.55 + Math.random() * 0.3;
      this.bright = primary ? 0.95 + Math.random() * 0.35 : 0.34 + Math.random() * 0.22;
      const t = METEOR_COOL[(Math.random() * METEOR_COOL.length) | 0];
      this.tint = { r: t.r, g: t.g, b: t.b };
      if (!primary) {
        this.tint = { r: 0.6, g: 0.76, b: 1.0 };
      }
      this.active = true;
      this.delay = 0;
    }

    update(dt) {
      if (!this.active) return;
      this.progress += this.speed * dt;
      if (this.progress >= 1) {
        this.active = false;
        this.delay = this.primary
          ? 0.15 + Math.random() * 1.1
          : 0.2 + Math.random() * 1.6;
      }
    }

    headAt(out) {
      out.copy(this.start).addScaledVector(this.dir, this.progress * this.travel);
      return out;
    }
  }

  const meteors = [];
  for (let i = 0; i < METEOR.pool; i++) meteors.push(new Meteor());
  // 初始铺满天空：一部分流星已经在半程
  for (let i = 0; i < METEOR.primaryTarget; i++) {
    meteors[i].reset(true);
    meteors[i].progress = Math.random() * 0.55;
  }
  for (let i = METEOR.primaryTarget; i < METEOR.primaryTarget + METEOR.distantTarget; i++) {
    meteors[i].reset(false);
    meteors[i].progress = Math.random() * 0.7;
  }

  // ============================================================
  // 流星尾迹：用三角带（ribbon）绘制连续、渐细、渐隐的光尾
  // 相比粒子点，ribbon 不会出现“一串珠子”的断裂感
  // ============================================================
  const RIBBON_VERT = `
attribute vec3 aColor;
attribute float aAlpha;
attribute float aAcross;
varying vec3 vColor;
varying float vAlpha;
varying float vAcross;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vAcross = aAcross;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

  const RIBBON_FRAG = `
varying vec3 vColor;
varying float vAlpha;
varying float vAcross;
uniform float uExposure;
void main() {
  float ax = abs(vAcross);
  float edge = smoothstep(1.0, 0.12, ax);
  float core = smoothstep(0.58, 0.0, ax);
  vec3 col = vColor * (0.42 + core * 1.15) + vec3(1.0) * core * 0.16;
  float a = vAlpha * (edge * 0.3 + core * 0.7);
  gl_FragColor = vec4(col, a * uExposure);
}
`;

  class MeteorRibbon {
    constructor(maxMeteors, segments) {
      this.maxMeteors = maxMeteors;
      this.seg = segments;
      this.maxVerts = maxMeteors * segments * 2;
      this.pos = new Float32Array(this.maxVerts * 3);
      this.col = new Float32Array(this.maxVerts * 3);
      this.alpha = new Float32Array(this.maxVerts);
      this.across = new Float32Array(this.maxVerts);
      for (let i = 0; i < maxMeteors * segments; i++) {
        this.across[i * 2] = -1;
        this.across[i * 2 + 1] = 1;
      }

      const idx = new Uint16Array(maxMeteors * (segments - 1) * 6);
      let k = 0;
      for (let m = 0; m < maxMeteors; m++) {
        const base = m * segments * 2;
        for (let s = 0; s < segments - 1; s++) {
          const a = base + s * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          idx[k++] = a;
          idx[k++] = b;
          idx[k++] = c;
          idx[k++] = b;
          idx[k++] = d;
          idx[k++] = c;
        }
      }

      this.geo = new THREE.BufferGeometry();
      const attach = (name, arr, itemSize) => {
        const at = new THREE.BufferAttribute(arr, itemSize);
        at.setUsage(THREE.DynamicDrawUsage);
        this.geo.setAttribute(name, at);
      };
      attach("position", this.pos, 3);
      attach("aColor", this.col, 3);
      attach("aAlpha", this.alpha, 1);
      attach("aAcross", this.across, 1);
      this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
      this.geo.setDrawRange(0, 0);

      this.material = new THREE.ShaderMaterial({
        uniforms: { uExposure: ctx.shared.uExposure },
        vertexShader: RIBBON_VERT,
        fragmentShader: RIBBON_FRAG,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      this.mesh = new THREE.Mesh(this.geo, this.material);
      this.mesh.frustumCulled = false;
      scene.add(this.mesh);
      this.used = 0;
    }

    begin() {
      this.used = 0;
    }

    add(m, head, env, widthScale = 1) {
      if (this.used >= this.maxMeteors) return;
      const seg = this.seg;
      const base = this.used * seg * 2;
      const px = -m.dir.y;
      const py = m.dir.x;
      const widthMul = (m.primary ? 0.38 : 0.24) * widthScale;
      const brightMul = m.primary ? 1.0 : 0.55;

      for (let s = 0; s < seg; s++) {
        const f = s / (seg - 1);
        const along = f * m.trailLen;
        const w = widthMul * m.width * (Math.pow(1 - f, 0.7) + 0.012);
        const dx = head.x - m.dir.x * along;
        const dy = head.y - m.dir.y * along;
        const dz = head.z - m.dir.z * along;
        const white = Math.pow(1 - f, 3) * 0.8;
        const cr = lerp(m.tint.r, 1, white);
        const cg = lerp(m.tint.g, 1, white);
        const cb = lerp(m.tint.b, 1, white);
        const a = Math.pow(1 - f, 1.12) * env * brightMul;
        const v = (base + s * 2) * 3;
        this.pos[v] = dx + px * w;
        this.pos[v + 1] = dy + py * w;
        this.pos[v + 2] = dz;
        this.pos[v + 3] = dx - px * w;
        this.pos[v + 4] = dy - py * w;
        this.pos[v + 5] = dz;
        this.col[v] = cr;
        this.col[v + 1] = cg;
        this.col[v + 2] = cb;
        this.col[v + 3] = cr;
        this.col[v + 4] = cg;
        this.col[v + 5] = cb;
        this.alpha[base + s * 2] = a;
        this.alpha[base + s * 2 + 1] = a;
      }
      this.used++;
    }

    end() {
      this.geo.setDrawRange(0, this.used * (this.seg - 1) * 6);
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.aColor.needsUpdate = true;
      this.geo.attributes.aAlpha.needsUpdate = true;
      this.mesh.visible = this.used > 0;
    }

    dispose() {
      this.geo.dispose();
      this.material.dispose();
      scene.remove(this.mesh);
    }
  }

  const ribbon = new MeteorRibbon(METEOR.pool, 40);
  const headCloud = new GlowCloud(1600, 0.36, 1.0);
  const headPos = new THREE.Vector3();
  const perp = new THREE.Vector3();

  function updateMeteorField(dt, density, time) {
    // 非主段落时降低流星亮度/宽度，让女孩、繁花、蝴蝶成为画面主体
    const intensity = 0.68 * Math.pow(clamp(density, 0, 1), 0.7);
    let activePrimary = 0;
    let activeDistant = 0;
    for (const m of meteors) {
      if (m.active) {
        if (m.primary) activePrimary++;
        else activeDistant++;
      } else {
        m.delay -= dt;
        if (m.delay <= 0) {
          if (activePrimary < METEOR.primaryTarget * density) {
            m.reset(true);
            activePrimary++;
          } else if (activeDistant < METEOR.distantTarget * density) {
            m.reset(false);
            activeDistant++;
          } else {
            m.delay = 0.1 + Math.random() * 0.5;
          }
        }
      }
      m.update(dt);
    }

    ribbon.begin();
    headCloud.begin();

    for (const m of meteors) {
      if (!m.active) continue;
      const p = clamp(m.progress, 0, 1);
      const env =
        smoothstep(0, 0.1, p) * (1 - smoothstep(0.74, 1.0, p));
      if (env <= 0.001) continue;

      m.headAt(headPos);
      ribbon.add(m, headPos, env * intensity, 0.45 + 0.4 * intensity);

      // 沿尾迹撒少量星屑，保留颗粒感
      if (m.primary) {
        for (let k = 0; k < 3; k++) {
          const f = 0.15 + Math.random() * 0.8;
          const along = f * m.trailLen;
          headCloud.add(
            headPos.x - m.dir.x * along + (Math.random() - 0.5) * 0.18,
            headPos.y - m.dir.y * along + (Math.random() - 0.5) * 0.18,
            headPos.z - m.dir.z * along + (Math.random() - 0.5) * 0.2,
            0.75 * env,
            0.85 * env,
            1.0 * env,
            0.22 + Math.random() * 0.16,
            0.9 * intensity,
            Math.random() < 0.18 ? 1 : 0,
          );
        }
      }

      // 头部：亮核 + 十字星芒
      const hb = env * (m.primary ? 1.35 : 0.65) * (0.28 + 0.72 * intensity);
      headCloud.add(
        headPos.x,
        headPos.y,
        headPos.z,
        hb,
        hb,
        hb,
        m.primary ? 2.2 : 1.3,
        1.0,
        1,
      );
      headCloud.add(
        headPos.x,
        headPos.y,
        headPos.z,
        hb * m.tint.r,
        hb * m.tint.g,
        hb * m.tint.b,
        m.primary ? 1.55 : 0.9,
        1.0,
        0,
      );
      if (m.primary) {
        headCloud.add(
          headPos.x - m.dir.x * 0.22,
          headPos.y - m.dir.y * 0.22,
          headPos.z,
          hb * 0.8 * m.tint.r,
          hb * 0.8 * m.tint.g,
          hb * 0.8 * m.tint.b,
          0.85,
          0.9,
          0,
        );
        // 头部外圈柔光，让流星在深空里更醒目
        headCloud.add(
          headPos.x,
          headPos.y,
          headPos.z,
          hb * 0.32 * m.tint.r,
          hb * 0.32 * m.tint.g,
          hb * 0.32 * m.tint.b,
          3.6 * (0.55 + 0.45 * intensity),
          0.55,
          0,
        );
      }
    }

    ribbon.end();
    headCloud.end();
  }

  let text0Gather = null;

  // ============================================================
  // 阶段 1 / 2：流星入场 → 女孩许愿 +「愿遇星流」
  // 阶段 3 ~ 5：女孩与流星作为背景继续存在
  // ============================================================
  let girlRevealed = false;
  let girlMorphStarted = false;

  function update(dt, time) {
    // ---- 阶段 1：时钟粒子缓缓消散 → 流星入场 ----
    if (state.phase === PHASE.CLOCK_TO_METEOR) {
      // 先让时钟粒子完成撕裂消散，再让流星雨逐渐铺满天空
      const ramp = clamp((state.phaseTime - 0.55) / 1.5, 0.04, 1);
      updateMeteorField(dt, ramp, time);
      girl.update(dt, time);
      if (state.phaseTime >= 2.4) {
        gotoPhase(PHASE.METEOR_GIRL_POEM);
      }
    }

    // ---- 阶段 2：流星雨 + 女孩许愿 + 愿遇星流 ----
    if (state.phase === PHASE.METEOR_GIRL_POEM) {
      girl.update(dt, time);
      updateMeteorField(dt, 1.0, time);
      if (!girlRevealed && state.phaseTime >= 0.9) {
        girl.show();
        girlRevealed = true;
        text0Gather = new GatherPoints({
          targetPoints: assets.text[0],
          offsetX: -7.6,
          offsetY: -9.0,
          colorA: new THREE.Color(0x9fe8ff),
          colorB: new THREE.Color(0xffffff),
          size: CONFIG.text.size,
          opacity: 1.0,
          startFrom: "random",
          glow: assets.textGlow[0],
          glowStrength: 0.38,
        });
        text0Gather.init();
      }
      if (text0Gather) text0Gather.update(dt);
      state.cameraTarget.set(-1.6, 0.8, 36);
      state.lookTarget.set(-1.4, 0.6, 0);
      if (state.phaseTime >= 2.8) {
        state.setHint?.(true);
        if (state.advanceRequested) {
          state.advanceRequested = false;
          state.setHint?.(false);
          if (text0Gather) {
            fadeOut(text0Gather);
            text0Gather = null;
          }
          scenes.butterfly.enter();
          gotoPhase(PHASE.FLOWER_AND_FLOWER_TEXT);
        }
      }
    }

    // ---- 阶段 3 ~ 5：繁花 / 蝴蝶段落中，女孩与流星继续飘动 ----
    if (
      state.phase >= PHASE.FLOWER_AND_FLOWER_TEXT &&
      state.phase <= PHASE.BUTTERFLY_AND_BUTTERFLY_TEXT
    ) {
      const density =
        state.phase === PHASE.FLOWER_AND_FLOWER_TEXT
          ? 0.1
          : state.phase === PHASE.GIRL_TO_BUTTERFLY
            ? 0.08
            : 0.06;
      girl.imageDim = state.phase === PHASE.FLOWER_AND_FLOWER_TEXT ? 0.85 : 1.0;
      if (
        state.phase === PHASE.GIRL_TO_BUTTERFLY &&
        !girlMorphStarted
      ) {
        girl.beginMorph();
        girlMorphStarted = true;
      }
      girl.update(dt, time);
      updateMeteorField(dt, density, time);
    }
  }

  return {
    update,
    hideGirl() {
      girl.hide();
    },
    hide() {
      ribbon.mesh.visible = false;
      headCloud.mesh.visible = false;
      // 彻底隐藏女孩相关图层，避免在烟花段落留下残影
      girl.forceHide();
    },
    _debug: () => ({ girl, meteors, ribbon, headCloud }),
  };
}
