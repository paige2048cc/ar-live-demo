# AR 直播互动 Demo

面试作品技术骨架。Vite + 原生 TypeScript（strict），仅使用精确锁定的 `@mediapipe/tasks-vision`；按 M0–M5 逐项验收，每项独立提交。当前实现至 M3 人脸与双手感知、关键点及完整调试面板，不实现玩法和特效。页面标题、权限说明、状态与错误提示全部使用英文（用户在 M1 前确认）。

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
| 效果 | `render.ts` | 读取感知结果，绘制一张非镜像离屏画布；未来扩展物理和粒子 |
| 界面 | `views.ts`、`hud.ts`、`layout.ts` | 复制画布到视图；CSS 镜像；独立 DOM 文本与控件 |
| 编排与共享 | `main.ts`、`config.ts`、`crop.ts`、`events.ts` | 生命周期、配置、裁切坐标换算、事件总线 |

M3 已在 `vision.ts` 接入人脸与双手感知，`hud.ts` 提供完整 DOM 调试面板；`events.ts` 继续占位。`layout.ts` 当前仅提供单个相机预览，M5 再加入双视图与直播间外壳。

`SceneRenderer` 持有一张不插入 DOM 的 HTMLCanvasElement 作为离屏画布，兼容 Safari；输出固定为 540×960，源裁切区域由实际 `videoWidth` / `videoHeight` 计算，保留小数以避免比例偏差。`ViewPresenter` 只复制画布，镜像仅由 `.is-mirrored { transform: scaleX(-1) }` 实现。所有文字都在独立 DOM 层。

`normalizedToCropPixel` 将完整原始画面的归一化关键点换算到裁切后的输出画布像素；裁切外点返回 `null`，不修改原始点。M2 起的所有关键点绘制必须经过此函数。模型始终读取完整原始 video，而非裁切画布。

主循环使用 requestAnimationFrame，只在 `video.currentTime` 改变时绘制；切后台取消循环，返回前台恢复；停止或离开页面释放轨道。取消授权等待后，晚到的 MediaStream 也会立即释放。摄像头轨道意外结束时提示重新连接。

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
- M3：手部关键点、左右手、完整调试指标；待用户实机验收。
- M4：完整错误状态、部署与真实电脑/手机帧率记录。
- M5：电脑双视图、手机直播间外壳、礼物占位与事件总线。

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
