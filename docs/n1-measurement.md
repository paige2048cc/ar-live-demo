# N1 — Startup measurement protocol

N1 adds measurement only. Camera permission still precedes model startup; model downloads overlap; Face/Hand SDK initialization stays sequential; both models precede visible camera presentation. There is no preload, warmup, deferred hand loading, cache-busting URL, fetch cache override, calibration, simulated activity, or gift behavior change.

## Read the results

1. Desktop Chrome: open the production page and DevTools → Network. Check **Disable cache**, choose **No throttling**, and keep DevTools open.
2. Reload, then click **Start camera**. Allow camera access if needed. Do not change tabs while loading.
3. Open **Debug panel** (on narrow viewports: **Preview controls** first), then scroll to **Startup timings · N1**. Stage values remain fixed during subsequent frames. Run status should be `complete`.
4. Console prints each `[N1 timing]`, a stage table, and `[N1 startup]` with a JSON report. The report contains raw unrounded timings, resource transfer sizes, timestamps and elapsed milestones. It contains no video frames or landmark/identity data.
5. To record the current manual entry flow, tap **Tap to watch LIVE** or **Go LIVE**; another JSON report adds `liveRoomVisible`. This milestone includes the human wait before clicking and must not be compared directly with automatic entry in N2.
6. Stop the camera, reload with Disable cache still checked, and repeat. Record each run separately; do not mix localhost, cached and deployed no-cache runs. Disable cache bypasses the browser HTTP cache, not Vercel edge caching, OS DNS/TLS caches or previously compiled GPU shaders.

## Timing definitions (milliseconds)

| Field | Boundary |
| --- | --- |
| Face / Hand model fetch | `performance.now()` immediately before the existing fetch, through full response body read and task ZIP header validation |
| Face / Hand initialization | `performance.now()` around the existing GPU → CPU fallback operation, including all attempted delegates; includes SDK runtime fetch/compile and model graph setup |
| Wasm binary / loader JS fetch | Same-origin Resource Timing entries under `/mediapipe/wasm/`, from request start to response end. The SDK owns these requests, so this uses the browser's Performance timeline rather than wrapping or replacing its network functions. The entries use the same monotonic time origin as `performance.now()` |
| Wasm fetch aggregate | Union of request intervals for each kind, including both task instances and fallback requests; overlapping intervals counted once, idle gaps excluded. Individual requests and transfer/body sizes remain in the JSON report |
| First face / hand inference | Only the first successful paired source frame's `detectForVideo` call for each task; no-face results still count as a successful inference |
| First frame inference | First face detect start through first hand detect end; includes the small JavaScript gap between the two calls, excludes drawing and console output |
| Camera ready | Start click through successful `startCamera` (permission, stream, video playback and source first-frame readiness). This is not when the camera becomes visible in the current N1 flow |
| Camera presented | Start click through first scene render and copies to the views. This is draw submission, not a hardware/display pixel presentation timestamp |
| Face / hand ready | Start click through each task's first successful inference, even if it returns no landmarks. This is distinct from initialization completion |
| Page first contentful paint | Browser FCP relative to navigation. It measures the initial M5 preparation/feed shell; the LIVE room still requires a user click. Unsupported browsers display `—` |

Stages overlap: especially face initialization and wasm fetch, and the two model downloads. **Do not sum the rows to obtain total startup latency.** Start-click milestones include any time the user spends answering a camera permission prompt. Missing, canceled or unsupported measurements are `—` / absent, never invented zeros. Abort/error reports keep partial data and mark their status.

`network transfers observed` means a Resource Timing entry reported positive transfer bytes; it does **not** prove cache was disabled (a 304 response may also transfer headers). `zero-byte transfers observed` may indicate cache reuse. The DevTools setting and the Network table are the authority for the no-cache protocol.

## Device and network record

For each run record device, OS, browser version, network type, throttling, proxy/VPN if known, actual camera resolution, delegates, cache protocol, and whether the source is a real camera or a test fixture. Baseline production tests should use the real camera. Do not substitute narrow desktop viewport measurements for iPhone measurements.

The user currently can operate only the iPhone, without Mac Safari remote Web Inspector. Strict iPhone Disable cache measurements therefore remain unavailable. Any user-approved cache-cleared first-visit readings must be a separate supplemental row, not labeled Disable cache and not presented as an estimate of it. Phone timings from M4 were manual startup observations, not N1 stage measurements.

## Self-hosting verification

The pinned SDK attempts logging to `odml.pa.googleapis.com`; its installed type definitions have no public disable option. The page now applies `connect-src 'self'; font-src 'self'` before application scripts. This blocks that connection in the browser before an HTTP preflight/body is sent, and prevents external font fetches. Models, wasm/loader JS and TikTok Sans stay same-origin. A CSP-blocked log attempt may appear in DevTools; it is not a successful external request and is not counted as a resource download. This enforces the existing hard constraint rather than optimizing startup.
