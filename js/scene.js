// 场景：粒子星球、星环、卫星、星空、星云、流星、烟花，以及所有特效
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  particleFrag, planetVert, ringVert, moonVert, starVert, dynamicVert,
  nebulaVert, nebulaFrag, atmoVert, atmoFrag,
} from './shaders.js';

export const PLANET_R = 10;

/* ------------------------------------------------------------------ *
 * 配色主题（👍 点赞切换）
 * ------------------------------------------------------------------ */
export const THEMES = [
  { name: '熔岩橙', pal: ['#a01800', '#ff3c00', '#ff6e0a', '#ff9a2e', '#ffd08a'], atm: '#ff6a10', ring: '#ffffff', ui: '#ff8a2a', neb: ['#3a0e5c', '#7a2208'] },
  { name: '冰晶蓝', pal: ['#06207a', '#1552ff', '#2e9bff', '#8fd8ff', '#eefbff'], atm: '#3a8dff', ring: '#e2f1ff', ui: '#5ab4ff', neb: ['#0a2a6b', '#3b0d5e'] },
  { name: '星云紫', pal: ['#35085e', '#7a1fd1', '#c24dff', '#ff7ad9', '#ffe0f7'], atm: '#b04dff', ring: '#fdeeff', ui: '#c77dff', neb: ['#4a0d6b', '#0d3a6b'] },
  { name: '翡翠绿', pal: ['#053d25', '#0a9a52', '#28dc84', '#9dffc8', '#effff6'], atm: '#28dc84', ring: '#eefff6', ui: '#3ee89a', neb: ['#063d3a', '#1a2a6b'] },
];

const MOON_TINTS = ['#dfe9ff', '#ffe6c2', '#e6d6ff', '#c9ffe6', '#ffd6d6'];

/* ------------------------------------------------------------------ *
 * 工具
 * ------------------------------------------------------------------ */
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
function gauss() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const randomDir = (out = new THREE.Vector3()) => out.set(gauss(), gauss(), gauss()).normalize();
function hash3(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}
const smooth = (t) => t * t * (3 - 2 * t);
function valueNoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = smooth(x - xi), yf = smooth(y - yi), zf = smooth(z - zi);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz);
  return L(
    L(L(c(0, 0, 0), c(1, 0, 0), xf), L(c(0, 1, 0), c(1, 1, 0), xf), yf),
    L(L(c(0, 0, 1), c(1, 0, 1), xf), L(c(0, 1, 1), c(1, 1, 1), xf), yf),
    zf
  );
}
function fbm(x, y, z, oct = 4) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * valueNoise(x * f, y * f, z * f);
    norm += amp;
    f *= 2.03;
    amp *= 0.5;
  }
  return sum / norm;
}
const elasticOut = (x) =>
  x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;

/* ------------------------------------------------------------------ *
 * 世界
 * ------------------------------------------------------------------ */
export class PlanetWorld {
  constructor(canvas) {
    this.canvas = canvas;
    this.timeScale = 1;          // 👌 慢动作
    this.timeScaleTarget = 1;
    this.simTime = 0;
    this.themeIndex = 0;
    this.burst = { start: -1e9, amp: 1 };
    this.shake = 0;
    this.ringScale = 1;
    this.ringScaleVel = 0;
    this.ringScaleTarget = 1;
    this.ringSpringLoose = true;
    this.pointer = new THREE.Vector2(0, 0);
    this.pointerTarget = new THREE.Vector2(0, 0);
    this.pointerStrength = 0;
    this.pointerStrengthTarget = 0;
    this.hole = 0;               // 🤙 黑洞
    this.holeTarget = 0;
    this.holeSpin = 0;
    this.impactStart = -1e9;     // 👊 撞击
    this.lastImpactCall = -1e9;
    this.impactDir = new THREE.Vector3(0, 0, 1);
    this.rippleStart = -1e9;     // 👋 涟漪
    this.rippleSign = 1;
    this.tilt = 0.38;            // 星环系统的倾角
    this.spinAngle = 0;          // 星球自转角
    this.lightView = new THREE.Vector3(-0.55, 0.45, 0.7).normalize(); // 光源方向（相对镜头：左上前方）
    this.moons = [];             // 🌙 卫星
    this.events = [];            // 延时事件（按模拟时间）
    this.nextIdleMeteor = 3;
    this.pixelRatio = Math.min(window.devicePixelRatio, 2);
    this.perf = { frames: 0, time: 0, checks: 0 };

    this.#initRenderer();
    this.#initUniforms();
    this.#buildNebula();
    this.#buildPlanet();
    this.#buildRings();
    this.#buildStars();
    this.#buildMeteors();
    this.#buildFireworks();
    this.resize();
  }

  /* ================= 初始化 ================= */
  #initRenderer() {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 4000);
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.85, 0.5, 0.22);
    this.baseBloom = 0.85;
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  #initUniforms() {
    const theme = THEMES[0];
    const pal = (hexes) => hexes.map((h) => new THREE.Color(h));
    this.u = {
      uTime: { value: 0 },
      uScale: { value: 1 },
      uLightDir: { value: new THREE.Vector3(-0.55, 0.45, 0.7).normalize() },
      uPointer: { value: this.pointer },
      uPointerStrength: { value: 0 },
      uAspect: { value: 1 },
      uBurst: { value: 0 },
      uSpin: { value: 0 },
      uHole: { value: 0 },
      uHoleSpin: { value: 0 },
      uImpact: { value: new THREE.Vector4(0, 0, 1, 99) },
      uRipple: { value: new THREE.Vector3(99, 0, 1) },
      uPalA: { value: pal(theme.pal) },
      uPalB: { value: pal(theme.pal) },
      uPalMix: { value: 1 },
      uPlanetR: { value: PLANET_R },
      uRingScale: { value: 1 },
      uShock: { value: new THREE.Vector2(0, 0) },
      uRingTint: { value: new THREE.Color(theme.ring) },
    };
    this.atmColor = new THREE.Color(theme.atm);
    this.atmColorTarget = new THREE.Color(theme.atm);
    this.atmDisplay = new THREE.Color(theme.atm);
    this.ringTintTarget = new THREE.Color(theme.ring);
    this.nebA = new THREE.Color(theme.neb[0]);
    this.nebB = new THREE.Color(theme.neb[1]);
    this.nebATarget = this.nebA.clone();
    this.nebBTarget = this.nebB.clone();
  }

  #material(vertexShader, vertexColors = true) {
    return new THREE.ShaderMaterial({
      uniforms: this.u, // 共用同一组 uniform，改一次处处生效
      vertexShader,
      fragmentShader: particleFrag,
      vertexColors,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
  }

  /* ---------------- 星云背景：CPU 预烘焙一张噪声贴图 ---------------- */
  #buildNebula() {
    const W = 512, H = 256;
    const data = new Uint8Array(W * H * 4);
    for (let j = 0; j < H; j++) {
      const theta = Math.PI * (1 - (j + 0.5) / H);
      const st = Math.sin(theta), ct = Math.cos(theta);
      for (let i = 0; i < W; i++) {
        const phi = (2 * Math.PI * (i + 0.5)) / W;
        const x = -Math.cos(phi) * st, y = ct, z = Math.sin(phi) * st;
        // 用扭曲过的噪声生成丝缕状星云
        const w = fbm(x * 1.6 + 3.1, y * 1.6, z * 1.6, 3);
        const dens = fbm(x * 2.2 + w * 1.8, y * 2.2 + w, z * 2.2 - w, 4);
        const hue = fbm(x * 1.3 - 7, y * 1.3 + 2, z * 1.3, 2);
        const detail = valueNoise(x * 9 + 1, y * 9, z * 9);
        const k = (j * W + i) * 4;
        data[k] = Math.min(255, dens * 255);
        data[k + 1] = Math.min(255, hue * 255);
        data[k + 2] = Math.min(255, detail * 255);
        data[k + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, W, H);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    this.nebula = new THREE.Mesh(
      new THREE.SphereGeometry(2000, 48, 24),
      new THREE.ShaderMaterial({
        uniforms: { uNeb: { value: tex }, uNebA: { value: this.nebA }, uNebB: { value: this.nebB }, uNebAmt: { value: 0.45 } },
        vertexShader: nebulaVert,
        fragmentShader: nebulaFrag,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
      })
    );
    this.nebula.renderOrder = -10;
    this.scene.add(this.nebula);
  }

  /* ---------------- 星球 ---------------- */
  #buildPlanet() {
    this.system = new THREE.Group();
    this.system.rotation.set(this.tilt, 0, -0.32);
    this.scene.add(this.system);

    const N_SURF = 18000, N_HALO = 4000, N = N_SURF + N_HALO;
    const pos = new Float32Array(N * 3);
    const size = new Float32Array(N);
    const phase = new Float32Array(N);
    const shell = new Float32Array(N);
    const tAttr = new Float32Array(N);
    const bright = new Float32Array(N);
    const white = new Float32Array(N);
    const d = new THREE.Vector3();
    const stormC = new THREE.Vector3(0.75, -0.32, 0.58).normalize();

    for (let i = 0; i < N; i++) {
      randomDir(d);
      const n = fbm(d.x * 2.4 + 5, d.y * 2.4, d.z * 2.4);
      let r;
      if (i < N_SURF) {
        r = PLANET_R * (1 + (Math.random() - 0.5) * 0.014 + (n - 0.5) * 0.02);
        const band = 0.5 + 0.5 * Math.sin(d.y * 13.0 + n * 4.5);
        let t = band * 0.7 + (n - 0.35) * 0.6;
        const storm = d.distanceTo(stormC);
        if (storm < 0.28) t = 1.0 - storm * 2.2 + n * 0.3;
        tAttr[i] = t;
        bright[i] = rand(0.45, 0.75);
        size[i] = rand(0.34, 0.6);
        if (Math.random() < 0.02) {
          size[i] *= 1.6;
          white[i] = 0.5;
          bright[i] *= 1.6;
        }
        shell[i] = 1;
      } else {
        r = PLANET_R * (1.03 + Math.pow(Math.random(), 2.2) * 0.4);
        tAttr[i] = rand(0.45, 0.95);
        bright[i] = rand(0.2, 0.45);
        size[i] = rand(0.22, 0.4);
        shell[i] = 0;
      }
      pos.set([d.x * r, d.y * r, d.z * r], i * 3);
      phase[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setAttribute('aShell', new THREE.BufferAttribute(shell, 1));
    g.setAttribute('aT', new THREE.BufferAttribute(tAttr, 1));
    g.setAttribute('aBright', new THREE.BufferAttribute(bright, 1));
    g.setAttribute('aWhite', new THREE.BufferAttribute(white, 1));
    this.planet = new THREE.Points(g, this.#material(planetVert, false));
    this.planet.frustumCulled = false;
    this.system.add(this.planet);

    // 暗色内核：挡住星球背后的星环；黑洞时变成“事件视界”
    this.core = new THREE.Mesh(
      new THREE.SphereGeometry(PLANET_R * 0.95, 64, 48),
      new THREE.MeshBasicMaterial({ color: 0x0c0300 })
    );
    this.core.renderOrder = -1;
    this.system.add(this.core);

    // 大气辉光；黑洞时收缩成“光子环”
    this.atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(PLANET_R * 1.1, 64, 48),
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: this.atmDisplay }, uIntensity: { value: 0.9 }, uPower: { value: 3.0 } },
        vertexShader: atmoVert,
        fragmentShader: atmoFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.system.add(this.atmosphere);
  }

  /* ---------------- 星环 ---------------- */
  #ring({ count, rIn, rOut, thickness, sizeMin, sizeMax, bright, grooves, seed, warm = 0 }) {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const phase = new Float32Array(count);
    const radius = new Float32Array(count);
    const angle = new Float32Array(count);
    const speed = new Float32Array(count);
    const height = new Float32Array(count);
    const c = new THREE.Color();
    const tints = [new THREE.Color('#ffffff'), new THREE.Color('#fff4e6'), new THREE.Color('#e8f0ff')];
    const warmTint = new THREE.Color('#ffc890');
    let i = 0;
    while (i < count) {
      const u = Math.random();
      const r = rIn + (rOut - rIn) * u;
      const density =
        0.55 +
        0.45 * Math.sin(u * grooves * Math.PI * 2 + seed) * Math.sin(u * grooves * 0.37 * Math.PI * 2 + seed * 2.0) +
        0.25 * Math.sin(u * Math.PI);
      if (Math.random() > density) continue;
      const a = Math.random() * Math.PI * 2;
      const h = gauss() * thickness * (0.6 + 0.4 * Math.sin(u * Math.PI));
      radius[i] = r;
      angle[i] = a;
      height[i] = h;
      speed[i] = (1.6 / Math.pow(r / PLANET_R, 1.5)) * 0.12;
      pos.set([Math.cos(a) * r, h, Math.sin(a) * r], i * 3);
      c.copy(tints[(Math.random() * tints.length) | 0]);
      if (Math.random() < warm) c.lerp(warmTint, rand(0.3, 0.8));
      c.multiplyScalar(bright * rand(0.55, 1.15));
      size[i] = rand(sizeMin, sizeMax);
      col.set([c.r, c.g, c.b], i * 3);
      phase[i] = Math.random();
      i++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setAttribute('aRadius', new THREE.BufferAttribute(radius, 1));
    g.setAttribute('aAngle', new THREE.BufferAttribute(angle, 1));
    g.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    g.setAttribute('aHeight', new THREE.BufferAttribute(height, 1));
    const pts = new THREE.Points(g, this.#material(ringVert));
    pts.frustumCulled = false;
    return pts;
  }

  #buildRings() {
    // 内环：亮而密
    this.system.add(this.#ring({ count: 15000, rIn: PLANET_R * 1.42, rOut: PLANET_R * 1.95, thickness: 0.09,
      sizeMin: 0.26, sizeMax: 0.46, bright: 0.5, grooves: 7, seed: 1.3, warm: 0.12 }));
    // 外环：宽而疏，中间留缝
    this.system.add(this.#ring({ count: 14000, rIn: PLANET_R * 2.18, rOut: PLANET_R * 2.95, thickness: 0.14,
      sizeMin: 0.26, sizeMax: 0.5, bright: 0.4, grooves: 5, seed: 4.1, warm: 0.06 }));
    // 外围淡淡的星尘盘，增加层次感
    this.system.add(this.#ring({ count: 6000, rIn: PLANET_R * 1.25, rOut: PLANET_R * 3.8, thickness: 0.9,
      sizeMin: 0.45, sizeMax: 0.9, bright: 0.1, grooves: 2, seed: 7.7, warm: 0.3 }));
  }

  /* ---------------- 星空 ---------------- */
  #buildStars(count = 5000) {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const phase = new Float32Array(count);
    const spark = new Float32Array(count);
    const d = new THREE.Vector3();
    const c = new THREE.Color();
    const tints = [new THREE.Color('#ffffff'), new THREE.Color('#cfe0ff'), new THREE.Color('#ffe2c4')];
    for (let i = 0; i < count; i++) {
      randomDir(d).multiplyScalar(rand(600, 1200));
      pos.set([d.x, d.y, d.z], i * 3);
      const isBright = Math.random() < 0.012;
      c.copy(tints[(Math.random() * 3) | 0]).multiplyScalar(isBright ? rand(1.0, 1.6) : rand(0.25, 0.9));
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = rand(1.2, 3.2);
      phase[i] = Math.random();
      spark[i] = isBright ? 1 : 0;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setAttribute('aSpark', new THREE.BufferAttribute(spark, 1));
    this.stars = new THREE.Points(g, this.#material(starVert));
    this.scene.add(this.stars);
  }

  /* ---------------- 流星 / 碎片（🤘 流星雨、👊 撞击） ---------------- */
  #buildMeteors() {
    this.METEORS = 64;
    this.TRAIL = 40;
    const n = this.METEORS * this.TRAIL;
    this.meteorPos = new Float32Array(n * 3);
    this.meteorCol = new Float32Array(n * 3);
    this.meteorSize = new Float32Array(n);
    this.meteors = Array.from({ length: this.METEORS }, () => ({ alive: false }));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.meteorPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.meteorCol, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.meteorSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.meteorPoints = new THREE.Points(g, this.#material(dynamicVert));
    this.meteorPoints.frustumCulled = false;
    this.scene.add(this.meteorPoints);
  }

  /** 生成一颗流星；opts 可指定起点、方向、速度、寿命、颜色、粗细 */
  spawnMeteor(opts = {}) {
    const m = this.meteors.find((x) => !x.alive);
    if (!m) return null;
    if (opts.start) {
      m.pos = opts.start.clone();
      m.dir = opts.dir.clone().normalize();
      m.speed = opts.speed;
      m.life = opts.life;
    } else {
      // 从相机前方半球的远处出发，擦过星球飞走
      const camDir = this.camera.position.clone().normalize();
      const start = randomDir();
      if (start.dot(camDir) < -0.2) start.addScaledVector(camDir, 1.2).normalize();
      start.multiplyScalar(rand(160, 230));
      const target = randomDir().cross(start).normalize().multiplyScalar(rand(14, 38));
      m.pos = start;
      m.dir = target.sub(start).normalize();
      m.speed = rand(70, 120);
      m.life = (start.length() * 2) / m.speed;
    }
    m.spacing = opts.spacing ?? rand(0.38, 0.55) * (m.speed / 100);
    m.scale = opts.scale ?? 1;
    m.traveled = 0;
    m.age = 0;
    m.head = opts.head ? new THREE.Color(opts.head) : new THREE.Color().setHSL(rand(0.05, 0.6), 0.4, 0.85);
    m.tail = new THREE.Color(opts.tail ?? THEMES[this.themeIndex].pal[3]);
    m.alive = true;
    return m;
  }

  meteorShower(count = 16) {
    for (let i = 0; i < count; i++) this.#schedule(i * rand(0.04, 0.11), () => this.spawnMeteor());
  }

  #updateMeteors(dt) {
    const T = this.TRAIL;
    const c = new THREE.Color();
    this.meteors.forEach((m, mi) => {
      const base = mi * T;
      if (!m.alive) {
        this.meteorSize.fill(0, base, base + T);
        return;
      }
      m.age += dt;
      m.traveled += m.speed * dt;
      m.pos.addScaledVector(m.dir, m.speed * dt);
      const fade = Math.min(1, m.age * 6) * Math.min(1, (m.life - m.age) * 4);
      if (m.age >= m.life) m.alive = false;
      for (let k = 0; k < T; k++) {
        const back = Math.min(k * m.spacing, m.traveled);
        const i = base + k;
        this.meteorPos[i * 3] = m.pos.x - m.dir.x * back;
        this.meteorPos[i * 3 + 1] = m.pos.y - m.dir.y * back;
        this.meteorPos[i * 3 + 2] = m.pos.z - m.dir.z * back;
        const f = 1 - k / T;
        c.copy(m.tail).lerp(m.head, Math.pow(f, 3)).multiplyScalar(Math.pow(f, 1.6) * 1.6 * Math.max(0, fade));
        this.meteorCol.set([c.r, c.g, c.b], i * 3);
        this.meteorSize[i] = (0.3 + 1.3 * Math.pow(f, 2)) * (k === 0 ? 1.5 : 1) * m.scale;
      }
    });
    const g = this.meteorPoints.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
  }

  /* ---------------- 烟花（👏 拍手） ---------------- */
  #buildFireworks() {
    const N = (this.FW = 8000);
    this.fwPos = new Float32Array(N * 3);
    this.fwCol = new Float32Array(N * 3);
    this.fwSize = new Float32Array(N);
    this.fwVel = new Float32Array(N * 3);
    this.fwBase = new Float32Array(N * 3);
    this.fwAge = new Float32Array(N);
    this.fwLife = new Float32Array(N);
    this.fwBig = new Float32Array(N);
    this.fwCursor = 0;
    this.fwActive = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.fwPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.fwCol, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.fwSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.fwPoints = new THREE.Points(g, this.#material(dynamicVert));
    this.fwPoints.frustumCulled = false;
    this.scene.add(this.fwPoints);
  }

  #fireworkBurst() {
    const camDir = this.camera.position.clone().normalize();
    const dir = randomDir().multiplyScalar(0.85).addScaledVector(camDir, 0.75).normalize();
    const center = dir.multiplyScalar(rand(20, 40));
    const theme = THEMES[this.themeIndex];
    const palette = [
      new THREE.Color().setHSL(Math.random(), 0.9, 0.62),
      new THREE.Color(theme.pal[3]),
      new THREE.Color().setHSL(Math.random(), 0.85, 0.7),
    ];
    const c1 = palette[(Math.random() * 3) | 0];
    const c2 = palette[(Math.random() * 3) | 0];
    const count = 420;
    const speed = rand(9, 15);
    const v = new THREE.Vector3();
    for (let k = 0; k <= count; k++) {
      const i = this.fwCursor;
      this.fwCursor = (this.fwCursor + 1) % this.FW;
      const big = k === count; // 最后一个是中心闪光
      if (big) v.set(0, 0, 0);
      else randomDir(v).multiplyScalar(speed * (0.82 + 0.18 * Math.random()));
      this.fwPos.set([center.x, center.y, center.z], i * 3);
      this.fwVel.set([v.x, v.y, v.z], i * 3);
      const c = big ? new THREE.Color(1.5, 1.4, 1.2) : Math.random() < 0.7 ? c1 : c2;
      this.fwBase.set([c.r, c.g, c.b], i * 3);
      this.fwAge[i] = 0;
      this.fwLife[i] = big ? 0.35 : rand(1.4, 2.6);
      this.fwBig[i] = big ? 1 : 0;
    }
    this.fwActive = 3;
    this.shake = Math.max(this.shake, 0.25);
  }

  fireworks(count = 6) {
    for (let i = 0; i < count; i++) this.#schedule(i * rand(0.12, 0.28), () => this.#fireworkBurst());
  }

  #updateFireworks(dt) {
    if (this.fwActive <= 0) return;
    let any = false;
    const drag = Math.exp(-2.2 * dt);
    for (let i = 0; i < this.FW; i++) {
      if (this.fwLife[i] <= 0) {
        this.fwSize[i] = 0;
        continue;
      }
      any = true;
      this.fwAge[i] += dt;
      const t = this.fwAge[i] / this.fwLife[i];
      if (t >= 1) {
        this.fwLife[i] = 0;
        this.fwSize[i] = 0;
        continue;
      }
      const j = i * 3;
      this.fwVel[j] *= drag;
      this.fwVel[j + 1] = this.fwVel[j + 1] * drag - 2.0 * dt; // 轻微下坠
      this.fwVel[j + 2] *= drag;
      this.fwPos[j] += this.fwVel[j] * dt;
      this.fwPos[j + 1] += this.fwVel[j + 1] * dt;
      this.fwPos[j + 2] += this.fwVel[j + 2] * dt;
      let b = Math.pow(1 - t, 1.3) * 1.8;
      if (t > 0.55) b *= 0.45 + 0.55 * Math.abs(Math.sin(this.fwAge[i] * 38 + i)); // 末段闪烁
      if (this.fwBig[i]) {
        this.fwSize[i] = 4 * (1 - t);
        b = 1.4 * (1 - t);
      } else {
        this.fwSize[i] = 0.55 * (0.45 + 0.55 * (1 - t));
      }
      this.fwCol[j] = this.fwBase[j] * b;
      this.fwCol[j + 1] = this.fwBase[j + 1] * b;
      this.fwCol[j + 2] = this.fwBase[j + 2] * b;
    }
    if (!any) this.fwActive--;
    const g = this.fwPoints.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
  }

  /* ---------------- 卫星（🌙 三指召唤） ---------------- */
  spawnMoon() {
    if (this.moons.length >= 3) {
      const old = this.moons.shift();
      old.pivot.removeFromParent();
      old.points.geometry.dispose();
    }
    const N = 2400, R = rand(1.9, 2.7);
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const size = new Float32Array(N);
    const phase = new Float32Array(N);
    const tint = new THREE.Color(MOON_TINTS[(Math.random() * MOON_TINTS.length) | 0]);
    const d = new THREE.Vector3();
    const c = new THREE.Color();
    const seed = rand(0, 100);
    for (let i = 0; i < N; i++) {
      randomDir(d);
      const crater = fbm(d.x * 3 + seed, d.y * 3, d.z * 3, 3);
      const r = R * (1 + (Math.random() - 0.5) * 0.04);
      pos.set([d.x * r, d.y * r, d.z * r], i * 3);
      c.copy(tint).multiplyScalar((0.35 + 0.75 * smooth(crater)) * 0.6);
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = rand(0.22, 0.38);
      phase[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    const points = new THREE.Points(g, this.#material(moonVert));
    points.frustumCulled = false;
    const pivot = new THREE.Object3D();
    pivot.rotation.set(rand(-0.45, 0.45), rand(0, Math.PI * 2), rand(-0.45, 0.45));
    pivot.add(points);
    this.system.add(pivot);
    const orbitR = rand(33, 46);
    const moon = {
      pivot, points, orbitR,
      angle: rand(0, Math.PI * 2),
      speed: (1.25 / Math.pow(orbitR / PLANET_R, 1.5)),
      born: this.simTime,
    };
    this.moons.push(moon);
    this.#updateMoons(0);
    return this.moons.length;
  }

  #updateMoons(dt) {
    for (const m of this.moons) {
      m.angle += m.speed * dt;
      m.points.position.set(Math.cos(m.angle) * m.orbitR, 0, Math.sin(m.angle) * m.orbitR);
      m.points.rotation.y += dt * 0.4;
      const s = elasticOut(Math.min(1, (this.simTime - m.born) / 1.4));
      m.points.scale.setScalar(Math.max(0.001, s));
    }
  }

  /* ================= 特效触发 ================= */
  #schedule(delay, fn) {
    this.events.push({ at: this.simTime + delay, fn });
  }

  supernova(amp = 1) {
    if (this.simTime - this.burst.start < 2.2) return false;
    this.burst.start = this.simTime;
    this.burst.amp = amp;
    this.shake = Math.max(this.shake, amp);
    return true;
  }

  nextTheme() {
    const from = THEMES[this.themeIndex];
    this.themeIndex = (this.themeIndex + 1) % THEMES.length;
    const to = THEMES[this.themeIndex];
    this.u.uPalA.value.forEach((c, i) => c.set(from.pal[i]));
    this.u.uPalB.value.forEach((c, i) => c.set(to.pal[i]));
    this.u.uPalMix.value = 0;
    this.atmColorTarget.set(to.atm);
    this.ringTintTarget.set(to.ring);
    this.nebATarget.set(to.neb[0]);
    this.nebBTarget.set(to.neb[1]);
    return to;
  }

  setPointer(ndcX, ndcY, active) {
    if (active) this.pointerTarget.set(ndcX, ndcY);
    this.pointerStrengthTarget = active ? 1 : 0;
  }

  /** 🤙 黑洞：active 期间星球被吞噬；松开后反弹 */
  setBlackHole(active) {
    const target = active ? 1 : 0;
    if (!active && this.holeTarget === 1 && this.hole > 0.5) {
      this.#schedule(0.25, () => { this.burst.start = -1e9; this.supernova(0.55); });
    }
    this.holeTarget = target;
  }

  /** 👊 陨石撞击：一颗陨石从镜头方向砸向星球 */
  impact() {
    if (this.simTime - this.lastImpactCall < 0.9) return false;
    this.lastImpactCall = this.simTime;
    const camPos = this.camera.position.clone();
    const toCam = camPos.clone().normalize();
    const hitDirW = toCam.clone().add(randomDir().multiplyScalar(0.45)).normalize();
    const target = hitDirW.clone().multiplyScalar(PLANET_R);
    const start = target.clone().lerp(camPos, 0.62).add(randomDir().multiplyScalar(6));
    const travel = start.distanceTo(target);
    const flight = 0.42;
    this.spawnMeteor({
      start, dir: target.clone().sub(start), speed: travel / flight, life: flight,
      head: '#ffffff', tail: '#ffb060', scale: 1.8,
    });
    this.#schedule(flight, () => {
      // 转换到星球系统的局部坐标（波纹在星球表面传播）
      const inv = this.system.quaternion.clone().invert();
      this.impactDir.copy(hitDirW).applyQuaternion(inv);
      this.impactStart = this.simTime;
      this.shake = Math.max(this.shake, 0.8);
      // 飞溅碎片
      const theme = THEMES[this.themeIndex];
      for (let k = 0; k < 14; k++) {
        const out = randomDir().multiplyScalar(0.8).add(hitDirW).normalize();
        this.spawnMeteor({
          start: target.clone().addScaledVector(hitDirW, 0.3), dir: out, speed: rand(14, 30), life: rand(0.8, 1.4),
          spacing: 0.1, head: theme.pal[4], tail: theme.pal[2], scale: 0.55,
        });
      }
    });
    return true;
  }

  /** 👋 挥手：星环涟漪，sign 决定波的方向 */
  ripple(sign = 1) {
    this.rippleStart = this.simTime;
    this.rippleSign = sign >= 0 ? 1 : -1;
  }

  /* ================= 每帧 ================= */
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = this.pixelRatio;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.u.uAspect.value = w / h;
    this.u.uScale.value = (h * pr * 0.5) / Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
  }

  /** 自适应画质：持续掉帧时降低渲染分辨率 */
  adaptQuality(frameSeconds) {
    const p = this.perf;
    p.frames++;
    p.time += frameSeconds;
    if (p.time < 2.5) return;
    const fps = p.frames / p.time;
    p.frames = 0;
    p.time = 0;
    p.checks++;
    if (p.checks > 1 && fps < 40 && this.pixelRatio > 1) {
      this.pixelRatio = Math.max(1, this.pixelRatio - 0.25);
      this.resize();
      console.info(`[画质] 平均 ${fps.toFixed(0)} FPS，渲染倍率降至 ${this.pixelRatio}`);
    }
  }

  update(realDt) {
    this.timeScale += (this.timeScaleTarget - this.timeScale) * (1 - Math.exp(-6 * realDt));
    const dt = realDt * this.timeScale;
    this.simTime += dt;
    const t = this.simTime;
    this.u.uTime.value = t;

    // 延时事件
    if (this.events.length) {
      const due = this.events.filter((e) => e.at <= t);
      this.events = this.events.filter((e) => e.at > t);
      due.forEach((e) => e.fn());
    }

    // 自转
    this.spinAngle += 0.07 * dt;
    this.u.uSpin.value = this.spinAngle;
    this.atmosphere.rotation.y = this.spinAngle;
    // 光源跟随镜头：无论怎么转，星球都像在固定灯光下转动，不会转到全黑的背光面
    this.u.uLightDir.value.copy(this.lightView).applyQuaternion(this.camera.quaternion);
    this.stars.rotation.y += dt * 0.004;
    this.nebula.rotation.y = this.stars.rotation.y;

    // ✌️ 超新星包络：快速炸开 → 衰减振荡回收
    const bt = t - this.burst.start;
    let burst = 0;
    if (bt >= 0 && bt < 6) {
      if (bt < 0.35) burst = 1 - Math.pow(1 - bt / 0.35, 3);
      else burst = Math.max(-0.08, Math.exp(-(bt - 0.35) * 1.5) * Math.cos((bt - 0.35) * 3.0));
    }
    burst *= this.burst.amp;
    this.u.uBurst.value = burst;
    const shockT = bt >= 0 && bt < 4 ? bt : 99;
    this.u.uShock.value.set(PLANET_R * 1.2 + shockT * 26, shockT < 99 ? Math.exp(-shockT * 0.7) * this.burst.amp : 0);

    // 🤙 黑洞
    const holeRate = this.holeTarget > this.hole ? 1.1 : 3.0;
    this.hole += (this.holeTarget - this.hole) * (1 - Math.exp(-holeRate * dt));
    if (this.hole < 1e-3) this.hole = 0;
    this.holeSpin += dt * 2.4 * this.hole;
    this.u.uHole.value = this.hole;
    this.u.uHoleSpin.value = this.holeSpin;

    const pb = Math.max(0, burst);
    this.core.scale.setScalar(Math.max(0.05, (1 - pb * 0.9) * (1 - this.hole * 0.58)));
    this.core.material.color.setRGB(0.047 * (1 - this.hole), 0.012 * (1 - this.hole), 0);
    this.atmosphere.scale.setScalar((1 + pb * 0.8) * (1 - this.hole * 0.5));
    const am = this.atmosphere.material.uniforms;
    am.uIntensity.value = 0.9 + pb * 1.5 + this.hole * 2.2;
    am.uPower.value = 3.0 + this.hole * 3.0; // 黑洞时变成细亮的光子环

    // 👊 撞击 / 👋 涟漪
    this.u.uImpact.value.set(this.impactDir.x, this.impactDir.y, this.impactDir.z, Math.max(0, t - this.impactStart));
    const rt = t - this.rippleStart;
    this.u.uRipple.value.set(rt >= 0 ? rt : 99, rt >= 0 && rt < 5 ? 1 : 0, this.rippleSign);

    // 主题过渡
    if (this.u.uPalMix.value < 1) this.u.uPalMix.value = Math.min(1, this.u.uPalMix.value + realDt / 1.4);
    const k3 = 1 - Math.exp(-3 * realDt);
    this.atmColor.lerp(this.atmColorTarget, k3);
    this.atmDisplay.copy(this.atmColor).lerp(new THREE.Color(1, 0.95, 0.85), this.hole * 0.45);
    this.u.uRingTint.value.lerp(this.ringTintTarget, k3);
    this.nebA.lerp(this.nebATarget, k3);
    this.nebB.lerp(this.nebBTarget, k3);

    // 引力漩涡
    this.pointer.lerp(this.pointerTarget, 1 - Math.exp(-18 * realDt));
    this.pointerStrength += (this.pointerStrengthTarget - this.pointerStrength) * (1 - Math.exp(-6 * realDt));
    this.u.uPointerStrength.value = this.pointerStrength;

    // 🙌 星环缩放弹簧
    const k = this.ringSpringLoose ? 26 : 60;
    const damp = this.ringSpringLoose ? 2.2 : 11;
    this.ringScaleVel += (this.ringScaleTarget - this.ringScale) * k * realDt;
    this.ringScaleVel *= Math.exp(-damp * realDt);
    this.ringScale = THREE.MathUtils.clamp(this.ringScale + this.ringScaleVel * realDt, 0.45, 2.1);
    this.u.uRingScale.value = this.ringScale;

    // 辉光强度随特效变化
    this.bloom.strength = this.baseBloom + pb * 0.55 + this.pointerStrength * 0.15;

    // 偶尔自动飞过一颗流星
    this.nextIdleMeteor -= dt;
    if (this.nextIdleMeteor <= 0) {
      this.spawnMeteor();
      this.nextIdleMeteor = rand(3, 8);
    }
    this.#updateMeteors(dt);
    this.#updateFireworks(dt);
    this.#updateMoons(dt);

    this.shake *= Math.exp(-3.5 * realDt);
  }

  render() {
    if (this.shake > 0.002) {
      const s = this.shake * 0.6;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }
    this.composer.render();
  }
}
