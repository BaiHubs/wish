// clock.js —— 粒子时钟倒计时，以及倒计时结束后的粒子消散
import * as THREE from "three";

export function createClockScene(ctx) {
  const { scene, state, PHASE, gotoPhase, assets } = ctx;
  const { clamp, GlowCloud, makeGlowMaterial } = ctx.fx;

  // ============================================================
  // 粒子时钟（倒计时 · 指针归位12）
  // ============================================================
  class ParticleClock {
    constructor() {
      this.group = new THREE.Group();
      this.group.position.set(-0.3, 0.4, 0);
      this.group.frustumCulled = false;
      scene.add(this.group);

      this.face = this._buildFace();

      this.hourPivot = new THREE.Group();
      this.minPivot = new THREE.Group();
      this.secPivot = new THREE.Group();
      this.hourHand = this._buildHand(9, 2.2, 0.6, [1.0, 0.83, 0.42], 0.28);
      this.minHand = this._buildHand(12, 3.2, 0.6, [1.0, 0.62, 0.26], 0.24);
      this.secHand = this._buildHand(15, 3.9, 0.5, [0.42, 0.86, 1.0], 0.2);
      this.hourPivot.add(this.hourHand);
      this.minPivot.add(this.minHand);
      this.secPivot.add(this.secHand);
      this.group.add(this.hourPivot, this.minPivot, this.secPivot);

      const cgeo = new THREE.BufferGeometry();
      cgeo.setAttribute(
        "position",
        new THREE.BufferAttribute(new Float32Array([0, 0, 0]), 3),
      );
      cgeo.setAttribute(
        "color",
        new THREE.BufferAttribute(new Float32Array([1, 1, 1]), 3),
      );
      this.center = new THREE.Points(cgeo, makeGlowMaterial(0.7, 1.0));
      this.center.frustumCulled = false;
      this.group.add(this.center);
    }

    _buildFace() {
      const pts = [],
        cols = [];
      const N = 420;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        pts.push(
          Math.cos(a) * 6.2,
          Math.sin(a) * 6.2,
          (Math.random() - 0.5) * 0.1,
        );
        cols.push(0.37, 0.72, 1.0);
      }
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2 + Math.PI / 2;
        const isHour = i % 5 === 0;
        const m = isHour ? 3 : 1;
        for (let k = 0; k < m; k++) {
          const rad = 5.45 - k * 0.28;
          pts.push(Math.cos(a) * rad, Math.sin(a) * rad, 0);
          if (isHour) cols.push(0.86, 0.94, 1.0);
          else cols.push(0.5, 0.72, 0.92);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        "position",
        new THREE.BufferAttribute(new Float32Array(pts), 3),
      );
      geo.setAttribute(
        "color",
        new THREE.BufferAttribute(new Float32Array(cols), 3),
      );
      const mesh = new THREE.Points(geo, makeGlowMaterial(0.17, 0.95));
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    }

    _buildHand(count, len, inner, col, size) {
      const pts = [],
        cols = [];
      for (let i = 0; i < count; i++) {
        const f = count > 1 ? i / (count - 1) : 0;
        const r = inner + f * (len - inner);
        pts.push(0, r, 0);
        const w = 1 - f * 0.2;
        cols.push(col[0] * w, col[1] * w, col[2] * w);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        "position",
        new THREE.BufferAttribute(new Float32Array(pts), 3),
      );
      geo.setAttribute(
        "color",
        new THREE.BufferAttribute(new Float32Array(cols), 3),
      );
      const mesh = new THREE.Points(geo, makeGlowMaterial(size, 0.95));
      mesh.frustumCulled = false;
      return mesh;
    }

    updateCountdown(elapsed, total) {
      const p = clamp(elapsed / total, 0, 1);
      // 秒针每秒整圈（5秒整5圈），分针/时针各整一圈 → 结束精确指向12（rotation=0）
      this.secPivot.rotation.z = -elapsed * Math.PI * 2;
      this.minPivot.rotation.z = -p * Math.PI * 2;
      this.hourPivot.rotation.z = -p * Math.PI * 2;
      this.group.scale.setScalar(1 + Math.sin(p * Math.PI) * 0.03);
    }

    hide() {
      this.group.visible = false;
    }

    collect() {
      this.group.updateMatrixWorld(true);
      const out = [];
      const v = new THREE.Vector3();
      const push = (mesh) => {
        const arr = mesh.geometry.attributes.position.array;
        const carr = mesh.geometry.attributes.color.array;
        const mat = mesh.matrixWorld;
        for (let i = 0; i < arr.length / 3; i++) {
          v.set(arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]).applyMatrix4(mat);
          out.push({
            x: v.x,
            y: v.y,
            z: v.z,
            r: carr[i * 3],
            g: carr[i * 3 + 1],
            b: carr[i * 3 + 2],
          });
        }
      };
      push(this.face);
      push(this.hourHand);
      push(this.minHand);
      push(this.secHand);
      push(this.center);
      return out;
    }
  }

  const clockParticles = new ParticleClock();

  // ============================================================
  // 时钟粒子缓缓消散
  // ============================================================
  class ParticleDissolve {
    constructor() {
      this.cloud = new GlowCloud(3200, 0.19, 0.95);
      this.particles = [];
      this.alive = false;
    }
    start(list) {
      this.particles = list.map((o) => ({
        x: o.x,
        y: o.y,
        z: o.z,
        vx: (Math.random() - 0.5) * 0.9,
        vy: 0.4 + Math.random() * 0.8,
        vz: (Math.random() - 0.5) * 0.5,
        r: o.r,
        g: o.g,
        b: o.b,
        life: 1,
      }));
      this.alive = true;
    }
    update(dt) {
      if (!this.alive) return;
      for (const p of this.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vx *= 0.985;
        p.vy *= 0.992;
        p.life -= dt * 0.4;
      }
      this.particles = this.particles.filter((p) => p.life > 0);
      const c = this.cloud;
      c.begin();
      for (const p of this.particles) {
        const a = clamp(p.life, 0, 1);
        c.add(p.x, p.y, p.z, p.r * a, p.g * a, p.b * a);
      }
      c.end();
      if (this.particles.length === 0) this.alive = false;
    }
  }

  const clockDissolve = new ParticleDissolve();

  // ============================================================
  // 阶段 0 / 1：倒计时 → 消散（流星与女孩由 meteor.js 接管）
  // ============================================================
  function update(dt) {
    // ---- 阶段 0：粒子时钟倒计时 ----
    if (state.phase === PHASE.CLOCK_COUNTDOWN) {
      state.cameraTarget.set(0, 0, 38);
      state.lookTarget.set(0, 0, 0);
      clockParticles.updateCountdown(state.phaseTime, 5);
      if (state.phaseTime >= 5 && assets.ready) {
        // 消散前把指针精确归位到 12 点整，再按此姿态收集粒子
        clockParticles.updateCountdown(5, 5);
        clockDissolve.start(clockParticles.collect());
        clockParticles.hide();
        gotoPhase(PHASE.CLOCK_TO_METEOR);
      }
    }

    // ---- 阶段 1：时钟粒子缓缓消散 → 流星入场 ----
    if (state.phase === PHASE.CLOCK_TO_METEOR) {
      clockDissolve.update(dt);
      state.cameraTarget.set(-1.4, 0.6, 38);
      state.lookTarget.set(-1.8, 0.2, 0);
    }
  }

  return { update };
}
