# M4 validation

M4 covers error recovery and physical-device performance measurements. Both device baselines are recorded. The iPhone report also identified slow initial startup; a startup-only optimization is included for acceptance testing. The user subsequently confirmed iPhone 15 Pro / iOS 27.2.1: first startup still takes approximately ten-plus seconds; cached startup takes 1–2 s.

## Verification

- 36 automated checks passed, including camera permission/device errors, first-frame and playback timeouts, stalled video, background/resume, canceled initialization, model/wasm failures, partial initialization cleanup, resource cache keys and overlapping model downloads.
- Strict TypeScript build and local model/wasm SHA-256 verification passed.
- Browser fault injection exercised rejected permission, missing camera, busy camera, invalid model response and failed wasm downloads. A real non-secure HTTP origin showed the HTTPS warning without requesting a camera.
- No-face handling was exercised using an empty synthetic video with the real SDK. Temporary fault pages are excluded from the repository and deployment.

## Physical-device baselines

Measurements below were collected on baseline commit `f3ad6e9`, before startup-only optimization. Workloads and sampling methods differ, so these are individual device records.

| Item | Desktop | iPhone |
| --- | --- | --- |
| Device | MacBook Air, Apple M5, 24 GB | iPhone 15 Pro |
| OS | macOS 26.6.2 | iOS 27.2.1 |
| Browser | Chrome 158.0.8127.91 | Safari |
| Camera | 1280 × 720 | 720 × 1280 |
| Crop | 405 × 720 | 720 × 1280, derived from reported input ratio |
| Delegates | Face GPU / Hand GPU | Face GPU / Hand GPU |
| Observation | 31 rendered HUD samples across 36.369 s after warmup | User readings at 10 / 20 / 30 s after warmup |
| FPS | Mean 42.10, range 36–55 | 17 / 17 / 17 |
| Face time | Sample mean 8.78 ms, range 6.2–13 ms | Approximately 17–19 ms |
| Hand time | Sample mean 14.40 ms, range 5.7–19.9 ms | Approximately 34–36 ms |
| Detected workload | 1 face throughout; 0–1 hands | User raised both hands; exact counters not separately reported |
| User-observed stutter | Not collected as a separate rating | No obvious stutter |
| Initial startup | Not measured on baseline | Approximately 30 s; reported too slow |

Raw desktop observations and the user-reported iPhone observations are stored in [m4-measurements.json](./m4-measurements.json). FPS means processed-frame rate measured over the HUD's trailing one-second window. Timing values are per-frame HUD observations, rather than exhaustive per-frame traces.

## Startup response

The previous loader fetched the hand model after face initialization. Downloads for both models now start together and overlap SDK loading; face/hand SDK initialization stays serialized. Cancellation and failures abort pending downloads and close any created tasks.

Model URLs include the committed model SHA-256; wasm loader/binary URLs include the exact SDK version from package.json. Vercel gives these versioned URLs a long-lived browser cache. Unversioned URLs retain their existing policy. Runtime resources remain same-origin and retain their required public paths. The runtime was already compressed by Vercel, so no additional compression pipeline was added.

These changes preserve camera resolution, model precision, delegate preference and inference frequency. They target downloading and repeated startup. A first visit still needs network transfer and Safari compilation. The user-reported post-change iPhone test confirms a 1–2 s cached start, with a first start still taking ten-plus seconds. No exact first-start timing or network/compilation trace was supplied.


## Post-change desktop startup check

On the same desktop Chrome profile, a first use of the new versioned resource URLs took approximately 7.201 s from clicking Start camera until the Stop camera control became visible. After stopping and reloading the page, the same check took approximately 0.494 s. Browser cache was not cleared, and these are not clean-profile or iPhone timings. Both GPU tasks ran successfully. Versioned runtime resources passed online SHA-256, MIME and cache-header verification.

M4 implementation and baseline records are ready for user acceptance. The physical iPhone startup retest is recorded above. Startup UX remains pending acceptance: moving preparation into the broadcaster pre-live phase has been discussed but is not implemented.
