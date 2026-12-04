import { defineGift } from '../types.ts';
import { FISHEYE, FISHEYE_PARAMETERS } from './config.ts';

export default defineGift({
  id: 'fisheye',
  name: 'Fisheye Mirror',
  price: 0,
  icon: '/assets/fisheye/icon.svg',
  isAr: true,
  order: 46,
  prompt: 'Make faces and poke the mirror!',
  durationMs: FISHEYE.durationMs,
  parameters: FISHEYE_PARAMETERS,
  async onEnter(context) {
    const { createFisheyeEffect } = await import('./effect.ts');
    context.signal.throwIfAborted();
    return createFisheyeEffect(context.resources);
  },
  onFrame(frame, effect, context) { effect.draw(frame, context.parameters); },
  onExit() { /* The gift resource scope releases the renderer. */ },
});
