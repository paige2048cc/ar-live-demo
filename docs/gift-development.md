# Independent gift development

Start each gift branch from the gift-system refactor commit on `main`. Keep code in `src/gifts/<gift-id>/` and assets in `public/assets/<gift-id>/`. Use a unique kebab-case ID matching the folder name. Do not edit another gift or add it to a central list: `catalog.ts` discovers `*/index.ts` automatically. Only small metadata/lifecycle entries are eager; heavy implementations and assets must load inside `onEnter`.

## Contract and registration

Each folder exports a default `GiftDefinition`, preferably through `defineGift` for typed per-run state. Required metadata: `id`, `name`, `price`, `icon`, `prompt`, `durationMs`, `isAr`. Optional `order` controls panel order (ties use ID). UI copy is English; LIVE is uppercase. `icon` is a self-hosted `/assets/…` path. Use a lightweight panel icon; load full effect textures only on entry.

```ts
// src/gifts/example/index.ts — example only, not a registered gift
import { defineGift } from '../types.ts';

export default defineGift({
  id: 'example', name: 'Example', price: 10,
  icon: '/assets/example/icon.svg', prompt: 'Point at your face to scan it',
  durationMs: 30_000, isAr: true, order: 200,
  parameters: [
    { id: 'strength', label: 'Glow intensity', kind: 'number',
      default: 1, min: 0, max: 3, step: 0.1 },
  ],
  async onEnter(context) {
    const { createEffect } = await import('./effect.ts');
    context.signal.throwIfAborted();
    const effect = await createEffect(context); // local implementation, owned by this gift
    context.resources.add(() => effect.dispose());
    context.signal.throwIfAborted();
    return effect;
  },
  onFrame(frame, effect, context) {
    effect.update(frame, context.parameters);
    context.setDiagnostics({ state: 'running' });
  },
  onExit(_effect, _context) {
    // Optional shutdown logic. ResourceScope disposes registered allocations afterward.
  },
});
```

`createEffect` is an example API, to be implemented in the gift's own folder. Three.js or other future effect libraries must be imported inside that lazy module. Resource loading uses same-origin URLs and the supplied AbortSignal. Register each allocation's disposer as soon as allocated, including partial setup **inside** `createEffect`. Register the returned effect once only; do not also dispose it in `onExit`. Dispose geometries, materials, textures, render targets, observers and listeners. No independent animation loop. Do not call MediaPipe or request another camera from a gift.

`onEnter` runs once per mode, awaits lazy initialization, and starts the duration only after successful entry. `onFrame` runs at most once per application rAF, after the base camera/landmark draw and before the shared canvas is copied to views. `onExit` runs once, including after entry fails or is canceled; typed state may then be undefined. Next entry waits for exit and resource cleanup. Failed modes report a debug error and advance the queue without stopping the camera.

Each run has its own AbortSignal, resource scope and typed state. Stopping the camera clears waiting gifts, cancels entry, and releases resources after any pending entry settles. A restarted camera cannot overlap a still-cleaning old mode. Ensure async entry respects cancellation; an unresolved entry necessarily delays the next mode to prevent overlapping resources.

## Scheduling and events

All senders call `GiftEvents.receive(id, source)`. The bus resolves name and ID from the injected registry and emits `gift:received`; sources are `audience`, `mobile`, `debug`. Both DOM receipt banners still show each incoming gift for 5 seconds. No central singleton imports the app catalog, so the registry and scheduler are testable independently.

- Only one mode can enter, run or exit at once.
- A different gift waits FIFO; the persistent DOM prompt shows the waiting count.
- The currently entering/running gift received again adds its configured duration without reloading or reentering.
- Repeats already waiting remain separate FIFO entries. A gift received during exit waits for cleanup.
- Hidden-page time is paused. Elapsed time uses the app rAF; loading time is excluded.
- Existing placeholders use `definePlaceholderGift` with duration 0 and no-op hooks. They retain immediate receipt-only behavior and add no visible gameplay.

`?gift=<gift-id>` auto-sends once after the first visible camera frame in each camera session. It never bypasses the user's camera click. Unknown IDs log a warning and leave the room usable. Combine with `?cold=1&gift=…` when needed; cold mode retains its existing download-only semantics.

## Debug parameters

Declare `parameters` in the gift entry: number (`min`, `max`, `step`), boolean, or select (`options`). The two debug panels create a group under the gift's name automatically and share one validated store. Read `context.parameters` each frame to see live changes. A numeric parameter named `durationMs`, when declared, overrides the duration used for **new receipts/extensions**; changing it does not rewrite a running countdown. Put default values and ranges in the gift's own config.

Call `context.setDiagnostics({ ... })` with named string/number/boolean/null values. The active mode's diagnostic rows appear in the debug panels at most every 100 ms. Status includes phase, remaining duration, queue size and last lifecycle error. Placeholders do not invent tunable parameters.

## Shared perception, stage and UI geometry

- `shared/stage.ts`: `calculateStage`, `normalizedToStagePixel`, `stageBounds`. Stage and boundaries are CSS pixels of the actual visible cover crop. Conversion returns null outside the crop and never alters perception. Use it for every model-point draw. `frame.bounds` is the common left/right/floor boundary for future physics.
- `vision.ts`: `frame.perception.expressions` contains raw, baseline, relative and calibrated coefficients. A single session-owned tracker learns an initial 1-second baseline from valid face samples, then slowly tracks a lower quantile in a 10-second window. Face loss clears current values, retains the baseline, and does not count as calibration time. A new pipeline resets calibration. Existing raw blendshape outputs and HUD values are unchanged.
- `shared/expressions.ts`: `classifyExpression` uses only calibrated **relative** coefficients, with overrideable thresholds. Gift-specific mapping, wink detection, rules and assets stay in the gift folder.
- `shared/obstacles.ts`: UI elements marked `data-gift-obstacle` produce visible, clipped rectangles. `frame.obstacles` groups these by host/audience and explicitly labels `space: 'view'` and `mirrored`. They are DOM/view coordinates scaled to stage dimensions, **not mirrored camera coordinates**. No JS X reversal is performed. Do not mix view-space rectangles with world-space collisions implicitly; shared-world collision policy belongs to a future effect that needs it. The common reader does not implement collisions.

`frame.context` is the original-direction 2D scene in stage CSS coordinates, already scaled to the shared buffer. The scheduler saves/restores its drawing state around every gift update. Render 3D into a gift-owned transparent buffer and composite it once onto this context. Never draw text here. Prompts, queue counts and debug controls stay in view DOM. Mirror only via the existing view CSS. Both views receive the same single effect calculation.

## Verification before merging a gift

Run `npm test` and `npm run build`. Test the gift with its URL parameter, repeated sends, another gift queued, camera stop while loading, hidden-page resume, resize and repeated cleanup. No production test gift is shipped by the refactor; timed lifecycle cases use independent test fixtures. Adding a gift does not require modifying legacy gift count assertions or the Figma asset manifest; new icons are still checked as nonempty same-origin resources.
