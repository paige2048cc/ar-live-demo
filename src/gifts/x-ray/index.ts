import { defineGift } from '../types.ts';
import { XRAY, XRAY_PARAMETERS } from './config.ts';

export default defineGift({
  id: 'x-ray', name: 'X-Ray', price: 0, interaction: true,
  icon: '/assets/x-ray/icon.svg', isAr: true, order: 45,
  prompt: 'Point at your face to scan it', durationMs: XRAY.durationMs,
  parameters: XRAY_PARAMETERS,
  async onEnter(context) {
    const { createXrayEffect } = await import('./effect.ts');
    context.signal.throwIfAborted();
    return createXrayEffect(context);
  },
  onFrame(frame, effect, context) { effect.update(frame, context); },
  onExit() { /* Allocations are owned and released by the run's ResourceScope. */ },
});
