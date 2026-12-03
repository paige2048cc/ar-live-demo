import packageManifest from '../package.json' with { type: 'json' };
import modelManifest from '../public/models/manifest.json' with { type: 'json' };

export const VISION_RESOURCE_VERSION = packageManifest.dependencies['@mediapipe/tasks-vision'];
const modelPath = (name: string): string => {
  const model = modelManifest.models.find((entry) => entry.file === name);
  if (!model) throw new Error(`Missing model manifest entry: ${name}`);
  return `/models/${name}?v=${model.sha256}`;
};

export const CAMERA_RESOLUTION = { width: 1280, height: 720 } as const;
export const CROP_ASPECT_RATIO = 9 / 16;
const OUTPUT_WIDTH = 540;
export const OUTPUT_SIZE = { width: OUTPUT_WIDTH, height: Math.round(OUTPUT_WIDTH / CROP_ASPECT_RATIO) } as const;
export const CAMERA_READY_TIMEOUT_MS = 20_000;
export const VISION_LOAD_TIMEOUT_MS = 60_000;
export const FRAME_STALL_TIMEOUT_MS = 10_000;
export const PLACEHOLDER_GIFTS = [
  { id: 'rose', name: 'Rose', symbol: '🌹' },
  { id: 'star', name: 'Star', symbol: '⭐' },
  { id: 'crown', name: 'Crown', symbol: '👑' },
] as const;
export const ASSET_PATHS = {
  wasm: '/mediapipe/wasm',
  faceModel: modelPath('face_landmarker.task'),
  handModel: modelPath('hand_landmarker.task'),
} as const;
