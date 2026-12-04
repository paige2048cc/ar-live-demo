# X1: hand X-Ray

This document records the accepted X1 milestone: hand skeletons only. The later lens and emoji implementation is documented in [X2](xray-x2.md); no head model is used in either milestone. The visual target is a transparent cyan-white skeleton with bright edges, retaining the real hand underneath. BodyParts3D attribution remains in README and the existing How to play dialog; no code or model data from the reference HTML is used.

## Entry and ownership

The independent gift lives in `src/gifts/x-ray/`. Metadata and small config are eagerly registered; `onEnter` dynamically imports `effect.ts` (including npm Three.js 0.187.0), then downloads the same-origin X0 binary and metadata in parallel. No assets or 3D renderer are loaded for the gift before entry. Its panel icon is a small self-hosted SVG. Price 0 / Interaction is a demo placeholder, with no payment behavior.

The scheduler supplies one perception snapshot and one stage. The effect never calls a model, creates another camera, or owns another animation loop. Each frame renders the 3D overlay once into a detached transparent WebGL canvas, composites that once onto the shared original-direction camera canvas, and lets the existing views copy it. The camera and effect canvas contain no text. Mirroring is CSS-only in the existing view presenter.

`config.ts` owns duration (30 seconds), final fade (650 ms), mask opacity (0.1), glow, smoothing and color values. The revised default uses a 1.45 glow gain, 0.12 transparent core and a wider pure-white rim. The X-Ray debug group exposes mask opacity, glow intensity, and the duration applied to new receipts/extensions. Reserved lens and egg defaults are declared here for X2; their controls and behavior will be added in X2. Diagnostics show CPU-side 3D submission/composite time, visible hands, draw calls, triangles and fade. This timing is **not** GPU execution time.

## Geometry and pose

The unchanged X0 package is 131,338 bytes (about 128 KiB): binary 102,878 + JSON 28,460. One hand has 4,316 vertices / 8,514 triangles, with 2,325 palm vertices and at most 250 per articulated segment. One palm plus 15 moving segments yields 16 draw calls per visible hand. The two hands reuse one material and share prepared right/left geometries. No shadows, environment maps, textures or full-screen bloom pipeline are allocated.

The runtime validates the binary layout, lengths, finite vertex values, indices and joint mapping. It computes normals once on entry. Left geometry is derived by reflecting **local Z** and reversing triangle winding; no camera, landmark or stage X is flipped. The reference anatomical split remains thumb metacarpal + 14 phalanges.

- Segment endpoints come from the specified pair of MediaPipe hand landmarks. The long axis follows the segment; the projected index-to-little MCP direction fixes roll. A palm-normal fallback handles nearly parallel roll references.
- The palm uses an exact affine fit to wrist, index MCP and little MCP. It follows the three anchors without assuming a fixed camera size or rigid hand proportions.
- The shared stage converter performs cover-crop mapping. Pose fitting retains finite off-stage anchors via the converter’s explicit `clip: false` option, and the WebGL viewport clips triangles to the visible stage. Debug point drawing keeps default clipping, so off-stage keypoints are still not drawn. Original perception is never clamped or changed. Three.js changes only the Y-axis convention and scales landmark depth in the same stage pixel units.
- Two persistent smoothing slots match by wrist proximity and handedness instead of result array order. Filtering advances only on a new inference timestamp, uses time-based smoothing with faster response for movement, resets on large jumps/long gaps and hides missing hands immediately.
- The orthographic camera tracks current stage CSS dimensions; the transparent render buffer matches the common scene buffer. Resizing or orientation changes reuse the last normalized pose without double mirroring.

On normal expiry, the last 650 ms fade smoothly. The resource scope disposes geometries, material, scene references, renderer render lists and renderer, then explicitly loses its private WebGL context. Stop/cancel releases resources without waiting for a fade. Partial initialization and late cancellation use the same scope. Repeated gifts extend the active mode through the existing scheduler.

## Verification and acceptance

Automated coverage includes bounded decoding/corruption, three-anchor palm fitting, bone endpoints and roll degeneracy, anatomical reflection, stable hand slots, filtering/duplicate frames, crop/resize and fade, plus the existing gift scheduler lifecycle tests.

Browser verification used a temporary synthetic pose page and the **actual** gift entry, scheduler, lazy loader, shaders and WebGL renderer. It confirmed single/two-hand visuals, CSS mirror, numeric controls, natural expiry and reentry without shader errors. This was not a live-camera alignment or iPhone FPS test. The temporary page and fixture are removed before commit.

For real-camera acceptance:

1. Open `/?gift=x-ray`, click Start camera and allow camera access. For a cleaner comparison, disable Show landmarks; those dots/lines are the existing debug overlay.
2. Wait for Hand GPU/CPU to be ready. If the automatic test gift expires during initial AI startup, send X-Ray from the gift panel again.
3. Show both open hands, bend fingers, rotate hands, and move toward the crop edges. Bones should follow without obvious jitter or X reversal. The center stays translucent with a cyan-white luminous edge.
4. In Debug panel → X-Ray, adjust mask opacity and glow. At mask opacity 0 the camera hand has no dark cover. Change duration before the next receipt to test a shorter mode.
5. After 30 seconds, the skeleton fades away. Send again and confirm it can reenter. A duplicate during a running mode extends time rather than creating another skeleton renderer.

Real iPhone/Safari alignment, cold gift loading time and FPS remain to be measured. The payload size and local synthetic rendering are evidence of a small geometry package, not a guarantee of mobile performance. X2 begins only after X1 acceptance.

## X1 feedback fix: partial hands and visibility

The previous projection discarded every joint outside the crop before pose fitting. Losing the wrist prevented fitting the palm; losing either MCP reference prevented computing roll even for fingers that were still visible. The renderer now fits the full tracked pose, then clips connected geometry at the viewport. This also handles joints estimated just outside the original video, provided the model still returns a finite hand pose. It does not invent a hand when tracking is absent. Regression tests cover wrist/MCP outside the crop and a bone crossing the bottom boundary. White rim coverage and core visibility are increased without increasing the default real-hand mask or adding render passes.
