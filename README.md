# AR 直播互动 Demo

面试作品技术骨架。Vite + 原生 TypeScript（strict），仅使用精确锁定的 `@mediapipe/tasks-vision`；按 M0–M5 逐项验收，每项独立提交。main 保留礼物公共架构；独立 X-Ray 分支已完成 X1 双手骨骼及裁切修复，当前 X2 透镜与表情揭晓等待验收。其他礼物保持占位行为。页面标题、权限说明、状态与错误提示全部使用英文（用户在 M1 前确认）。

## 本地运行

使用 Node.js 24 LTS（最低 22.12）：

```sh
npm ci
npm run dev
```

打开终端给出的 localhost 地址，标签页标题为 `AR Live Demo`。点击 `Start camera` 后才请求前置摄像头，不请求麦克风。手机实机测试请使用生产 HTTPS 链接，局域网 HTTP 地址不能访问摄像头。

```sh
npm run build
npm run preview
npm test
```

构建依次执行运行时复制、TypeScript 严格检查、Vite 打包和生产资源 SHA-256 校验。`package-lock.json` 一并提交；安装和构建都不下载模型。`postinstall` 和构建前都会从已安装的精确版本依赖复制完整 wasm 目录（包含配套 JS），避免 JS / wasm 版本错配。生成目录不提交。

## 自托管资源

- `public/models/face_landmarker.task`：官方 float16 v1。
- `public/models/hand_landmarker.task`：官方 float16 v1。
- `public/models/manifest.json`：下载来源、字节数、SHA-256；两个二进制模型直接提交 Git，不使用 LFS。
- `public/mediapipe/wasm/`：由 `npm run assets:copy` 自动生成。
- Vite 原样复制上述资源到 `dist/models/` 和 `dist/mediapipe/wasm/`。

官方模型下载地址仅用于开发时准备资源，运行时使用 `src/config.ts` 中的同源路径。禁止引入 CDN、远程字体和旧版 MediaPipe 包。

## 三层边界

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 感知 | `camera.ts`、`vision.ts` | 摄像头及唯一模型入口，输出统一感知结果 |
| 效果 | `render.ts`、`gifts/<id>/` | 读取感知结果，绘制一张非镜像离屏画布；未来扩展物理和粒子 |
| 界面 | `views.ts`、`hud.ts`、`layout.ts` | 复制画布到视图；CSS 镜像；独立 DOM 文本与控件 |
| 编排与共享 | `main.ts`、`config.ts`、`crop.ts`、`events.ts` | 生命周期、配置、裁切坐标换算、事件总线 |

`vision.ts` 提供人脸与双手感知，`hud.ts` 提供每个视图独立的 DOM 调试面板；`events.ts` 提供有类型的礼物事件总线。`layout.ts` 提供电脑双视图与手机直播间外壳。

`SceneRenderer` 持有一张不插入 DOM 的 HTMLCanvasElement 作为离屏画布，兼容 Safari；离屏输出宽度为 540，高度随实际显示容器比例计算；源裁切区域由实际 `videoWidth` / `videoHeight` 和容器宽高计算，保留小数以避免比例偏差。`ViewPresenter` 只复制画布，镜像仅由 `.is-mirrored { transform: scaleX(-1) }` 实现。所有文字都在独立 DOM 层。

`normalizedToCropPixel` 将完整原始画面的归一化关键点换算到裁切后的输出画布像素；裁切外点返回 `null`，不修改原始点。M2 起的所有关键点绘制必须经过此函数。模型始终读取完整原始 video，而非裁切画布。

主循环使用 requestAnimationFrame，只在 `video.currentTime` 改变时调用模型；礼物动画与舞台变化可重绘缓存感知结果，不重复推理；切后台取消循环，返回前台恢复；停止或离开页面释放轨道。取消授权等待后，晚到的 MediaStream 也会立即释放。摄像头轨道意外结束时提示重新连接。

## Vercel 部署

使用 Vite 预设；仓库根目录即项目根目录，安装 `npm ci`，构建 `npm run build`，输出 `dist`。`vercel.json` 已配置预设、命令和二进制 MIME 类型。构建必须包含模型和 wasm，缺失或内容不一致会失败。

部署完成后执行：

```sh
npm run verify:deployment -- https://你的生产域名
```

此检查使用公开 HTTPS 地址逐项下载并核对模型及配套 JS / wasm 的 SHA-256，验证 HTTP 状态和 wasm MIME 类型，能识别缺失文件被错误回退为 HTML 的情况。

## 验收节奏

- M0：项目、资源、GitHub、Vercel 空页面；已通过。
- M1：点击开始、摄像头、9:16 中心裁切、离屏输出、镜像和权限拒绝提示；已通过。
- M2：人脸关键点、表情系数、人脸耗时；已通过。
- M3：手部关键点、左右手、完整调试指标；已通过。
- M4：错误状态、部署、电脑/手机帧率记录及首载优化；已通过。
- M5：电脑双视图、手机直播间外壳、礼物占位与事件总线已完成，等待用户验收。

每个里程碑完成后停止，提供验证方式与验收标准，得到确认后再进行下一项。

## M1 验证

- 已在桌面 Chrome 实测：真实摄像头输入 1280×720、裁切 405×720、输出 540×960；停止后回到开始页。已检查 390×844 手机视口布局。
- `npm test`：覆盖横屏/竖屏/超长画面裁切、边界坐标、裁切外点保留、取消授权、播放失败时轨道释放、不请求音频、单画布多视图、重复帧跳过与后台恢复。无额外测试依赖；测试中的摄像头为模拟对象。
- `npm run build`：严格类型检查、生产构建和资源完整性校验。
- 电脑 Chrome 和手机 Safari/Chrome 打开 https://ar-live-demo.vercel.app，首次加载不能自动申请相机权限。
- 点击 `Start camera` 并允许：画面为居中裁切的 9:16、没有拉伸，举左手时预览像镜子一样响应；文字保持正常方向。
- 手机旋转方向或浏览器调整尺寸后，裁切仍居中且比例不变。
- 切走页面再返回，预览继续；`Stop camera` 后摄像头占用释放，可重新开始。
- 拒绝权限时，显示 `Camera access was denied…` 与 `Try again`，可在浏览器设置恢复权限后重试。
- 无真实手机自动化环境；真实手机摄像头与 iOS 系统权限表现由用户验收，不能用桌面窄视口检查代替。


## M2 感知与验收

- `vision.ts` 是唯一模型入口。用户点击开始并接通摄像头后，才动态载入 Tasks Vision、解析 `/mediapipe/wasm` 并下载同源人脸模型。状态区显示加载阶段文字。
- 已依照安装包 `vision.d.ts` 配置 `runningMode: VIDEO`、`numFaces: 1`、`outputFaceBlendshapes: true`、`outputFacialTransformationMatrixes: true`。先尝试 GPU，初始化失败自动尝试 CPU，界面显示成功创建实例所用的 delegate。此标签表示模型配置的 delegate；MediaPipe 内部个别子图仍可能在 CPU 上执行。
- 每个新视频帧输出 `PerceptionResult`：原始关键点、按名称索引的表情系数、头部矩阵、手部占位、各模型耗时、delegate、人脸/手数与 hasFace。M2 的手部数组为空、手部耗时和 delegate 为 null，代表尚未启用手部模型。
- 同步检测接收完整原始 video；时间戳以毫秒计，保证严格递增（至少增加 1 ms，兼容较粗的计时精度）。重复解码帧与后台页面不检测。取消加载后，晚到的实例会关闭；初始化串行化，避免快速取消重试导致 wasm 加载器重叠。
- `Show landmarks` 只控制绘制，不暂停或重复模型计算。全部关键点经 `normalizedToCropPixel` 后绘制到共享非镜像离屏画布。裁切外关键点保留在感知结果中。
- `Debug panel` 可关闭 DOM 面板。显示单帧人脸推理耗时、实际配置 delegate、人脸数量与六组表情值；mouthSmile 为左右系数平均值。面板最多每秒更新十次；无脸时清空表情值，并在预览 DOM 层提示 `No face detected`。
- 已完成 15 项自动检查，包括 GPU→CPU 回退、取消加载释放实例、模型缺失提示、严格递增时间戳、完整坐标保留、裁切后绘制、多视图共享结果、后台暂停恢复。
- 桌面 Chrome 的真实摄像头已完成 GPU 初始化与无脸状态检查，单帧推理观察值约 6–16 ms（非 M4 正式帧率测量）。另使用 [MediaPipe 官方静态人像](https://storage.googleapis.com/mediapipe-assets/portrait.jpg) 验证 478 个关键点贴合、表情输出与 4×4 矩阵。临时样本和验证页面未提交、未部署。

验收步骤：

1. 电脑或手机打开生产 HTTPS 链接，点击 `Start camera`，允许权限并等待人脸模型加载。
2. 正对镜头：应看到关键点贴合眼睛、鼻子和嘴，`Faces` 为 1，面板有 `Face time`（ms），预览下方显示 `Face · GPU` 或回退后的 `Face · CPU`。
3. 闭嘴再张嘴：`jawOpen` 应明显升高；微笑、眨眼时对应系数应变化。
4. 移动头部靠近裁切边缘：画内点继续贴合，画外点不绘制；不应出现横向镜像错位。
5. 分别关闭 `Show landmarks` 和 `Debug panel`：视频继续运行，文字不被镜像。
6. 离开镜头：显示无脸提示、`Faces` 为 0、表情值清空；回来后恢复。切后台再返回也应继续更新。

真实手机、动态张嘴响应和主观贴合体验仍由用户实机验收；静态样本不能替代这些检查。M2 验收通过后才接入手部模型。


## M3 双手感知与完整指标

- 根据当前安装版本的类型定义使用 `HandLandmarker`，配置 `runningMode: VIDEO`、`numHands: 2`。读取 `handedness`，不使用已弃用的 `handednesses`；标签按人物自身左右手保留，JS 不反转坐标或交换标签。
- 人脸与手部模型分别优先 GPU，分别失败时回退 CPU，可同时出现 Face GPU / Hand CPU 等组合。取消或失败会释放已成功初始化的模型；停止时关闭两个实例。两模型始终使用与 JS 一致的本地 wasm 和 M0 提交的 float16 模型。
- 每个新视频帧只执行一次人脸检测和一次手部检测，传入同一个严格递增时间戳，汇总成一个 `PerceptionResult`。手部数组包含原始关键点、左右手标签与置信度；不依赖是否检测到人脸。
- 手部关键点与连接线也通过统一坐标换算函数绘制，左手橙色、右手蓝色；颜色说明及标签都在 DOM。裁切外的点保留在感知结果里，绘制时跳过，连接线的两个端点都在裁切内才绘制。
- `DebugHud` 显示：FPS（最近 1 秒的处理帧率）、Face time、Hand time、实际 Camera 分辨率、Crop 尺寸、两模型 delegate、六组表情值、Faces、Hands、左右手及置信度。FPS 统计模型处理并输出的源视频帧，不把无新视频帧的 rAF 计入；开始未满 1 秒时使用已观察时长。切后台会清空计时窗口，恢复后重新积累。
- 关闭面板只停止 DOM 数字更新，仍记录每个处理帧；重新打开能显示当前滑动窗口。关键点开关同时控制脸和手的调试绘制，不改变模型计算次数。
- 已通过 20 项自动检查，包含混合 delegate、手部模型失败后释放人脸、同帧相同时间戳、双手标签与原始坐标保留、手部离开后数据清空、边缘点/连线裁切、1 秒 FPS 窗口和面板关闭后的持续统计。
- 官方 [Hand Landmarker 示例](https://github.com/google-ai-edge/mediapipe-samples/blob/main/examples/hand_landmarker/python/hand_landmarker.ipynb) 使用的 `woman_hands.jpg` 已用于临时本地验证：同一画面检测出 1 张脸、2 只手、每手 21 个点，两模型均为 GPU，边缘绘制贴合。静态样本 FPS 显示为 —；样本和测试页面未提交、未部署。
- 桌面 Chrome 已接通真实摄像头并检查完整指标、关键点与面板开关。正式电脑/手机帧率记录属于 M4；真实手机与动态双手边缘移动仍需要用户验收。

验收步骤：

1. 刷新生产页面，点击 `Start camera`，等待人脸和手部模型均完成初始化。
2. 正脸并举起两只手，确认脸与双手都有关键点，`Faces` 为 1、`Hands` 为 2，左右手标签可见。
3. 分别将手向左右边缘移动：画内点与手指贴合，画外点消失，无横向偏移；再移回来能够恢复。
4. 放下一只手或两只手，手数与左右手信息及时清空或更新。离开人脸仍能独立检测手部。
5. 调试面板中的 FPS、两模型单帧毫秒耗时、实际摄像头/裁切尺寸、各自 GPU/CPU、全部表情值与数量都应可见。
6. 关闭 `Debug panel` 一段时间再打开，FPS 仍反映当前帧率；切后台再返回不应混入后台停顿。关闭 `Show landmarks` 后画面继续运行。

M3 验收通过后再进入 M4 的错误状态补全和电脑/手机性能记录。


## M4 错误与边界状态

所有页面内容继续使用英文。以下状态不会进入空白页：

| 条件 | 行为 | 验证方式 |
| --- | --- | --- |
| 非安全 HTTP 来源 | 页面初始化时提示 `Camera access requires HTTPS`，不申请摄像头 | 局域网 HTTP 地址浏览器实测；localhost 是浏览器允许的安全开发例外 |
| 摄像头权限拒绝 | 提示在浏览器设置允许权限，显示 `Try again` | NotAllowedError 的界面注入测试及自动检查 |
| 没有摄像头 | 提示连接设备 | NotFoundError 的界面注入测试及自动检查 |
| 摄像头被占用/不可读 | 提示关闭其他占用应用后重试 | NotReadableError 的界面注入测试及自动检查 |
| 模型文件 404、错误或返回 HTML | 显示具体模型加载错误并释放摄像头/已创建模型 | 临时测试页面返回 HTTP 200 HTML，真实加载链路验证 |
| wasm 下载/初始化失败 | 依次尝试 GPU、CPU；均失败后显示模型/WebAssembly 提示 | 临时测试页面拦截 wasm 下载，真实 SDK 初始化链路验证 |
| 没有人脸 | 视频继续运行，DOM 提示 `No face detected`，表情清空，手部仍独立检测 | 无脸合成视频输入的真实 SDK 检测及自动检查 |
| 播放或首帧等待卡住 | 20 秒后显示相机超时并释放轨道 | 可控计时器自动检查 |
| 模型/运行时加载一直不返回 | 60 秒后显示超时，提示重新加载；晚到的模型被释放 | 可控计时器自动检查 |
| 前台视频停滞 | 10 秒没有新视频时间后显示可重新启动的提示 | 主循环自动检查；后台时间不计入 |
| 摄像头轨道结束、视频错误、前台恢复播放失败 | 显示明确错误，取消循环，释放资源 | 主循环自动检查 |
| 清理过程中个别资源抛错 | 继续清理其他资源，保留原始错误提示，可再次启动 | 摄像头、模型与主循环自动检查 |

- `.task` 文件会检查 ZIP 标记，避免 SPA 的 HTML 回退被当作模型传入 SDK。模型 fetch 拒绝重定向，资源路径保持同源。
- SDK 初始化不能总是即时取消；超时后界面停止等待，保留串行加载约束。若旧运行时还没有结束，重试会直接提示重新加载页面，避免重叠初始化；旧任务返回时释放资源。
- 故障注入只存在于临时本地测试页面，不是产品开关；这些页面及合成视频不会提交或部署。
- 用户已使用 iPhone 15 Pro + Safari 实测：720×1280，Face/Hand 均为 GPU，10/20/30 秒读数均为 17 FPS；face time 约 17–19 ms，hand time 约 34–36 ms，无明显卡顿。iOS 版本为 27.2.1。首次启动约 30 秒的反馈已纳入后续启动优化，优化后手机首载仍为十几秒，缓存后为 1–2 秒（用户回报）。
- M4 在 main 上整理为一次完整里程碑提交。详细的环境、测试方法、负载、原始读数和局限见 [M4 验证记录](docs/m4-validation.md) 与 [原始测量数据](docs/m4-measurements.json)。

### 双端性能记录方法

1. 打开 M4 测试部署的生产网址，保持前台运行，开启关键点与调试面板，默认理想分辨率为 1280×720。
2. 模型加载完成后预热 10 秒，再连续观察 30 秒。正对摄像头并尽量将双手保持在画面中，记录人脸/手数，不能把空画面和双手检测场景混为同一负载。
3. 记录设备、系统、浏览器、Camera/Crop、Face/Hand delegate、FPS 范围及代表值、两模型单帧耗时和卡顿现象。
4. FPS 是处理并绘制的视频帧在最近 1 秒内的数量，不是显示器刷新率或整个 30 秒的固定帧率；预热、后台和切换页面时间不计入。
5. 手机基线已由用户协助记录，窄视口模拟未计入真实设备结果。完成 M4 记录后等待用户确认，再进入 M5。


### M4 启动优化与复测

用户反馈 iPhone 15 Pro 初次模型加载约 30 秒。现已将两个模型文件的下载提前并行，网络下载可以和 SDK 准备、人脸初始化重叠；两个模型的 SDK 初始化继续串行，取消及失败路径仍释放资源。所有资源保持同源。

模型请求使用清单 SHA-256 作为缓存版本；wasm JS/二进制请求使用 package.json 中精确锁定的 SDK 版本作为缓存版本。Vercel 只对带版本的请求启用 `public, max-age=31536000, immutable`；未带版本的路径保留原缓存行为。模型精度、检测频率、理想摄像头分辨率和 GPU 优先配置沿用 M3。

桌面 Chrome 的实际验证中，新版资源在当前浏览器配置中首次使用约 7.201 秒；刷新后再次启动约 0.494 秒。计时范围为点击 Start camera 至 Stop camera 可见；没有清空浏览器缓存，也不能据此推断 iPhone 的时间。线上版本资源的 SHA-256、MIME 类型与缓存头均通过验证。

用户已在 iPhone 15 Pro / iOS 27.2.1 / Safari 复测：首载仍为十几秒，缓存后为 1–2 秒。后续具体礼物采用按需加载：收到该礼物时展示简单引导，同时准备所需资源，再衔接手势/表情互动。该流程留到具体礼物阶段接入，M5 不改加载时机。


## M5 双视图与直播间外壳（首版记录）

- 视口宽度大于 900px 时并排显示两个手机外框：左侧 Audience view 不镜像、底部有礼物栏；右侧 Host view 镜像、顶部有礼物提示占位。两者共用一次感知和一次离屏绘制，通过 `drawImage` 复制。只有主播 canvas 使用 CSS `scaleX(-1)`，DOM 文本保持正向。
- 900px 及以下只显示全屏主播视图，包含评论占位和右下角 Gift 按钮。9:16 视频等比完整显示，较长手机屏幕的空余空间保留背景，不拉伸视频，也不额外裁切。布局使用动态视口高度和安全区留白。
- 手机底部礼物面板使用原生 dialog，支持点击遮罩、关闭按钮和 Escape 收起；打开时焦点进入面板，关闭后返回 Gift 按钮。切换到电脑布局会关闭面板。
- 两处均为 Rose、Star、Crown 三个占位按钮。点击仅输出 `Gift received: Rose` 等日志，并发送一次 `gift:received` 事件；不播放效果、不改变礼物提示。事件携带 `id`、`name`、`source`（audience/mobile）及 `receivedAt`。
- 未来效果层可通过 `events.on('gift:received', handler)` 订阅，返回函数用于取消订阅。一个订阅者抛错不会阻断其他订阅者。当前没有效果层订阅者。
- Debug panel 默认关闭，电脑侧栏可打开；手机通过 Preview controls 打开。每个视图拥有自己的 DOM 面板和唯一的表情 meter ID，读取同一感知结果。手机跳过不可见观众画布的复制，增加视图不会重复运行模型。
- 已通过 39 项自动检查、严格类型检查、生产构建和六项运行时资源完整性校验。浏览器验证覆盖 1440×900、390×844、900/901px 分界、面板遮罩/关闭/Escape、礼物日志与事件订阅、两份面板。使用带左右标记和动态帧号的合成输入，确认两个画面帧号一致、仅主播画面镜像、DOM 文字正向。合成输入仅用于本地验证，不提交或部署；它不代表实机帧率结果。

验收步骤：

1. 电脑刷新生产网址，点击 Start camera。确认左边 Audience view、右边 Host view 同步显示同一动作；两边镜像方向相反，界面文字均可正常阅读。
2. 左边底部点击三个礼物按钮，浏览器控制台应出现对应 Gift received 日志；画面不产生特效。右边顶部保留礼物提示占位。
3. iPhone Safari 刷新生产网址，开始后应只显示全屏主播直播间，评论占位和右下角 Gift 可见，视频保持比例。点击 Gift 弹出三个礼物按钮，点击面板外空白或 × 收起。
4. 手机打开 Preview controls，分别切换 Show landmarks 和 Debug panel，确认识别与画面继续运行；停止后可重新开始。真实 iPhone Safari 的布局与触摸体验由用户验收。


## M5 界面迭代：TikTok 参考与容器 cover

本节覆盖此前固定 9:16 / 手机留黑边的布局规则。其他摄像头、感知、镜像与三层架构约束继续沿用。

- 设计依据：用户提供的 Figma 节点 `92:1397`（进入前推荐流截图）和直播礼物面板截图。读取了用户提供的 TTDesign 1.13.3 与 TTS Design 1.0.17，采用其视觉规范；本项目保持原生 TypeScript，不接入 skill 配套的 React/Lit/Desagent 运行时。TTS Shop 的商品/支付组件不属于本次范围。
- 观众进入前显示顶部推荐流导航、Summary 和底部导航占位。点击 Start camera 并完成模型加载后，可点 Tap to watch LIVE 进入直播间；电脑主播准备页提供 Go LIVE，同步进入。房间关闭按钮返回准备页，继续使用同一个相机和模型实例。
- 直播间采用截图的头像信息栏、Follow/人数/活动标记、评论和底部 Gift 结构。除进入、退出、礼物、诊断与相机控件外，其余导航/关注/充值/分类均是视觉占位，不发请求、不产生真实业务行为。
- 礼物面板为深色、顶部奖励栏、底部分类与 Recharge 视觉占位；三个现有礼物 Rose / Star / Crown 保持日志 + `gift:received`，没有收费或效果。截图中的十二个具体礼物素材未提供为独立资源，不从截图截取或伪装成真实商品。
- TikTok Sans 为本地 `public/fonts/TikTokSans.ttf`，附 OFL 许可，来自 Google Fonts 官方仓库；运行时全部同源，不使用远程字体链接。
- 电脑手机外框的内容比例为约 9:19.5，手机为整个动态视口。`getViewportSize()` 读取实际显示容器，`calculateCrop` 必须显式接收宽高比；渲染层按与 object-fit: cover 等价的居中区域绘制，540 宽输出缓冲区高度随比例变化。准备页和直播间共用该逻辑，没有二次 CSS 裁切。
- HUD 接收渲染层实际返回的 CropRegion，不再独立按固定比例估算。所有关键点仍从完整原始视频检测，再使用同一个 CropRegion 换算，裁切外点跳过绘制但保留数据。两视图仍共用一次模型检测和一次场景绘制，镜像仅作用于主播 canvas 的 CSS。
- 浏览器验证：桌面 1440×900 时画布 540×1170、原始 1280×720 裁切约 332.3×720；手机 390×844 时画布 540×1169、裁切约 332.7×720；横屏 844×390 时画布变为 540×250。合成左右标记与动态帧号确认同步及镜像方向，官方人像样本确认脸/手关键点仍贴合。测试输入和页面均不提交、不部署；静态/合成样本不代表真机 FPS。

验证步骤：

1. 电脑打开生产页面，点击 Start camera：左侧推荐流预览与右侧开播准备页画面均铺满手机框。点击 Tap to watch LIVE 或 Go LIVE 后进入房间，画面不跳变、不拉伸；两视图同步且镜像相反。
2. 点击观众 Gift，面板贴合该手机框底部；关闭按钮或面板外空白能收起。点击三个礼物，控制台只输出名称并发送事件。
3. iPhone Safari 打开页面，开始后进入房间；视频铺满整个视口，底部 Gift 打开深色面板。旋转手机或地址栏伸缩时无留黑边和拉伸，关键点应继续贴合。
4. 打开 Preview controls / Debug panel，确认 Crop 随实际比例更新。点直播间 × 返回准备页，模型不重复初始化；Stop camera 释放相机。


## N1 首次加载计时

新增 `metrics.ts`，使用 Performance 单调时钟测量模型下载、初始化、首帧推理；SDK 内部 wasm 请求使用同源 Resource Timing 单独统计，保留每次请求的传输大小。统一感知结果附带启动快照，DOM 调试面板和控制台显示同一数据，首帧值不会被后续帧覆盖。

本步不做启动优化，不更改加载/显示顺序、delegate、模型或分辨率；正常模式保留资源 URL 与 fetch 缓存策略。为落实禁止外连约束，页面增加同源连接与字体策略，阻止已安装 SDK 的默认 Google 日志连接。详细口径、无缓存操作和手机测量限制见 [N1 测量协议](docs/n1-measurement.md)。N1 验收前不进入 N2。


N1 测量辅助：调试面板顶部提供 Copy results，复制本轮计时及当前指标；Device details 可修正浏览器未公开/缩减的机型、系统和浏览器版本。复制失败时使用带 Select all 的纯文本弹窗。`?cold=1` 仅为 wasm/模型追加每轮随机查询参数，面板和导出文本会标明 cold 模式；它模拟重新下载，不能清除编译缓存，也不代替 DevTools Disable cache。严格手机无缓存数据仍为待测。


## N2 分阶段启动（本轮限定范围）

- 页面打开后立即后台下载同源 wasm loader / binary 和人脸模型；不请求摄像头权限，不下载手部模型。
- 点击 Start camera 并授权后，先显示原始摄像头裁切画面。首帧完成后开始人脸初始化；人脸首帧完成后，在后台下载和初始化手部模型。画面不等待两个模型全部就绪。
- 预下载的 wasm 通过本地 Blob URL 交给 SDK，同一页中的模型实例共用已下载的字节；不依赖 HTTP 缓存避免二次下载。离开页面释放这些 URL。运行时资源依旧全部自托管，连接策略仅允许同源和本地 Blob。
- 尚未就绪的模型显示 Loading / Not ready，耗时显示 —；人脸初始化失败保留摄像头，手部初始化失败保留摄像头及人脸检测，并显示错误提示。停止后可重新启动。
- 原 Start → LIVE room presented 包含用户在准备页停留的时间，不能代表呈现耗时。现改为 Enter LIVE → room presented，从用户点击进入直播间的动作开始计时，等待两次动画帧后记录；Start → camera presented 独立保留。进入动作以前不填该项。
- 资源下载可以早于 Start，导出数据中的 startMs 因此允许负值；durationMs 始终是该阶段的实际耗时。重启摄像头时，预下载耗时仍指本页最初的资源准备过程。
- 本轮保留准备页和手动进入直播间流程。自动进入、模拟评论、基准校准、预热、玩法提示及后续效果模块按需加载均暂缓；N3/N5 等待逐项验收。

验证：打开页面不点 Start，确认同源 wasm 和 face 请求已经开始、没有 hand 请求且没有权限弹窗。点击 Start 并允许，在 AI 尚未就绪时就应看到画面；随后 Face 就绪、Hand 从等待变为加载再就绪。等待一段时间再点 Go LIVE，Enter LIVE → room presented 应只记录进入动作后的界面呈现时间。Copy results 和 ?cold=1 仍可用；cold 模式只模拟重新下载，不能清除浏览器编译缓存，手机严格无缓存数据继续待测。

自动检查：54 项通过，包含延迟模型时摄像头持续输出、后台暂停恢复、取消与晚到资源清理、GPU 自动回退、手部失败保留人脸和进入计时。浏览器集成检查使用合成视频输入和真实本地模型，确认画面先于 AI 呈现、两模型 GPU 初始化、重启与 Copy results；这不是手机实测或无缓存性能结果。Resource Timing 拆分、GPU/CPU 对比及 2×2 对照表留待最终测试。


## N3 舞台与屏幕适配

舞台 `Stage` 使用容器的实际 CSS 像素尺寸，包含 `width`、`height` 和原始摄像头中的 `crop`。电脑手机框比例为 393:852，手机舞台铺满 100dvh；准备页和直播间共用这一舞台与居中 cover 裁切。安全区域只移动 DOM 控件，不缩小摄像头画面。

入口在检测前计算舞台，感知结果通过 `frame.stage` 附带该值。模型始终读取完整摄像头。`normalizedToStagePixel(point, stage)` 把归一化坐标转换为舞台 CSS 像素，裁切外点返回 null、原始数据保留；后续物理边界与效果位置直接使用这一坐标空间。渲染器将舞台统一缩放到离屏缓冲区，所有视图仍复制同一场景；镜像仍只使用视图 CSS。

监听容器 ResizeObserver、窗口 resize / orientationchange 和 visualViewport resize。尺寸变化后，即使没有新视频帧，也只重新投影上一份感知结果，不重复推理或增加 FPS 样本。手机横屏显示 Please rotate to portrait，并关闭礼物面板；恢复竖屏不重启摄像头或模型。触屏设备横屏宽度超过 900px 时仍保留手机界面。

保留 viewport-fit=cover，手机高度使用 100dvh；顶部、左右和底部 DOM 控件及面板使用 safe-area-inset 变量，电脑框内安全区域为零、继续显示模拟状态栏。调试面板和 Copy results 增加舞台尺寸；面板另显示视口尺寸、裁切原点 x/y（原始视频像素）及裁切宽高。

验收：电脑改变窗口大小，两个框保持 393:852、画面同步无拉伸；手机竖屏画面铺满，预览与进入 LIVE 时构图一致。举手到裁切边缘确认关键点不漂移；横屏出现旋转提示，转回后画面与检测恢复。打开 Debug panel，确认 Viewport / Stage / Crop / Crop origin 随尺寸变化同步更新。iPhone Safari 需实机确认顶部与底部安全区域未遮挡控件。

验证记录：56 项自动检查及生产构建通过。Chrome 使用合成视频和真实本地模型，检查桌面双框、393×852 和 430×932 竖屏、852×393 横屏，以及礼物面板打开后旋转关闭并恢复；本轮未记录性能对照数据，也未将桌面模拟尺寸标为手机实测。N5 等待 N3 验收后进行。


## N5 Figma 直播间界面

视觉来源：[指定设计稿](https://www.figma.com/design/Lac3hXonI2Sv0aPEaJUn0t/Untitled?node-id=12-2) 的 15:21（Feed）、16:49（观众房间）、18:84（礼物面板）、13:3（本地组件）。已用设计上下文与截图核对，参考代码转换为原生 TypeScript / HTML / CSS；没有引入框架或 UI 运行时。以下流程替代早期 M5 的共用进入状态和三个直接发送按钮。

- 电脑左侧初始为 Feed，摄像头开启后显示同一场景的模糊副本；Tap to watch LIVE 进入非镜像观众房间，关闭返回 Feed，不影响右侧主播。右侧直接为主播房间，无 Follow，End 停止摄像头，桌面底栏为工具图标占位。
- 手机直接为全屏主播版式，不绘制假状态栏；Tap to go LIVE 仍通过用户点击请求摄像头，权限等待中可以 Cancel。底栏礼物按钮标注 Simulate viewer gift。
- 两个视图共用同一张离屏画布，只有视图 CSS 镜像。Feed 模糊、头像、文字、评论区、提示和面板均在界面层，不进入离屏画布。
- 顶部信息胶囊、观众头像与数量、排行榜、目标、评论行和系统点赞行按稿件还原。评论顶部用 mask-image 渐隐，新占位评论从底部进入并推动旧评论上移；尊重 prefers-reduced-motion，最多保留三条，后台与礼物面板打开时停止更新。
- 礼物面板为 4 列 12 个占位礼物。点击只选中并显示粉色 Send，再点击 Send 才输出礼物名并发出一次 gift:received，随后关闭。切换、取消选中或点击面板外关闭均不发送。主播提示区只显示收到的礼物名称，不触发任何 AR 玩法。
- 礼物配置独立在 src/gifts.ts，含 id、name、price、icon、isAr。Figma 中 Treasure box 的 Interaction 占位使用 price: 0 / interaction: true；这些是演示数值，无购买或充值行为。

所有 56 个使用中的导出素材均已保存到 public/assets/icons、avatars、media。manifest.json 记录导出来源、原尺寸和 SHA-256，自动检查验证资源完整、无外链 SVG。media 只包含设计稿导出的人像背景，摄像头未开启时作模糊占位；没有整页截图作为实现背景。TikTok Sans 使用本地 Latin 可变 woff2，字重 400 / 500 / 600 / 700 对应 Regular / Medium / SemiBold / Bold，保留 OFL 许可；字体文件构建前下载，运行时没有 Google Fonts 请求。

验收步骤：
1. 电脑打开生产页，对照 Figma：左侧 Feed、右侧主播房间。启动摄像头后，左侧进入 LIVE，确认两边同一动作、方向相反，文字方向正常；左侧退出不影响主播。
2. 打开观众礼物面板：任意选择一个，再选另一个，应只有一个描边、一个 Send；点击 Send，控制台有一次 Gift received，主播提示更新，面板关闭。点击空白处或 Escape 关闭不会发送。
3. 手机查看主播版式：没有假状态栏，礼物入口可打开、选中、发送；横屏提示、竖屏恢复保持 N3 行为。End 后摄像头释放，可以重新开始。iPhone Safari 顶部刘海和底部横条需实机验收。
4. 调试面板、Copy results、cold 模式和分阶段加载继续可用。

验证记录：58 项自动检查及生产构建通过。Chrome 已验证桌面、393×852 手机尺寸、旋转恢复、单次发送、关闭不发送、取消摄像头等待、End 释放，以及合成视频输入配合真实模型的双视图。额外用 59px / 34px 模拟顶部与底部安全区域，确认控件避让；这不是 iPhone 实测。没有进行 Resource Timing 拆分、GPU/CPU 比较或 2×2 测试。N5 验收后开始独立讨论具体玩法。

### N5 线上截图间距调整

按补充的线上截图调整礼物选中态：图标、金币价格、Send 分为独立纵向区域，选中时隐藏名称并保留价格，按钮加宽；每格高度微调，三行仍可完整展示，小屏可滚动。送礼提示改为第二行标签下方的粉色单行横条，带本地礼物图标、英文送礼信息和右侧礼物标记；观众与主播各自显示 DOM 副本。演示发送者标为 Demo viewer；连续送礼更新横条并重置 5 秒显示时间，停止摄像头或销毁界面时清理计时器。不增加玩法或动画。

验证：58 项检查及构建通过；Chrome 393px / 320px 宽度检查选中态价格和 Send 不重叠，桌面双视图横条正常显示，发送后关闭面板、横条自动隐藏。所有素材仍复用已提交的本地 SVG，离屏画布和感知流程不变。

## X0：X-Ray 手部骨骼数据

已从 [BodyParts3D 官方下载页](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html)获取 Release 4.0、PART-OF、99% 减面版本，独立编写本地处理脚本，不读取或复用参考 HTML 中的模型数据。参照其拇指划分方式：手掌合并 8 块腕骨与 4 根掌骨；拇指掌骨单独活动，加上真实的 14 节指骨，共 15 个活动骨段，避免重复计入手掌。只输出右手模型，左手通过局部 Z 反射、反转三角面绕序派生，不翻转摄像头或舞台的 x 坐标。

| 数据 | 实际结果 | 上限 |
| --- | ---: | ---: |
| 手掌顶点 | 2,325 | 3,000 |
| 单个活动骨段最多顶点 | 250 | 300 |
| 总顶点 / 三角面 | 4,316 / 8,514 | — |
| hand.bin | 102,878 字节 | — |
| hand.json | 28,460 字节 | — |
| 二进制＋元数据 | **131,338 字节** | **200,000 字节** |

每个骨段长轴沿局部 +X，近端平面 x=0、远端平面 x=1；手掌使用手腕、食指根、小指根建立局部坐标。二进制保存 Float32 顶点与 Uint16 索引；JSON 保存偏移、计数、坐标约定、来源、校验和及许可。源码档案、Python 工具和离线检查图不参与线上打包。此步没有加载 Three.js、添加 X-Ray 礼物或运行 X 光玩法，主页面不会请求骨骼数据。

本地复现与格式说明见 [X0 数据说明](docs/xray-data.md)，处理脚本为 `scripts/prepare-xray.py`，本地工具版本在 `scripts/requirements-xray.txt`，官方源文件锁在 `scripts/bodyparts3d-source-lock.json`。重复执行后，二进制与 JSON 逐字节一致。[骨骼检查图](docs/xray-model-preview.svg)左侧显示源姿态，右侧显示 15 个已归一化的骨段。

验收：查看检查图，确认手掌与 15 个活动段齐全；运行 `npm test` 检查预算、坐标、索引、左手反射与署名。线上打开 How to play（手机为右侧 ? 按钮），确认许可与修改说明可读。62 项检查及构建通过，桌面和 393×852 手机尺寸已检查面板开关。

BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International

模型数据经过简化、合并和重新对齐。署名与修改说明也已放入 How to play 面板。[官方许可说明](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。

## 独立礼物开发

详见 [礼物开发约定](docs/gift-development.md)。礼物目录自动注册，礼物面板、事件入口、提示区和参数面板共用注册表。新增礼物只新增自己的 `src/gifts/<id>/index.ts`、实现和同源资源；不需要修改中央礼物名单、主循环或调试面板。

`?gift=rose` 在用户开启摄像头、首个画面呈现后自动发送一次 Rose；每次重新开摄像头可再触发。它不会自动请求摄像头权限。现有占位礼物时长为 0，仍只发事件及显示 5 秒到达横幅；持续模式的队列、延时和资源生命周期已通过独立测试。

公共模块：`shared/stage.ts` 提供舞台坐标及边界，`shared/expressions.ts` 提供感知层每会话基准及相对表情判断，`shared/obstacles.ts` 读取带视图标识的 DOM 障碍矩形。`crop.ts` 保留兼容导出。

## X2 emoji attribution

Twemoji graphics © Twitter, Inc. and other contributors, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The nine unmodified SVG files are sourced from [jdecked/twemoji v16.0.1](https://github.com/jdecked/twemoji/tree/v16.0.1/assets/svg) and self-hosted in `public/assets/emoji`; source hashes and full license are included there. Runtime rendering adds transparency, cyan glow and scanlines. No system emoji font is used for effect rendering.

X2 实现与验收步骤见 [X-Ray X2](docs/xray-x2.md)。进入礼物时才加载 emoji 图片；页面默认不下载这些资源。
