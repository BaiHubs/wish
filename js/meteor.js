// meteor.js —— 流星雨与许愿女孩（含「愿遇星流」文字段落）
import * as THREE from "three";

export function createMeteorScene(ctx) {
  const { scene, state, PHASE, gotoPhase, assets, scenes } = ctx;
  const { clamp, lerp, GlowCloud, GatherPoints, fadeOut } = ctx.fx;

  // ============================================================
  // 许愿女孩（粒子剪影 · 侧面 · 合掌许愿）
  // ============================================================
  function sampleGirlPoints(n) {
    const out = [];
    const rnd = (a, b) => a + Math.random() * (b - a);
    const disk = (cx, cy, r, cnt) => {
      for (let i = 0; i < cnt; i++) {
        const a = Math.random() * Math.PI * 2,
          rr = Math.sqrt(Math.random()) * r;
        out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
      }
    };
    const seg = (x0, y0, x1, y1, w, cnt) => {
      for (let i = 0; i < cnt; i++) {
        const f = Math.random();
        const px = x0 + (x1 - x0) * f,
          py = y0 + (y1 - y0) * f;
        const nx = -(y1 - y0),
          ny = x1 - x0;
        const L = Math.hypot(nx, ny) || 1;
        const o = (Math.random() - 0.5) * w;
        out.push([px + (nx / L) * o, py + (ny / L) * o]);
      }
    };
    const tri = (ax, ay, bx, by, cx, cy, cnt) => {
      for (let i = 0; i < cnt; i++) {
        let u = Math.random(),
          v = Math.random();
        if (u + v > 1) {
          u = 1 - u;
          v = 1 - v;
        }
        const w2 = 1 - u - v;
        out.push([ax * w2 + bx * u + cx * v, ay * w2 + by * u + cy * v]);
      }
    };

    disk(0.15, 3.55, 0.55, Math.floor(n * 0.14)); // 头
    disk(-0.12, 3.66, 0.44, Math.floor(n * 0.08)); // 发顶
    seg(-0.28, 3.3, -0.5, 2.15, 0.42, Math.floor(n * 0.07)); // 脑后长发
    seg(0.08, 3.02, 0.12, 2.8, 0.16, Math.floor(n * 0.02)); // 脖颈
    seg(0.1, 2.95, 0.72, 2.35, 0.22, Math.floor(n * 0.06)); // 上臂
    seg(0.72, 2.35, 1.02, 3.08, 0.19, Math.floor(n * 0.05)); // 前臂
    disk(1.04, 3.18, 0.22, Math.floor(n * 0.05)); // 合掌双手
    disk(-0.05, 0.08, 0.3, Math.floor(n * 0.03)); // 前脚
    disk(0.45, 0.06, 0.26, Math.floor(n * 0.02)); // 后脚

    for (let i = 0; i < Math.floor(n * 0.13); i++) {
      // 躯干
      const f = Math.random();
      const yy = 1.95 + f * 1.1;
      const hw = 0.3 + (1 - f) * 0.12;
      out.push([rnd(-hw + 0.05, hw + 0.05), yy]);
    }
    tri(0.05, 2.1, -1.35, 0.02, 1.05, 0.02, Math.floor(n * 0.33)); // 裙摆(后长前短)
    return out;
  }

  class GirlSilhouette {
    constructor() {
      this.cloud = new GlowCloud(3200, 0.17, 1.0);
      this.opacity = 0;
      this.targetOpacity = 0;
      this.gather = 0;
      this.active = false;
      const offX = -7.4,
        offY = -6.2,
        scale = 1.4;
      const raw = sampleGirlPoints(2200);
      this.particles = raw.map((pt) => {
        const tx = pt[0] * scale + offX;
        const ty = pt[1] * scale + offY;
        const tz = (Math.random() - 0.5) * 0.6;
        return {
          tx,
          ty,
          tz,
          now: new THREE.Vector3(
            tx + (Math.random() - 0.5) * 40,
            ty + (Math.random() - 0.5) * 24,
            tz + (Math.random() - 0.5) * 10,
          ),
          phase: Math.random() * Math.PI * 2,
        };
      });
    }
    show() {
      this.active = true;
      this.targetOpacity = 0.95;
      this.gather = 0;
    }
    hide() {
      this.targetOpacity = 0;
    }
    update(dt, time) {
      if (!this.active) {
        this.cloud.mesh.visible = false;
        return;
      }
      this.opacity = lerp(
        this.opacity,
        this.targetOpacity,
        1 - Math.pow(0.0025, dt),
      );
      if (this.gather < 1) this.gather = Math.min(1, this.gather + dt * 0.55);
      const gk = clamp(this.gather * 1.7, 0, 1);
      const c = this.cloud;
      c.begin();
      const col = [0.82, 0.92, 1.0];
      for (const p of this.particles) {
        p.now.x = lerp(p.now.x, p.tx, gk * 0.32);
        p.now.y = lerp(p.now.y, p.ty, gk * 0.32);
        p.now.z = lerp(p.now.z, p.tz, gk * 0.32);
        const tw = 0.72 + 0.28 * Math.sin(time * 2.2 + p.phase);
        const a = this.opacity * tw;
        c.add(
          p.now.x,
          p.now.y,
          p.now.z,
          col[0] * a,
          col[1] * a,
          col[2] * a,
        );
      }
      c.end();
      if (this.opacity < 0.01 && this.targetOpacity === 0) this.active = false;
    }
  }

  const girl = new GirlSilhouette();

  // ============================================================
  // 流星雨（统一约 58° 的倾角：右上 → 左下，与女孩的视线一致）
  // ============================================================
  const METEOR_ANGLE = (58 * Math.PI) / 180;

  class Meteor {
    constructor() {
      this.reset();
    }
    reset() {
      const length = 30 + Math.random() * 16;
      this.start = new THREE.Vector3(
        6 + Math.random() * 30,
        14 + Math.random() * 10,
        (Math.random() - 0.5) * 14,
      );
      this.end = new THREE.Vector3(
        this.start.x - Math.cos(METEOR_ANGLE) * length,
        this.start.y - Math.sin(METEOR_ANGLE) * length,
        this.start.z + (Math.random() - 0.5) * 4,
      );
      this.dir = this.end.clone().sub(this.start).normalize();
      this.progress = Math.random() * 0.4;
      this.speed = 0.24 + Math.random() * 0.16;
      this.life = 1;
      this.trailLength = 4 + Math.random() * 2.4;
      // 少量暖色流星点缀，其余保持冷白蓝
      const warm = Math.random() < 0.25;
      this.tint = warm
        ? { r: 1.0, g: 0.9, b: 0.72 }
        : { r: 0.82, g: 0.93, b: 1.0 };
      this.active = true;
    }
    update(dt) {
      if (!this.active) return;
      this.progress += this.speed * dt;
      this.life = 1 - clamp(this.progress, 0, 1);
      if (this.progress >= 1) this.active = false;
    }
  }

  const meteors = [];
  for (let i = 0; i < 46; i++) meteors.push(new Meteor());
  const meteorCloud = new GlowCloud(4200, 0.2, 0.95);

  const TRAIL_SAMPLES = 56;

  // 尾迹按固定世界长度绘制，不随帧率变化（高刷屏上也能保持长长的流星线）
  function renderMeteorField() {
    meteorCloud.begin();
    for (const m of meteors) {
      if (!m.active) continue;
      const head = m.start
        .clone()
        .lerp(m.end, clamp(m.progress, 0, 1));
      const dir = m.dir;
      const len = m.trailLength;
      const glow = 0.4 + m.life * 0.6;

      for (let i = 0; i < TRAIL_SAMPLES; i++) {
        const f = i / (TRAIL_SAMPLES - 1);
        const fade = Math.pow(1 - f, 1.5);
        const b = fade * glow;
        meteorCloud.add(
          head.x - dir.x * f * len,
          head.y - dir.y * f * len,
          head.z - dir.z * f * len,
          b * m.tint.r,
          b * m.tint.g,
          b * m.tint.b,
        );
      }
      // 叠几层亮点头部，让流星前段更亮
      for (let k = 0; k < 3; k++) {
        meteorCloud.add(head.x, head.y, head.z, 1.0, 1.0, 1.0);
      }
    }
    meteorCloud.end();
  }

  function updateMeteorField(dt, spawnChance) {
    const spawn = clamp(spawnChance * 60 * dt, 0, 1);
    for (const m of meteors) {
      if (!m.active && Math.random() < spawn) m.reset();
      m.update(dt);
    }
    renderMeteorField();
  }

  let text0Gather = null;

  // ============================================================
  // 阶段 1 / 2：流星入场 → 女孩许愿 +「愿遇星流」
  // 阶段 3 ~ 5：女孩与流星作为背景继续存在
  // ============================================================
  function update(dt, time) {
    // ---- 阶段 1：时钟粒子缓缓消散 → 流星入场 ----
    if (state.phase === PHASE.CLOCK_TO_METEOR) {
      updateMeteorField(dt, 0.08);
      if (state.phaseTime >= 2.4) {
        girl.show();
        text0Gather = new GatherPoints({
          targetPoints: assets.text[0],
          offsetX: 0,
          offsetY: -7.4,
          color: 0xbfe4ff,
          size: 0.12,
          opacity: 0.92,
          startFrom: "random",
        });
        text0Gather.init();
        gotoPhase(PHASE.METEOR_GIRL_POEM);
      }
    }

    // ---- 阶段 2：流星雨 + 女孩许愿 + 愿遇星流 ----
    if (state.phase === PHASE.METEOR_GIRL_POEM) {
      girl.update(dt, time);
      updateMeteorField(dt, 0.08);
      if (text0Gather) text0Gather.update(dt);
      state.cameraTarget.set(-1.6, 0.8, 36);
      state.lookTarget.set(-1.4, 0.6, 0);
      if (state.phaseTime >= 4.2) {
        if (text0Gather) {
          fadeOut(text0Gather);
          text0Gather = null;
        }
        scenes.butterfly.enter();
        gotoPhase(PHASE.FLOWER_AND_FLOWER_TEXT);
      }
    }

    // ---- 阶段 3 ~ 5：繁花 / 蝴蝶段落中，女孩与流星继续飘动 ----
    if (
      state.phase >= PHASE.FLOWER_AND_FLOWER_TEXT &&
      state.phase <= PHASE.BUTTERFLY_AND_BUTTERFLY_TEXT
    ) {
      const spawnChance =
        state.phase === PHASE.FLOWER_AND_FLOWER_TEXT
          ? 0.04
          : state.phase === PHASE.GIRL_TO_BUTTERFLY
            ? 0.03
            : 0.02;
      girl.update(dt, time);
      updateMeteorField(dt, spawnChance);
    }
  }

  return {
    update,
    hideGirl() {
      girl.hide();
    },
    hide() {
      meteorCloud.mesh.visible = false;
    },
  };
}
