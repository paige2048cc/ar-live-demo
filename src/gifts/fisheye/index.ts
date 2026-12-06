import { defineGift } from '../types.ts';
import { FISHEYE, FISHEYE_PARAMETERS, fisheyeParameter } from './config.ts';

export default defineGift({
  id: 'fisheye',
  name: 'Fisheye Mirror',
  price: 0,
  icon: '/assets/fisheye/icon.png',
  isAr: true,
  order: 46,
  prompt: 'Make faces and poke the mirror!',
  durationMs: FISHEYE.durationMs,
  parameters: FISHEYE_PARAMETERS,
  debugActionLabel: 'Test mirror press',
  async onEnter(context) {
    const { createFisheyeEffect } = await import('./effect.ts');
    context.signal.throwIfAborted();
    return createFisheyeEffect(context.resources);
  },
  onFrame(frame, effect, context) {
    const amounts = effect.draw(frame, context.parameters, context.audienceLikes);
    if (amounts) context.setDiagnostics(Object.fromEntries(
      Object.entries(amounts).map(([name, amount]) => [name, typeof amount === 'number' ? Number(amount.toFixed(3)) : amount]),
    ));
  },
  onDebugAction(effect, context) {
    const parameters = context.parameters;
    const x = fisheyeParameter(parameters, 'testPressX');
    const y = fisheyeParameter(parameters, 'testPressY');
    const scale = Math.max(1, Math.hypot(x, y) / 0.95);
    effect.press({ x: x / scale, y: y / scale },
      fisheyeParameter(parameters, 'testPressRadius'), fisheyeParameter(parameters, 'testPressDepth'));
  },
  onExit() { /* The gift resource scope releases the renderer. */ },
});
