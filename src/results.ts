import { STARTUP_STAGES, STARTUP_MILESTONES, type StartupSnapshot } from './metrics.ts';
import type { PerceptionResult } from './vision.ts';
import type { CropRegion, Size } from './crop.ts';

export interface ReportEnvironment { device: string; os: string; browser: string; userAgent: string }
export function identifyEnvironment(userAgent: string, touchPoints = 0): ReportEnvironment {
  const ios = /(?:CPU (?:iPhone )?OS|iPhone OS) ([\d_]+)/.exec(userAgent);
  const android = /Android ([\d.]+)/.exec(userAgent);
  const mac = /Mac OS X ([\d_]+)/.exec(userAgent);
  const windows = /Windows NT ([\d.]+)/.exec(userAgent);
  const browser = /EdgiOS\/([\d.]+)/.exec(userAgent) ?? /Edg(?:A)?\/([\d.]+)/.exec(userAgent);
  const chrome = /(?:CriOS|Chrome)\/([\d.]+)/.exec(userAgent);
  const firefox = /(?:FxiOS|Firefox)\/([\d.]+)/.exec(userAgent);
  const safari = /Version\/([\d.]+).*Safari\//.exec(userAgent);
  return {
    device: /iPhone/.test(userAgent) ? 'iPhone (enter exact model)' : /iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1) ?
      'iPad (enter exact model)' : android ? 'Android (enter exact model)' : mac ? 'Mac (enter exact model)' : 'Computer (enter exact model)',
    os: ios ? `iOS ${ios[1]!.replaceAll('_', '.')}` : android ? `Android ${android[1]}` : mac ? `macOS ${mac[1]!.replaceAll('_', '.')}` :
      windows ? `Windows NT ${windows[1]} (browser reported)` : 'Unknown (enter OS and version)',
    browser: browser ? `Edge ${browser[1]}` : chrome ? `Chrome ${chrome[1]}` : firefox ? `Firefox ${firefox[1]}` : safari ?
      `Safari ${safari[1]}` : 'Unknown (enter browser and version)', userAgent,
  };
}
export function cacheSummary(snapshot: StartupSnapshot | undefined): string {
  const requests = snapshot?.runtimeRequests ?? [];
  if (!requests.length) return 'Unknown — resource timing unavailable';
  const yes = requests.filter(r => r.cacheHit === 'yes').length;
  const no = requests.filter(r => r.cacheHit === 'no').length;
  if (yes && no) return 'Mixed — some resources reused, others downloaded';
  if (yes) return 'Yes — cache reuse observed for at least one resource';
  return no === requests.length ? 'No — network body transfers observed for all recorded resources' : 'Unknown — insufficient resource timing evidence';
}
export interface ReportInput {
  readonly environment: ReportEnvironment;
  readonly frame: PerceptionResult;
  readonly crop: CropRegion;
  readonly viewport: Size;
  readonly fps: number | null;
  readonly expressions: Readonly<Record<string, number>> | null;
  readonly exportedAt: string;
}
export function formatResults(input: ReportInput): string {
  const { environment, frame, crop, viewport, fps, expressions, exportedAt } = input;
  const startup = frame.startup;
  const ms = (value: number | null | undefined): string => value == null ? 'Unavailable' : `${value.toFixed(3)} ms`;
  const lines = [
    `Device model: ${environment.device.trim() || 'Not provided'}`,
    `Operating system: ${environment.os.trim() || 'Not provided'}`,
    `Browser version: ${environment.browser.trim() || 'Not provided'}`,
    `Viewport: ${viewport.width} x ${viewport.height} CSS px (at copy time)`,
    `Delegate: Face ${frame.delegates.face ?? 'Not ready'}; Hand ${frame.delegates.hand ?? 'Not ready'}`,
    `Cache hit: ${cacheSummary(startup)}`,
    `Measurement time: ${startup?.startedAt ?? 'Unavailable'} (UTC)`,
    `Export time: ${exportedAt} (UTC)`,
    `Cold download mode: ${startup?.coldMode ? 'ON (?cold=1)' : 'OFF'}`,
    'Cold mode simulates fresh wasm/model downloads only. It does not clear browser compilation caches and is not DevTools Disable cache.',
    'Device/OS/browser fields are browser-reported or manually edited; exact hardware and some OS versions are not exposed by browsers.',
    `User agent: ${environment.userAgent}`, '', 'STARTUP MEASUREMENTS',
    `Run status: ${startup?.status ?? 'Unavailable'}`,
    `Start click from navigation: ${ms(startup?.startFromNavigationMs)}`,
    `Page first contentful paint: ${ms(startup?.firstContentfulPaintMs)}`,
  ];
  for (const [key, label] of Object.entries(STARTUP_STAGES)) {
    const span = startup?.stages[key as keyof typeof STARTUP_STAGES];
    lines.push(`${label}: ${ms(span?.durationMs)}; start offset ${ms(span?.startMs)}`);
  }
  for (const [key, label] of Object.entries(STARTUP_MILESTONES)) lines.push(`${label}: ${ms(startup?.milestones[key as keyof typeof STARTUP_MILESTONES])}`);
  lines.push('', 'CURRENT TRACKING SAMPLE', `FPS (last 1s): ${fps?.toFixed(1) ?? 'Unavailable'}`,
    `Face time: ${ms(frame.timings.faceMs)}`, `Hand time: ${ms(frame.timings.handMs)}`,
    `Stage: ${frame.stage ? `${frame.stage.width} x ${frame.stage.height} CSS px` : 'Unavailable'}`,
    `Camera: ${frame.sourceSize.width} x ${frame.sourceSize.height}`,
    `Crop: x=${crop.x}, y=${crop.y}, width=${crop.width}, height=${crop.height} source px`,
    `Faces: ${frame.faceCount}; Hands: ${frame.handCount}`, `Frame timestamp: ${ms(frame.timestampMs)}`,
    `Handedness: ${frame.hands.map(hand => `${hand.handedness} (${hand.confidence.toFixed(3)})`).join(', ') || 'None'}`,
    `Expressions: ${expressions ? JSON.stringify(expressions) : 'No face detected'}`,
    '', 'RAW STARTUP DATA', startup ? JSON.stringify(startup, null, 2) : 'Unavailable',
    '', 'Initialization includes runtime loading; stages overlap and must not be summed.');
  return lines.join('\n');
}
