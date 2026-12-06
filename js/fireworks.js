// fireworks.js —— 漫天烟花与结尾祝福「烟火漫空，节日快乐」
import * as THREE from "three";

export function createFireworkScene(ctx) {
  const { scene, state, PHASE, gotoPhase, assets, scenes, CONFIG } = ctx;
  const {
    clamp,
    GlowCloud,
    GatherPoints,
    makeGlowSprite,
    fadeOut,
  } = ctx.fx;

  const TAU = Math.PI * 2;
  const TRAIL_MAX = 10;

  // ============================================================
  // 对象池：预分配粒子，动画循环中只 acquire / release
  // ============================================================
  const FW = {
    poolSize: 12000,
    rocketPool: 24,
    gravity: 3.15,
    airResistance: 0.967,
  };

  class ParticlePool {
    constructor(size) {
      this.items = new Array(size);
      this.free = new Array(size);
      for (let i = 0; i < size; i++) {
        this.items[i] = {
          __i: i,
          active: false,
          x: 0,
          y: 0,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          life: 0,
          decay: 0,
          size: 0.15,
          bright: 1,
          r: 1,
          g: 1,
          b: 1,
          spark: false,
          glint: 0,
          long: false,
          twPhase: Math.random() * TAU,
          twSpeed: 3 + Math.random() * 8,
          crackle: false,
          crackled: false,
          hist: new Float32Array(TRAIL_MAX * 3),
          head: 0,
          count: 0,
        };
        this.free[i] = i;
      }
    }

    acquire() {
      if (!this.free.length) return null;
      const p = this.items[this.free.pop()];
      p.active = true;
      p.head = 0;
      p.count = 0;
      return p;
    }

    release(p) {
      if (!p.active) return;
      p.active = false;
      this.free.push(p.__i);
    }
  }

  const pool = new ParticlePool(FW.poolSize);

  function spawnParticle(
    x,
    y,
    z,
    vx,
    vy,
    vz,
    life,
    decay,
    size,
    bright,
    color,
    spark,
    glint,
    long,
  ) {
    const p = pool.acquire();
    if (!p) return null;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.decay = decay;
    p.size = size;
    p.bright = bright;
    p.r = color.r;
    p.g = color.g;
    p.b = color.b;
    p.spark = !!spark;
    p.glint = glint || 0;
    p.long = !!long;
    p.twPhase = Math.random() * TAU;
    p.twSpeed = 3 + Math.random() * 8;
    p.crackle = !!spark && Math.random() < 0.38;
    p.crackled = false;
    p.hist[0] = x;
    p.hist[1] = y;
    p.hist[2] = z;
    p.head = 1;
    p.count = 1;
    return p;
  }

  // ============================================================
  // 颜色
  // ============================================================
  const PALETTE = [
    [1.0, 0.8, 0.34], // 金
    [1.0, 0.62, 0.28], // 橙金
    [1.0, 0.38, 0.6], // 珊瑚粉
    [1.0, 0.32, 0.72], // 玫红
    [0.4, 0.86, 1.0], // 冰蓝
    [0.68, 0.52, 1.0], // 紫罗兰
    [0.55, 1.0, 0.78], // 薄荷
    [1.0, 1.0, 1.0], // 白
  ];
  const WHITE = { r: 1, g: 1, b: 1 };

  function paletteColor(hex) {
    return { r: hex[0], g: hex[1], b: hex[2] };
  }

  // 主体颜色只从高饱和色板里取，白色留给核心和闪光
  const COLOR_INDEXES = [0, 1, 2, 3, 4, 5, 6];
  function pickPalette(preferWarm) {
    if (preferWarm && Math.random() < 0.72) {
      const warm = [0, 1, 2, 3];
      return paletteColor(PALETTE[warm[(Math.random() * warm.length) | 0]]);
    }
    return paletteColor(
      PALETTE[COLOR_INDEXES[(Math.random() * COLOR_INDEXES.length) | 0]],
    );
  }

  function pickTwoColors() {
    const i = (Math.random() * COLOR_INDEXES.length) | 0;
    let j = (i + 1 + ((Math.random() * (COLOR_INDEXES.length - 1)) | 0)) % COLOR_INDEXES.length;
    return [
      paletteColor(PALETTE[COLOR_INDEXES[i]]),
      paletteColor(PALETTE[COLOR_INDEXES[j]]),
    ];
  }

  function jitterColor(base, amt = 0.08) {
    return {
      r: clamp(base.r + (Math.random() - 0.5) * amt, 0, 1),
      g: clamp(base.g + (Math.random() - 0.5) * amt, 0, 1),
      b: clamp(base.b + (Math.random() - 0.5) * amt, 0, 1),
    };
  }

  // ============================================================
  // 爆散中心的大团柔光（对象池复用）
  // ============================================================
  const glowPool = [];
  for (let i = 0; i < 28; i++) {
    const sp = makeGlowSprite(0xffffff, 0, 3);
    sp.visible = false;
    scene.add(sp);
    glowPool.push({ sp, age: 1, duration: 0.62, active: false, power: 1 });
  }
  function takeGlow() {
    for (const g of glowPool) {
      if (!g.active) return g;
    }
    return null;
  }
  function flashAt(x, y, z, color) {
    const g = takeGlow();
    if (!g) return;
    g.active = true;
    g.age = 0;
    g.duration = 0.55 + Math.random() * 0.25;
    g.power = 0.8 + Math.random() * 0.5;
    g.sp.position.set(x, y, z);
    g.sp.material.color.setRGB(color.r, color.g, color.b);
    g.sp.material.opacity = 0;
    g.sp.scale.setScalar(2);
    g.sp.visible = true;
  }
  function updateGlows(dt) {
    for (const g of glowPool) {
      if (!g.active) continue;
      g.age += dt;
      const f = clamp(g.age / g.duration, 0, 1);
      g.sp.scale.setScalar((4 + f * 58) * g.power);
      g.sp.material.opacity = 1.0 * Math.pow(1 - f, 2.0);
      if (f >= 1) {
        g.active = false;
        g.sp.visible = false;
      }
    }
  }

  // 冲击波：比粒子环更快的一圈透明光环
  const shockPool = [];
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.94, 1.0, 64, 1),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    m.visible = false;
    scene.add(m);
    shockPool.push({ mesh: m, age: 0, duration: 0.62, active: false, power: 1 });
  }

  function shockAt(x, y, z, color) {
    for (const sh of shockPool) {
      if (sh.active) continue;
      sh.active = true;
      sh.age = 0;
      sh.duration = 0.42 + Math.random() * 0.12;
      sh.power = 0.9 + Math.random() * 0.5;
      sh.mesh.position.set(x, y, z);
      sh.mesh.material.color.setRGB(color.r, color.g, color.b);
      sh.mesh.material.opacity = 0;
      sh.mesh.scale.setScalar(0.5);
      sh.mesh.rotation.z = Math.random() * TAU;
      sh.mesh.visible = true;
      return;
    }
  }

  function updateShocks(dt) {
    for (const sh of shockPool) {
      if (!sh.active) continue;
      sh.age += dt;
      const f = clamp(sh.age / sh.duration, 0, 1);
      sh.mesh.scale.setScalar((0.5 + f * 9) * sh.power);
      sh.mesh.material.opacity = 0.22 * Math.pow(1 - f, 2.4);
      if (f >= 1) {
        sh.active = false;
        sh.mesh.visible = false;
      }
    }
  }

  // ============================================================
  // 烟花弹：升空 → 爆散
  // ============================================================
  const patterns = ["sphere", "chrysanthemum", "ring", "willow", "double", "palm"];

  class Firework {
    constructor() {
      this.active = false;
      this.hist = new Float32Array(24 * 3);
      this.head = 0;
      this.count = 0;
      this.pos = new THREE.Vector3();
      this.start = new THREE.Vector3();
      this.target = new THREE.Vector3();
      this.c1 = WHITE;
      this.c2 = WHITE;
      this.pattern = "sphere";
    }

    reset() {
      this.active = true;
      this.exploded = false;
      this.progress = 0;
      this.duration = 1.0 + Math.random() * 0.5;
      this.start.set(
        (Math.random() - 0.5) * 28,
        -17.5,
        (Math.random() - 0.5) * 9,
      );
      this.target.set(
        this.start.x + (Math.random() - 0.5) * 12,
        5 + Math.random() * 9,
        (Math.random() - 0.5) * 5,
      );
      const patternRoll = Math.random();
      this.pattern =
        patternRoll < 0.28
          ? "ring"
          : patternRoll < 0.5
            ? "chrysanthemum"
            : patternRoll < 0.68
              ? "double"
              : patternRoll < 0.84
                ? "palm"
                : "sphere";
      const pair = pickTwoColors();
      this.c1 = pair[0];
      this.c2 = pair[1];
      this.head = 0;
      this.count = 0;
      this.pos.copy(this.start);
      this.pushHist();
      this.trailPhase = Math.random() * TAU;
      this.sparkTimer = 0;
    }

    pushHist() {
      const i3 = this.head * 3;
      this.hist[i3] = this.pos.x;
      this.hist[i3 + 1] = this.pos.y;
      this.hist[i3 + 2] = this.pos.z;
      this.head = (this.head + 1) % 24;
      this.count = Math.min(24, this.count + 1);
    }

    update(dt) {
      if (!this.active || this.exploded) return;
      this.progress = Math.min(1, this.progress + dt / this.duration);
      const t = Math.pow(this.progress, 1.35);
      this.pos.lerpVectors(this.start, this.target, t);
      this.pushHist();

      // 升空时抖落的火星
      this.sparkTimer += dt;
      if (this.sparkTimer > 0.028) {
        this.sparkTimer = 0;
        const c = jitterColor(this.c1, 0.1);
        spawnParticle(
          this.pos.x + (Math.random() - 0.5) * 0.12,
          this.pos.y - 0.05,
          this.pos.z + (Math.random() - 0.5) * 0.12,
          (Math.random() - 0.5) * 0.4,
          -0.2 - Math.random() * 0.5,
          (Math.random() - 0.5) * 0.3,
          1,
          1.7 + Math.random() * 0.8,
          0.08 + Math.random() * 0.05,
          0.35,
          c,
          false,
          0,
          false,
        );
      }

      if (this.progress >= 1) {
        this.exploded = true;
        explode(this);
        // 爆炸后立即释放烟花弹对象，保证长时间循环不会耗尽对象池
        this.active = false;
      }
    }
  }

  function explode(r) {
    const c1 = r.c1;
    const c2 = r.c2;
    const pattern = r.pattern;
    const baseCount =
      pattern === "chrysanthemum"
        ? 650
        : pattern === "double"
          ? 570
          : pattern === "palm"
            ? 530
            : pattern === "ring"
              ? 600
              : 620;
    const count = baseCount + ((Math.random() * 160) | 0);
    const power =
      pattern === "double" ? 15.5 + Math.random() * 4.2 : 13.5 + Math.random() * 5.5;
    const long = pattern === "willow" || pattern === "chrysanthemum";

    flashAt(r.target.x, r.target.y, r.target.z, c1);
    shockAt(r.target.x, r.target.y, r.target.z, c1);

    // 冲击环：一圈迅速铺开的白色光点
    const ringN = 220;
    for (let i = 0; i < ringN; i++) {
      const a = (i / ringN) * TAU + Math.random() * 0.03;
      const sp = 17 + Math.random() * 5.5;
      const c = jitterColor(
        { r: 0.95, g: 0.98, b: 1.0 },
        0.05,
      );
      spawnParticle(
        r.target.x,
        r.target.y,
        r.target.z,
        Math.cos(a) * sp,
        Math.sin(a) * sp,
        (Math.random() - 0.5) * 0.6,
        1,
        1.2 + Math.random() * 0.3,
        0.36 + Math.random() * 0.16,
        1.0,
        c,
        true,
        Math.random() < 0.16 ? 1 : 0,
        false,
      );
    }

    // 中心白核
    for (let i = 0; i < 20; i++) {
      const dir = randomUnitVector();
      const sp = 1.5 + Math.random() * 2.4;
      spawnParticle(
        r.target.x,
        r.target.y,
        r.target.z,
        dir.x * sp,
        dir.y * sp,
        dir.z * sp,
        1,
        0.9,
        0.36 + Math.random() * 0.2,
        1.0,
        WHITE,
        false,
        1,
        false,
      );
    }

    const armCount = 22;
    const armBase = Math.random() * TAU;
    for (let i = 0; i < count; i++) {
      let dx, dy, dz, speed;
      let color;

      if (pattern === "ring") {
        const a = (i / count) * TAU + Math.random() * 0.02;
        dx = Math.cos(a);
        dy = Math.sin(a);
        dz = (Math.random() - 0.5) * 0.12;
        speed = power * (0.9 + Math.random() * 0.2);
        color = i % 2 === 0 ? c1 : c2;
      } else if (pattern === "palm") {
        const arm = i % armCount;
        const a = armBase + (arm / armCount) * TAU + (Math.random() - 0.5) * 0.12;
        const elev = -0.5 + Math.random() * 0.8;
        dx = Math.cos(a) * Math.cos(elev);
        dy = Math.sin(elev) + 0.25;
        dz = Math.sin(a) * Math.cos(elev) * 0.6;
        speed = power * (0.75 + Math.random() * 0.35);
        color = Math.random() < 0.2 ? WHITE : c1;
      } else if (pattern === "double") {
        const dir = randomUnitVector();
        const inner = i % 3 === 0;
        dx = dir.x;
        dy = dir.y;
        dz = dir.z;
        speed = inner ? power * 0.5 : power * (0.95 + Math.random() * 0.28);
        color = inner ? WHITE : Math.random() < 0.5 ? c1 : c2;
      } else {
        const dir = randomUnitVector();
        dx = dir.x;
        dy = dir.y;
        dz = dir.z;
        speed = power * (0.55 + Math.random() * 0.6);
        if (pattern === "willow") dy -= 0.18;
        color =
          Math.random() < 0.14
            ? WHITE
            : Math.random() < 0.55
              ? c1
              : c2;
      }

      const spark = Math.random() < 0.18;
      const glint = Math.random() < (spark ? 0.25 : 0.04) ? 1 : 0;
      const lifeDecay = long ? 0.27 + Math.random() * 0.14 : 0.36 + Math.random() * 0.2;
      spawnParticle(
        r.target.x,
        r.target.y,
        r.target.z,
        dx * speed,
        dy * speed,
        dz * speed,
        1,
        lifeDecay,
        (0.44 + Math.random() * 0.34) * (spark ? 1.4 : 1),
        0.85 + Math.random() * 0.35,
        jitterColor(color, 0.06),
        spark,
        glint,
        long && Math.random() < 0.65,
      );
    }
  }

  function randomUnitVector() {
    const u = Math.random() * 2 - 1;
    const a = Math.random() * TAU;
    const s = Math.sqrt(1 - u * u);
    return { x: s * Math.cos(a), y: s * Math.sin(a), z: u };
  }

  // ============================================================
  // 烟花渲染
  // ============================================================
  const fwCloud = new GlowCloud(160000, 1.0, 1.0);
  const rocketCloud = new GlowCloud(6000, 1.0, 1.0);

  function renderRockets(time) {
    rocketCloud.begin();
    for (const r of rockets) {
      if (!r.active || r.exploded) continue;
      const n = r.count;
      for (let k = 0; k < n; k++) {
        const idx = (r.head - 1 - k + 24 * 2) % 24;
        const i3 = idx * 3;
        const f = 1 - k / Math.max(1, n);
        const b = f * f * 0.85;
        const c = r.c1;
        rocketCloud.add(
          r.hist[i3],
          r.hist[i3 + 1],
          r.hist[i3 + 2],
          (0.85 + c.r * 0.15) * b,
          (0.82 + c.g * 0.15) * b,
          (0.78 + c.b * 0.15) * b,
          0.055 + f * 0.06,
          0.9,
          0,
        );
      }
      // 弹头
      const c = r.c1;
      rocketCloud.add(
        r.pos.x,
        r.pos.y,
        r.pos.z,
        c.r,
        c.g,
        c.b,
        0.34,
        1.0,
        1,
      );
      rocketCloud.add(
        r.pos.x,
        r.pos.y,
        r.pos.z,
        1,
        1,
        1,
        0.2,
        1.0,
        0,
      );
    }
    rocketCloud.end();
  }

  function renderParticles(time) {
    fwCloud.begin();
    for (const p of pool.items) {
      if (!p.active) continue;
      const a = clamp(p.life, 0, 1);
      if (a <= 0) continue;
      const n = p.count;
      const baseB =
        Math.pow(a, p.long ? 0.72 : 0.62) * p.bright;
      const sparkle = p.spark
        ? 0.56 +
          0.44 *
            Math.sin(
              p.x * 17 + p.y * 19 + a * 46 + time * p.twSpeed + p.twPhase,
            )
        : 1;
      const ember = p.spark ? Math.pow(1 - a, 2.1) : 0;
      const cr = Math.min(1, p.r + ember * 0.38);
      const cg = Math.min(1, p.g + ember * 0.12);
      const cb = Math.min(1, p.b - ember * 0.1);

      for (let k = 0; k < n; k++) {
        const idx = (p.head - 1 - k + TRAIL_MAX * 2) % TRAIL_MAX;
        const i3 = idx * 3;
        const fade = Math.pow(1 - k / n, 1.3);
        const b = baseB * fade * sparkle;
        if (b <= 0.002) continue;
        fwCloud.add(
          p.hist[i3],
          p.hist[i3 + 1],
          p.hist[i3 + 2],
          cr * b,
          cg * b,
          cb * b,
          p.size * (1 - k * 0.07),
          0.92,
          k === 0 ? p.glint : 0,
        );
      }
    }
    fwCloud.end();
  }

  const rockets = [];
  for (let i = 0; i < FW.rocketPool; i++) rockets.push(new Firework());

  function spawnRocket() {
    for (const r of rockets) {
      if (!r.active) {
        r.reset();
        return;
      }
    }
  }

  function updateParticles(dt) {
    for (const p of pool.items) {
      if (!p.active) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const ar = Math.pow(FW.airResistance, dt * 60);
      p.vx *= ar;
      p.vz *= ar;
      p.vy = p.vy * ar - (p.long ? FW.gravity * 0.72 : FW.gravity) * dt;
      p.life -= p.decay * dt;

      if (p.life <= 0.24 && p.crackle && !p.crackled) {
        p.crackled = true;
        for (let k = 0; k < 2; k++) {
          const c = jitterColor({ r: 1, g: 0.72, b: 0.35 }, 0.12);
          const child = spawnParticle(
            p.x,
            p.y,
            p.z,
            (Math.random() - 0.5) * 1.3,
            (Math.random() - 0.5) * 1.3 + 0.2,
            (Math.random() - 0.5) * 1.0,
            0.55,
            1.4 + Math.random() * 0.7,
            0.08 + Math.random() * 0.06,
            0.65,
            c,
            true,
            Math.random() < 0.3 ? 1 : 0,
            false,
          );
          if (child) child.crackle = false;
        }
      }

      const i3 = p.head * 3;
      p.hist[i3] = p.x;
      p.hist[i3 + 1] = p.y;
      p.hist[i3 + 2] = p.z;
      p.head = (p.head + 1) % TRAIL_MAX;
      p.count = Math.min(TRAIL_MAX, p.count + 1);

      if (p.life <= 0) pool.release(p);
    }
  }

  // ============================================================
  // 阶段 6 / 7：整体安静消散 → 漫天烟花 + 节日快乐
  // ============================================================
  let text3Gather = null;
  let spawnTimer = 0;
  let textHalo = null;
  let started = false;

  function updateFireworks(dt, time, spawnGap) {
    spawnTimer += dt;
    if (spawnTimer >= spawnGap) {
      spawnTimer = 0;
      spawnRocket();
      if (Math.random() < 0.3) spawnRocket();
    }
    for (const r of rockets) r.update(dt);
    updateParticles(dt);
    updateGlows(dt);
    updateShocks(dt);
    renderRockets(time);
    renderParticles(time);
  }

  function update(dt, time) {
    // ---- 阶段 6：整体安静消散 ----
    if (state.phase === PHASE.ALL_TO_SILENCE) {
      scenes.meteor.hide();
      state.cameraTarget.set(0, 0, 36);
      state.lookTarget.set(0, 0, 0);

      // 让烟花比文字稍早一点亮起来，衔接更自然
      if (state.phaseTime >= 0.4) {
        if (!started) {
          started = true;
          spawnRocket();
          spawnRocket();
          spawnRocket();
        }
        updateFireworks(dt, time, 0.36);
      }

      if (state.phaseTime >= 2.4) {
        text3Gather = new GatherPoints({
          targetPoints: assets.text[3],
          offsetX: -1.0,
          offsetY: -7.1,
          colorA: new THREE.Color(0xffcf5c),
          colorB: new THREE.Color(0xff7a4a),
          size: CONFIG.text.size * 1.35,
          scale: 1.3,
          opacity: 1.0,
          startFrom: "random",
          glow: assets.textGlow[3],
          glowStrength: 0.3,
        });
        text3Gather.init();
        textHalo = makeGlowSprite(0xffb45c, 0.0, 20);
        textHalo.position.set(0, -7.1, -1.2);
        scene.add(textHalo);
        gotoPhase(PHASE.FIREWORK_AND_FIREWORK_TEXT);
      }
    }

    // ---- 阶段 7：漫天烟花 + 节日快乐 ----
    if (state.phase === PHASE.FIREWORK_AND_FIREWORK_TEXT) {
      scenes.meteor.hide();
      updateFireworks(dt, time, 0.24);
      if (text3Gather) text3Gather.update(dt);
      if (state.phaseTime > 0.8) state.setHint?.(true, "点击结束");
      if (textHalo) {
        textHalo.material.opacity =
          0.1 + 0.03 * Math.sin(time * 1.3) + (text3Gather ? 0.03 : 0);
        textHalo.scale.setScalar(21 + 1.0 * Math.sin(time * 0.9));
      }
      state.cameraTarget.set(0, 1.4, 32);
      state.lookTarget.set(0, 0.8, 0);
    }
  }

  return {
    update,
    // 调试 / 扩展：手动放一朵
    launch: () => spawnRocket(),
    _debug: () => ({
      rockets,
      pool,
      fwCloud,
      rocketCloud,
      glows: glowPool,
      text3Gather,
    }),
  };
}
