// 手势识别：MediaPipe Hand Landmarker + 自定义手势分类
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const MP_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm';
const MP_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// 如果仓库里放了本地模型（models/hand_landmarker.task）就优先用本地的，
// 这样访问不了 Google 的网络环境也能用；否则从 Google 官方地址加载
const LOCAL_MODEL = 'models/hand_landmarker.task';
async function pickModel() {
  try {
    const r = await fetch(LOCAL_MODEL, { method: 'HEAD', cache: 'no-store' });
    if (r.ok) return LOCAL_MODEL;
  } catch { /* 没有本地模型 */ }
  return MP_MODEL;
}

let landmarkerPromise = null;

/** 创建（并缓存）手部关键点检测器，优先 GPU，失败回退 CPU */
export function loadHandLandmarker() {
  if (landmarkerPromise) return landmarkerPromise;
  landmarkerPromise = (async () => {
    const [vision, modelPath] = await Promise.all([FilesetResolver.forVisionTasks(MP_WASM), pickModel()]);
    console.info('[手势] 模型地址：', modelPath);
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: modelPath, delegate },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.6,
      minHandPresenceConfidence: 0.6,
      minTrackingConfidence: 0.5,
    });
    try {
      return await HandLandmarker.createFromOptions(vision, opts('GPU'));
    } catch (e) {
      console.warn('GPU delegate 不可用，改用 CPU：', e);
      return await HandLandmarker.createFromOptions(vision, opts('CPU'));
    }
  })();
  landmarkerPromise.catch(() => { landmarkerPromise = null; });
  return landmarkerPromise;
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** 手势的显示信息 */
export const GESTURES = {
  none: { icon: '—', label: '未检测到手' },
  other: { icon: '✋', label: '手势' },
  open: { icon: '🖐', label: '张开' },
  fist: { icon: '✊', label: '握拳' },
  point: { icon: '☝️', label: '引力漩涡' },
  victory: { icon: '✌️', label: '超新星' },
  thumb: { icon: '👍', label: '切换配色' },
  rock: { icon: '🤘', label: '流星雨' },
  ok: { icon: '👌', label: '时间减速' },
  shaka: { icon: '🤙', label: '黑洞吞噬' },
  three: { icon: '🌙', label: '召唤卫星' },
  pinch: { icon: '🤏', label: '拨动星球' },
};

/**
 * 把 21 个关键点分类成手势。
 * p 为已镜像、宽高比校正后的坐标（用户视角），y 轴向下。
 */
export function classifyHand(p) {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const w = p[0];
  const palmLen = dist(w, p[9]);
  // 指尖到手腕 / 指根到手腕：伸直约 1.8~2.0，弯曲约 0.9~1.2
  const ratio = (tip, mcp) => dist(w, p[tip]) / Math.max(1e-6, dist(w, p[mcp]));
  const R = { i: ratio(8, 5), m: ratio(12, 9), r: ratio(16, 13), p: ratio(20, 17) };
  const ext = (k) => R[k] > 1.5;
  const cur = (k) => R[k] < 1.4;

  const thumbOpen = dist(p[4], p[9]) > palmLen * 0.6 && dist(p[4], p[5]) > dist(p[5], p[9]) * 1.1;
  const pinch = dist(p[4], p[8]) < palmLen * 0.32;

  if (pinch && ext('m') && ext('r') && ext('p')) return 'ok';

  const allCurled = cur('i') && cur('m') && cur('r') && cur('p');
  const thumbHigh = Math.min(p[6].y, p[10].y, p[5].y) - p[4].y;
  if (allCurled && thumbHigh > palmLen * 0.25 && dist(p[4], p[2]) > palmLen * 0.4) return 'thumb';

  if (ext('i') && ext('m') && ext('r') && ext('p') && thumbOpen) return 'open';
  if (ext('i') && ext('m') && ext('r') && cur('p')) return 'three';
  if (ext('i') && ext('m') && cur('r') && cur('p')) return 'victory';
  if (ext('i') && ext('p') && cur('m') && cur('r')) return 'rock';
  // 捏合：拇指与食指指尖相碰，其余三指收起（食指半弯，区别于握拳）
  if (dist(p[4], p[8]) < palmLen * 0.25 && R.i > 1.05 && cur('m') && cur('r') && cur('p')) return 'pinch';
  if (ext('i') && cur('m') && cur('r') && cur('p')) return 'point';
  // 🤙：拇指和小指伸出，其余三指收起
  if (ext('p') && thumbOpen && cur('i') && cur('m') && cur('r')) return 'shaka';

  const curledCount = ['i', 'm', 'r', 'p'].filter(cur).length;
  if (curledCount >= 3) return 'fist';
  return 'other';
}

/** 把原始关键点转成“用户视角”坐标：水平镜像 + 宽高比校正 */
export function toUserSpace(lm, aspect) {
  return lm.map((q) => ({ x: (1 - q.x) * aspect, y: q.y, z: q.z * aspect }));
}

/* ------------------------------------------------------------------ *
 * 三维手掌姿态：用手掌上 4 个稳定点（手腕、食指根、中指根、小指根）
 * 建立一个坐标系，前后两帧相比得到手在三维空间里的旋转。
 * 坐标统一到“观察空间”：x 向右、y 向上、z 指向屏幕外（镜像，像照镜子）
 * ------------------------------------------------------------------ */
const v3 = {
  sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
  cross: (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }),
  norm: (a) => { const l = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; },
};

/** 把关键点转到观察空间。优先使用 worldLandmarks（真实三维尺度，深度更准） */
function toViewSpace(lm, wlm, aspect) {
  if (wlm && wlm.length === 21) return wlm.map((q) => ({ x: -q.x, y: -q.y, z: -q.z }));
  return lm.map((q) => ({ x: (1 - q.x) * aspect, y: -q.y, z: -q.z * aspect }));
}

/** 手掌坐标系（三列正交向量） */
function handFrame(P) {
  const a = v3.sub(P[5], P[17]);   // 横跨手掌
  const b = v3.sub(P[9], P[0]);    // 沿手掌向上
  const z = v3.norm(v3.cross(a, b));
  const x = v3.norm(a);
  const y = v3.cross(z, x);
  return [x, y, z];
}

/** 两个坐标系之间的旋转，返回旋转向量（方向=轴，长度=角度，弧度） */
function frameDelta(Fnow, Fprev) {
  // R = Σ c_now_k ⊗ c_prev_k
  const R = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const key = ['x', 'y', 'z'];
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) R[i][j] += Fnow[k][key[i]] * Fprev[k][key[j]];
    }
  }
  const tr = R[0][0] + R[1][1] + R[2][2];
  const angle = Math.acos(clamp((tr - 1) / 2, -1, 1));
  const w = { x: R[2][1] - R[1][2], y: R[0][2] - R[2][0], z: R[1][0] - R[0][1] };
  const s = angle < 1e-4 ? 0.5 : angle / (2 * Math.sin(angle));
  return { x: w.x * s, y: w.y * s, z: w.z * s };
}

/** 单手追踪：手势防抖、三维旋转增量、手掌缩放速度（靠近/远离摄像头） */
export class HandAnalyzer {
  constructor() { this.reset(); }

  reset() {
    this.lastT = null;
    this.framePrev = null;
    this.rot = { x: 0, y: 0, z: 0 };
    this.lsF = null;
    this.scaleVel = 0;
    this.gesture = 'none';
    this.candidate = 'none';
    this.candCount = 0;
    this.holdTime = 0;       // 当前手势已保持的时间
    this.instance = 0;       // 每次手势切换 +1，用于“一次手势只触发一次”
    this.palmPrev = null;
    this.vx = 0;             // 手掌水平速度（画面宽度/秒）
    this.vy = 0;
  }

  /**
   * @param lm   归一化关键点
   * @param aspect 视频宽/高
   * @param t    时间（秒）
   * @param wlm  worldLandmarks（可选）
   */
  update(lm, aspect, t, wlm) {
    const dt = this.lastT == null ? 1 / 30 : clamp(t - this.lastT, 1 / 120, 0.2);
    this.lastT = t;
    const p = toUserSpace(lm, aspect);

    // 手势防抖：连续 3 帧一致才切换
    const raw = classifyHand(p);
    if (raw === this.candidate) this.candCount++;
    else { this.candidate = raw; this.candCount = 1; }
    if (this.candCount >= 3 && this.gesture !== raw) {
      this.gesture = raw;
      this.holdTime = 0;
      this.instance++;
    } else {
      this.holdTime += dt;
    }

    // —— 三维旋转：手掌怎么转，星球就怎么转 ——
    const F = handFrame(toViewSpace(lm, wlm, aspect));
    let rot = { x: 0, y: 0, z: 0 };
    if (this.framePrev) {
      const d = frameDelta(F, this.framePrev);
      const mag = Math.hypot(d.x, d.y, d.z);
      if (mag < 0.5) rot = d; // 单帧转动过大一般是追踪跳变，丢弃
    }
    this.framePrev = F;
    // 平滑（对增量做 EMA，总转角不变，只是更顺滑）
    this.rot.x += (rot.x - this.rot.x) * 0.55;
    this.rot.y += (rot.y - this.rot.y) * 0.55;
    this.rot.z += (rot.z - this.rot.z) * 0.55;
    let out = { ...this.rot };
    if (Math.hypot(out.x, out.y, out.z) < 0.004 || this.holdTime < 0.15) out = { x: 0, y: 0, z: 0 };

    // 手掌大小 → 靠近/远离摄像头的速度（对数/秒）
    const w = p[0];
    const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const palm = (d2(w, p[5]) + d2(p[5], p[17]) + d2(w, p[17])) / 3;
    const ls = Math.log(Math.max(palm, 1e-4));
    if (this.lsF == null) {
      this.lsF = ls;
      this.scaleVel = 0;
    } else {
      const prev = this.lsF;
      this.lsF += (ls - this.lsF) * 0.5;
      this.scaleVel += ((this.lsF - prev) / dt - this.scaleVel) * 0.45;
    }

    // 手掌移动速度（用于 👋 挥手）
    const pc = { x: (w.x + p[5].x + p[9].x + p[13].x + p[17].x) / 5, y: (w.y + p[5].y + p[9].y + p[13].y + p[17].y) / 5 };
    if (this.palmPrev) {
      this.vx += ((pc.x - this.palmPrev.x) / dt - this.vx) * 0.5;
      this.vy += ((pc.y - this.palmPrev.y) / dt - this.vy) * 0.5;
    }
    this.palmPrev = pc;

    return {
      gesture: this.gesture,
      rot: out,               // 本帧手掌三维旋转（观察空间旋转向量）
      vx: this.vx,
      vy: this.vy,
      pinchPt: { x: 1 - (lm[4].x + lm[8].x) / 2, y: (lm[4].y + lm[8].y) / 2 },
      holdTime: this.holdTime,
      instance: this.instance,
      scaleVel: this.scaleVel,
      dt,
      tip: { x: 1 - lm[8].x, y: lm[8].y }, // 食指指尖（镜像后，0~1）
    };
  }
}

/** 手掌中心（用户视角坐标） */
export function palmCenter(lm, aspect) {
  const ids = [0, 5, 9, 13, 17];
  let x = 0, y = 0;
  for (const i of ids) { x += (1 - lm[i].x) * aspect; y += lm[i].y; }
  return { x: x / ids.length, y: y / ids.length };
}

export const HAND_LINKS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];
