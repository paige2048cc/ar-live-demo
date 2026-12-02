import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startCamera, stopCamera, toCameraError } from '../src/camera.ts';

function fixture(getUserMedia) {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { isSecureContext: true } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia } } });
  const video = Object.assign(new EventTarget(), {
    srcObject: null, readyState: 2, videoWidth: 1280, videoHeight: 720,
    attributes: new Map(), play: async () => {}, pause() {},
    setAttribute(name, value) { this.attributes.set(name, value); },
  });
  return video;
}

function cameraStream() {
  const track = { stopped: false, stop() { this.stopped = true; } };
  return { track, getTracks: () => [track] };
}

test('requests front camera with ideal configurable size, never audio, and sets inline playback', async () => {
  const stream = cameraStream();
  let constraints;
  const video = fixture(async (value) => { constraints = value; return stream; });
  assert.equal(await startCamera(video, new AbortController().signal), stream);
  assert.deepEqual(constraints, { audio: false, video: {
    facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 },
  } });
  assert.equal(video.muted, true); assert.equal(video.playsInline, true); assert.equal(video.autoplay, true);
  stopCamera(video, stream);
  assert.equal(stream.track.stopped, true); assert.equal(video.srcObject, null);
});

test('a canceled pending permission request releases the late stream', async () => {
  let resolve;
  const stream = cameraStream();
  const video = fixture(() => new Promise((done) => { resolve = done; }));
  const controller = new AbortController();
  const opened = startCamera(video, controller.signal);
  controller.abort(); resolve(stream);
  await assert.rejects(opened, { name: 'AbortError' });
  assert.equal(stream.track.stopped, true); assert.equal(video.srcObject, null);
});

test('playback failure releases the device; permission rejection has actionable English copy', async () => {
  const stream = cameraStream();
  const video = fixture(async () => stream);
  video.readyState = 0;
  video.play = async () => { throw new DOMException('Denied', 'NotAllowedError'); };
  await assert.rejects(startCamera(video, new AbortController().signal), { code: 'denied' });
  assert.equal(stream.track.stopped, true); assert.equal(video.srcObject, null);
  assert.match(toCameraError(new DOMException('Denied', 'NotAllowedError')).message, /browser settings/);
});

test('insecure contexts fail before asking for permission', async () => {
  let called = false;
  const video = fixture(async () => { called = true; });
  window.isSecureContext = false;
  await assert.rejects(startCamera(video, new AbortController().signal), { code: 'insecure' });
  assert.equal(called, false);
});
