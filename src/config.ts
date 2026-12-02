export const CAMERA_RESOLUTION = { width: 1280, height: 720 } as const;
export const CROP_ASPECT_RATIO = 9 / 16;
export const ASSET_PATHS = {
  wasm: '/mediapipe/wasm',
  faceModel: '/models/face_landmarker.task',
  handModel: '/models/hand_landmarker.task',
} as const;
