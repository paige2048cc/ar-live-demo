import { RENDER_BUDGET } from './config.ts';

export class RenderBudget {
  private windowMs = 0;
  private frames = 0;
  private slowWindows = 0;
  fps: number | null = null;
  reduced = false;

  observe(deltaMs: number, visible: boolean): void {
    if (!visible || deltaMs <= 0 || deltaMs > RENDER_BUDGET.maxFrameGapMs) {
      this.windowMs = this.frames = this.slowWindows = 0;
      this.fps = null;
      return;
    }
    this.windowMs += deltaMs;
    this.frames++;
    if (this.windowMs < RENDER_BUDGET.windowMs) return;
    this.fps = 1000 * this.frames / this.windowMs;
    this.windowMs = this.frames = 0;
    this.slowWindows = this.fps < RENDER_BUDGET.minFps ? this.slowWindows + 1 : 0;
    // Keep the reduced tier until the next gift to avoid oscillation.
    this.reduced ||= this.slowWindows >= RENDER_BUDGET.slowWindows;
  }
}

export class ShaderTimer {
  private readonly extension;
  private readonly gl: WebGL2RenderingContext;
  private query: WebGLQuery | null = null;
  elapsedMs: number | null = null;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.extension = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }

  begin(): boolean {
    const { gl, extension } = this;
    if (!extension) return false;
    if (gl.getParameter(extension.GPU_DISJOINT_EXT)) {
      this.elapsedMs = null;
      this.dispose();
      return false;
    }
    if (this.query) {
      if (!gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return false;
      this.elapsedMs = gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6;
      this.dispose();
    }
    this.query = gl.createQuery();
    if (!this.query) return false;
    gl.beginQuery(extension.TIME_ELAPSED_EXT, this.query);
    return true;
  }

  end(): void {
    if (this.extension) this.gl.endQuery(this.extension.TIME_ELAPSED_EXT);
  }

  dispose(): void {
    if (this.query) this.gl.deleteQuery(this.query);
    this.query = null;
  }
}
