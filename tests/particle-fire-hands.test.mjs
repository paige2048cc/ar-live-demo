import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateStage } from '../src/shared/stage.ts';
import { HandInteraction } from '../src/gifts/particle-fire/hand-interaction.ts';

const stage = calculateStage({ width: 400, height: 600 }, { width: 400, height: 600 });
const head = {
  center: { x: 200, y: 250, z: 0 },
  right: { x: 70, y: 0, z: 0 },
  down: { x: 0, y: 95, z: 0 },
  front: { x: 0, y: 0, z: 66 },
  scale: 140,
  opacity: 1,
};

function hand(x, y, { closed = false, label = 'Right', tip, thumb } = {}) {
  const joints = [[0, 28], [-12, 17], [-21, 12], [-26, 8], [-30, 4]];
  for (const fingerX of [-15, -5, 5, 15]) {
    joints.push([fingerX, -12], [fingerX, -23], [fingerX, closed ? -19 : -34], [fingerX, closed ? -6 : -45]);
  }
  const landmarks = joints.map(([dx, dy]) => ({ x: (x + dx) / 400, y: (y + dy) / 600, z: 0 }));
  if (tip) landmarks[8] = { x: tip[0] / 400, y: tip[1] / 600, z: 0 };
  if (thumb) landmarks[4] = { x: thumb[0] / 400, y: thumb[1] / 600, z: 0 };
  return { landmarks, handedness: label, confidence: 1 };
}

function frame(interaction, elapsedMs, hands, pose = head, stamp = elapsedMs) {
  interaction.update({ elapsedMs, remainingMs: 12_000, stage, perception: { timestampMs: stamp, hands } }, pose);
}

test('each hand lights only after entering and staying in the face fire, and fires once per tip', () => {
  const interaction = new HandInteraction();
  const sample = (x, label) => hand(x, 400, { tip: [x, 270], label });
  frame(interaction, 0, [sample(104, 'Left'), sample(296, 'Right')]);
  for (let t = 40; t <= 280; t += 40) {
    const hands = [sample(152, 'Left'), sample(248, 'Right')];
    frame(interaction, t, t % 80 ? hands : hands.reverse());
  }
  const first = interaction.hands.map(tracked => tracked.digits[1].flame?.litAt);
  assert.equal(interaction.hands.length, 2);
  assert.ok(first.every(at => at > 0));
  assert.ok(interaction.hands.every(tracked => tracked.digits.filter(digit => digit.flame).length === 1));
  frame(interaction, 320, [sample(152, 'Left'), sample(248, 'Right')]);
  assert.deepEqual(interaction.hands.map(tracked => tracked.digits[1].flame?.litAt), first);
});

test('a brief pass and a hand first detected inside the face do not light', () => {
  const interaction = new HandInteraction();
  const sample = x => hand(x, 350, { tip: [x, 270] });
  frame(interaction, 0, [sample(200)]);
  frame(interaction, 140, [sample(200)]);
  assert.equal(interaction.hands[0].digits[1].flame, null);
  frame(interaction, 170, [sample(295)]);
  frame(interaction, 200, [sample(248)]);
  frame(interaction, 230, [sample(290)]);
  frame(interaction, 260, [sample(316)]);
  assert.equal(interaction.hands[0].digits[1].flame, null);
});

test('a non-thumb wins simultaneous contact, and the thumb works on its own', () => {
  for (const otherFinger of [true, false]) {
    const interaction = new HandInteraction();
    const sample = x => hand(x, 420, { thumb: [x, 275], tip: otherFinger ? [x + 4, 280] : undefined });
    frame(interaction, 0, [sample(105)]);
    for (const t of [40, 80, 120, 160, 200, 240]) frame(interaction, t, [sample(160)]);
    const lit = interaction.hands[0].digits.flatMap((digit, i) => digit.flame ? [i] : []);
    assert.deepEqual(lit, [otherFinger ? 1 : 0]);
  }
});

test('crown grab takes priority over overlapping fingertips and commits while closing', () => {
  const interaction = new HandInteraction();
  frame(interaction, 0, [hand(200, 178, { closed: true })]);
  frame(interaction, 110, [hand(200, 178, { closed: true })]);
  assert.equal(interaction.hands[0].grab, null);
  for (const t of [150, 195, 240, 285, 330]) frame(interaction, t, [hand(200, 178, { thumb: [196, 220] })]);
  assert.ok(interaction.hands[0].grab);
  assert.ok(interaction.hands[0].digits.every(digit => digit.flame === null));
  for (const t of [375, 420, 465]) frame(interaction, t, [hand(200, 178, { closed: true })]);
  const litAt = interaction.hands[0].palmFire?.litAt;
  assert.equal(litAt, 465);
  frame(interaction, 510, [hand(245, 169, { closed: true })]);
  frame(interaction, 550, [hand(300, 151)]);
  assert.equal(interaction.hands[0].palmFire?.litAt, litAt);
  assert.ok(interaction.hands[0].digits.every(digit => digit.flame === null));
  frame(interaction, 590, []);
  frame(interaction, 710, []);
  assert.notEqual(interaction.hands[0].palmFire, null);
  frame(interaction, 1080, []);
  assert.equal(interaction.hands.length, 0);
});

test('a stale sample or missing face cannot complete a pending contact', () => {
  const interaction = new HandInteraction();
  const sample = x => hand(x, 350, { tip: [x, 270] });
  frame(interaction, 0, [sample(104)]);
  frame(interaction, 45, [sample(148)]);
  frame(interaction, 90, [sample(148)]);
  frame(interaction, 190, [sample(148)], head, 90);
  assert.equal(interaction.hands[0].digits[1].flame, null);
  frame(interaction, 215, [sample(148)], null);
  frame(interaction, 400, [sample(148)]);
  assert.equal(interaction.hands[0].digits[1].flame, null);
});
