import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitHead, HeadTracker, headPoint, headOcclusion, headFireEnvelope } from '../src/gifts/particle-fire/pose.ts';
import { calculateStage } from '../src/shared/stage.ts';

const size = { width: 400, height: 800 };
const stage = calculateStage(size, size);
const top = { x: 0.5, y: 0.3, z: 0 };
const chin = { x: 0.5, y: 0.48, z: 0 };
const sample = { top, chin, across: { x: 0.26, y: 0, z: 0 } };

test('yaw rotates a volumetric rear surface around the head and exposes it on the side', () => {
  const front = fitHead(sample, stage, 1);
  assert.equal(headPoint(front, 0, 0, 1).x, front.center.x);
  const side = fitHead({ ...sample, across: { x: 0.1, y: 0, z: 0.24 } }, stage, 1);
  const rearEdge = headPoint(side, 0, 0, -1.25);
  const nearEdge = headPoint(side, 0, 0, 1.25);
  assert.ok(Math.abs(rearEdge.x - side.center.x) > 50);
  assert.ok(Math.abs(nearEdge.x - side.center.x) > 50);
  const visibility = headOcclusion(side);
  assert.equal(visibility({ ...side.center, z: side.center.z - 100 }), 0);
  assert.equal(visibility({ ...side.center, z: side.center.z + 100 }), 1);
  assert.equal(visibility(rearEdge), 1);
});

test('head tracker holds a missing sample briefly and fades without refreshing stale landmarks', () => {
  const tracker = new HeadTracker();
  const face = [];
  face[10] = top; face[152] = chin;
  face[33] = { x: 0.37, y: 0.37, z: 0 };
  face[263] = { x: 0.63, y: 0.37, z: 0 };
  const input = { faceLandmarks: [face], timestampMs: 0 };
  assert.equal(tracker.update(input, stage, 0).opacity, 1);
  assert.equal(tracker.update(input, stage, 180).opacity, 1);
  const fading = tracker.update(input, stage, 330);
  assert.ok(fading.opacity > 0 && fading.opacity < 1);
  assert.equal(tracker.update(input, stage, 500), null);
  assert.equal(tracker.update({ ...input, timestampMs: 501 }, stage, 501).opacity, 1);
});


test('the fire body is shorter than the former plume and tucks behind the face in profile', () => {
  const front = fitHead(sample, stage, 1);
  const envelope = headFireEnvelope(front);
  const oldCenter = headPoint(front, 0, -0.30, 0.31);
  assert.ok(envelope.center.y - envelope.height / 2 > oldCenter.y - front.scale);
  assert.ok(envelope.center.y + envelope.height * 0.26 >= oldCenter.y + front.scale * 0.26);
  for (const direction of [-1, 1]) {
    const profile = fitHead({ ...sample, across: { x: 0.1, y: 0, z: direction * 0.24 } }, stage, 1);
    assert.ok((headFireEnvelope(profile).center.x - profile.center.x) * direction < 0);
  }
});
