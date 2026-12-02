import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
import { VisionPipeline } from '../src/vision.ts';
import { readExpressions } from '../src/hud.ts';

test('perception retains original landmarks, coefficients and matrix, with monotonic timestamps', () => {
  const timestamps = [], video = { videoWidth: 1280, videoHeight: 720 };
  const landmarks = [[{ x: 0.05, y: 0.6, z: -0.1 }]];
  const data = Array.from({ length: 16 }, (_, index) => index % 5 === 0 ? 1 : 0);
  let closed = 0;
  const pipeline = new VisionPipeline({ detectForVideo(input, timestamp) {
    assert.equal(input, video); timestamps.push(timestamp);
    return { faceLandmarks: landmarks,
      faceBlendshapes: [{ categories: [{ categoryName: 'jawOpen', score: 0.83 }] }],
      facialTransformationMatrixes: [{ rows: 4, columns: 4, data }] };
  }, close() { closed++; } }, 'GPU');
  const frame = pipeline.detect(video, 10);
  pipeline.detect(video, 10); pipeline.detect(video, 9);
  assert.ok(timestamps[0] < timestamps[1] && timestamps[1] < timestamps[2]);
  assert.equal(frame.faceLandmarks[0][0].x, 0.05, 'off-crop landmarks remain in perception');
  assert.equal(frame.faceBlendshapes[0].jawOpen, 0.83);
  assert.deepEqual(frame.facialTransformationMatrixes[0], { rows: 4, columns: 4, data });
  assert.notEqual(frame.facialTransformationMatrixes[0].data, data);
  assert.equal(frame.hasFace, true); assert.equal(frame.faceCount, 1);
  assert.ok(frame.timings.faceMs >= 0); assert.equal(frame.delegates.face, 'GPU');
  assert.equal(frame.timings.handMs, null); assert.deepEqual(frame.hands, []);
  pipeline.close(); pipeline.close(); assert.equal(closed, 1);
  assert.throws(() => pipeline.detect(video, 20), /stopped/);
});

test('face loss clears expression output instead of showing stale or fabricated coefficients', () => {
  const faceBlendshapes = [{ jawOpen: 0.8, mouthSmileLeft: 0.2, mouthSmileRight: 0.6 }];
  const values = readExpressions({ hasFace: true, faceBlendshapes });
  assert.equal(values.jawOpen, 0.8); assert.equal(values.mouthSmile, 0.4);
  assert.equal(readExpressions({ hasFace: false, faceBlendshapes }), null);
  assert.equal(readExpressions({ hasFace: true, faceBlendshapes: [] }), null);
});

async function loaderFixture(createTask, fetchModel = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })) {
  const progress = [], options = [], paths = [];
  const context = vm.createContext({ AbortController, DOMException, Uint8Array, performance,
    console: { info() {} }, fetch: async (path, init) => { paths.push(path); return fetchModel(path, init); } });
  const module = (exports) => new vm.SyntheticModule(Object.keys(exports), function () {
    for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
  }, { context });
  const config = module({ ASSET_PATHS: { wasm: '/mediapipe/wasm', faceModel: '/models/face_landmarker.task' } });
  const mediapipe = module({ FilesetResolver: { async forVisionTasks(path) { paths.push(path); return {}; } },
    FaceLandmarker: { async createFromOptions(files, value) { options.push(value); return createTask(value); } } });
  await mediapipe.link(() => {}); await mediapipe.evaluate();
  const source = await readFile(new URL('../src/vision.ts', import.meta.url), 'utf8');
  const entry = new vm.SourceTextModule(ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022,
  } }).outputText, { context, importModuleDynamically: async () => mediapipe });
  await entry.link(() => config); await entry.evaluate();
  return { create: (signal) => entry.namespace.createVisionPipeline(signal, (text) => progress.push(text)),
    progress, options, paths };
}

test('GPU is preferred, CPU fallback preserves required model options and local assets', async () => {
  let closed = 0;
  const fixture = await loaderFixture((options) => {
    if (options.baseOptions.delegate === 'GPU') throw new Error('WebGL unavailable');
    return { close() { closed++; } };
  });
  const pipeline = await fixture.create(new AbortController().signal);
  assert.equal(pipeline.delegate, 'CPU');
  assert.deepEqual(fixture.paths, ['/mediapipe/wasm', '/models/face_landmarker.task']);
  assert.equal(fixture.options.length, 2);
  for (const options of fixture.options) {
    assert.equal(options.runningMode, 'VIDEO'); assert.equal(options.numFaces, 1);
    assert.equal(options.outputFaceBlendshapes, true); assert.equal(options.outputFacialTransformationMatrixes, true);
    assert.equal(options.baseOptions.modelAssetBuffer.byteLength, 8);
  }
  assert.ok(fixture.progress.some((text) => text.includes('CPU')));
  pipeline.close(); assert.equal(closed, 1);
});

test('cancellation during GPU creation closes the late model and never starts CPU', async () => {
  const controller = new AbortController(); let closed = 0;
  const fixture = await loaderFixture(() => {
    controller.abort(); return { close() { closed++; } };
  });
  await assert.rejects(fixture.create(controller.signal), { name: 'AbortError' });
  assert.equal(closed, 1); assert.equal(fixture.options.length, 1);
});

test('missing local models surface an actionable error before attempting a delegate', async () => {
  const fixture = await loaderFixture(() => { throw new Error('must not initialize'); }, async () => ({ ok: false, status: 404 }));
  await assert.rejects(fixture.create(new AbortController().signal), /Face tracking could not load/);
  assert.equal(fixture.options.length, 0);
});
