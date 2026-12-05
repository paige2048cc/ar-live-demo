import { defineGift } from '../types.ts';
import { FIRE } from './config.ts';
import type { ParticleFire } from './effect.ts';

export default defineGift<ParticleFire>({
  id: 'particle-fire',
  name: 'Particle Fire',
  price: 100,
  icon: '/assets/icons/gift-particle-fire.svg',
  prompt: 'Touch your face with a fingertip to pick up fire',
  preparingPrompt: 'Preparing Particle Fire… Look at the camera',
  durationMs: FIRE.durationMs,
  order: 5,
  isAr: true,
  parameters: [
    { id: 'density', label: 'Particle density', kind: 'number', default: 1, min: 0.3, max: 1, step: 0.1 },
    { id: 'durationMs', label: 'Duration (ms)', kind: 'number', default: FIRE.durationMs, min: 5000, max: 60000, step: 1000 },
  ],
  canStart(perception) {
    if (perception.tracking.face === 'error') throw new Error('Face tracking could not start.');
    return perception.tracking.face === 'ready' && perception.hasFace;
  },
  async onEnter(context) {
    const { ParticleFire } = await import('./effect.ts');
    context.signal.throwIfAborted();
    const effect = new ParticleFire();
    context.resources.add(() => effect.dispose());
    return effect;
  },
  onFrame(frame, effect, context) {
    const start = performance.now();
    const density = Number(context.parameters.density ?? 1);
    const { count, tracking, fingertips, sparks } = effect.draw(frame, density);
    context.setDiagnostics({
      'Head fire': tracking,
      'Detached particles': count + sparks,
      'Reporting hands': frame.perception.tracking.hand === 'ready' ? frame.perception.hands.length : frame.perception.tracking.hand,
      'Lit fingertips': fingertips,
      'Breath': effect.breath.phase,
      'Extinguished': effect.breath.extinguished,
      'Breath feedback (ms)': effect.breath.detector.lastFeedbackMs,
      'Fire render (ms)': Number((performance.now() - start).toFixed(2)),
    });
  },
  onExit() {},
});
