import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vendor = join(root, 'node_modules/@mediapipe/tasks-vision');
const source = join(vendor, 'wasm');
const destination = join(root, 'public/mediapipe/wasm');
const digest = (data) => createHash('sha256').update(data).digest('hex');
const mode = process.argv[2];

async function listFiles(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map(async (entry) => {
    const name = join(prefix, entry.name);
    return entry.isDirectory() ? listFiles(join(directory, entry.name), name) : [name];
  }));
  return files.flat().sort();
}

const packageJson = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const installed = JSON.parse(await readFile(join(vendor, 'package.json'), 'utf8'));
if (installed.version !== packageJson.dependencies['@mediapipe/tasks-vision']) {
  throw new Error('MediaPipe 安装版本与精确锁定版本不一致。');
}

if (mode === 'copy') {
  const files = await listFiles(source);
  if (!files.some((file) => file.endsWith('.wasm'))) throw new Error('依赖包中缺少 wasm。');
  await mkdir(dirname(destination), { recursive: true });
  await rm(destination, { recursive: true, force: true });
  await cp(source, destination, { recursive: true });
  console.log(`已复制 MediaPipe ${installed.version} 的 ${files.length} 个运行时文件。`);
} else if (mode === 'verify' || mode === 'online') {
  const manifest = JSON.parse(await readFile(join(root, 'public/models/manifest.json'), 'utf8'));
  const expected = new Map();
  for (const file of await listFiles(source)) {
    expected.set(`mediapipe/wasm/${file}`, digest(await readFile(join(source, file))));
  }
  for (const model of manifest.models) expected.set(`models/${model.file}`, model.sha256);
  const base = mode === 'online' ? process.argv[3] : undefined;
  if (mode === 'online' && (!base || new URL(base).protocol !== 'https:')) {
    throw new Error('请提供 HTTPS 部署地址：npm run verify:deployment -- https://项目地址');
  }
  for (const [file, sha256] of expected) {
    let bytes;
    if (base) {
      const version = file.startsWith('models/') ? sha256 : installed.version;
      const response = await fetch(new URL(`/${file}?v=${version}`, base), { signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
      if (file.endsWith('.wasm') && !response.headers.get('content-type')?.includes('application/wasm')) {
        throw new Error(`${file}: wasm Content-Type 不正确`);
      }
      if (!response.headers.get('cache-control')?.includes('immutable')) {
        throw new Error(`${file}: versioned resource cache headers are missing`);
      }
      bytes = Buffer.from(await response.arrayBuffer());
    } else {
      bytes = await readFile(join(root, 'dist', file));
    }
    if (digest(bytes) !== sha256) throw new Error(`${file}: SHA-256 不一致`);
    console.log(`校验通过：${file} (${bytes.length} bytes)`);
  }
} else {
  throw new Error('未知资源操作。');
}
