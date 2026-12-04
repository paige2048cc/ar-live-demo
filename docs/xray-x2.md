# X2: fingertip lens and face emoji reveal

X1 was accepted before this step. X2 adds the lens and face emoji reveal on the same gift branch; X3 coins and X4 rolling are not implemented. X1's brighter hand skeletons, partial-hand fix and original-direction shared canvas remain in use.

## Runtime structure

All gameplay code lives in `src/gifts/x-ray/`. No effect calls MediaPipe or requests another camera. `effect.ts` lazily imports the effect and loads the X0 hand data plus nine same-origin Twemoji SVGs only after gift entry. Their total SVG payload is 8,784 bytes; no Twemoji runtime package or external CDN is used. SVGs are decoded and rasterized once per mode, with faint scanlines clipped to their real alpha. The original SVG files are unmodified and hash-locked in `public/assets/emoji/manifest.json`; the full CC BY 4.0 graphics license is included. Attribution is in README and How to play.

The single existing hand smoother supplies normalized fingertip 8, wrist 0 and middle MCP 9. The lens radius is wrist-to-middle MCP screen length × `lensFactor`, initially 1.1. The same smoothing applies to fingertip position. The radius edge fades over 48% by default, with a thin pale blue outline. X2 uses the first persistent tracked hand slot; X5's nearer-face hand selection remains a later refinement. Both hands' bones always render, unaffected by the lens.

`face-pose.ts` reads the perception snapshot only. The face contour uses the numeric oval topology exported by the pinned tasks-vision package, and the eye axis determines 2D head roll. All coordinates use the shared cover-crop converter, including off-stage anchors; no JS camera/stage X reversal is used. The emoji center and width follow the rotated face contour, in stage CSS pixels. Face pose is smoothed in normalized coordinates and reprojected on resize. Losing the face retains its last pose for 500 ms, then hides the attached emoji; a cached video frame cannot refresh that timeout. The locked selection persists until wink or mode exit.

`reveal-state.ts` owns the selection state. The first lens/face-polygon intersection locks a result from the last 300 ms of calibrated, baseline-relative expression coefficients. This uses the common perception baseline and classifier. The five mappings are Happy → 1f604, Surprised → 1f62e, Angry → 1f620, Kiss → 1f618 and Neutral → 1f610. Calibration must be ready before locking. Moving the lens away, returning it or changing expression without wink does not reroll the choice.

A wink requires one relative eyeBlink coefficient above 0.65 and the other below 0.28 for at least 150 ms. The eyes must reopen to rearm. Bilateral blinking disarms the detector, preventing an asymmetric blink release from becoming a wink. Face loss, long sample gaps and duplicate rAF callbacks cannot satisfy a continuous wink. A valid wink rereads the expression window even when the lens is away. Each recognition has a configured 10% egg chance, uniformly choosing Clown/Poop/Alien/Ghost. Three valid winks within a rolling 2-second window force Clown even at egg probability 0.

`reveal.ts` paints attached emoji in original color with 0.76 opacity and cyan glow, clipped by the soft circular lens mask. There is no persistent scratch trail: attached emoji is visible only inside the current lens. A changed emoji starts a small one-shot pop. The old image detaches into a separate unmasked falling layer, rotates, bounces at the shared stage floor/sides, then fades out. `motion.ts` provides the reusable stage-space integration and boundary handling for these bodies and the later X3 coin. There is no coin behavior yet.

All 2D emoji/lens drawing happens once before the single 3D bone composite, so bones stay visible on top. The final scene is copied to both views with the existing CSS-only mirror. No text or emoji font is drawn into any canvas. There is no extra animation loop. The mode's existing final fade applies to lens, attached emoji and drops.

## Controls, diagnostics and cleanup

`config.ts` now supplies all six requested parameter controls: lens radius factor, lens edge softness, real-hand mask opacity, bone glow intensity, mode duration and egg probability. Duration changes apply to new receipts/extensions, as defined by the shared gift scheduler. Expression thresholds, assets/mappings, wink timing, grace, scanline/glow style and falling settings are also centralized here.

The existing gift debug group shows selected emoji, source (expression or easter egg), valid wink count, lens radius, baseline readiness, number of detached emoji, emoji CPU render time and the existing 3D submission/composite timing. These are CPU wall-clock timings, not GPU duration. Raw face blendshapes and tracking FPS remain the perception HUD's unchanged outputs.

On exit the existing resource scope disposes all geometry/material/renderer resources, loses the private WebGL context, zeros the reveal/mask/emoji raster canvases, empties falling bodies and image caches, clears image sources and revokes blob URLs. Partial entry failure/cancellation follows the same scope. No images persist as a global effect cache outside the mode.

## Verification

100 automated tests passed, including the earlier tracking/cropping/lifecycle suite and new tests for the expression window, five mappings, exact circle/polygon contact, rotated face width, normalized reprojection, 500 ms face grace, lens dimensions, pop scale, wink duration/rearming/blink rejection/gaps/duplicates, locking/reentry, three-wink forced Clown, random probability endpoints, falling boundaries and SVG checksums/license.

A temporary browser harness used synthetic face/hand/expression snapshots with the **actual** WebGL renderer, face reveal, SVG assets and state machine. It verified initial reveal, color and masking, no image outside the lens, expression locking after lens exit/reentry, no reroll on bilateral blink, wink rescan with a detached body, forced Clown after a synthetic three-wink sequence, and hiding after face loss. No browser errors were captured. The harness was removed before commit. These checks are not an iPhone/Safari tracking or FPS measurement.

## User acceptance

1. Open the latest X-Ray branch preview, start the camera, and wait for face/hand tracking plus the expression baseline to be ready. Send X-Ray. Disable Show landmarks to inspect the effect cleanly.
2. Make a happy/surprised/angry/kiss/relaxed expression **before** moving the fingertip lens across the face. For deterministic mapping tests, set Easter egg probability to 0 before recognition.
3. Confirm the emoji follows face center, width and tilt, remains in color, and is visible only inside the lens. Move the finger away and return: the selection must remain unchanged. Both hands' bones remain visible.
4. Change expression and wink for at least 150 ms. The old emoji should detach, rotate, bounce at the bottom, and fade; the new one should pop in. Ordinary bilateral blinking must not reroll it.
5. Perform three separate winks within 2 seconds: Clown must appear. Set egg probability to 1 to verify random egg selection on subsequent recognitions, then restore 0.1.
6. Briefly lose face tracking: the last pose holds about 500 ms, then hides; on return the choice stays locked. Check the six controls and diagnostics in Debug panel. Verify the entire mode still fades out after its configured duration.

Real-device wink sensitivity, face/hand alignment and performance remain user acceptance checks. Stop after X2 acceptance; only then proceed to X3.
