// clock.js —— 粒子时钟倒计时，以及倒计时结束后的“粒子撕裂深空”式消散
import * as THREE from "three";

export function createClockScene(ctx) {
  const { scene, state, PHASE, gotoPhase, assets } = ctx;
  const {
    clamp,
    lerp,
    GlowCloud,
    makeGlowSprite,
    SOFT_TEX,
    CLOUD_VERT,
    CLOUD_FRAG,
  } = ctx.fx;

  const TAU = Math.PI * 2;
  const R = 6.45;

  // ============================================================
  // 小工具：把一组本地坐标粒子打包成可变换的 Points（表盘 / 指针 / 装饰环）
  // ============================================================
  function makeLocalCloud(items, opacity = 1) {
    const n = items.length;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const phase = new Float32Array(n);
    const bright = new Float32Array(n);
    const glint = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const it = items[i];
      const i3 = i * 3;
      pos[i3] = it.x;
      pos[i3 + 1] = it.y;
      pos[i3 + 2] = it.z || 0;
      col[i3] = it.r;
      col[i3 + 1] = it.g;
      col[i3 + 2] = it.b;
      size[i] = it.size;
      phase[i] = Math.random() * TAU;
      bright[i] = it.bright == null ? 1 : it.bright;
      glint[i] = it.glint || 0;
    }

    const geo = new THREE.BufferGeometry();
    const attach = (name, arr, itemSize) => {
      const a = new THREE.BufferAttribute(arr, itemSize);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
    };
    attach("position", pos, 3);
    attach("aColor", col, 3);
    attach("aSize", size, 1);
    attach("aPhase", phase, 1);
    attach("aBright", bright, 1);
    attach("aGlint", glint, 1);
    geo.setDrawRange(0, n);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: ctx.shared.uTime,
        uScale: ctx.shared.uScale,
        uExposure: ctx.shared.uExposure,
        uOpacity: { value: opacity * 1.8 },
      },
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Points(geo, mat);
    mesh.frustumCulled = false;
    return mesh;
  }

  function makeTextSprite(
    text,
    {
      size = 1.95,
      color = "#e8f8ff",
      opacity = 0.94,
      fontSize = 184,
      weight = 700,
      font = '"Cinzel","Times New Roman",Georgia,serif',
    } = {},
  ) {
    const c = document.createElement("canvas");
    const S = 512;
    c.width = c.height = S;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(S / 2, S / 2, 6, S / 2, S / 2, S / 2);
    grad.addColorStop(0, "rgba(126,214,255,0.30)");
    grad.addColorStop(0.55, "rgba(80,160,255,0.09)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);

    g.font = `${weight} ${fontSize}px ${font}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.shadowColor = "rgba(116,214,255,0.95)";
    g.shadowBlur = 38;
    g.fillStyle = color;
    g.fillText(text, S / 2, S / 2 + 4);
    // 第二遍不加模糊，保留字形核心
    g.shadowBlur = 0;
    g.globalAlpha = 0.62;
    g.fillText(text, S / 2, S / 2 + 4);
    g.globalAlpha = 1;

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    // 罗马数字使用 billboard，保证 45° 倾斜时仍然清晰可读
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(size, size, 1);
    return sp;
  }

  // 大号倒计时数字纹理（5 → 1）
  function makeCountdownTexture(digit) {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d");
    const halo = g.createRadialGradient(128, 128, 10, 128, 128, 128);
    halo.addColorStop(0, "rgba(120,220,255,0.34)");
    halo.addColorStop(0.45, "rgba(80,150,255,0.12)");
    halo.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = halo;
    g.fillRect(0, 0, 256, 256);

    const grad = g.createLinearGradient(0, 48, 0, 208);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.5, "#bdeaff");
    grad.addColorStop(1, "#5fb6ff");
    g.font = '700 190px "Segoe UI","Helvetica Neue",Arial,sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.shadowColor = "rgba(110,210,255,1)";
    g.shadowBlur = 34;
    g.fillStyle = grad;
    g.fillText(String(digit), 128, 134);
    g.shadowBlur = 0;

    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  // ============================================================
  // 粒子时钟（倒计时 · 指针归位12）
  // ============================================================
  class ParticleClock {
    constructor() {
      this.group = new THREE.Group();
      this.group.position.set(-0.3, 0.35, 0);
      // 略微朝左上，但整体更正面；Z 不滚转，罗马数字保持正立
      this.group.rotation.set(-0.3, -0.3, 0);
      this.group.frustumCulled = false;
      scene.add(this.group);

      this.pointMeshes = [];

      // 背后的蓝色氛围光，让表盘从深空中浮出来
      const halo = makeGlowSprite(0x3f8fe0, 0.22, 22);
      halo.position.set(0, 0, -0.6);
      this.group.add(halo);

      this.face = this._buildFace();
      // 细光环给粒子表盘一个清晰的圆轮廓
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x5f9fe0,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(6.36, 6.47, 180, 1),
        ringMat,
      );
      ring.position.z = -0.04;
      this.group.add(ring);
      const ring2 = new THREE.Mesh(
        new THREE.RingGeometry(5.02, 5.08, 140, 1),
        new THREE.MeshBasicMaterial({
          color: 0x4f7fbf,
          transparent: true,
          opacity: 0.09,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      ring2.position.z = -0.04;
      this.group.add(ring2);

      // 软暗底盘 + 双层环形边框：让表盘有玻璃/金属的厚度感
      const plate = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: SOFT_TEX,
          color: 0x01030a,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          depthTest: true,
          blending: THREE.NormalBlending,
        }),
      );
      plate.scale.set(14.4, 14.4, 1);
      plate.position.z = -0.55;
      this.group.add(plate);

      const bezelMat = new THREE.MeshBasicMaterial({
        color: 0x3f7fbf,
        transparent: true,
        opacity: 0.38,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const bezel = new THREE.Mesh(
        new THREE.TorusGeometry(6.5, 0.12, 10, 180),
        bezelMat,
      );
      bezel.position.z = 0.04;
      this.group.add(bezel);
      const bezelBack = new THREE.Mesh(
        new THREE.TorusGeometry(6.72, 0.06, 8, 160),
        new THREE.MeshBasicMaterial({
          color: 0x1e3f66,
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      bezelBack.position.z = -0.18;
      this.group.add(bezelBack);

      // 参考图中的多层刻线与发光内圈
      const addRing = (inner, outer, color, opacity, z) => {
        const m = new THREE.Mesh(
          new THREE.RingGeometry(inner, outer, 180, 1),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        m.position.z = z;
        this.group.add(m);
        return m;
      };
      addRing(5.60, 5.67, 0x4f8fd8, 0.13, -0.02);
      addRing(5.82, 5.84, 0x9fe8ff, 0.1, 0.02);
      addRing(6.03, 6.10, 0x2f5f9f, 0.1, -0.05);
      addRing(6.78, 6.82, 0x7fc8ff, 0.16, -0.1);

      this.orbit = this._buildOrbit();
      this.starTrail = this._buildStarTrail();
      this.starRiver = this._buildStarRiver();

      this.hourPivot = new THREE.Group();
      this.minPivot = new THREE.Group();
      this.secPivot = new THREE.Group();
      this.hourHand = this._buildHand(3.15, 0.115, [1.0, 0.8, 0.42], 1.15);
      this.minHand = this._buildHand(4.55, 0.095, [1.0, 0.9, 0.7], 1.0);
      this.secHand = this._buildHand(5.35, 0.052, [0.42, 0.88, 1.0], 0.85);
      this.hourHand.position.z = 0.12;
      this.minHand.position.z = 0.22;
      this.secHand.position.z = 0.32;
      this.hourPivot.add(this.hourHand);
      this.minPivot.add(this.minHand);
      this.secPivot.add(this.secHand);
      this.group.add(this.hourPivot, this.minPivot, this.secPivot);

      // 指针尖端光点
      this.tipHour = this._makeTip(0xffcf6b, 0.55, 3.15);
      this.tipMin = this._makeTip(0xffe2b0, 0.5, 4.55);
      this.tipSec = this._makeTip(0x7fe8ff, 0.72, 5.35);
      this.tipHour.position.z = 0.2;
      this.tipMin.position.z = 0.3;
      this.tipSec.position.z = 0.4;
      this.hourPivot.add(this.tipHour);
      this.minPivot.add(this.tipMin);
      this.secPivot.add(this.tipSec);

      // 中心轴
      const hubItems = [];
      for (let i = 0; i < 40; i++) {
        const a = Math.random() * TAU;
        const rr = Math.sqrt(Math.random()) * 0.28;
        hubItems.push({
          x: Math.cos(a) * rr,
          y: Math.sin(a) * rr,
          z: 0.06,
          r: 0.85,
          g: 0.95,
          b: 1.0,
          size: 0.24 + Math.random() * 0.2,
          bright: 1.0,
          glint: i < 4 ? 1 : 0,
        });
      }
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU;
        for (let j = 0; j < 3; j++) {
          const rr = 0.28 + j * 0.11;
          hubItems.push({
            x: Math.cos(a) * rr,
            y: Math.sin(a) * rr,
            z: 0.09,
            r: 0.95,
            g: 0.86,
            b: 0.58,
            size: 0.12 + j * 0.04,
            bright: 1.15,
            glint: j === 2 ? 1 : 0,
          });
        }
      }
      this.hub = makeLocalCloud(hubItems, 1);
      this.group.add(this.hub);
      this.pointMeshes.push(this.hub);
      this.hubGlow = makeGlowSprite(0xbfeaff, 0.75, 2.0);
      this.hubGlow.position.set(0, 0, 0.1);
      this.group.add(this.hubGlow);

      // 中心双层金/蓝环，参照钟表的机械花心
      const hubRingDefs = [
        [0.34, 0.41, 0xffd27a, 0.5, 0.1],
        [0.66, 0.7, 0x7fe2ff, 0.34, 0.09],
      ];
      for (const [ri, ro, color, opacity, z] of hubRingDefs) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(ri, ro, 64, 1),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        ring.position.z = z;
        this.group.add(ring);
      }

      // 罗马数字刻度 I–XII
      const roman = [
        "XII", "I", "II", "III", "IV", "V",
        "VI", "VII", "VIII", "IX", "X", "XI",
      ];
      const labelRadius = 4.3;
      for (let i = 0; i < 12; i++) {
        const a = Math.PI / 2 - (i / 12) * TAU;
        const major = i % 3 === 0;
        const sp = makeTextSprite(roman[i], {
          size: major ? 2.12 : 1.94,
          color: major ? "#f2fbff" : "#dff4ff",
          opacity: 0.94,
        });
        sp.position.set(
          Math.cos(a) * labelRadius,
          Math.sin(a) * labelRadius,
          0.035,
        );
        this.group.add(sp);
      }

      // 倒计时数字
      this.digitTextures = [5, 4, 3, 2, 1].map(makeCountdownTexture);
      this.digitSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.digitTextures[0],
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: false,
        }),
      );
      this.digitSprite.position.set(0, -2.35, 0.55);
      this.digitSprite.scale.set(2.7, 2.7, 1);
      this.group.add(this.digitSprite);
      this.lastDigit = 0;

      // 每秒一次的脉冲光晕
      this.digitPulse = makeGlowSprite(0x8fe4ff, 0.0, 4.2);
      this.digitPulse.position.set(0, -2.35, 0.4);
      this.group.add(this.digitPulse);

      // 进度环：随倒计时逐渐熄减
      this.arc = this._buildProgressRing();
      this.group.add(this.arc.mesh);
      this.pointMeshes.push(this.arc.mesh);
      this.arcHead = makeGlowSprite(0xffd27a, 0.95, 1.15);
      this.group.add(this.arcHead);

      this.updateCountdown(0, 5, 0);
    }

    _buildFace() {
      const items = [];
      const add = (x, y, z, r, g, b, size, bright = 1, glint = 0) => {
        items.push({ x, y, z, r, g, b, size, bright, glint });
      };

      // 外圈：细密冷蓝光环
      for (let i = 0; i < 620; i++) {
        const a = (i / 620) * TAU;
        const rr = R + (Math.random() - 0.5) * 0.045;
        const b = 0.5 + Math.random() * 0.5;
        add(
          Math.cos(a) * rr,
          Math.sin(a) * rr,
          (Math.random() - 0.5) * 0.08,
          0.28 * b,
          0.58 * b,
          1.0 * b,
          0.18 + Math.random() * 0.1,
          0.75 + Math.random() * 0.35,
          Math.random() < 0.02 ? 1 : 0,
        );
      }

      // 第二道内圈
      for (let i = 0; i < 340; i++) {
        const a = (i / 340) * TAU;
        const b = 0.35 + Math.random() * 0.4;
        add(
          Math.cos(a) * (R - 0.38),
          Math.sin(a) * (R - 0.38),
          0,
          0.22 * b,
          0.45 * b,
          0.85 * b,
          0.13 + Math.random() * 0.08,
          0.55 + Math.random() * 0.35,
        );
      }

      // 小内圈
      for (let i = 0; i < 260; i++) {
        const a = (i / 260) * TAU;
        const b = 0.3 + Math.random() * 0.3;
        add(
          Math.cos(a) * 5.05,
          Math.sin(a) * 5.05,
          -0.05,
          0.2 * b,
          0.32 * b,
          0.62 * b,
          0.1,
          0.5 + Math.random() * 0.3,
        );
      }

      // 60 根分针刻度 + 12 根时针刻度
      for (let i = 0; i < 60; i++) {
        const a = Math.PI / 2 - (i / 60) * TAU;
        const hour = i % 5 === 0;
        const inner = hour ? 5.02 : 5.45;
        const count = hour ? 12 : 5;
        for (let k = 0; k < count; k++) {
          const f = k / (count - 1);
          const rr = inner + f * 0.86;
          const b = hour ? 0.9 + Math.random() * 0.1 : 0.5 + Math.random() * 0.3;
          add(
            Math.cos(a) * rr,
            Math.sin(a) * rr,
            0.02,
            (hour ? 0.78 : 0.42) * b,
            (hour ? 0.9 : 0.62) * b,
            (hour ? 1.0 : 0.95) * b,
            hour ? 0.23 + Math.random() * 0.1 : 0.14 + Math.random() * 0.07,
            0.7 + Math.random() * 0.3,
            hour && k === count - 1 ? 1 : 0,
          );
        }
      }

      // 外圈发光铆钉：12 颗主钉 + 60 颗细珠
      for (let i = 0; i < 12; i++) {
        const a = Math.PI / 2 - (i / 12) * TAU;
        const major = i % 3 === 0;
        for (let k = 0; k < 5; k++) {
          const rr = R + 0.02 + (k - 2) * 0.035;
          const b = 0.9 + Math.random() * 0.1;
          add(
            Math.cos(a) * rr,
            Math.sin(a) * rr,
            0.045,
            (major ? 0.8 : 0.55) * b,
            (major ? 0.95 : 0.75) * b,
            1.0 * b,
            (major ? 0.3 : 0.2) + Math.random() * 0.1,
            1.05,
            k === 2 ? 1 : 0,
          );
        }
      }
      for (let i = 0; i < 60; i++) {
        const a = Math.PI / 2 - (i / 60) * TAU;
        const b = 0.35 + Math.random() * 0.3;
        add(
          Math.cos(a) * 6.18,
          Math.sin(a) * 6.18,
          0.02,
          0.4 * b,
          0.66 * b,
          1.0 * b,
          0.08 + Math.random() * 0.04,
          0.6,
        );
      }
      for (let i = 0; i < 120; i++) {
        const a = (i / 120) * TAU;
        const b = 0.22 + Math.random() * 0.22;
        add(
          Math.cos(a) * 5.68,
          Math.sin(a) * 5.68,
          0.01,
          0.32 * b,
          0.55 * b,
          0.95 * b,
          0.06,
          0.5,
        );
      }

      // 12 道极淡的能量射线
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        for (let k = 0; k < 6; k++) {
          const rr = R + 0.15 + k * 0.11;
          const b = 0.28 - k * 0.03;
          add(
            Math.cos(a) * rr,
            Math.sin(a) * rr,
            0,
            0.32 * b,
            0.55 * b,
            1.0 * b,
            0.08,
            0.4,
          );
        }
      }

      const mesh = makeLocalCloud(items, 1);
      this.pointMeshes.push(mesh);
      this.group.add(mesh);
      return mesh;
    }

    _buildOrbit() {
      const group = new THREE.Group();
      const items = [];
      // 三段缓慢旋转的装饰弧，带一点科技仪表的味道
      const arcs = [
        { from: 0.15, to: 1.35, rr: R + 0.62, color: [0.42, 0.78, 1.0] },
        { from: 2.7, to: 3.55, rr: R + 0.78, color: [0.62, 0.55, 1.0] },
        { from: 4.5, to: 5.55, rr: R + 0.55, color: [1.0, 0.72, 0.42] },
      ];
      for (const arc of arcs) {
        const n = 120;
        for (let i = 0; i < n; i++) {
          const f = i / (n - 1);
          const a = arc.from + (arc.to - arc.from) * f;
          const rr = arc.rr + Math.sin(f * 9 + arc.from) * 0.07;
          const head = Math.max(0, (f - 0.72) / 0.28);
          const b = 0.1 + 0.9 * Math.pow(f, 2.4);
          items.push({
            x: Math.cos(a) * rr,
            y: Math.sin(a) * rr,
            z: Math.sin(f * 6.5 + arc.from) * 0.18,
            r: arc.color[0] * b + head * 0.32,
            g: arc.color[1] * b + head * 0.32,
            b: arc.color[2] * b + head * 0.36,
            size: 0.06 + 0.055 * Math.sin(f * Math.PI) + head * 0.05,
            bright: 0.7 + 0.3 * f,
            glint: f > 0.94 ? 1 : 0,
          });
        }
      }
      // 外围蓝色旋涡：参考图的蓝色能量弧
      const swirls = [
        { a0: 0.18, turns: 1.28, r0: R + 0.95, r1: R + 2.3, c: [0.22, 0.55, 1.0] },
        { a0: 2.05, turns: 1.08, r0: R + 1.1, r1: R + 2.55, c: [0.18, 0.76, 1.0] },
        { a0: 4.1, turns: 0.94, r0: R + 0.82, r1: R + 2.05, c: [0.45, 0.5, 1.0] },
      ];
      for (const sw of swirls) {
        const n = 150;
        for (let i = 0; i < n; i++) {
          const f = i / (n - 1);
          const a = sw.a0 + f * sw.turns;
          const rr =
            sw.r0 +
            (sw.r1 - sw.r0) * f +
            Math.sin(f * 8 + sw.a0) * 0.08;
          const head = Math.pow(f, 2.2);
          const b = 0.08 + 0.82 * head;
          items.push({
            x: Math.cos(a) * rr,
            y: Math.sin(a) * rr,
            z: (f - 0.5) * 0.5 + Math.sin(f * 6 + sw.a0) * 0.25,
            r: sw.c[0] * b + head * 0.25,
            g: sw.c[1] * b + head * 0.25,
            b: sw.c[2] * b + head * 0.3,
            size: 0.05 + 0.06 * Math.sin(f * Math.PI) + head * 0.07,
            bright: 0.75 + 0.35 * f,
            glint: f > 0.94 ? 1 : 0,
          });
        }
      }
      // 3D 轨道环：Z 轴起伏 + 青蓝白渐变 + 亮头
      const orbitalRings = [
        { r: R + 1.25, zAmp: 0.9, phase: 0.4, c: [0.35, 0.82, 1.0] },
        { r: R + 1.75, zAmp: 1.25, phase: 2.2, c: [0.18, 0.55, 1.0] },
      ];
      for (const ring of orbitalRings) {
        const n = 260;
        for (let i = 0; i < n; i++) {
          const f = i / (n - 1);
          const a = f * TAU;
          const head = Math.pow(f, 3.4);
          const b = 0.06 + 0.84 * head;
          const rr = ring.r + Math.sin(a * 3 + ring.phase) * 0.07;
          items.push({
            x: Math.cos(a) * rr,
            y: Math.sin(a) * rr,
            z: Math.sin(a * 2 + ring.phase) * ring.zAmp,
            r: ring.c[0] * b + head * 0.26,
            g: ring.c[1] * b + head * 0.26,
            b: ring.c[2] * b + head * 0.32,
            size: 0.045 + head * 0.08 + 0.025 * Math.sin(f * Math.PI),
            bright: 0.72 + 0.35 * f,
            glint: head > 0.94 ? 1 : 0,
          });
        }
      }

      // 外围大星芒
      for (let i = 0; i < 22; i++) {
        const a = Math.random() * TAU;
        const rr = R + 1.2 + Math.random() * 2.0;
        const b = 0.5 + Math.random() * 0.5;
        items.push({
          x: Math.cos(a) * rr,
          y: Math.sin(a) * rr,
          z: (Math.random() - 0.5) * 1.4,
          r: 0.62 * b,
          g: 0.82 * b,
          b: 1.0 * b,
          size: 0.16 + Math.random() * 0.14,
          bright: 1.0,
          glint: 1,
        });
      }

      // 环绕表盘的漂浮星尘
      for (let i = 0; i < 220; i++) {
        const a = Math.random() * TAU;
        const rr = R + 1.1 + Math.random() * 1.8;
        const b = 0.15 + Math.random() * 0.5;
        items.push({
          x: Math.cos(a) * rr,
          y: Math.sin(a) * rr,
          z: (Math.random() - 0.5) * 1.6,
          r: 0.45 * b,
          g: 0.65 * b,
          b: 1.0 * b,
          size: 0.06 + Math.random() * 0.1,
          bright: 0.5 + Math.random() * 0.5,
          glint: Math.random() < 0.05 ? 1 : 0,
        });
      }
      const mesh = makeLocalCloud(items, 1);
      group.add(mesh);
      this.pointMeshes.push(mesh);
      this.group.add(group);
      this._orbitMesh = mesh;
      return group;
    }

    _buildStarTrail() {
      const N = 190;
      const items = [];
      const cHead = new THREE.Color(1.0, 1.0, 1.0);
      const cMid = new THREE.Color(0.12, 0.82, 1.0);
      const cTail = new THREE.Color(0.05, 0.24, 0.9);
      const col = new THREE.Color();
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1);
        if (u < 0.45) {
          col.copy(cHead).lerp(cMid, u / 0.45);
        } else {
          col.copy(cMid).lerp(cTail, (u - 0.45) / 0.55);
        }
        const fade = 1 - u;
        items.push({
          x: 0,
          y: 0,
          z: 0,
          r: col.r,
          g: col.g,
          b: col.b,
          size: 0.045 + Math.pow(fade, 1.7) * 0.24,
          bright: 0.55 + fade * 0.65,
          glint: i === 0 || (i < 70 && i % 18 === 0) ? 1 : 0,
        });
      }
      const mesh = makeLocalCloud(items, 1.15);
      this.group.add(mesh);
      this.pointMeshes.push(mesh);

      const head = makeGlowSprite(0xeaffff, 0.95, 1.55);
      this.group.add(head);

      this._trailMesh = mesh;
      this._trailItems = items;
      this._trailHead = head;
      this._trailPhase = 0.4;
      return { mesh, items };
    }

    _updateStarTrail(dt, time) {
      const mesh = this._trailMesh;
      if (!mesh) return;
      this._trailPhase += dt * 0.34;
      const pos = mesh.geometry.attributes.position;
      const N = this._trailItems.length;
      let hx = 0;
      let hy = 0;
      let hz = 0;
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1);
        // 水平椭圆弧：横向环绕时钟，只保留轻微 Z 起伏
        const a =
          this._trailPhase -
          u * 4.7 +
          Math.sin(time * 0.22 + u * 8.5) * 0.035;
        const rx =
          R +
          2.05 +
          Math.sin(a * 2.0 + u * 4.0) * 0.07 +
          Math.sin(time * 0.45 + u * 5.0) * 0.03;
        const ry =
          R +
          0.82 +
          Math.sin(a * 1.5 + u * 5.0) * 0.05;
        const z =
          Math.sin(a * 2.2 + u * 3.0) * 0.36 +
          0.18 +
          Math.cos(time * 0.3 + u * 6.0) * 0.05;
        const x = Math.cos(a) * rx;
        const y = Math.sin(a) * ry + 0.12;
        pos.setXYZ(i, x, y, z);
        if (i === 0) {
          hx = x;
          hy = y;
          hz = z;
        }
      }
      pos.needsUpdate = true;
      if (this._trailHead) {
        this._trailHead.position.set(hx, hy, hz + 0.12);
        this._trailHead.material.opacity =
          0.8 + 0.2 * Math.sin(time * 4.2);
        this._trailHead.scale.setScalar(1.3 + 0.28 * Math.sin(time * 3.4));
      }
    }

    _buildStarRiver() {
      const items = [];
      const add = (x, y, z, r, g, b, size, bright, glint, extra) => {
        items.push({
          x, y, z, r, g, b, size, bright, glint,
          bY: y,
          bZ: z,
          phase: Math.random() * TAU,
          speed: extra.speed,
          amp: extra.amp,
          freq: extra.freq,
          wave: extra.wave,
          x0: x,
        });
      };
      const cyan = new THREE.Color(0.18, 0.82, 1.0);
      const blue = new THREE.Color(0.08, 0.36, 1.0);
      const white = new THREE.Color(0.88, 0.98, 1.0);
      const gold = new THREE.Color(1.0, 0.84, 0.5);

      // 宽星带的底层微尘
      for (let i = 0; i < 760; i++) {
        const x = -14 + Math.random() * 28;
        const y = -7.35 + (Math.random() - 0.5) * 2.5;
        const z = (Math.random() - 0.5) * 0.22;
        const b = 0.22 + Math.random() * 0.65;
        const c = cyan.clone().lerp(blue, Math.random() * 0.7);
        add(
          x, y, z,
          c.r * b, c.g * b, c.b * b,
          0.035 + Math.random() * 0.075,
          0.45 + Math.random() * 0.55,
          Math.random() < 0.025 ? 1 : 0,
          {
            speed: 0.1 + Math.random() * 0.28,
            amp: 0.16 + Math.random() * 0.42,
            freq: 0.25 + Math.random() * 0.55,
            wave: 0.4 + Math.random() * 0.7,
          },
        );
      }

      // 三条横向流线，形成“时间长河”的流向
      const streams = [
        { y: -7.55, amp: 0.35, color: cyan, n: 180, speed: 0.28, freq: 0.55 },
        { y: -6.95, amp: 0.55, color: blue, n: 150, speed: 0.2, freq: 0.4 },
        { y: -8.0, amp: 0.42, color: white, n: 120, speed: 0.34, freq: 0.62 },
      ];
      for (const st of streams) {
        for (let i = 0; i < st.n; i++) {
          const x = -14 + (i / (st.n - 1)) * 28;
          const y = st.y + Math.sin(x * st.freq) * st.amp;
          const z = -0.02 + Math.sin(x * 0.4) * 0.04;
          const b = 0.45 + Math.random() * 0.55;
          add(
            x, y, z,
            st.color.r * b, st.color.g * b, st.color.b * b,
            0.06 + Math.random() * 0.08,
            0.85 + Math.random() * 0.35,
            i % 24 === 0 ? 1 : 0,
            {
              speed: st.speed + (Math.random() - 0.5) * 0.04,
              amp: st.amp,
              freq: st.freq,
              wave: 0.5,
            },
          );
        }
      }

      // 星河里较大的星芒
      for (let i = 0; i < 34; i++) {
        const x = -13 + Math.random() * 26;
        const y = -7.35 + (Math.random() - 0.5) * 2.3;
        const c = Math.random() < 0.16 ? gold : white;
        const b = 0.7 + Math.random() * 0.5;
        add(
          x, y, (Math.random() - 0.5) * 0.2,
          c.r * b, c.g * b, c.b * b,
          0.16 + Math.random() * 0.14,
          1.1,
          1,
          {
            speed: 0.1 + Math.random() * 0.25,
            amp: 0.2 + Math.random() * 0.4,
            freq: 0.35 + Math.random() * 0.4,
            wave: 0.6,
          },
        );
      }

      const mesh = makeLocalCloud(items, 1.38);
      this.group.add(mesh);
      this.pointMeshes.push(mesh);

      // 柔和的蓝色河流光雾，让星带从背景星空中浮出来
      const riverGlows = [];
      for (let i = 0; i < 26; i++) {
        const x = -13.5 + Math.random() * 27;
        const y = -7.35 + (Math.random() - 0.5) * 1.9;
        const color = i % 5 === 0 ? 0x9fe8ff : 0x2f7fff;
        const glow = makeGlowSprite(
          color,
          0.028 + Math.random() * 0.022,
          3.0 + Math.random() * 2.2,
        );
        glow.position.set(x, y, -0.18);
        this.group.add(glow);
        riverGlows.push(glow);
      }
      this._riverGlows = riverGlows;
      this._riverMesh = mesh;
      this._riverItems = items;
      this._riverT = 0;
      return { mesh, items };
    }

    _updateStarRiver(dt, time) {
      const mesh = this._riverMesh;
      if (!mesh) return;
      this._riverT += dt;
      const pos = mesh.geometry.attributes.position;
      const items = this._riverItems;
      const t = this._riverT;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const x = ((it.x0 + t * it.speed + 14) % 28) - 14;
        const y =
          it.bY +
          Math.sin(x * it.freq + t * it.wave + it.phase) * it.amp +
          Math.sin(x * 0.18 + t * 0.2 + it.phase * 0.7) * 0.08;
        const z = it.bZ + Math.sin(x * 0.5 + t * 0.5 + it.phase) * 0.035;
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;
    }

    _buildHand(len, width, color, sizeMul) {
      const items = [];
      const start = -0.85;
      const count = 90;
      for (let i = 0; i < count; i++) {
        const f = i / (count - 1);
        const rr = start + (len - start) * f;
        const tipSide = f > 0.5 ? (f - 0.5) / 0.5 : 0;
        const halfW = width * (0.9 - tipSide * 0.72) + 0.015;
        const rows = rr > 0 ? 3 : 2;
        for (let k = 0; k < rows; k++) {
          const off = rows > 1 ? (k / (rows - 1) - 0.5) * 2 : 0;
          const bright = 0.28 + f * 0.72;
          const w = 1 - Math.abs(off) * 0.28;
          items.push({
            x: off * halfW,
            y: rr,
            z: 0.05 + (Math.random() - 0.5) * 0.03,
            r: color[0] * bright * w,
            g: color[1] * bright * w,
            b: color[2] * bright * w,
            size: (0.11 + 0.09 * f) * sizeMul,
            bright: 0.6 + f * 0.4,
            glint: 0,
          });
        }
      }
      // 中心链状高光
      for (let i = 0; i < 14; i++) {
        const f = i / 13;
        const rr = start + (len - start) * f;
        items.push({
          x: 0,
          y: rr,
          z: 0.075,
          r: color[0],
          g: color[1],
          b: color[2],
          size: (0.14 + 0.07 * f) * sizeMul,
          bright: 1.2,
          glint: i % 4 === 0 ? 1 : 0,
        });
      }
      // 两侧细链
      for (let i = 0; i < 10; i++) {
        const f = i / 9;
        const rr = start + (len - start) * f;
        const halfW = width * (0.8 - f * 0.55);
        for (const side of [-1, 1]) {
          items.push({
            x: side * halfW,
            y: rr,
            z: 0.06,
            r: color[0] * 0.8,
            g: color[1] * 0.8,
            b: color[2] * 0.8,
            size: 0.055 * sizeMul,
            bright: 0.8,
          });
        }
      }
      // 配重尾
      for (let i = 0; i < 6; i++) {
        const rr = start - (i / 5) * 0.55;
        items.push({
          x: 0,
          y: rr,
          z: 0.05,
          r: color[0] * 0.72,
          g: color[1] * 0.72,
          b: color[2] * 0.72,
          size: (0.09 + i * 0.012) * sizeMul,
          bright: 0.8,
          glint: i === 5 ? 1 : 0,
        });
      }

      // 尖端亮点
      for (let k = 0; k < 3; k++) {
        items.push({
          x: (Math.random() - 0.5) * width * 0.5,
          y: len + (Math.random() - 0.5) * 0.05,
          z: 0.08,
          r: color[0],
          g: color[1],
          b: color[2],
          size: 0.16 * sizeMul,
          bright: 1.1,
          glint: 1,
        });
      }
      const mesh = makeLocalCloud(items, 1);
      this.pointMeshes.push(mesh);
      return mesh;
    }

    _makeTip(color, opacity, y) {
      const sp = makeGlowSprite(color, opacity, 0.95);
      sp.position.set(0, y, 0.12);
      return sp;
    }

    _buildProgressRing() {
      const N = 320;
      const items = [];
      const cA = new THREE.Color(0x59d8ff);
      const cB = new THREE.Color(0xffc76b);
      const c = new THREE.Color();
      for (let i = 0; i < N; i++) {
        const f = i / (N - 1);
        const a = f * TAU;
        c.copy(cA).lerp(cB, f);
        const rr = R + 0.98;
        items.push({
          x: Math.sin(a) * rr,
          y: Math.cos(a) * rr,
          z: -0.02,
          r: c.r,
          g: c.g,
          b: c.b,
          size: 0.16 + (i % 8 === 0 ? 0.14 : 0),
          bright: 0.9,
          glint: i % 8 === 0 ? 1 : 0,
        });
      }
      const mesh = makeLocalCloud(items, 1);
      return { mesh, N, items };
    }

    // 真实时钟走时：从 11:59:55 走到 12:00:00
    // 秒针 5 秒扫过 5 格，分针/时针按真实比例缓慢移动，结束三针都回到 12
    updateCountdown(elapsed, total, time) {
      const p = clamp(elapsed / total, 0, 1);
      const tick = clamp(elapsed, 0, total);
      const secPos = 55 + tick; // 55 → 60 秒
      const minPos = 59 + secPos / 60; // 59:55 → 60:00
      const hourPos = 11 + (59 * 60 + secPos) / 3600; // 11:59:55 → 12:00
      const secAngle = ((secPos % 60) / 60) * TAU;
      const minAngle = ((minPos % 60) / 60) * TAU;
      const hourAngle = ((hourPos % 12) / 12) * TAU;
      this.secPivot.rotation.z = -secAngle;
      this.minPivot.rotation.z = -minAngle;
      this.hourPivot.rotation.z = -hourAngle;

      this.group.scale.setScalar(1.16 + Math.sin(p * Math.PI) * 0.03);
      this.hubGlow.scale.setScalar(1.8 + 0.28 * Math.sin(time * 4.2));
      this.tipSec.scale.setScalar(1.2 + 0.25 * Math.sin(time * 8));

      // 倒计时数字
      const idx = clamp(Math.floor(elapsed), 0, 4);
      const frac = clamp(elapsed - idx, 0, 1);
      if (idx !== this.lastDigit) {
        this.lastDigit = idx;
        this.digitSprite.material.map = this.digitTextures[idx];
        this.digitSprite.material.needsUpdate = true;
      }
      const pop = 1 + 0.22 * Math.exp(-frac * 7);
      this.digitSprite.scale.set(2.5 * pop, 2.5 * pop, 1);
      this.digitSprite.material.opacity =
        elapsed >= total ? 0 : 0.92 * (1 - 0.35 * Math.max(0, frac - 0.72) / 0.28);
      this.digitPulse.scale.setScalar(2.2 + frac * 3.4);
      this.digitPulse.material.opacity = 0.34 * Math.pow(1 - frac, 1.6);

      // 进度环：随时间从尾部熄灭，头部是一颗金色光点
      const remain = Math.max(0, Math.ceil(this.arc.N * (1 - p)));
      this.arc.mesh.geometry.setDrawRange(0, remain);
      if (remain > 0) {
        const head = this.arc.items[remain - 1];
        this.arcHead.position.set(head.x, head.y, 0.05);
        this.arcHead.material.opacity = 0.9;
        this.arcHead.scale.setScalar(0.95 + 0.25 * Math.sin(time * 6));
      } else {
        this.arcHead.material.opacity = 0;
      }

      if (elapsed >= total) {
        this.digitSprite.material.opacity = 0;
        this.digitPulse.material.opacity = 0;
      }
    }

    update(dt, time) {
      this.orbit.rotation.z += dt * 0.06;
      this._orbitMesh.material.uniforms.uTime.value = time;
      this._updateStarTrail(dt, time);
      this._updateStarRiver(dt, time);
    }

    // 收集当前所有可见粒子的世界坐标与颜色，供撕裂消散使用
    collect() {
      this.group.updateMatrixWorld(true);
      const out = [];
      const v = new THREE.Vector3();
      for (const mesh of this.pointMeshes) {
        const geo = mesh.geometry;
        const pos = geo.attributes.position;
        const col = geo.attributes.aColor;
        const draw = geo.drawRange;
        const n = Math.min(pos.count, draw.count === Infinity ? pos.count : draw.count);
        for (let i = 0; i < n; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
          out.push({
            x: v.x,
            y: v.y,
            z: v.z,
            r: col.getX(i),
            g: col.getY(i),
            b: col.getZ(i),
          });
        }
      }
      return out;
    }

    hide() {
      this.group.visible = false;
    }
  }

  const clockParticles = new ParticleClock();

  // ============================================================
  // 时钟粒子撕裂消散：速度梯度 + 摩擦 + 切向旋涡 + 拖尾
  // ============================================================
  class ParticleDissolve {
    constructor() {
      this.cloud = new GlowCloud(18000, 0.24, 1.0);
      this.particles = [];
      this.alive = false;
      this.age = 0;
      this.flash = null;
    }

    start(list) {
      const center = new THREE.Vector3(-0.3, 0.35, 0);
      this.center = center;
      this.particles.length = 0;
      this.age = 0;

      const cold = { r: 0.32, g: 0.55, b: 1.0 };
      for (const o of list) {
        const dx = o.x - center.x;
        const dy = o.y - center.y;
        const dist = Math.hypot(dx, dy) || 1;
        const nx = dx / dist;
        const ny = dy / dist;
        // 平方根式速度梯度：多数粒子低速滞留，少数高速撕开
        const base = 0.5 + Math.pow(Math.random(), 2.1) * 5.8;
        const radial = base * (0.55 + dist / 7.2);
        const swirl = (Math.random() - 0.5) * 2.6;
        // 指针/中心轴粒子集中在一条竖线上，额外给它们横向踢散
        const kick = (Math.random() - 0.5) * (Math.abs(dx) < 0.9 ? 5.2 : 1.4);
        this.particles.push({
          x: o.x + (Math.random() - 0.5) * 0.25,
          y: o.y + (Math.random() - 0.5) * 0.25,
          z: o.z + (Math.random() - 0.5) * 0.2,
          vx: nx * radial - ny * swirl + kick - 0.35,
          vy: ny * radial + nx * swirl + (Math.random() - 0.5) * 1.8 + 0.25,
          vz: (Math.random() - 0.5) * 1.8,
          r: o.r,
          g: o.g,
          b: o.b,
          size: 0.95 + Math.random() * 1.7,
          life: 1,
          decay: 0.2 + Math.random() * 0.24,
          phase: Math.random() * TAU,
          spark: Math.random() < 0.06,
          cold,
        });
      }

      // 冲击环：从表盘中心向外炸开的一圈白色粒子
      for (let i = 0; i < 260; i++) {
        const a = (i / 260) * TAU + Math.random() * 0.04;
        const sp = 5.6 + Math.random() * 2.4;
        const b = 0.8 + Math.random() * 0.2;
        this.particles.push({
          x: center.x + Math.cos(a) * 0.4,
          y: center.y + Math.sin(a) * 0.4,
          z: (Math.random() - 0.5) * 0.4,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          vz: 0,
          r: 0.72 * b,
          g: 0.9 * b,
          b: 1.0 * b,
          size: 1.8 + Math.random() * 1.2,
          life: 1,
          decay: 0.75 + Math.random() * 0.3,
          phase: Math.random() * TAU,
          spark: true,
          cold,
        });
      }

      // 中心闪光
      this.flash = makeGlowSprite(0xbfeaff, 0.95, 5);
      this.flash.position.set(center.x, center.y, 0.4);
      scene.add(this.flash);
      this.alive = true;
    }

    update(dt, time) {
      if (!this.alive) return;
      this.age += dt;
      // 撕裂效果只持续约 3 秒，之后彻底收尾，避免残影留在后续画面
      if (this.age > 3.2) {
        this.particles.length = 0;
        this.cloud.begin();
        this.cloud.end();
        this.cloud.mesh.visible = false;
        this.alive = false;
        if (this.flash) {
          scene.remove(this.flash);
          this.flash.material.dispose();
          this.flash = null;
        }
        return;
      }

      if (this.flash) {
        const f = clamp(this.age / 1.25, 0, 1);
        this.flash.scale.setScalar(5 + f * 34);
        this.flash.material.opacity = 0.95 * (1 - f) * (1 - f);
        if (f >= 1) {
          scene.remove(this.flash);
          this.flash.material.dispose();
          this.flash = null;
        }
      }

      let w = 0;
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const fr = Math.pow(0.985, dt * 60);
        p.vx *= fr;
        p.vy *= fr;
        p.vz *= 0.985;
        p.vy += 0.12 * dt;
        p.life -= p.decay * dt;
        if (p.life > 0) {
          this.particles[w++] = p;
        }
      }
      this.particles.length = w;

      const c = this.cloud;
      c.begin();
      for (const p of this.particles) {
        const a = clamp(p.life, 0, 1);
        const cool = 1 - a;
        const r = lerp(p.r, p.cold.r, cool * 0.8);
        const g = lerp(p.g, p.cold.g, cool * 0.8);
        const b = lerp(p.b, p.cold.b, cool * 0.8);
        // 沿速度方向补 3 个拖尾点，形成被撕开的细长光丝
        const backScale = 0.075 * (p.spark ? 1.7 : 1);
        for (let k = 0; k < 3; k++) {
          const back = k * backScale;
          const fade = a * (1 - k * 0.3);
          const tw = 0.78 + 0.22 * Math.sin(time * 3 + p.phase);
          c.add(
            p.x - p.vx * back,
            p.y - p.vy * back,
            p.z - p.vz * back,
            r * fade * tw,
            g * fade * tw,
            b * fade * tw,
            p.size * (1 - k * 0.18),
            1.0,
            p.spark && k === 0 ? 1 : 0,
          );
        }
      }
      c.end();

      if (this.particles.length === 0) {
        this.alive = false;
        this.cloud.mesh.visible = false;
      }
    }
  }

  const clockDissolve = new ParticleDissolve();

  // ============================================================
  // 阶段 0 / 1：倒计时 → 消散（流星与女孩由 meteor.js 接管）
  // ============================================================
  function update(dt, time) {
    // ---- 阶段 0：粒子时钟倒计时 ----
    if (state.phase === PHASE.CLOCK_COUNTDOWN) {
      state.cameraTarget.set(0, 0, 36);
      state.lookTarget.set(0, 0, 0);
      clockParticles.update(dt, time);
      clockParticles.updateCountdown(state.phaseTime, 5, time);
      if (state.phaseTime >= 5 && assets.ready) {
        // 消散前把指针精确归位到 12 点整，再按此姿态收集粒子
        clockParticles.updateCountdown(5, 5, time);
        clockDissolve.start(clockParticles.collect());
        clockParticles.hide();
        gotoPhase(PHASE.CLOCK_TO_METEOR);
      }
    }

    // ---- 阶段 1 之后：消散粒子继续演算，避免冻结在画面里 ----
    if (clockDissolve.alive) clockDissolve.update(dt, time);

    if (state.phase === PHASE.CLOCK_TO_METEOR) {
      state.cameraTarget.set(-1.4, 0.6, 38);
      state.lookTarget.set(-1.8, 0.2, 0);
    }
  }

  return { update, clockParticles, clockDissolve };
}
