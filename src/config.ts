export const CAMERA_RESOLUTION = { width: 1280, height: 720 } as const;
export const CROP_ASPECT_RATIO = 9 / 16;
const OUTPUT_WIDTH = 540;
export const OUTPUT_SIZE = { width: OUTPUT_WIDTH, height: Math.round(OUTPUT_WIDTH / CROP_ASPECT_RATIO) } as const;
export const CAMERA_READY_TIMEOUT_MS = 20_000;
export const ASSET_PATHS = {
  wasm: '/mediapipe/wasm',
  faceModel: '/models/face_landmarker.task',
  handModel: '/models/hand_landmarker.task',
} as const;
