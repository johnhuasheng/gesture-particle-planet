// 所有 GLSL 着色器
// 约定：每个粒子顶点着色器都输出 vColor / vAlpha / vSoft(近景虚化) / vSpark(十字星芒)

/* ---------- 通用：粒子片元（球形发光 + 近景散景 + 星芒） ---------- */
export const particleFrag = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSoft;
  varying float vSpark;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    if (d > 1.0) discard;

    // 近处的粒子变成柔和的散景光斑
    float core = smoothstep(mix(0.55, 0.12, vSoft), 0.0, d);
    float glow = exp(-d * d * mix(3.2, 1.4, vSoft));
    float a = core * mix(0.7, 0.22, vSoft) + glow * mix(0.3, 0.3, vSoft);
    a += vSoft * smoothstep(0.7, 0.93, d) * smoothstep(1.0, 0.93, d) * 0.22; // 散景边缘亮环

    // 高亮粒子的十字星芒
    if (vSpark > 0.001) {
      float sx = exp(-abs(c.y) * 60.0) * (1.0 - smoothstep(0.0, 0.5, abs(c.x)));
      float sy = exp(-abs(c.x) * 60.0) * (1.0 - smoothstep(0.0, 0.5, abs(c.y)));
      a += (sx + sy) * vSpark * 0.9;
    }

    a *= vAlpha;
    vec3 col = vColor + vec3(1.0, 0.95, 0.85) * pow(core, 3.0) * 0.35 * length(vColor);
    gl_FragColor = vec4(col, a);
  }
`;

/* ---------- 通用：引力漩涡（屏幕空间推开 + 卷动） ---------- */
const pointerChunk = /* glsl */ `
  uniform vec2 uPointer;
  uniform float uPointerStrength;
  uniform float uAspect;
  vec4 applyPointer(vec4 mv, out float glow) {
    vec4 clip = projectionMatrix * mv;
    vec2 ndc = clip.xy / clip.w;
    vec2 d = (ndc - uPointer) * vec2(uAspect, 1.0);
    float dist2 = dot(d, d);
    float f = exp(-dist2 / 0.018) * uPointerStrength;
    glow = f;
    vec2 dir = d / max(sqrt(dist2), 1e-4);
    vec2 swirl = vec2(-dir.y, dir.x);
    mv.xy += (dir * 0.85 + swirl * 0.7) * f * 0.11 * (-mv.z);
    return mv;
  }
`;

const softChunk = /* glsl */ `
  float nearSoft(float z) { return smoothstep(16.0, 4.5, z); }
`;

const palChunk = /* glsl */ `
  vec3 pal5(vec3 c0, vec3 c1, vec3 c2, vec3 c3, vec3 c4, float t) {
    t = clamp(t, 0.0, 1.0) * 4.0;
    if (t < 1.0) return mix(c0, c1, t);
    if (t < 2.0) return mix(c1, c2, t - 1.0);
    if (t < 3.0) return mix(c2, c3, t - 2.0);
    return mix(c3, c4, t - 3.0);
  }
  vec3 rotY(vec3 p, float a) {
    float c = cos(a), s = sin(a);
    return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  }
`;

/* ---------- 星球 ---------- */
export const planetVert = /* glsl */ `
  uniform float uTime;
  uniform float uScale;
  uniform vec3 uLightDir;
  uniform float uBurst;
  uniform float uSpin;
  uniform float uHole;
  uniform float uHoleSpin;
  uniform float uPlanetR;
  uniform vec4 uImpact;       // xyz = 撞击点方向, w = 撞击后经过的时间
  uniform vec3 uPalA[5];
  uniform vec3 uPalB[5];
  uniform float uPalMix;
  attribute float aSize;
  attribute float aPhase;
  attribute float aShell;
  attribute float aT;
  attribute float aBright;
  attribute float aWhite;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSoft;
  varying float vSpark;
  ${pointerChunk}
  ${softChunk}
  ${palChunk}

  void main() {
    vec3 n0 = normalize(position);

    // 差速自转：赤道快、两极慢，相邻条带相互流动
    float lat = n0.y;
    float spin = uSpin + uTime * (0.035 * (1.0 - lat * lat) + 0.014 * sin(lat * 13.0));
    vec3 p = rotY(position, spin);
    vec3 n = normalize(p);

    // 👊 陨石撞击：撞击点闪光 + 沿球面扩散的环形波
    float impactGlow = 0.0;
    if (uImpact.w < 6.0) {
      float it = uImpact.w;
      float th = acos(clamp(dot(n, uImpact.xyz), -1.0, 1.0));
      float wave = exp(-pow((th - it * 1.25) / 0.13, 2.0)) * exp(-it * 0.8);
      float flash = exp(-th * th / 0.03) * exp(-it * 3.0);
      p += n * (wave * 1.4 + flash * 3.0 * (0.3 + aPhase));
      impactGlow = wave * 1.8 + flash * 5.0;
    }

    // ✌️ 超新星：沿法线炸开再弹回
    float burstAbs = clamp(abs(uBurst), 0.0, 1.0);
    p += n * uBurst * (3.0 + aPhase * 16.0 + (1.0 - aShell) * 6.0);

    // 🤙 黑洞：粒子被卷入并压扁成吸积盘
    float h = 0.0, heat = 0.0;
    if (uHole > 0.001) {
      h = smoothstep(aPhase * 0.4, aPhase * 0.4 + 0.6, uHole);
      float rxz = length(p.xz);
      float rd = uPlanetR * (0.5 + 1.8 * aPhase);
      float rNow = mix(rxz, rd, h);
      float ang = atan(p.z, p.x) + uHoleSpin * pow(uPlanetR / max(rNow, 1.0), 1.5) * h;
      p = vec3(cos(ang) * rNow, p.y * (1.0 - h * 0.94), sin(ang) * rNow);
      heat = 1.0 - clamp((rNow - uPlanetR * 0.5) / (uPlanetR * 1.8), 0.0, 1.0);
    }

    vec4 world = modelMatrix * vec4(p, 1.0);
    vec3 nW = normalize(world.xyz);
    vec3 V = normalize(cameraPosition - world.xyz);
    float ndv = dot(nW, V);
    float lambert = max(dot(nW, uLightDir), 0.0);
    float rim = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.5);
    float light = 0.16 + 0.95 * lambert + rim * 0.8;
    float back = smoothstep(-0.25, 0.12, ndv);
    float tw = 0.82 + 0.18 * sin(uTime * (1.2 + aPhase * 0.5) + aPhase * 6.2831);
    // 表面“沸腾”的颗粒感
    float gran = 0.88 + 0.24 * sin(dot(n0, vec3(17.0, 23.0, 11.0)) + uTime * 0.9 + aPhase * 4.0);

    vec3 ca = pal5(uPalA[0], uPalA[1], uPalA[2], uPalA[3], uPalA[4], aT);
    vec3 cb = pal5(uPalB[0], uPalB[1], uPalB[2], uPalB[3], uPalB[4], aT);
    float y01 = n0.y * 0.5 + 0.5;
    float sweep = smoothstep(y01 - 0.15, y01 + 0.15, uPalMix * 1.3 - 0.15);
    vec3 base = mix(ca, cb, sweep);
    base = mix(base, vec3(1.0, 0.94, 0.8), aWhite) * aBright;

    vec3 col = base * mix(1.0, light * gran, aShell) * tw;
    col = mix(col, base * 1.6 + vec3(0.15), burstAbs * 0.5);
    col *= 1.0 + impactGlow;

    if (h > 0.0) {
      // 吸积盘：内热外冷 + 多普勒增亮（朝向镜头运动的一侧更亮）
      vec3 tanW = normalize(mat3(modelMatrix) * vec3(-p.z, 0.0, p.x));
      float doppler = 1.0 + 0.75 * dot(tanW, V);
      vec3 hc = pal5(uPalB[0], uPalB[1], uPalB[2], uPalB[3], uPalB[4], 0.15 + heat * 0.7);
      hc = mix(hc, vec3(1.0, 0.97, 0.9), pow(heat, 4.0) * 0.5) * (0.2 + heat * 0.7) * doppler;
      col = mix(col, hc, h);
    }

    float glow;
    vec4 mv = applyPointer(viewMatrix * world, glow);
    gl_Position = projectionMatrix * mv;

    float spark = aWhite > 0.0 ? 0.55 : 0.0;
    gl_PointSize = clamp(aSize * (1.0 + glow * 0.8 + spark * 0.9) * uScale / -mv.z, 1.5, 150.0);

    vColor = col * (1.0 + glow * 1.6);
    float visible = mix(1.0, back, aShell * 0.9 + 0.1);
    visible = mix(visible, 1.0, max(burstAbs * 0.7, h));
    vAlpha = mix(0.55, 1.0, aShell) * visible * (1.0 - burstAbs * 0.45) * (1.0 - h * 0.5);
    vSoft = nearSoft(-mv.z);
    vSpark = spark * (0.6 + 0.4 * sin(uTime * 2.0 + aPhase * 40.0)) * (1.0 - vSoft);
  }
`;

/* ---------- 星环 ---------- */
export const ringVert = /* glsl */ `
  uniform float uTime;
  uniform float uScale;
  uniform vec3 uLightDir;
  uniform float uPlanetR;
  uniform float uRingScale;
  uniform vec2 uShock;       // 超新星冲击波：x = 半径, y = 强度
  uniform vec3 uRipple;      // 挥手涟漪：x = 时间, y = 强度, z = 方向
  uniform float uHole;
  uniform float uHoleSpin;
  uniform vec3 uRingTint;
  attribute float aSize;
  attribute float aPhase;
  attribute float aRadius;
  attribute float aAngle;
  attribute float aSpeed;
  attribute float aHeight;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSoft;
  varying float vSpark;
  ${pointerChunk}
  ${softChunk}
  void main() {
    float r = aRadius * uRingScale;
    r = mix(r, r * 0.82, uHole);
    float band = exp(-pow((r - uShock.x) / 2.2, 2.0)) * uShock.y;
    r += band * 1.6;

    float ang = aAngle + uTime * aSpeed / pow(uRingScale, 1.5)
              + uHoleSpin * 0.4 * pow(uPlanetR / r, 1.5) * uHole;

    // 👋 涟漪：一圈向外传播的波浪
    float front = uPlanetR * 1.2 + uRipple.x * 30.0;
    float rip = uRipple.y * exp(-pow((r - front) / 4.5, 2.0)) * exp(-uRipple.x * 0.45);
    float y = aHeight + band * 1.8 * sin(aPhase * 6.2831)
            + rip * 2.8 * uRipple.z * (0.75 + 0.25 * sin(ang * 3.0));

    vec3 p = vec3(cos(ang) * r, y, sin(ang) * r);
    vec4 world = modelMatrix * vec4(p, 1.0);

    float proj = dot(world.xyz, uLightDir);
    float distToAxis = length(world.xyz - proj * uLightDir);
    float shadow = proj < 0.0 ? smoothstep(uPlanetR * 0.92, uPlanetR * 1.08, distToAxis) : 1.0;
    float tw = 0.75 + 0.25 * sin(uTime * (1.5 + aPhase) + aPhase * 12.0);

    float glow;
    vec4 mv = applyPointer(viewMatrix * world, glow);
    gl_Position = projectionMatrix * mv;

    float spark = step(0.988, aPhase) * (0.55 + 0.45 * sin(uTime * 3.0 + aPhase * 90.0));
    gl_PointSize = clamp(aSize * (1.0 + glow * 0.9 + band * 0.8 + rip * 0.6 + spark * 1.2) * uScale / -mv.z, 1.5, 150.0);

    float holeHeat = uHole * 0.35 * smoothstep(uPlanetR * 3.0, uPlanetR * 1.2, r) - uHole * 0.55;
    vColor = color * uRingTint * (0.22 + 0.78 * shadow) * tw
           * (1.0 + glow * 1.8 + band * 1.2 + rip * 1.6 + holeHeat);
    vAlpha = 1.0;
    vSoft = nearSoft(-mv.z);
    vSpark = spark * (1.0 - vSoft);
  }
`;

/* ---------- 卫星（🌙 三指召唤） ---------- */
export const moonVert = /* glsl */ `
  uniform float uTime;
  uniform float uScale;
  uniform vec3 uLightDir;
  uniform float uPlanetR;
  attribute float aSize;
  attribute float aPhase;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSoft;
  varying float vSpark;
  ${pointerChunk}
  ${softChunk}
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec3 center = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 n = normalize(world.xyz - center);
    vec3 V = normalize(cameraPosition - world.xyz);
    float ndv = dot(n, V);
    float lambert = max(dot(n, uLightDir), 0.0);
    float proj = dot(world.xyz, uLightDir);
    float dA = length(world.xyz - proj * uLightDir);
    float shadow = proj < 0.0 ? smoothstep(uPlanetR * 0.92, uPlanetR * 1.08, dA) : 1.0;
    float light = 0.12 + 1.1 * lambert * shadow + pow(1.0 - clamp(ndv, 0.0, 1.0), 2.5) * 0.7;
    float back = smoothstep(-0.2, 0.15, ndv);
    float tw = 0.85 + 0.15 * sin(uTime * 1.3 + aPhase * 20.0);

    float glow;
    vec4 mv = applyPointer(viewMatrix * world, glow);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * (1.0 + glow * 0.8) * uScale / -mv.z, 1.5, 150.0);
    vColor = color * light * tw * (1.0 + glow * 1.5);
    vAlpha = back;
    vSoft = nearSoft(-mv.z);
    vSpark = 0.0;
  }
`;

/* ---------- 背景星空 ---------- */
export const starVert = /* glsl */ `
  uniform float uTime;
  uniform float uScale;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpark;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSoft;
  varying float vSpark;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * (1.0 + aSpark * 2.5) * uScale / -mv.z, 1.0, 8.0 + aSpark * 22.0);
    float tw = 0.5 + 0.5 * sin(uTime * (0.6 + aPhase) + aPhase * 30.0);
    vColor = color * (0.45 + 0.55 * tw);
    vAlpha = 1.0;
    vSoft = 0.0;
    vSpark = aSpark * (0.5 + 0.5 * tw);
  }
`;

/* ---------- JS 每帧更新的动态粒子（流星、碎片、烟花） ---------- */
export const dynamicVert = /* glsl */ `
  uniform float uScale;
  attribute float aSize;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSoft;
  varying float vSpark;
  ${softChunk}
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize <= 0.0 ? 0.0 : clamp(aSize * uScale / -mv.z, 1.5, 70.0);
    vColor = color;
    vAlpha = aSize <= 0.0 ? 0.0 : 1.0;
    vSoft = nearSoft(-mv.z) * 0.6;
    vSpark = 0.0;
  }
`;

/* ---------- 星云背景（预烘焙噪声贴图 + 主题色） ---------- */
export const nebulaVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
export const nebulaFrag = /* glsl */ `
  uniform sampler2D uNeb;
  uniform vec3 uNebA;
  uniform vec3 uNebB;
  uniform float uNebAmt;
  varying vec2 vUv;
  void main() {
    vec3 t = texture2D(uNeb, vUv).rgb;
    float dens = smoothstep(0.38, 0.95, t.r) * (0.55 + 0.45 * t.b);
    vec3 col = mix(uNebA, uNebB, t.g) * dens * uNebAmt;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ---------- 大气辉光（菲涅尔） ---------- */
export const atmoVert = /* glsl */ `
  varying float vRim;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec3 n = normalize(mat3(modelMatrix) * normal);
    vec3 V = normalize(cameraPosition - world.xyz);
    vRim = 1.0 - max(dot(n, V), 0.0);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
export const atmoFrag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uPower;
  varying float vRim;
  void main() {
    float a = pow(vRim, uPower) * uIntensity;
    gl_FragColor = vec4(uColor * a, a);
  }
`;
