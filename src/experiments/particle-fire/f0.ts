import { normalizedToStagePixel, type Point } from '../../shared/stage.ts';
import type { PerceptionResult } from '../../vision.ts';
import { BlowDetector } from './blow.ts';
import { BreathMicrophone } from './microphone.ts';

type Mode = 'off' | 'requesting' | 'audio' | 'gesture';
type Dot = { x: number; y: number; vx: number; vy: number; life: number };
const DOT_LIFE = 0.18;

function mouthFeatures(perception: PerceptionResult) {
  const landmarks = perception.faceLandmarks[0];
  const upper = landmarks?.[13], lower = landmarks?.[14];
  const left = landmarks?.[78], right = landmarks?.[308];
  const faceLeft = landmarks?.[234], faceRight = landmarks?.[454];
  const blend = perception.faceBlendshapes[0];
  if (!upper || !lower || !left || !right || !faceLeft || !faceRight || !blend) return null;
  const distance = (a: Point, b: Point): number => Math.hypot(
    (a.x - b.x) * perception.sourceSize.width, (a.y - b.y) * perception.sourceSize.height,
  );
  const faceWidth = distance(faceLeft, faceRight);
  if (faceWidth < 1) return null;
  const aperture = distance(upper, lower) / faceWidth;
  const width = distance(left, right) / faceWidth;
  const funnel = blend.mouthFunnel ?? 0;
  const pucker = blend.mouthPucker ?? 0;
  const round = Math.max(funnel, pucker * 0.85);
  const compact = width < 0.34 && aperture < 0.16 && (blend.jawOpen ?? 0) < 0.52;
  const position = normalizedToStagePixel({ x: (upper.x + lower.x) / 2, y: (upper.y + lower.y) / 2 }, perception.stage);
  return { position, score: compact ? round : 0, funnel, pucker };
}

export class ParticleFireTest {
  private readonly panel = document.createElement('details');
  private readonly micButton = document.createElement('button');
  private readonly gestureButton = document.createElement('button');
  private readonly reset = document.createElement('button');
  private readonly report = document.createElement('p');
  private readonly detector = new BlowDetector();
  private readonly dots: Dot[] = [];
  private microphone: BreathMicrophone | null = null;
  private mode: Mode = 'off';
  private status = 'Enable the microphone, then blow while looking at the camera.';
  private lastFrame: number | null = null;
  private lastReport = -Infinity;

  constructor(host: HTMLElement) {
    const summary = document.createElement('summary');
    summary.textContent = 'Particle Fire · F0';
    this.panel.className = 'blow-test';
    this.panel.open = true;
    this.panel.hidden = true;
    this.micButton.textContent = 'Enable microphone';
    this.gestureButton.textContent = 'Gesture only';
    this.reset.textContent = 'Reset counts';
    for (const button of [this.micButton, this.gestureButton, this.reset]) button.type = 'button';
    this.panel.append(summary, this.micButton, this.gestureButton, this.reset, this.report);
    host.append(this.panel);
    this.updateReport(this.status);
    this.micButton.onclick = () => { void this.toggleMicrophone(); };
    this.gestureButton.onclick = () => {
      this.stopMic();
      this.mode = this.mode === 'gesture' ? 'off' : 'gesture';
      this.status = this.mode === 'gesture' ? 'Gesture-only mode. Hold a rounded mouth shape.' : 'Microphone off.';
      this.clearMotion();
      this.updateReport(this.status);
    };
    this.reset.onclick = () => {
      this.detector.clearResults();
      this.clearMotion();
      this.updateReport(this.status);
    };
  }

  get needsFrame(): boolean { return this.mode === 'audio' || this.mode === 'gesture'; }

  setRunning(running: boolean): void {
    this.panel.hidden = !running;
  }

  pause(): void {
    this.clearMotion();
    this.microphone?.reset();
  }

  stop(): void {
    this.stopMic();
    this.mode = 'off';
    this.status = 'Enable the microphone, then blow while looking at the camera.';
    this.clearMotion();
    this.detector.clearResults();
    this.updateReport(this.status);
    this.setRunning(false);
  }

  dispose(): void {
    this.stop();
    this.panel.remove();
  }

  draw(context: CanvasRenderingContext2D, perception: PerceptionResult): void {
    if (this.mode === 'off' || this.mode === 'requesting') return;
    const now = performance.now();
    const audio = this.microphone?.latest ?? null;
    const micStatus = this.microphone?.status;
    const mouth = now - perception.timestampMs <= 180 ? mouthFeatures(perception) : null;
    const phase = this.detector.update(now, mouth?.position ? mouth.score : 0,
      micStatus === 'running' ? audio : null, this.mode === 'gesture');
    const dt = this.lastFrame === null ? 0 : Math.min(0.045, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    if (mouth?.position && phase !== 'idle') {
      for (let i = 0; i < (phase === 'confirmed' ? 4 : 2) && this.dots.length < 72; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 40 + Math.random() * (phase === 'confirmed' ? 190 : 80);
        this.dots.push({ ...mouth.position, vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed, life: DOT_LIFE });
      }
    }
    context.save();
    context.fillStyle = phase === 'confirmed' ? '#ffec8b' : '#a3fff1';
    for (let i = this.dots.length - 1; i >= 0; i--) {
      const dot = this.dots[i]!;
      dot.life -= dt;
      if (dot.life <= 0) { this.dots.splice(i, 1); continue; }
      dot.x += dot.vx * dt;
      dot.y += dot.vy * dt;
      context.globalAlpha = dot.life / DOT_LIFE;
      context.beginPath();
      context.arc(dot.x, dot.y, 2.3, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
    if (now - this.lastReport >= 130) {
      this.lastReport = now;
      const state = this.mode === 'audio'
        ? micStatus === 'running' ? 'Microphone on' : `Microphone ${micStatus ?? 'unavailable'}`
        : this.status;
      const score = (value: number | undefined): string => value?.toFixed(2) ?? '—';
      const settings = this.microphone?.settings;
      const setting = (value: boolean | undefined): string => value === undefined ? '—' : value ? 'on' : 'off';
      this.updateReport(`${state} · ${mouth?.position ? phase : 'Face the camera'}
Mouth ${score(mouth?.score)} · Funnel ${score(mouth?.funnel)} · Pucker ${score(mouth?.pucker)}
Audio ${score(audio?.strength)} · Level ${score(audio?.levelDb)} dBFS · Floor ${score(audio?.floorDb)} dBFS
Flatness ${score(audio?.flatness)} · Noise suppression ${setting(settings?.noiseSuppression)} · Auto gain ${setting(settings?.autoGainControl)}`, micStatus);
    }
  }

  private async toggleMicrophone(): Promise<void> {
    const active = this.mode === 'audio' && this.microphone?.status === 'running';
    this.stopMic();
    this.clearMotion();
    this.mode = active ? 'off' : 'requesting';
    this.status = active ? 'Microphone off.' : 'Waiting for microphone permission…';
    this.updateReport(this.status);
    if (active) return;
    let mic: BreathMicrophone | null = null;
    try {
      mic = new BreathMicrophone(new AudioContext());
      this.microphone = mic;
      await mic.start();
      if (this.microphone !== mic) return;
      this.mode = 'audio';
      this.updateReport('Stay quiet briefly while the microphone settles.', mic.status);
    } catch {
      if (this.microphone !== mic) return;
      this.stopMic();
      this.mode = 'gesture';
      this.status = 'Microphone unavailable. Gesture-only mode.';
      this.updateReport(this.status);
    }
  }

  private updateReport(status: string, micStatus?: string): void {
    const ms = (value: number | null): string => value === null ? '—' : `${Math.round(value)} ms`;
    this.report.textContent = `${status}
Previews ${this.detector.previews} · Confirmed ${this.detector.confirmations}
Sampled onset → particle frame: ${ms(this.detector.lastFeedbackMs)} · confirmation: ${ms(this.detector.lastConfirmationMs)}`;
    this.micButton.disabled = this.mode === 'requesting';
    this.micButton.textContent = this.mode === 'audio' && micStatus === 'running' ? 'Stop microphone'
      : this.mode === 'audio' ? 'Retry microphone' : 'Enable microphone';
    this.gestureButton.textContent = this.mode === 'gesture' ? 'Stop gesture test' : 'Gesture only';
  }

  private stopMic(): void {
    this.microphone?.close();
    this.microphone = null;
  }

  private clearMotion(): void {
    this.detector.reset();
    this.dots.length = 0;
    this.lastFrame = null;
  }
}
