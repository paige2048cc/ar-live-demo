export type DebugLanguage = 'en' | 'zh-CN';

const chinese: Readonly<Record<string, string>> = {
  'Start camera': '开启摄像头', 'Stop camera': '关闭摄像头', 'Starting…': '正在启动…',
  'Try again': '重试', Cancel: '取消', 'Camera off': '摄像头已关闭', 'Camera on': '摄像头已开启',
  Connecting: '连接中', Paused: '已暂停', 'Preview unavailable': '预览不可用', 'Show landmarks': '显示关键点',
  'Waiting for your camera…': '正在等待摄像头…',
  'Fisheye Mirror': '鱼眼镜', 'Close debug panel': '关闭调试面板', 'Hand press': '手指按压',
  'Facial expressions': '表情变形', 'Mirror appearance': '镜面外观',
  'Like boost progress (%)': '点赞增强进度 (%)', 'Frame rate (FPS)': '帧率 (FPS)',
  'Height field resolution': '高度场分辨率', 'Render scale (%)': '渲染采样比例 (%)',
  'Height field update (ms)': '高度场更新耗时 (毫秒)', 'Shader GPU time (ms)': '着色器 GPU 耗时 (毫秒)',
  'Audience likes': '观众点赞', 'Likes for maximum fisheye': '达到鱼眼上限所需点赞数',
  'Fisheye strength at maximum likes': '点赞满档鱼眼强度', 'Like boost smoothing (ms)': '点赞增强平滑（毫秒）',
  'Live fisheye strength': '当前鱼眼强度', 'Surface waves': '镜面涟漪', 'Live readings': '实时读数', 'More readings': '更多读数', 'Basic diagnostics': '基础诊断',
  'Send Fisheye Mirror to see live readings.': '送出鱼眼镜礼物后可查看实时读数。',
  'Test mirror press': '测试镜面按压', entering: '入场中', active: '生效中', exiting: '退出中',
  'Fisheye strength': '鱼眼强度', 'Face smoothing (ms)': '面部跟随平滑（毫秒）',
  'Rim width': '镜框宽度', 'Framing margin': '构图留边', 'Edge shading': '镜缘暗角',
  'Reflection brightness': '反光亮度', 'Entrance (ms)': '入场时长（毫秒）',
  'Exit (ms)': '退出时长（毫秒）', 'Entrance rebound': '入场回弹',
  'Wave speed': '波速', 'Wave damping': '波动阻尼', 'Wave return force': '波动回弹力',
  'Wave refraction': '波纹折射强度', 'Test press X': '测试按压 X 坐标', 'Test press Y': '测试按压 Y 坐标',
  'Test press radius': '测试按压半径', 'Test press depth': '测试按压深度',
  'Open mouth bulge': '张嘴鼓起强度', 'Wide eye bulge': '瞪眼鼓起强度',
  'Pucker bulge': '嘟嘴鼓起强度', 'Angry face shrink': '压眉收缩强度',
  'Open mouth radius': '张嘴变形半径', 'Wide eye radius': '瞪眼变形半径',
  'Pucker radius': '嘟嘴变形半径', 'Angry face radius': '压眉变形半径',
  'Expression spring frequency (Hz)': '表情弹簧频率（Hz）', 'Expression spring damping': '表情弹簧阻尼',
  'Poke still time (ms)': '静止触发时长（毫秒）', 'Poke still tolerance (palm lengths)': '静止容差（掌长）',
  'Poke approach window (ms)': '靠近检测窗口（毫秒）', 'Poke palm growth threshold': '靠近触发阈值',
  'Poke spring time constant (ms)': '按压平滑时间常数（毫秒）',
  'Poke release confirmation (ms)': '松手确认时间（毫秒）', 'Poke tracking grace (ms)': '失跟宽限（毫秒）',
  'Poke far palm size': '远端手掌尺寸', 'Poke near palm size': '近端手掌尺寸',
  'Poke lens radius': '远端按压半径', 'Poke lens radius growth': '靠近时半径增量',
  'Poke lens strength': '远端放大强度', 'Poke lens strength growth': '靠近时强度增量',
  'Poke center offset': '按压中心偏移', 'Poke release wave depth': '松手涟漪强度',
  'Poke on approach': '靠近时触发', 'Poke on still fingertip': '指尖静止时触发',
  'Finger press deformation': '开启手指按压变形', 'Left eye bulge': '左眼鼓起强度',
  'Right eye bulge': '右眼鼓起强度', 'Lip bulge': '嘴唇鼓起强度',
  'Mouth center magnification (×)': '嘴部中心放大倍数',
  'Mouth area mean magnification (×)': '嘴部区域平均放大倍数',
  'Fingertip center magnification (× vs. no press)': '指尖中心放大倍数（相对未按压）',
  'Press mean curvature': '按压处镜面平均曲率', 'Press buckling': '镜面屈曲强度', 'Pointing hands': '识别到手势的手数', 'Held pokes': '按压数',
  'Held poke strength': '当前按压强度', 'Poke release times (s)': '松手时间（秒）',
  'Tracking diagnostics': '跟踪诊断', 'Copy results': '复制结果',
  'Cold download mode ON (?cold=1)': '冷启动下载模式已开启（?cold=1）', 'Normal download mode': '正常下载模式',
  'Device details': '设备信息', 'Device model': '设备型号', 'OS and version': '系统和版本',
  'Browser and version': '浏览器和版本', 'Browser-reported values may be reduced. Enter your exact model and versions if needed.':
    '浏览器可能只提供部分设备信息。需要时可填写准确的型号和版本。',
  'FPS · last 1s': '帧率（最近一秒）', 'Face time': '人脸耗时', 'Hand time': '手部耗时',
  'Faces': '人脸数', 'Hands': '手部数', 'Camera': '摄像头', 'Crop': '裁切尺寸', 'Viewport': '视口',
  'Stage · CSS px': '舞台（CSS 像素）', 'Crop origin · source px': '裁切原点（源像素）',
  'Handedness': '左右手', 'Left': '左手', 'Right': '右手', 'Unknown': '未知', 'None': '无',
  'Your hands, before mirroring.': '左右手以镜像前为准。',
  jawOpen: '张嘴', 'mouthSmile (avg)': '微笑（平均）', eyeBlinkLeft: '左眼眨眼', eyeBlinkRight: '右眼眨眼',
  browInnerUp: '挑眉', mouthPucker: '嘟嘴', Face: '人脸', Hand: '手部', Loading: '加载中', 'Not ready': '尚未就绪',
  'Startup timings': '启动耗时', 'Startup milestones': '启动节点', 'Waiting for a run': '等待启动',
  'Page first contentful paint': '页面首次内容绘制', 'Resource transfer data unavailable': '暂无资源传输数据',
  'Use DevTools Disable cache before reloading. This page cannot verify that setting. Cold mode simulates fresh downloads only; browser compilation caches are not cleared. Initialization includes runtime loading; stages overlap.':
    '如需关闭缓存，请在重新加载前使用开发者工具。此页面无法检测该设置。冷启动模式模拟重新下载，浏览器编译缓存仍保留。初始化包含运行时加载，各阶段可能重叠。',
  'Wasm binary fetch': '下载 Wasm 二进制文件', 'Wasm loader JS fetch': '下载 Wasm 加载脚本',
  'Face model fetch': '下载人脸模型', 'Hand model fetch': '下载手部模型',
  'Face initialization': '初始化人脸跟踪', 'Hand initialization': '初始化手部跟踪',
  'First face inference': '首次人脸推理', 'First hand inference': '首次手部推理', 'First AI frame inference': '首帧推理',
  'Start → camera ready': '启动 → 摄像头就绪', 'Start → camera presented': '启动 → 摄像头画面显示',
  'Start → first face inference': '启动 → 首次人脸推理', 'Start → first hand inference': '启动 → 首次手部推理',
  'Enter LIVE → room presented': '进入直播 → 直播间显示',
  'No measurement available yet': '暂无测量结果', 'Copying…': '正在复制…', Copied: '已复制',
  'Select and copy the results': '请选择并复制结果', 'Copy measurement results': '复制测量结果',
  'Clipboard unavailable. Select all and copy the text below.': '剪贴板不可用，请全选并复制下方文本。',
  'Measurement results': '测量结果', 'Select all': '全选', Close: '关闭',
  Run: '运行', 'Cache hit': '缓存命中', 'resource requests': '次资源请求',
  running: '运行中', completed: '已完成', failed: '失败', canceled: '已取消',
};

export function debugText(text: string, language: DebugLanguage): string {
  return language === 'zh-CN' && Object.hasOwn(chinese, text) ? chinese[text]! : text;
}

export function localizeDebugMarkup(container: HTMLElement): (language: DebugLanguage) => void {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const text: { node: Node; original: string }[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const original = node.textContent?.trim();
    if (original && original !== '—') text.push({ node, original });
  }
  const labels = [...container.querySelectorAll('[aria-label]')].map(node => ({ node, original: node.getAttribute('aria-label')! }));
  return language => {
    for (const { node, original } of text) node.textContent = debugText(original, language);
    for (const { node, original } of labels) node.setAttribute('aria-label', debugText(original, language));
  };
}
