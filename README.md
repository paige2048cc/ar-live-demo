# AR 直播互动 Demo

面试作品技术骨架。Vite + 原生 TypeScript（strict），仅使用精确锁定的 `@mediapipe/tasks-vision`；按 M0–M5 逐项验收，每项独立提交。当前实现至 M1 摄像头与裁切预览，不加载或运行模型、不实现玩法和特效。页面标题、权限说明、状态与错误提示全部使用英文（用户在 M1 前确认）。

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

M1 已接入摄像头、裁切、渲染、视图与基础开始/加载/错误状态。`vision.ts`、`hud.ts`、`events.ts` 保持占位；`layout.ts` 当前仅提供单个相机预览，M5 再加入双视图与直播间外壳。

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
- M1：点击开始、摄像头、9:16 中心裁切、离屏输出、镜像和权限拒绝提示；待用户实机验收。
- M2：人脸关键点、表情系数、人脸耗时。
- M3：手部关键点、左右手、完整调试指标。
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
