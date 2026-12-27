# 手势粒子星球

用摄像头识别手势，旋转和缩放三维粒子星球，触发超新星、黑洞和流星雨等效果。

[打开在线演示](https://johnhuasheng.github.io/gesture-particle-planet/) · [手机与电脑浏览](https://johnhuasheng.github.io/project-gallery/gesture-particle-planet/) · [作品目录](https://johnhuasheng.github.io/project-gallery/)

## 从这里开始

- [效果截图](https://github.com/johnhuasheng/gesture-particle-planet/tree/main/screenshots)
- [交互代码](https://github.com/johnhuasheng/gesture-particle-planet/tree/main/js)

---

## 原项目文档

<div align="center">

# 手势粒子星球 ✋🪐

**Gesture-controlled Particle Planet**

用摄像头手势操控一颗由数万个发光粒子构成的三维星球：转动、缩放、引爆超新星、召唤黑洞、下流星雨……

打开网页就能玩，**不用下载、不用安装**。

[![▶ 在线体验](https://img.shields.io/badge/%E2%96%B6%20%E5%9C%A8%E7%BA%BF%E4%BD%93%E9%AA%8C-Live%20Demo-ff8a2a?style=for-the-badge)](https://johnhuasheng.github.io/gesture-particle-planet/)
[![下载 ZIP](https://img.shields.io/badge/%E2%AC%87%20%E4%B8%8B%E8%BD%BD-ZIP-2ea44f?style=for-the-badge)](https://github.com/johnhuasheng/gesture-particle-planet/archive/refs/heads/main.zip)
[![Fork](https://img.shields.io/badge/%F0%9F%8D%B4%20%E5%A4%8D%E5%88%BB-Fork-6e40c9?style=for-the-badge)](https://github.com/johnhuasheng/gesture-particle-planet/fork)

[![three.js](https://img.shields.io/badge/three.js-r186-black?logo=threedotjs)](https://threejs.org/)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-Hand%20Landmarker-0097A7?logo=google)](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)
[![Vanilla JS](https://img.shields.io/badge/Vanilla-JavaScript-f7df1e?logo=javascript&logoColor=black)](https://developer.mozilla.org/docs/Web/JavaScript)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[![点击图片直接在线运行](screenshots/hero.jpg)](https://johnhuasheng.github.io/gesture-particle-planet/)

👆 **点击上面的图片或「在线体验」按钮，直接在浏览器里运行**

</div>

---

## 📖 目录

- [✨ 亮点](#-亮点)
- [🚀 三种打开方式](#-三种打开方式)
- [✋ 手势一览](#-手势一览)
- [🎮 键盘和鼠标](#-键盘和鼠标)
- [🍴 复刻：做一份属于你自己的](#-复刻做一份属于你自己的)
- [🧠 它是怎么做到的](#-它是怎么做到的)
- [🔧 项目结构与调参](#-项目结构与调参)
- [❓ 常见问题](#-常见问题)
- [🔗 相关链接](#-相关链接)
- [🌐 English](#-english)

---

## ✨ 亮点

- 🪐 **粒子星球**：约 2 万个发光粒子组成的橙色星球，表面有流动的条纹和一块风暴斑，外面是两层白色星环和一层淡淡的星尘；背景是星空和星云
- ✋ **15 种手势**：单手 13 种、双手 2 种，只要一个普通摄像头
- 🔄 **三维旋转**：手掌怎么转，星球就怎么转，能从正上方俯视星环，也能转到背面
- 💥 **特效**：超新星、黑洞吸积盘、陨石撞击波、流星雨、烟花、卫星、引力漩涡、慢动作、四套配色
- 🎥 **镜头质感**：辉光、近景虚化、十字星芒
- 🧩 **零依赖**：原生 HTML / CSS / JavaScript，不需要构建工具
- 🔒 **隐私**：摄像头画面只在你的浏览器里本地识别，不会上传到任何地方
- 🖱 **没有摄像头也能玩**：鼠标和键盘可以触发所有效果

---

## 🚀 三种打开方式

### ① 在线打开（推荐，什么都不用装）

👉 **<https://johnhuasheng.github.io/gesture-particle-planet/>**

1. 用 **Chrome** 或 **Edge** 打开上面的网址（电脑、手机都行）
2. 点「开启摄像头 · 进入星球」，浏览器询问时点「允许」
3. 把手伸到摄像头前，照着左上角的说明比手势

> 没有摄像头？点「先不用摄像头」，用鼠标和键盘玩。

### ② 下载到电脑运行（Windows）

1. 点 👉 [**下载 ZIP**](https://github.com/johnhuasheng/gesture-particle-planet/archive/refs/heads/main.zip)，解压
2. 双击文件夹里的 **`启动星球.bat`**
3. 如果弹出「Windows 已保护你的电脑」，点 **更多信息 → 仍要运行**（从网上下载的 .bat 都会这样提示）
4. 浏览器会自动打开页面；玩完后关掉那个黑色窗口即可

> ⚠️ **不要直接双击 `index.html`**。浏览器出于安全原因会拦截从本地文件加载的脚本，必须通过一个本地服务器打开。
> `启动星球.bat` 就是这个服务器，它只用 Windows 自带的 PowerShell，**不需要装 Python 或 Node.js**。

### ③ Mac / Linux / 开发者

```bash
git clone https://github.com/johnhuasheng/gesture-particle-planet.git
cd gesture-particle-planet

# 任选一种本地服务器
python3 -m http.server 8848
# 或者
npx serve .
```

然后打开 <http://localhost:8848>。VS Code 用户也可以直接用 **Live Server** 插件打开 `index.html`。

### 运行需要

| 项目 | 要求 |
|---|---|
| 浏览器 | Chrome / Edge 最佳（需要 WebGL 2 和摄像头权限） |
| 摄像头 | 普通的笔记本或 USB 摄像头都可以；没有也能用鼠标玩 |
| 网络 | 首次打开需要联网，从 CDN 加载 three.js、MediaPipe 和手势模型 |
| 访问方式 | 必须是 `https://` 或 `localhost`，否则浏览器不允许使用摄像头 |

---

## ✋ 手势一览

> 小技巧：手离摄像头约 40～80 cm，光线充足、背景简单，识别最稳。

### 镜头控制

| 手势 | 效果 |
|---|---|
| 🔄 **转动手掌** | 手怎么转，星球就怎么转：左右扭 = 顺/逆时针，前后倾 = 前后翻，左右摆 = 左右转 |
| 🤏 **捏合拖动**（拇指和食指捏住，其余收起） | 像拨地球仪一样拖着转，甩一下会带惯性继续转 |
| ✊ **握拳并往后拉** | 镜头飞离星球，先慢后快 |
| 🖐 **五指张开并往前推** | 镜头飞向星球，先快后慢（有最近距离） |

### 单手特效

| 手势 | 效果 |
|---|---|
| ☝️ **食指指向** | 指尖变成引力漩涡，把附近的粒子推开、卷起来 |
| ✌️ **比耶**（保持约 0.3 秒） | 超新星爆发：星球炸开再弹回，冲击波扫过星环 |
| 👍 **点赞** | 切换配色：熔岩橙 → 冰晶蓝 → 星云紫 → 翡翠绿 |
| 🤘 **摇滚手势** | 保持期间持续下流星雨 |
| 👌 **OK 手势** | 时间减速，全场进入慢动作 |
| 🤙 **六**（拇指 + 小指） | 黑洞：星球被卷进去，压扁成旋转的吸积盘；松手后星球重生 |
| 🌙 **三指**（食指 + 中指 + 无名指） | 召唤一颗粒子卫星绕星球公转，最多 3 颗 |
| 👊 **出拳**（握拳快速冲向摄像头） | 陨石撞击：撞击点闪光、溅出碎片，一圈波纹在星球表面扩散 |
| 👋 **挥手**（张开手快速左右挥） | 星环上泛起一圈向外传播的涟漪 |

### 双手

| 手势 | 效果 |
|---|---|
| 🙌 **双手拉开 / 合拢** | 放大 / 缩小星环；两手像转方向盘一样转，星球跟着转 |
| ✊✊ **双手同时握拳** | 连续放烟花 |

---

## 🎮 键盘和鼠标

| 操作 | 效果 |
|---|---|
| 鼠标左键拖动 | 任意方向旋转（松手时甩一下会继续转） |
| 鼠标右键拖动 | 顺 / 逆时针旋转 |
| 滚轮 | 缩放 |
| `Shift` + 移动鼠标 | 引力漩涡 |
| `1` 超新星 · `2` 换配色 · `3` 流星雨 · `4` 黑洞（按住） | |
| `5` 卫星 · `6` 陨石 · `7` 涟漪 · `8` 烟花 | |
| `空格`（按住） | 慢动作 |
| `R` / `H` / `F` | 视角复位 / 收起说明面板 / 全屏 |

---

## 🍴 复刻：做一份属于你自己的

### 方法 A：Fork + GitHub Pages（3 分钟拥有自己的在线版，不用写代码）

1. 登录 GitHub，点本页右上角的 **Fork**（或点这里 👉 [Fork](https://github.com/johnhuasheng/gesture-particle-planet/fork)）
2. 在你 Fork 出来的仓库里，进入 **Settings → Pages**
3. **Source** 选 `Deploy from a branch`，**Branch** 选 `main`，目录选 `/ (root)`，点 **Save**
4. 等 1～2 分钟，刷新页面，顶部会出现你自己的网址：`https://你的用户名.github.io/gesture-particle-planet/`

之后在网页上直接编辑文件（比如改 `js/main.js` 里的参数），保存后几十秒就会自动更新到你的在线版。

### 方法 B：下载到本地修改

按上面 [② 或 ③](#-三种打开方式) 把项目下载到电脑，用任意编辑器（推荐 VS Code）修改，刷新浏览器就能看到效果。

### 可以从这些地方开始改

| 想改什么 | 去哪里改 |
|---|---|
| 手势灵敏度、旋转速度、镜头距离 | `js/main.js` 顶部的 `CAM` 和 `FX` |
| 星球颜色 / 新增配色主题 | `js/scene.js` 里的 `THEMES` |
| 粒子数量、星环大小 | `js/scene.js` 里的 `#buildPlanet()` 和 `#buildRings()` |
| 粒子形状、发光、特效的样子 | `js/shaders.js` |
| 新增一个手势 | `js/gestures.js` 的 `classifyHand()` 加识别规则，再到 `js/main.js` 的 `handleOneHand()` 里写效果 |

---

## 🧠 它是怎么做到的

```
摄像头画面 ──► MediaPipe Hand Landmarker ──► 每只手 21 个关键点（含 3D 坐标）
                                                   │
                        ┌──────────────────────────┼──────────────────────────┐
                        ▼                          ▼                          ▼
             手指伸直/弯曲 → 手势分类     手掌 4 个点建坐标系 → 三维旋转   手掌大小变化 → 靠近/远离
                        │                          │                          │
                        └──────────────► js/main.js 映射成镜头动作和特效 ◄─────┘
                                                   │
                                                   ▼
                         three.js 渲染：自定义 GLSL 粒子着色器 + 辉光后期
```

- **手势识别**：用「指尖到手腕的距离 ÷ 指根到手腕的距离」判断每根手指是伸直还是弯曲，再组合成比耶、OK、六等手势；同一手势要连续 3 帧一致才算数，防止误触发
- **三维旋转**：用手腕、食指根、中指根、小指根 4 个点搭一个「手掌坐标系」，比较前后两帧就能算出手在空间里转了多少，直接套到星球上
- **靠近 / 远离**：手掌在画面里变大就是在靠近摄像头，变小就是在远离
- **粒子渲染**：所有粒子的形状、发光、旋转、爆炸、黑洞变形都在 GPU 着色器里计算，所以几万个粒子也能流畅运行

---

## 🔧 项目结构与调参

```
gesture-particle-planet/
├── index.html          页面结构 + importmap（从 CDN 引入 three.js 和 MediaPipe）
├── style.css           界面样式
├── 启动星球.bat         Windows 一键启动
├── launcher/
│   └── server.ps1      启动器：纯 PowerShell 写的本地静态服务器
├── js/
│   ├── main.js         入口：镜头控制、手势 → 效果的映射、界面、键鼠操作
│   ├── gestures.js     手势识别：MediaPipe 加载、手势分类、三维旋转计算
│   ├── scene.js        场景：星球、星环、卫星、星空、星云、流星、烟花、各种特效
│   └── shaders.js      所有 GLSL 着色器
├── models/             （可选）放本地手势模型，见其中的说明
├── screenshots/        README 用的截图
├── LICENSE             MIT 开源协议
└── README.md
```

**常用参数**（在 `js/main.js` 顶部）：

| 参数 | 作用 |
|---|---|
| `CAM.min` / `CAM.max` / `CAM.start` | 镜头最近 / 最远 / 初始距离 |
| `CAM.rotGain` / `CAM.depthGain` | 手掌旋转的灵敏度（`depthGain` 管前后翻、左右转） |
| `CAM.pinchGain` / `CAM.spinDecay` | 捏合拖动的速度 / 松手后惯性停下来的快慢 |
| `FX.punchVel` / `FX.waveVel` | 出拳 / 挥手需要多快才触发 |

---

## ❓ 常见问题

<details>
<summary><b>点了「开启摄像头」没反应 / 提示失败？</b></summary>

- 看浏览器地址栏右侧有没有被拦截的摄像头图标，点开改成「允许」后刷新
- 摄像头不能同时被别的软件（微信、Zoom、腾讯会议等）占用
- 必须通过 `https://` 或 `localhost` 打开，直接双击 `index.html` 是不行的
</details>

<details>
<summary><b>画面出来了，但一直「未检测到手」？</b></summary>

- 第一次需要下载约 8 MB 的手势模型，稍等几秒
- 手势模型存放在 Google 的服务器上，**中国大陆网络可能下载不了**。解决办法：按 [`models/说明.txt`](models/说明.txt) 下载 `hand_landmarker.task` 放进 `models/` 文件夹，网页会自动改用本地模型
- 光线太暗、手离太远或太近都会影响识别
</details>

<details>
<summary><b>某个手势总是认不出来 / 容易误触发？</b></summary>

手势要保持得清楚一些：伸直的手指要伸直，收起的要收紧。灵敏度可以在 `js/main.js` 顶部的 `CAM` 和 `FX` 里调整。
</details>

<details>
<summary><b>电脑有点卡？</b></summary>

程序会自动检测帧率，持续掉帧时降低渲染分辨率。也可以关掉其他占用显卡的程序，或者把浏览器窗口缩小一些。
</details>

<details>
<summary><b>双击 启动星球.bat 后窗口一闪就关了？</b></summary>

右键 `启动星球.bat` → 「编辑」可以看到它只是调用了 `launcher/server.ps1`。可以右键 `launcher/server.ps1` →「使用 PowerShell 运行」看具体报错；或者直接用在线版。
</details>

---

## 🔗 相关链接

| | |
|---|---|
| ▶ 在线体验 | <https://johnhuasheng.github.io/gesture-particle-planet/> |
| 📦 源码仓库 | <https://github.com/johnhuasheng/gesture-particle-planet> |
| ⬇ 下载 ZIP | <https://github.com/johnhuasheng/gesture-particle-planet/archive/refs/heads/main.zip> |
| 🏷 发布版本 | <https://github.com/johnhuasheng/gesture-particle-planet/releases> |
| 🐛 反馈问题 | <https://github.com/johnhuasheng/gesture-particle-planet/issues> |
| three.js | <https://threejs.org/> |
| MediaPipe 手部关键点检测 | <https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker> |

---

## 🌐 English

**Gesture-controlled Particle Planet**: a glowing 3D planet made of ~20,000 particles, with two white rings, which you control with hand gestures through your webcam. Built with vanilla HTML/CSS/JS, [three.js](https://threejs.org/) and [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker). No build step, nothing to install.

- ▶ **Live demo:** <https://johnhuasheng.github.io/gesture-particle-planet/> (Chrome / Edge, allow camera access)
- 🖐 **Controls:** rotate your palm to rotate the planet in 3D · pinch & drag to spin it like a globe · fist + pull back to fly away · open palm + push forward to fly in
- 💥 **Effects:** ☝️ gravity vortex · ✌️ supernova · 👍 color themes · 🤘 meteor shower · 👌 slow motion · 🤙 black hole · three fingers for moons · 👊 meteor impact · 👋 ring ripple · 🙌 two hands scale the rings · ✊✊ two fists for fireworks
- 🎮 **No webcam?** Mouse drag rotates, wheel zooms, keys `1`–`8` trigger effects
- 💻 **Run locally:** `python3 -m http.server` in the project folder, or double-click `启动星球.bat` on Windows
- 🍴 **Make your own:** Fork → Settings → Pages → Deploy from `main` / root
- 🔒 Video is processed locally in your browser and is never uploaded.

---

## 📄 License

[MIT](LICENSE) © 2026 [johnhuasheng](https://github.com/johnhuasheng)

如果觉得好玩，欢迎点个 ⭐ Star！
