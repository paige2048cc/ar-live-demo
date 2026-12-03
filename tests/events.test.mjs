import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/events.ts';

test('gift listeners receive the same payload once and can unsubscribe', () => {
  const bus = new EventBus(), calls = [];
  const gift = { id: 'rose', name: 'Rose', source: 'audience', receivedAt: 123 };
  const unsubscribe = bus.on('gift:received', payload => calls.push(payload));
  bus.emit('gift:received', gift);
  assert.deepEqual(calls, [gift]); assert.equal(calls[0], gift);
  unsubscribe(); unsubscribe(); bus.emit('gift:received', gift);
  assert.equal(calls.length, 1);
});

test('one failing future effect subscriber does not prevent other gift subscribers', t => {
  t.mock.method(console, 'error', () => {});
  const bus = new EventBus(); let received = 0;
  bus.on('gift:received', () => { throw new Error('Effect unavailable'); });
  bus.on('gift:received', () => { received++; });
  assert.doesNotThrow(() => bus.emit('gift:received', { name: 'Star' }));
  assert.equal(received, 1); assert.equal(console.error.mock.callCount(), 1);
});
