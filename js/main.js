// 入口：相机控制 + 手势 → 特效的映射 + 界面
import * as THREE from 'three';
import { PlanetWorld, THEMES } from './scene.js';
import {
  loadHandLandmarker, HandAnalyzer, GESTURES, HAND_LINKS, palmCenter, wrapAngle, classifyHand, toUserSpace,
} from './gestures.js';

/* ------------------------------------------------------------------ *
 * 可调参数
 * ------------------------------------------------------------------ */
const CAM = {
  min: 19,          // 摄像头距星球中心的最小距离
  max: 170,         // 最大距离
  start: 72,        // 初始距离
  rotGain: 1.0,     // 手掌转动 → 星球转动的比例（1 = 同步）
  depthGain: 1.35,  // 前后 / 左右翻转的额外增益（深度方向估计偏保守，稍微放大）
  pinchGain: 4.0,   // 🤏 捏合拖动：拖过整个画面宽度 ≈ 转 4 弧度
  spinDecay: 1.4,   // 松手后惯性旋转的衰减速度
  outAccel: 1.6,    // 握拳拉远：对数速度的加速度
  outMaxVel: 2.8,   // 握拳拉远：最大对数速度
  inGain: 3.2,      // 张手靠近：手掌放大量 → 目标距离缩小量
  inEase: 4.2,      // 张手靠近：指数趋近速率（先快后慢）
  pullThresh: 0.2,  // 手掌尺寸变化速率阈值（对数/秒）
};
const FX = {
  punchVel: 0.75,   // 👊 出拳：握拳时手掌放大速度超过此值
  waveVel: 1.3,     // 👋 挥手：张开手掌水平速度超过此值（画面宽度/秒）
  fistsHold: 0.25,  // ✊✊ 双手握拳保持多久开始放烟花（秒）
};
// 竖屏（手机）时把初始距离拉远一些，让整个星环都在画面里
{
  const aspect = window.innerWidth / window.innerHeight;
  const fit = 31 / (Math.tan(THREE.MathUtils.degToRad(27.5)) * Math.min(aspect, 1.3));
  CAM.start = THREE.MathUtils.clamp(Math.max(CAM.start, fit * 0.9), CAM.start, 125);
}
const POINTER_REACH = 1.35;   // 指尖在画面中心区域即可覆盖整个屏幕
const SLOW_MO = 0.12;         // 👌 时间减速倍率
const VIEW_DIR = new THREE.Vector3(0, 0.16, 1).normalize();

/* ------------------------------------------------------------------ *
 * DOM
 * ------------------------------------------------------------------ */
const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const video = $('video');
const overlay = $('overlay');
const octx = overlay.getContext('2d');
const statusEl = $('status');
const badge = $('gesture-badge');
const distFill = $('dist-fill');
const distText = $('dist-text');
const startOverlay = $('start-overlay');
const startBtn = $('start-btn');
const skipBtn = $('skip-btn');
const cursorEl = $('cursor');
const toastEl = $('toast');
const hud = $('hud');

const world = new PlanetWorld(canvas);
const camera = world.camera;
const now = () => performance.now() / 1000;

/* ------------------------------------------------------------------ *
 * 界面小工具
 * ------------------------------------------------------------------ */
let toastTimer = 0;
function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.remove('show');
  void toastEl.offsetWidth; // 重新触发动画
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
}

function applyThemeUI(theme) {
  const c = new THREE.Color(theme.ui);
  const [r, g, b] = [c.r, c.g, c.b].map((v) => Math.round(v * 255));
  const root = document.documentElement.style;
  root.setProperty('--accent', theme.ui);
  root.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.35)`);
  root.setProperty('--panel-border', `rgba(${r}, ${g}, ${b}, 0.25)`);
}

function setBadge(icon, label, cls = '') {
  badge.textContent = `${icon} ${label}`;
  badge.className = cls;
}

/* ------------------------------------------------------------------ *
 * 相机：始终看向星球中心，像轨迹球一样可以绕星球任意方向转动
 * 所有旋转都用“观察空间里星球看起来怎么转”来描述：
 *   x 轴 = 前后翻转，y 轴 = 左右转动，z 轴 = 顺 / 逆时针
 * ------------------------------------------------------------------ */
const HOME_Q = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().lookAt(VIEW_DIR.clone().multiplyScalar(CAM.start), new THREE.Vector3(), new THREE.Vector3(0, 1, 0))
);
const cam = {
  dist: CAM.start, targetDist: CAM.start, outVel: 0, zoomOut: false,
  q: HOME_Q.clone(),          // 当前朝向
  targetQ: HOME_Q.clone(),    // 目标朝向（平滑追随）
  omega: new THREE.Vector3(), // 惯性角速度（观察空间，弧度/秒）
  holding: false,             // 正在捏住 / 拖动时不衰减惯性
};

const _v = new THREE.Vector3();
const _dq = new THREE.Quaternion();
/** 让星球在屏幕上看起来绕 (rx, ry, rz) 转动（弧度，观察空间）*/
function rotateView(rx, ry, rz) {
  _v.set(rx, ry, rz);
  const ang = _v.length();
  if (ang < 1e-6) return;
  // 星球看起来转 R，相当于相机转 R⁻¹
  _dq.setFromAxisAngle(_v.divideScalar(ang), -ang);
  cam.targetQ.multiply(_dq).normalize();
}

function resetView() {
  cam.targetQ.copy(HOME_Q);
  cam.omega.set(0, 0, 0);
  cam.targetDist = CAM.start;
  cam.outVel = 0;
}

function updateCamera(dt) {
  // 惯性旋转（🤏 甩一下 / 鼠标甩一下，星球会继续转一会儿）
  if (!cam.holding && cam.omega.lengthSq() > 1e-6) {
    rotateView(cam.omega.x * dt, cam.omega.y * dt, cam.omega.z * dt);
    cam.omega.multiplyScalar(Math.exp(-CAM.spinDecay * dt));
  }
  cam.q.slerp(cam.targetQ, 1 - Math.exp(-12 * dt));

  const logMin = Math.log(CAM.min), logMax = Math.log(CAM.max);
  if (cam.zoomOut) {
    cam.outVel = Math.min(CAM.outMaxVel, cam.outVel + CAM.outAccel * dt); // 先慢后快
  } else {
    cam.outVel *= Math.exp(-7 * dt);
    if (cam.outVel < 1e-3) cam.outVel = 0;
  }
  if (cam.outVel > 0) {
    let ld = Math.log(cam.dist) + cam.outVel * dt;
    if (ld >= logMax) { ld = logMax; cam.outVel = 0; }
    cam.dist = Math.exp(ld);
    cam.targetDist = cam.dist;
  } else {
    const ld = Math.log(cam.dist), lt = Math.log(cam.targetDist);
    cam.dist = Math.exp(ld + (lt - ld) * (1 - Math.exp(-CAM.inEase * dt))); // 先快后慢
  }
  cam.dist = THREE.MathUtils.clamp(cam.dist, CAM.min, CAM.max);
  cam.targetDist = THREE.MathUtils.clamp(cam.targetDist, CAM.min, CAM.max);

  // 相机位于朝向的 +z 方向，始终看向原点（星球中心）
  camera.quaternion.copy(cam.q);
  camera.position.set(0, 0, cam.dist).applyQuaternion(cam.q);

  const f = (Math.log(cam.dist) - logMin) / (logMax - logMin);
  distFill.style.width = `${(f * 100).toFixed(1)}%`;
  distText.textContent = cam.dist.toFixed(0);
}

/* ------------------------------------------------------------------ *
 * 特效（手势 / 键盘共用）
 * ------------------------------------------------------------------ */
const cool = {};
/** 冷却：同一特效 sec 秒内只触发一次 */
function ready(key, sec) {
  const t = now();
  if (cool[key] && t - cool[key] < sec) return false;
  cool[key] = t;
  return true;
}

const fx = {
  supernova(prefix = '✌️') {
    if (world.supernova()) toast(`${prefix} 超新星爆发！`);
  },
  theme(prefix = '👍') {
    if (!ready('theme', 1.5)) return;
    const th = world.nextTheme();
    applyThemeUI(th);
    toast(`${prefix} 配色：${th.name}`);
  },
  meteors(prefix = '🤘') {
    world.meteorShower(18);
    toast(`${prefix} 流星雨！`);
  },
  moon(prefix = '🌙') {
    if (!ready('moon', 0.8)) return;
    const n = world.spawnMoon();
    toast(`${prefix} 召唤卫星（${n}/3）`);
  },
  impact(prefix = '👊') {
    if (!ready('impact', 0.9)) return;
    if (world.impact()) toast(`${prefix} 陨石撞击！`);
  },
  ripple(sign = 1, prefix = '👋') {
    if (!ready('ripple', 0.9)) return;
    world.ripple(sign);
    toast(`${prefix} 星环涟漪`);
  },
  fireworks(prefix = '✊✊', count = 5, quiet = false) {
    if (!ready('fireworks', 1.0)) return;
    world.fireworks(count);
    if (!quiet) toast(`${prefix} 烟花！`);
  },
};

/* ------------------------------------------------------------------ *
 * 手势 → 动作
 * ------------------------------------------------------------------ */
let landmarker = null;
let lastVideoTime = -1;
let lastHandSeen = 0;
let handCount = 0;
const analyzer = new HandAnalyzer();
const fired = { victory: -1, thumb: -1, rock: -1, three: -1, shaka: -1 };
const two = { active: false, d0: 1, s0: 1, prevAng: null, lastT: 0, fistCount: 0, fistHold: 0, fistToasted: false };
const handPointer = { active: false, x: 0, y: 0 };
const mousePointer = { active: false, x: 0, y: 0 };
const pinchState = { prev: null, instance: -1, prevT: 0 };
let okActive = false;
let holeByHand = false;
let keySlow = false;
let keyHole = false;
let rockAcc = 0;
let noZoomUntil = 0;
let wasHole = false;

function resetHandState() {
  analyzer.reset();
  cam.zoomOut = false;
  handPointer.active = false;
  okActive = false;
  holeByHand = false;
  pinchState.prev = null;
  cam.holding = false;
  if (two.active) endTwoHands();
}

function endTwoHands() {
  two.active = false;
  world.ringScaleTarget = 1;
  world.ringSpringLoose = true; // 松手后带回弹地恢复
}

function handleTwoHands(hands, aspect, t) {
  const [a, b] = hands.map((lm) => palmCenter(lm, aspect)).sort((p, q) => p.x - q.x);
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const ang = Math.atan2(-(b.y - a.y), b.x - a.x);
  if (!two.active) {
    Object.assign(two, { active: true, d0: Math.max(d, 0.05), s0: world.ringScale, prevAng: ang, lastT: t,
      fistCount: 0, fistHold: 0, fistToasted: false });
    analyzer.reset();
    cam.zoomOut = false;
    cam.holding = false;
    handPointer.active = false;
    okActive = false;
    holeByHand = false;
    pinchState.prev = null;
    toast('🙌 双手：拉开 / 合拢星环');
  }
  const dt = Math.min(0.2, Math.max(1 / 120, t - two.lastT));
  two.lastT = t;

  // ✊✊ 双手握拳 → 持续放烟花（连续 3 帧确认，避免误判）
  const bothFist = hands.every((lm) => classifyHand(toUserSpace(lm, aspect)) === 'fist');
  two.fistCount = bothFist ? two.fistCount + 1 : 0;
  if (two.fistCount >= 3) {
    two.fistHold += dt;
    if (two.fistHold > FX.fistsHold) {
      fx.fireworks('✊✊', 4, two.fistToasted);
      two.fistToasted = true;
    }
  } else {
    two.fistHold = 0;
    two.fistToasted = false;
  }

  // 双手距离 → 星环大小
  world.ringSpringLoose = false;
  world.ringScaleTarget = THREE.MathUtils.clamp(two.s0 * (d / two.d0), 0.5, 2.0);
  // 双手像方向盘一样转动 → 星球顺 / 逆时针旋转
  const dAng = wrapAngle(ang - two.prevAng);
  two.prevAng = ang;
  if (Math.abs(dAng) > 0.003) rotateView(0, 0, dAng * CAM.rotGain);

  if (two.fistCount >= 3) setBadge('✊✊', '烟花！', 'fx');
  else setBadge('🙌', `星环 ×${world.ringScaleTarget.toFixed(2)}`, 'open');
}

function handleOneHand(lm, aspect, t, wlm) {
  const r = analyzer.update(lm, aspect, t, wlm);
  const g = r.gesture;
  const tNow = now();

  // 🔄 三维旋转：张开 / 握拳 / 普通手势时，手掌怎么转星球就怎么转
  //    左右扭 → 顺 / 逆时针；前后倾 → 前后翻；左右摆 → 左右转
  if (g === 'open' || g === 'fist' || g === 'other') {
    const k = CAM.rotGain, kd = CAM.rotGain * CAM.depthGain;
    rotateView(r.rot.x * kd, r.rot.y * kd, r.rot.z * k);
  }

  // 👊 出拳（握拳快速冲向摄像头）→ 陨石撞击
  if (g === 'fist' && r.scaleVel > FX.punchVel && r.holdTime > 0.08) {
    fx.impact();
    noZoomUntil = tNow + 0.9; // 出拳后收手，不要误触发“拉远”
  }

  // ✊ 握拳 + 远离摄像头 → 飞离（保持握拳持续加速，张手停止）
  if (g === 'fist') {
    if (r.scaleVel < -CAM.pullThresh && r.holdTime > 0.1 && tNow > noZoomUntil) cam.zoomOut = true;
  } else {
    cam.zoomOut = false;
  }

  // 🖐 五指张开 + 靠近摄像头 → 快速靠近
  if (g === 'open' && r.scaleVel > CAM.pullThresh && r.holdTime > 0.1) {
    cam.outVel = 0;
    cam.targetDist = Math.max(CAM.min, cam.targetDist * Math.exp(-r.scaleVel * CAM.inGain * r.dt));
  }

  // 👋 挥手（张开手掌快速左右移动）→ 星环涟漪
  if (g === 'open' && Math.abs(r.vx) > FX.waveVel) fx.ripple(Math.sign(r.vx));

  // ☝️ 食指指向 → 引力漩涡
  handPointer.active = g === 'point';
  if (handPointer.active) {
    handPointer.x = THREE.MathUtils.clamp((r.tip.x - 0.5) * 2 * POINTER_REACH, -1, 1);
    handPointer.y = THREE.MathUtils.clamp(-(r.tip.y - 0.5) * 2 * POINTER_REACH, -1, 1);
  }

  // 🤏 捏合拖动 → 像拨地球仪：左右拖 = 左右转，上下拖 = 前后翻；松手后带惯性继续转
  if (g === 'pinch') {
    cam.holding = true;
    if (pinchState.prev && pinchState.instance === r.instance) {
      const dx = r.pinchPt.x - pinchState.prev.x;
      const dy = r.pinchPt.y - pinchState.prev.y;
      const rx = dy * CAM.pinchGain, ry = dx * CAM.pinchGain;
      rotateView(rx, ry, 0);
      // 记录甩动速度，松手后作为惯性
      _v.set(rx / r.dt, ry / r.dt, 0).clampLength(0, 8);
      cam.omega.lerp(_v, 0.5);
    }
    pinchState.prev = r.pinchPt;
    pinchState.instance = r.instance;
  } else if (pinchState.prev) {
    pinchState.prev = null;
    cam.holding = false;
  } else {
    cam.holding = false;
  }

  // ✌️ 比耶（保持 0.3 秒）→ 超新星
  if (g === 'victory' && r.holdTime > 0.3 && fired.victory !== r.instance) {
    fired.victory = r.instance;
    fx.supernova();
  }

  // 👍 点赞（保持 0.4 秒）→ 切换配色
  if (g === 'thumb' && r.holdTime > 0.4 && fired.thumb !== r.instance) {
    fired.thumb = r.instance;
    fx.theme();
  }

  // 🤘 摇滚 → 持续流星雨
  if (g === 'rock' && r.holdTime > 0.2) {
    rockAcc += r.dt * 9;
    while (rockAcc >= 1) { world.spawnMeteor(); rockAcc -= 1; }
    if (fired.rock !== r.instance) { fired.rock = r.instance; toast('🤘 流星雨！'); }
  }

  // 🌙 三指（保持 0.35 秒）→ 召唤卫星
  if (g === 'three' && r.holdTime > 0.35 && fired.three !== r.instance) {
    fired.three = r.instance;
    fx.moon();
  }

  // 🤙 → 黑洞（保持期间持续吞噬）
  holeByHand = g === 'shaka' && r.holdTime > 0.15;

  // 👌 OK → 时间减速
  okActive = g === 'ok' && r.holdTime > 0.15;

  const info = GESTURES[g] || GESTURES.other;
  const label = cam.zoomOut ? '握拳 · 飞离中' : info.label;
  setBadge(info.icon, label, g === 'fist' ? 'fist' : g === 'open' ? 'open' : g === 'other' ? '' : 'fx');
}

function processHands(nowMs) {
  if (!landmarker || video.readyState < 2 || video.currentTime === lastVideoTime) return;
  lastVideoTime = video.currentTime;

  let result;
  try {
    result = landmarker.detectForVideo(video, nowMs);
  } catch (e) {
    console.warn(e);
    return;
  }
  const hands = result.landmarks || [];
  const t = nowMs / 1000;
  const aspect = video.videoWidth / video.videoHeight;
  drawHands(hands);

  if (hands.length === 0) {
    if (t - lastHandSeen > 0.25 && handCount !== 0) {
      handCount = 0;
      resetHandState();
      setBadge(GESTURES.none.icon, GESTURES.none.label);
    }
    return;
  }
  lastHandSeen = t;

  if (hands.length >= 2) {
    handleTwoHands(hands.slice(0, 2), aspect, t);
  } else {
    if (two.active) { endTwoHands(); analyzer.reset(); }
    handleOneHand(hands[0], aspect, t, result.worldLandmarks && result.worldLandmarks[0]);
  }
  handCount = hands.length;
}

function drawHands(hands) {
  const W = overlay.width, H = overlay.height;
  octx.clearRect(0, 0, W, H);
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff8a2a';
  for (const lm of hands) {
    octx.lineWidth = 3;
    octx.strokeStyle = accent;
    octx.shadowColor = accent;
    octx.shadowBlur = 10;
    octx.beginPath();
    for (const [a, b] of HAND_LINKS) {
      octx.moveTo(lm[a].x * W, lm[a].y * H);
      octx.lineTo(lm[b].x * W, lm[b].y * H);
    }
    octx.stroke();
    octx.shadowBlur = 0;
    octx.fillStyle = '#fff';
    for (const p of lm) {
      octx.beginPath();
      octx.arc(p.x * W, p.y * H, 3.2, 0, Math.PI * 2);
      octx.fill();
    }
  }
}

/* ------------------------------------------------------------------ *
 * 摄像头启动
 * ------------------------------------------------------------------ */
async function startCamera() {
  startBtn.disabled = true;
  startBtn.textContent = '正在启动…';
  try {
    statusEl.textContent = '正在请求摄像头权限…';
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
    statusEl.textContent = '正在加载手势模型…';
    landmarker = await loadHandLandmarker();
    statusEl.textContent = '把手伸到摄像头前试试吧 ✋';
  } catch (err) {
    console.error(err);
    statusEl.textContent = `摄像头/模型启动失败：${err.message || err}。可用鼠标和键盘体验。`;
  }
  startOverlay.classList.add('hidden');
}
startBtn.addEventListener('click', startCamera);
skipBtn.addEventListener('click', () => {
  startOverlay.classList.add('hidden');
  statusEl.textContent = '鼠标 / 键盘模式（刷新页面可开启摄像头）';
});
loadHandLandmarker().catch((e) => console.warn('模型预加载失败', e)); // 提前加载，缩短等待

/* ------------------------------------------------------------------ *
 * 鼠标 / 键盘（没有摄像头也能玩）
 * ------------------------------------------------------------------ */
let dragMode = null, lastX = 0, lastY = 0, lastMoveT = 0;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (e.shiftKey) return;
  dragMode = e.button === 2 ? 'roll' : 'orbit';
  lastX = e.clientX;
  lastY = e.clientY;
  lastMoveT = now();
  cam.holding = true;
  cam.omega.set(0, 0, 0);
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  mousePointer.active = e.shiftKey;
  mousePointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  mousePointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  if (dragMode) {
    const t = now();
    const dt = Math.max(1 / 240, t - lastMoveT);
    lastMoveT = t;
    const dx = (e.clientX - lastX) / window.innerWidth;
    const dy = (e.clientY - lastY) / window.innerHeight;
    if (dragMode === 'orbit') {
      // 左键：任意方向拖动旋转
      const rx = dy * CAM.pinchGain * 0.8, ry = dx * CAM.pinchGain;
      rotateView(rx, ry, 0);
      _v.set(rx / dt, ry / dt, 0).clampLength(0, 8);
    } else {
      // 右键：顺 / 逆时针
      const rz = -dx * CAM.pinchGain;
      rotateView(0, 0, rz);
      _v.set(0, 0, rz / dt).clampLength(0, 8);
    }
    cam.omega.lerp(_v, 0.5);
  }
  lastX = e.clientX;
  lastY = e.clientY;
});
canvas.addEventListener('pointerup', () => {
  if (now() - lastMoveT > 0.08) cam.omega.set(0, 0, 0); // 停住后再松手就不甩
  dragMode = null;
  cam.holding = false;
});
canvas.addEventListener('pointerleave', () => { mousePointer.active = false; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.outVel = 0;
  cam.targetDist = THREE.MathUtils.clamp(cam.targetDist * Math.exp(e.deltaY * 0.0012), CAM.min, CAM.max);
}, { passive: false });

window.addEventListener('keydown', (e) => {
  if (e.repeat && e.code !== 'Space') return;
  switch (e.code) {
    case 'Digit1': fx.supernova('⌨️'); break;
    case 'Digit2': fx.theme('⌨️'); break;
    case 'Digit3': fx.meteors('⌨️'); break;
    case 'Digit4': keyHole = true; break;
    case 'Digit5': fx.moon('⌨️'); break;
    case 'Digit6': fx.impact('⌨️'); break;
    case 'Digit7': fx.ripple(1, '⌨️'); break;
    case 'Digit8': fx.fireworks('⌨️', 6); break;
    case 'Space': keySlow = true; e.preventDefault(); break;
    case 'KeyH': hud.classList.toggle('collapsed'); break;
    case 'KeyR': resetView(); toast('↺ 视角复位'); break;
    case 'KeyF':
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen?.();
      break;
    case 'ShiftLeft': case 'ShiftRight': mousePointer.active = true; break;
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') keySlow = false;
  if (e.code === 'Digit4') keyHole = false;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') mousePointer.active = false;
});
$('hud-toggle').addEventListener('click', () => hud.classList.toggle('collapsed'));

/* ------------------------------------------------------------------ *
 * 主循环
 * ------------------------------------------------------------------ */
window.addEventListener('resize', () => world.resize());
applyThemeUI(THEMES[0]);

const timer = new THREE.Timer();
let wasSlow = false;
world.renderer.setAnimationLoop((time) => {
  timer.update(time);
  const rawDt = timer.getDelta();
  const dt = Math.min(rawDt, 0.05);
  world.adaptQuality(rawDt);

  processHands(performance.now());

  // 引力漩涡：手势优先，其次 Shift + 鼠标
  const ptr = handPointer.active ? handPointer : mousePointer;
  world.setPointer(ptr.x, ptr.y, ptr.active);

  // 🤙 黑洞
  const hole = holeByHand || keyHole;
  if (hole !== wasHole) {
    world.setBlackHole(hole);
    toast(hole ? '🤙 黑洞吞噬！' : '💥 星球重生');
    wasHole = hole;
  }

  // 👌 慢动作
  const slow = okActive || keySlow;
  world.timeScaleTarget = slow ? SLOW_MO : 1;
  if (slow && !wasSlow) toast('👌 时间减速');
  wasSlow = slow;

  updateCamera(dt);
  world.update(dt);
  world.render();

  // 漩涡光标
  const s = world.pointerStrength;
  cursorEl.style.opacity = s.toFixed(3);
  cursorEl.style.transform = `translate(${((world.pointer.x + 1) / 2) * window.innerWidth}px, ${
    ((1 - world.pointer.y) / 2) * window.innerHeight
  }px) translate(-50%, -50%) scale(${0.6 + s * 0.4})`;
});

statusEl.textContent = '点击按钮开启摄像头';
if (window.innerWidth < 700) hud.classList.add('collapsed'); // 小屏默认收起说明面板

// 调试用：在浏览器控制台里可以访问
window.__planet = { world, cam, fx, rotateView, resetView };
