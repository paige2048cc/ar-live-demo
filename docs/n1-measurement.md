# N1 — Startup measurement protocol

N1 adds measurement only. Camera permission still precedes model startup; model downloads overlap; Face/Hand SDK initialization stays sequential; both models precede visible camera presentation. Normal mode has no preload, warmup, deferred hand loading, cache-busting URL, fetch cache override, calibration, simulated activity, or gift behavior change. The later opt-in cold helper below changes only wasm/model query keys.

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


## Measurement helpers: Copy results and cold=1

Open `https://ar-live-demo.vercel.app/?cold=1` to enable **cold download simulation**. The debug panel labels the mode. Each Start attempt gives the two models a new `_cold` query key; each SDK task/delegate initialization gets fresh wasm loader and binary keys. Existing version/hash query parameters stay intact. Normal mode leaves resource URLs unchanged. All paths remain same-origin. The main JS bundle and fonts are not cache-busted.

**This only simulates fresh downloads. It cannot clear browser compilation caches** (including wasm/GPU shader caches), DNS/TLS state or CDN caches. It is not the DevTools Disable cache protocol and must be recorded separately. Remove `cold=1` to return to normal mode.

In Debug panel, **Copy results** creates a plain-text snapshot of this run: device/OS/browser fields, viewport, delegates, cache evidence, measurement/export UTC times, mode, startup stages and milestones, current FPS/model times/camera/crop/counts/handedness/displayed expressions, plus raw startup timing/resource data. It does not export video or raw landmark arrays. Successful clipboard writes show **Copied**.

Open **Device details** before copying to correct the exact device model, OS and browser version. Browsers often expose only “iPhone” or reduce macOS/Chrome version strings. Defaults are explicitly browser-reported; the page does not invent an exact model. The copied viewport is the actual CSS viewport at copy time, not an assumption about the device's physical resolution.

If Clipboard API is absent or rejects the write (including iOS Safari permission/activation failures), a modal shows the same frozen text in a readonly selectable textarea. **Select all** highlights the entire result; copy it using the browser's native Copy command. No legacy copy API is used and failed writes never show Copied. Actual iPhone Safari behavior remains a device acceptance item; the API-unavailable path was verified in a desktop browser with a 390×844 viewport and a temporary test fixture.

Cache hit is reported as **Yes / No / Mixed / Unknown**, based on recorded model and wasm/loader requests: 304 responses or zero transfer bytes with a nonempty body indicate reuse; successful network body transfers indicate downloads. Missing/insufficient browser evidence stays Unknown. This is browser-resource evidence, not a statement about Vercel edge caches. The former `runtimeRequests` field now also contains model request entries; wasm stage aggregates still filter only binary/loader kinds.
