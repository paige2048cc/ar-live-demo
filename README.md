# AR 直播互动 Demo

面试作品技术骨架。Vite + 原生 TypeScript（strict），仅使用精确锁定的 `@mediapipe/tasks-vision`；按 M0–M5 逐项验收，每项独立提交。当前仅实现 M0 空页面，不启动摄像头、不加载或运行模型、不实现玩法和特效。

## 本地运行

使用 Node.js 24 LTS（最低 22.12）：

```sh
npm ci
npm run dev
```

打开终端给出的 localhost 地址，M0 应显示空白页面，标签页标题为“AR 直播互动 Demo”。空页面是本里程碑预期结果。

```sh
npm run build
npm run preview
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

M0 中除配置外上述模块仅占位。后续模型使用完整原始视频输入，绘制经过统一裁切坐标函数；多个视图不能重复检测或重复效果计算。离屏画布不含文字，JS 不翻转 x 坐标。

## Vercel 部署

使用 Vite 预设；仓库根目录即项目根目录，安装 `npm ci`，构建 `npm run build`，输出 `dist`。`vercel.json` 已配置预设、命令和二进制 MIME 类型。构建必须包含模型和 wasm，缺失或内容不一致会失败。

部署完成后执行：

```sh
npm run verify:deployment -- https://你的生产域名
```

此检查使用公开 HTTPS 地址逐项下载并核对模型及配套 JS / wasm 的 SHA-256，验证 HTTP 状态和 wasm MIME 类型，能识别缺失文件被错误回退为 HTML 的情况。

## 验收节奏

- M0：项目、资源、GitHub、Vercel 空页面；待用户验收。
- M1：点击开始、摄像头、9:16 中心裁切、离屏输出、镜像和权限拒绝提示。
- M2：人脸关键点、表情系数、人脸耗时。
- M3：手部关键点、左右手、完整调试指标。
- M4：完整错误状态、部署与真实电脑/手机帧率记录。
- M5：电脑双视图、手机直播间外壳、礼物占位与事件总线。

每个里程碑完成后停止，提供验证方式与验收标准，得到确认后再进行下一项。
