import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
import { VisionPipeline } from '../src/vision.ts';
import * as downloadMode from '../src/download-mode.ts';
import { calculateStage } from '../src/crop.ts';
import { readExpressions } from '../src/hud.ts';

test('perception retains original landmarks, coefficients and matrix, with monotonic timestamps', () => {
  const timestamps = [], video = { videoWidth: 1280, videoHeight: 720 };
  const landmarks = [[{ x: 0.05, y: 0.6, z: -0.1 }]];
  const data = Array.from({ length: 16 }, (_, index) => index % 5 === 0 ? 1 : 0);
  let closed = 0, handClosed = 0;
  const handTimestamps = [];
  const pipeline = new VisionPipeline({ detectForVideo(input, timestamp) {
    assert.equal(input, video); timestamps.push(timestamp);
    return { faceLandmarks: landmarks,
      faceBlendshapes: [{ categories: [{ categoryName: 'jawOpen', score: 0.83 }] }],
      facialTransformationMatrixes: [{ rows: 4, columns: 4, data }] };
  }, close() { closed++; } }, { detectForVideo(input, timestamp) {
    assert.equal(input, video); handTimestamps.push(timestamp);
    return { landmarks: [[{ x: 0.05, y: 0.5, z: 0 }]], handedness: [[{ categoryName: 'Right', score: 0.98 }]] };
  }, close() { handClosed++; } }, { face: 'GPU', hand: 'CPU' });
  const stage = calculateStage({width: 1280, height: 720}, {width: 393, height: 852});
  const frame = pipeline.detect(video, 10, stage);
  assert.equal(frame.stage, stage); assert.deepEqual(frame.sourceSize, {width: 1280, height: 720});
  pipeline.detect(video, 10); pipeline.detect(video, 9);
  assert.ok(timestamps[0] < timestamps[1] && timestamps[1] < timestamps[2]);
  assert.deepEqual(handTimestamps, timestamps, 'both models see the same original frame timestamp');
  assert.equal(frame.faceLandmarks[0][0].x, 0.05, 'off-crop landmarks remain in perception');
  assert.equal(frame.faceBlendshapes[0].jawOpen, 0.83);
  assert.deepEqual(frame.facialTransformationMatrixes[0], { rows: 4, columns: 4, data });
  assert.notEqual(frame.facialTransformationMatrixes[0].data, data);
  assert.equal(frame.hasFace, true); assert.equal(frame.faceCount, 1);
  assert.ok(frame.timings.faceMs >= 0); assert.equal(frame.delegates.face, 'GPU');
  assert.ok(frame.timings.handMs >= 0); assert.equal(frame.delegates.hand, 'CPU');
  assert.equal(frame.handCount, 1); assert.equal(frame.hands[0].handedness, 'Right');
  assert.equal(frame.hands[0].confidence, 0.98); assert.equal(frame.hands[0].landmarks[0].x, 0.05);
  pipeline.close(); pipeline.close(); assert.equal(closed, 1); assert.equal(handClosed, 1);
  assert.throws(() => pipeline.detect(video, 20), /stopped/);
});

test('face loss clears expression output instead of showing stale or fabricated coefficients', () => {
  const faceBlendshapes = [{ jawOpen: 0.8, mouthSmileLeft: 0.2, mouthSmileRight: 0.6 }];
  const values = readExpressions({ hasFace: true, faceBlendshapes });
  assert.equal(values.jawOpen, 0.8); assert.equal(values.mouthSmile, 0.4);
  assert.equal(readExpressions({ hasFace: false, faceBlendshapes }), null);
  assert.equal(readExpressions({ hasFace: true, faceBlendshapes: [] }), null);
});

async function loaderFixture(createTask, fetchModel = async () => ({ ok: true, arrayBuffer: async () => Uint8Array.from([0, 0, 0x50, 0x4b, 3, 4, 0, 0]).buffer })) {
  const progress = [], options = [], paths = [], filesets = [], timers = new Map(); let timerId = 0;
  const context = vm.createContext({ AbortController, DOMException, Uint8Array, performance, Blob, URL,
    console: { info() {}, warn() {} }, setTimeout(callback) { timers.set(++timerId, callback); return timerId; }, clearTimeout(id) { timers.delete(id); }, fetch: async (path, init) => { paths.push(path); return fetchModel(path, init); } });
  const module = (exports) => new vm.SyntheticModule(Object.keys(exports), function () {
    for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
  }, { context });
  const config = module({ VISION_LOAD_TIMEOUT_MS: 60000, VISION_RESOURCE_VERSION: '1.2.3', ASSET_PATHS: { wasm: '/mediapipe/wasm', faceModel: '/models/face_landmarker.task', handModel: '/models/hand_landmarker.task' } });
  const mediapipe = module({ FilesetResolver: { async forVisionTasks(path) { paths.push(path); return { wasmLoaderPath: '/mediapipe/wasm/vision_wasm_internal.js', wasmBinaryPath: '/mediapipe/wasm/vision_wasm_internal.wasm' }; } },
    FaceLandmarker: { async createFromOptions(files, value) { options.push(value); filesets.push(files); return createTask(value, 'face'); } },
    HandLandmarker: { async createFromOptions(files, value) { options.push(value); filesets.push(files); return createTask(value, 'hand'); } } });
  await mediapipe.link(() => {}); await mediapipe.evaluate();
  const source = await readFile(new URL('../src/vision.ts', import.meta.url), 'utf8');
  const entry = new vm.SourceTextModule(ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022,
  } }).outputText, { context, importModuleDynamically: async () => mediapipe });
  const modeModule = module(downloadMode);
  const cropModule = module(await import('../src/crop.ts'));
  const expressionsModule = module(await import('../src/shared/expressions.ts'));
  await entry.link(name => name === './shared/expressions.ts' ? expressionsModule : name === './crop.ts' ? cropModule : name === './download-mode.ts' ? modeModule : config); await entry.evaluate();
  const begin = (signal, measurement, preload, hand) => entry.namespace.createVisionPipeline(signal, text => progress.push(text), measurement, preload, hand);
  return { begin, preload: entry.namespace.preloadVisionResources, preloadHand: entry.namespace.preloadHandModel, create: async (signal, measurement) => { const pipeline = await begin(signal, measurement); try { await pipeline.loadHands(signal, text => progress.push(text)); return pipeline; } catch (error) { pipeline.close(); throw error; } },
    progress, options, paths, filesets, expire: () => { for (const callback of [...timers.values()]) callback(); } };
}

test('GPU is preferred, CPU fallback preserves required model options and local assets', async () => {
  let closed = 0;
  const fixture = await loaderFixture((options) => {
    if (options.baseOptions.delegate === 'GPU') throw new Error('WebGL unavailable');
    return { close() { closed++; } };
  });
  const pipeline = await fixture.create(new AbortController().signal);
  assert.equal(pipeline.delegates.face, 'CPU'); assert.equal(pipeline.delegates.hand, 'CPU');
  assert.deepEqual([...fixture.paths].sort(), ['/mediapipe/wasm', '/models/face_landmarker.task', '/models/hand_landmarker.task', '/mediapipe/wasm/vision_wasm_internal.js?v=1.2.3', '/mediapipe/wasm/vision_wasm_internal.wasm?v=1.2.3'].sort());
  assert.equal(fixture.options.length, 4);
  for (const options of fixture.options) {
    assert.equal(options.runningMode, 'VIDEO');
    if ('numFaces' in options) {
      assert.equal(options.numFaces, 1); assert.equal(options.outputFaceBlendshapes, true);
      assert.equal(options.outputFacialTransformationMatrixes, true);
    } else { assert.equal(options.numHands, 2); }
    assert.equal(options.baseOptions.modelAssetBuffer.byteLength, 8);
  }
  assert.ok(fixture.progress.some((text) => text.includes('CPU')));
  pipeline.close(); assert.equal(closed, 2);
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
  await assert.rejects(fixture.create(new AbortController().signal), /face model could not load/);
  assert.equal(fixture.options.length, 0);
});


test('face and hand delegates fall back independently; failed hand download preserves face', async () => {
  let closed = 0;
  const fixture = await loaderFixture((options, kind) => {
    if (kind === 'hand' && options.baseOptions.delegate === 'GPU') throw new Error('Hand GPU unavailable');
    return { close() { closed++; } };
  });
  const pipeline = await fixture.create(new AbortController().signal);
  assert.equal(pipeline.delegates.face, 'GPU'); assert.equal(pipeline.delegates.hand, 'CPU');
  assert.equal(fixture.options.length, 3);
  pipeline.close(); assert.equal(closed, 2);

  let faceClosed = 0;
  const failure = await loaderFixture(() => ({ close() { faceClosed++; } }), async (path) =>
    path.includes('hand_landmarker') ? { ok: false, status: 404 } :
      { ok: true, arrayBuffer: async () => Uint8Array.from([0, 0, 0x50, 0x4b, 3, 4, 0, 0]).buffer });
  const signal = new AbortController().signal;
  const faceOnly = await failure.begin(signal);
  await assert.rejects(faceOnly.loadHands(signal, () => {}), /could not load/);
  assert.equal(faceClosed, 0); assert.equal(faceOnly.delegates.face, 'GPU');
  faceOnly.close(); assert.equal(faceClosed, 1);
});

test('two hands retain subject labels and disappear without stale landmarks on the next frame', () => {
  let present = true;
  const hands = [
    [{ x: 0.2, y: 0.5, z: 0 }], [{ x: 0.8, y: 0.5, z: 0 }],
  ];
  const pipeline = new VisionPipeline({ detectForVideo: () => ({ faceLandmarks: [], faceBlendshapes: [], facialTransformationMatrixes: [] }), close() {} },
    { detectForVideo: () => present ? { landmarks: hands, handedness: [
      [{ categoryName: 'Left', score: 0.97 }], [{ categoryName: 'Right', score: 0.96 }],
    ] } : { landmarks: [], handedness: [] }, close() {} }, { face: 'CPU', hand: 'GPU' });
  const video = { videoWidth: 1280, videoHeight: 720 };
  const frame = pipeline.detect(video, 1);
  assert.equal(frame.handCount, 2); assert.equal(frame.hasFace, false);
  assert.deepEqual(frame.hands.map(hand => hand.handedness), ['Left', 'Right']);
  assert.equal(frame.hands[0].landmarks[0].x, 0.2, 'no mirror correction in JavaScript');
  present = false;
  const empty = pipeline.detect(video, 2);
  assert.equal(empty.handCount, 0); assert.deepEqual(empty.hands, []);
  pipeline.close();
});

test('invalid model responses and failed GPU/CPU runtimes are shown as clear load errors', async () => {
  const html = new TextEncoder().encode('<!doctype html><title>Not found</title>');
  const invalid = await loaderFixture(() => { throw new Error('must not create'); }, async () => ({ ok: true, arrayBuffer: async () => html.buffer }));
  await assert.rejects(invalid.create(new AbortController().signal), /face model could not load or is invalid/);
  assert.equal(invalid.options.length, 0);

  let released = 0;
  const wasm = await loaderFixture((options, kind) => {
    if (kind === 'hand') throw new Error('wasm failed to instantiate');
    return { close() { released++; } };
  });
  await assert.rejects(wasm.create(new AbortController().signal), /WebAssembly runtime could not start on GPU or CPU/);
  assert.equal(released, 1);
});

test('initialization times out visibly, serializes retries and releases an eventual late task', async () => {
  let release, lateClosed = 0;
  const fixture = await loaderFixture(() => new Promise(resolve => { release = resolve; }));
  const started = fixture.create(new AbortController().signal);
  await new Promise(resolve => setImmediate(resolve));
  fixture.expire();
  await assert.rejects(started, /timed out/);
  await assert.rejects(fixture.create(new AbortController().signal), /still resetting/);
  release({ close() { lateClosed++; } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lateClosed, 1);
});

test('a rejected model close cannot prevent the other model from closing', (t) => {
  t.mock.method(console, 'warn', () => {});
  let faceClosed = 0;
  const pipeline = new VisionPipeline({ close() { faceClosed++; } },
    { close() { throw new Error('WebGL context already gone'); } }, { face: 'GPU', hand: 'GPU' });
  assert.doesNotThrow(() => pipeline.close());
  assert.equal(faceClosed, 1);
});


test('page preload downloads only face and versioned runtime; hands start after explicit face-ready stage', async () => {
  let releaseFace;
  const body = () => ({ ok: true, arrayBuffer: async () => Uint8Array.from([0, 0, 0x50, 0x4b, 3, 4, 0, 0]).buffer });
  const fixture = await loaderFixture(() => ({ close() {} }), async path => path.includes('face_landmarker') ?
    new Promise(resolve => { releaseFace = resolve; }) : body());
  const signal = new AbortController().signal;
  const loading = fixture.begin(signal);
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(!fixture.paths.includes('/models/hand_landmarker.task'), 'hand download must not compete with face');
  assert.ok(fixture.paths.includes('/mediapipe/wasm/vision_wasm_internal.wasm?v=1.2.3'));
  assert.equal(fixture.options.length, 0);
  releaseFace(body());
  const pipeline = await loading;
  assert.equal(fixture.options.length, 1); assert.equal(pipeline.delegates.hand, null);
  await pipeline.loadHands(signal, () => {});
  assert.equal(fixture.filesets.length, 2);
  for (const files of fixture.filesets) {
    assert.match(files.wasmLoaderPath, /^blob:/); assert.match(files.wasmBinaryPath, /^blob:/);
    assert.equal(files.wasmBinaryPath, fixture.filesets[0].wasmBinaryPath, 'reuse downloaded bytes across stages');
  }
  pipeline.close();
});


test('camera-start prefetch downloads hands before face finishes and reuses those bytes', async () => {
  const body = () => ({ ok: true, arrayBuffer: async () => Uint8Array.from([0, 0, 0x50, 0x4b, 3, 4, 0, 0]).buffer });
  let finishFace;
  const fixture = await loaderFixture(() => ({ close() {} }), async path => path.includes('face_landmarker')
    ? new Promise(resolve => { finishFace = resolve; }) : body());
  const signal = new AbortController().signal;
  const preload = fixture.preload();
  const hand = fixture.preloadHand(preload, signal);
  const loading = fixture.begin(signal, undefined, preload, hand);
  await hand;
  assert.ok(fixture.paths.includes('/models/hand_landmarker.task'));
  assert.equal(fixture.options.length, 0);
  finishFace(body());
  const pipeline = await loading;
  await pipeline.loadHands(signal, () => {});
  assert.equal(fixture.paths.filter(path => path.includes('hand_landmarker')).length, 1);
  assert.equal(pipeline.delegates.hand, 'GPU');
  pipeline.close();
  preload.dispose();
});

test('measurement records downloads and initialization without changing fetch policy or task order', async () => {
  const stages = [], kinds = [], requests = [];
  const fixture = await loaderFixture((options, kind) => { kinds.push(kind); return {close() {}}; }, async (path, init) => {
    requests.push({path, cache: init.cache});
    return {ok: true, arrayBuffer: async () => Uint8Array.from([0, 0, 0x50, 0x4b, 3, 4, 0, 0]).buffer};
  });
  const measurement = {includePreload() {}, record(key) {stages.push(key);}, captureRuntimeRequests() {}};
  const pipeline = await fixture.create(new AbortController().signal, measurement);
  assert.deepEqual(stages.slice().sort(), ['faceDownload', 'handDownload', 'faceInit', 'handInit', 'wasmDownload', 'wasmLoaderDownload'].sort());
  assert.deepEqual(kinds, ['face', 'hand']);
  assert.equal(requests.length, 4); assert.ok(requests.every(request => request.cache === undefined));
  pipeline.close();
});

test('cold models use fresh queries while both stages reuse one downloaded runtime', async () => {
  const fixture = await loaderFixture(() => ({close() {}}));
  const measurement = {downloadMode: downloadMode.createDownloadMode('?cold=1'), includePreload() {}, record() {}, captureRuntimeRequests() {}};
  const pipeline = await fixture.create(new AbortController().signal, measurement);
  const hand = fixture.paths.find(path => path.startsWith('/models/hand'));
  assert.ok(new URL(hand, 'https://self.test').searchParams.get('_cold'));
  assert.equal(fixture.filesets[0].wasmBinaryPath, fixture.filesets[1].wasmBinaryPath);
  pipeline.close();
});
