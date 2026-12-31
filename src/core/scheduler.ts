export type TickCallback = (dt: number, elapsed: number) => void;

export class EngineScheduler {
  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private running = false;
  private fpsAccum = 0;
  private fpsFrames = 0;
  public fps = 60;
  private readonly maxDt = 0.05;
  private readonly onTick: TickCallback;

  constructor(onTick: TickCallback) {
    this.onTick = onTick;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  resetClock(): void {
    this.elapsed = 0;
    this.lastTime = performance.now();
  }

  private loop = (now: number): void => {
    if (!this.running) return;
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.0001), this.maxDt);
    this.elapsed += dt;

    this.fpsAccum += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    this.onTick(dt, this.elapsed);
    this.rafId = requestAnimationFrame(this.loop);
  };
}

