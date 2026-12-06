// fireworks.js —— 漫天烟花与结尾祝福「烟火漫空，节日快乐」
import * as THREE from "three";

export function createFireworkScene(ctx) {
  const { state, PHASE, gotoPhase, assets, scenes } = ctx;
  const { clamp, GlowCloud, GatherPoints } = ctx.fx;

  // ============================================================
  // 漫天烟花（发光粒子 · 多色 · 升空拖尾 + 球形爆散余烬）
  // ============================================================
  const FW_PALETTE = [
    [1.0, 0.78, 0.28],
    [1.0, 0.36, 0.62],
    [0.32, 0.8, 1.0],
    [0.68, 0.5, 1.0],
    [1.0, 1.0, 1.0],
  ];

  class Firework {
    constructor() {
      this.exploded = false;
      this.particles = [];
      this.start = new THREE.Vector3(
        (Math.random() - 0.5) * 16,
        -13,
        (Math.random() - 0.5) * 6,
      );
      this.end = new THREE.Vector3(
        this.start.x + (Math.random() - 0.5) * 4,
        2 + Math.random() * 7,
        this.start.z + (Math.random() - 0.5) * 3,
      );
      this.progress = 0;
      this.speed = 0.55 + Math.random() * 0.25;
      const base = FW_PALETTE[Math.floor(Math.random() * FW_PALETTE.length)];
      this.color = new THREE.Vector3(base[0], base[1], base[2]);
      this.alive = true;
      this.launchTrail = [];
      this.flash = 0;
    }
    update(dt) {
      if (!this.alive) return;
      if (!this.exploded) {
        this.progress += this.speed * dt;
        const head = this.start
          .clone()
          .lerp(this.end, clamp(this.progress, 0, 1));
        this.launchTrail.push(head.clone());
        if (this.launchTrail.length > 8) this.launchTrail.shift();
        if (this.progress >= 1) {
          this.exploded = true;
          this.flash = 1;
          this.explode();
        }
      } else {
        for (const p of this.particles) {
          p.position.add(p.velocity.clone().multiplyScalar(dt * 7));
          p.velocity.multiplyScalar(Math.pow(0.982, dt * 60));
          p.velocity.y -= 2.2 * dt;
          p.life -= dt * 0.66;
          this.flash = Math.max(0, this.flash - dt * 3.2);
        }
        this.particles = this.particles.filter((p) => p.life > 0);
        if (this.particles.length === 0) this.alive = false;
      }
    }
    explode() {
      const count = 220;
      for (let i = 0; i < count; i++) {
        const u = Math.random() * Math.PI * 2;
        const v = Math.acos(2 * Math.random() - 1);
        const spd = 1.4 + Math.random() * 2.4;
        const dir = new THREE.Vector3(
          Math.sin(v) * Math.cos(u),
          Math.cos(v),
          Math.sin(v) * Math.sin(u) * 0.5,
        );
        this.particles.push({
          position: this.end.clone(),
          velocity: dir.multiplyScalar(spd),
          life: 1,
          spark: Math.random() < 0.14,
        });
      }
    }
  }

  let fireworks = [];
  const fireworkCloud = new GlowCloud(14000, 0.23, 1.0);

  function renderFireworkField() {
    fireworkCloud.begin();
    for (const fw of fireworks) {
      if (!fw.exploded) {
        const t = fw.launchTrail,
          L = t.length;
        for (let i = 0; i < L; i++) {
          const f = L > 1 ? i / (L - 1) : 1;
          const b = 0.25 + f * 0.75;
          fireworkCloud.add(
            t[i].x,
            t[i].y,
            t[i].z,
            b * 1.0,
            b * 0.95,
            b * 0.8,
          );
        }
      } else {
        const c = fw.color;
        for (const p of fw.particles) {
          const a = clamp(p.life, 0, 1);
          let w = Math.pow(a, 0.65) * 0.9;
          if (p.spark)
            w *=
              0.55 +
              0.45 * Math.sin(p.position.x * 18 + p.position.y * 18 + a * 40);
          // 沿速度方向补几个拖尾点，让爆散更像一束束划过的光
          for (let k = 0; k < 4; k++) {
            const back = k * 0.075;
            const kk = w * (1 - k * 0.22);
            fireworkCloud.add(
              p.position.x - p.velocity.x * back,
              p.position.y - p.velocity.y * back,
              p.position.z - p.velocity.z * back,
              c.x * kk,
              c.y * kk,
              c.z * kk,
            );
          }
        }
        // 爆炸瞬间的中心闪光
        if (fw.flash > 0.01) {
          const fl = fw.flash;
          for (let k = 0; k < 12; k++) {
            fireworkCloud.add(
              fw.end.x + (Math.random() - 0.5) * 0.16,
              fw.end.y + (Math.random() - 0.5) * 0.16,
              fw.end.z + (Math.random() - 0.5) * 0.16,
              c.x * fl,
              c.y * fl,
              c.z * fl,
            );
          }
        }
      }
    }
    fireworkCloud.end();
  }

  let text3Gather = null;
  let spawnTimer = 0;

  // ============================================================
  // 阶段 6 / 7：整体安静消散 → 漫天烟花 + 节日快乐
  // ============================================================
  function update(dt) {
    // ---- 阶段 6：整体安静消散 ----
    if (state.phase === PHASE.ALL_TO_SILENCE) {
      scenes.meteor.hide();
      state.cameraTarget.set(0, 0, 36);
      state.lookTarget.set(0, 0, 0);
      if (state.phaseTime >= 2.4) {
        text3Gather = new GatherPoints({
          targetPoints: assets.text[3],
          offsetX: 0,
          offsetY: -4.2,
          color: 0xffcf7a,
          size: 0.13,
          opacity: 0.92,
          startFrom: "random",
        });
        text3Gather.init();
        gotoPhase(PHASE.FIREWORK_AND_FIREWORK_TEXT);
      }
    }

    // ---- 阶段 7：漫天烟花 + 节日快乐 ----
    if (state.phase === PHASE.FIREWORK_AND_FIREWORK_TEXT) {
      scenes.meteor.hide();
      // 按时间间隔升空，避免高刷屏上烟花数量失控
      spawnTimer += dt;
      if (spawnTimer >= 0.3) {
        spawnTimer = 0;
        fireworks.push(new Firework());
      }
      for (const fw of fireworks) fw.update(dt);
      fireworks = fireworks.filter((fw) => fw.alive);
      renderFireworkField();
      if (text3Gather) text3Gather.update(dt);
      state.cameraTarget.set(0, 1.4, 32);
      state.lookTarget.set(0, 0.8, 0);
    }
  }

  return { update };
}
