import type { BreathInput } from '../../experiments/particle-fire/blow.ts';
import { BreathMicrophone } from '../../experiments/particle-fire/microphone.ts';

/** Host-only permission control. Audio stays in the existing local analyser. */
export class BreathControls {
  private readonly panel = document.createElement('div');
  private readonly button = document.createElement('button');
  private readonly gesture = document.createElement('button');
  private readonly status = document.createElement('span');
  private mic: BreathMicrophone | null = null;
  private mode: 'off' | 'requesting' | 'audio' | 'gesture' = 'off';
  private disposed = false;

  constructor(host: HTMLElement) {
    this.panel.className = 'particle-breath-controls';
    this.button.type = this.gesture.type = 'button';
    this.gesture.textContent = 'Use mouth gesture';
    this.gesture.hidden = true;
    this.status.setAttribute('role', 'status');
    this.panel.append(this.button, this.gesture, this.status);
    this.show('Enable the microphone to blow out fingertip fire.');
    host.append(this.panel);
    this.button.onclick = () => { void this.toggle(); };
    this.gesture.onclick = () => {
      this.mode = this.mode === 'gesture' ? 'off' : 'gesture';
      this.show(this.mode === 'gesture' ? 'Gesture only. Hold a rounded mouth near the flame.' : 'Microphone off.');
    };
  }

  get sample(): BreathInput | undefined {
    if (this.mode === 'gesture') return { mode: 'gesture', audio: null };
    if (this.mode !== 'audio') return undefined;
    if (this.mic?.status === 'running') return { mode: 'audio', audio: this.mic.latest };
    this.closeMic();
    this.mode = 'off';
    this.gesture.hidden = false;
    this.show('Microphone interrupted. Retry or use the mouth gesture.');
    return undefined;
  }

  pause(): void { this.mic?.reset(); }

  dispose(): void {
    this.disposed = true;
    this.closeMic();
    this.panel.remove();
  }

  private async toggle(): Promise<void> {
    if (this.mode === 'audio') {
      this.closeMic();
      this.mode = 'off';
      this.show('Microphone off.');
      return;
    }
    this.mode = 'requesting';
    this.gesture.hidden = true;
    this.show('Waiting for microphone permission…');
    let mic: BreathMicrophone | null = null;
    try {
      mic = new BreathMicrophone(new AudioContext());
      this.mic = mic;
      await mic.start();
      if (this.disposed || this.mic !== mic) return;
      this.mode = 'audio';
      this.show('Bring a lit fingertip near your mouth and blow.');
    } catch {
      if (this.disposed || this.mic !== mic) return;
      this.closeMic();
      this.mode = 'off';
      this.gesture.hidden = false;
      this.show('Microphone unavailable. Retry or use the mouth gesture.');
    }
  }

  private closeMic(): void {
    this.mic?.close();
    this.mic = null;
  }

  private show(message: string): void {
    this.button.disabled = this.mode === 'requesting';
    this.button.textContent = this.mode === 'audio' ? 'Stop microphone' : 'Enable microphone';
    this.gesture.textContent = this.mode === 'gesture' ? 'Stop mouth gesture' : 'Use mouth gesture';
    this.status.textContent = message;
  }
}
