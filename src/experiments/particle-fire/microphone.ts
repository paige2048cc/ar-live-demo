import type { BreathAudio } from './blow.ts';

const SAMPLE_MS = 20;
const WARM_UP_MS = 380;

function ramp(value: number, start: number, end: number): number {
  return Math.max(0, Math.min(1, (value - start) / (end - start)));
}

export class BreathMicrophone {
  private stream: MediaStream | null = null;
  private timer: number | undefined;
  private closed = false;
  private startedAt = 0;
  private floorDb = -65;
  private onsetMs: number | null = null;
  private readonly analyser: AnalyserNode;
  private readonly waveform: Float32Array<ArrayBuffer>;
  private readonly spectrum: Float32Array<ArrayBuffer>;
  latest: BreathAudio | null = null;

  constructor(private readonly context: AudioContext) {
    this.analyser = context.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0;
    this.waveform = new Float32Array(this.analyser.fftSize);
    this.spectrum = new Float32Array(this.analyser.frequencyBinCount);
  }

  async start(): Promise<void> {
    // Begin resume inside the click, before awaiting the permission prompt.
    const resumed = this.context.resume();
    void resumed.catch(() => {});
    const stream = await navigator.mediaDevices.getUserMedia({
      video: false,
      audio: { noiseSuppression: false, autoGainControl: false, echoCancellation: true },
    });
    if (this.closed) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }
    this.stream = stream;
    this.context.createMediaStreamSource(stream).connect(this.analyser);
    // The analyser has no connection to speakers. No audio is recorded or transmitted.
    this.reset();
    this.timer = window.setInterval(() => this.sample(), SAMPLE_MS);
    // Safari may keep the audio context suspended after interruption. Sampling checks
    // its real state and the test's enable button allows a fresh user-initiated attempt.
  }

  get status(): 'running' | 'muted' | 'interrupted' | 'ended' {
    const track = this.stream?.getAudioTracks()[0];
    if (!track || track.readyState === 'ended') return 'ended';
    if (this.context.state !== 'running') return 'interrupted';
    return track.muted ? 'muted' : 'running';
  }

  get settings(): MediaTrackSettings | undefined {
    return this.stream?.getAudioTracks()[0]?.getSettings();
  }

  reset(): void {
    this.latest = null;
    this.onsetMs = null;
    this.startedAt = performance.now();
    this.floorDb = -65;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    window.clearInterval(this.timer);
    this.latest = null;
    this.analyser.disconnect();
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = null;
    void this.context.close().catch(() => {});
  }

  private sample(): void {
    if (document.hidden || this.status !== 'running') {
      this.latest = null;
      this.onsetMs = null;
      return;
    }
    this.analyser.getFloatTimeDomainData(this.waveform);
    this.analyser.getFloatFrequencyData(this.spectrum);
    const now = performance.now();
    let squareSum = 0;
    for (const value of this.waveform) squareSum += value * value;
    const levelDb = 10 * Math.log10(Math.max(1e-9, squareSum / this.waveform.length));
    const warming = now - this.startedAt < WARM_UP_MS;
    if (warming && !this.latest) this.floorDb = Math.min(-42, levelDb);
    const spectrum = this.spectrum;
    const binHz = this.context.sampleRate / this.analyser.fftSize;
    let power = 0, logPower = 0, lowPower = 0, bins = 0;
    for (let i = Math.ceil(125 / binHz); i < spectrum.length && i * binHz <= 3500; i++) {
      const db = Math.max(-115, spectrum[i] ?? -115);
      const binPower = 10 ** (db / 10);
      power += binPower;
      logPower += Math.log(binPower);
      if (i * binHz < 1200) lowPower += binPower;
      bins++;
    }
    const flatness = bins > 0 ? Math.exp(logPower / bins) / (power / bins) : 0;
    const volume = ramp(levelDb - this.floorDb, 7, 21) * ramp(levelDb, -59, -37);
    // Reject strongly voiced sounds and discount high-frequency sibilants.
    const texture = ramp(flatness, 0.08, 0.28) * ramp(lowPower / Math.max(power, 1e-12), 0.22, 0.64);
    const strength = warming ? 0 : Math.min(volume, texture);
    if (warming || (strength < 0.18 && levelDb < this.floorDb + 8)) {
      this.floorDb += (Math.max(-86, Math.min(-42, levelDb)) - this.floorDb) * (warming ? 0.14 : 0.025);
    }
    // Short hysteresis lets preview/confirmation measure from the same sampled onset.
    if (strength >= 0.25) this.onsetMs ??= now;
    else if (strength < 0.16) this.onsetMs = null;
    this.latest = { timestampMs: now, onsetMs: this.onsetMs, strength, levelDb, floorDb: this.floorDb, flatness };
  }
}
