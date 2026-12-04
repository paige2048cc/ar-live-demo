/** Own a run's allocations immediately, including partially failed initialization. */
export class ResourceScope {
  private cleanups: (()=>void|Promise<void>)[] = [];
  private disposed = false;
  private disposal: Promise<void> | null = null;
  private readonly report: (error: unknown) => void;
  constructor(report: (error: unknown) => void = console.warn) { this.report = report; }
  add(cleanup: ()=>void|Promise<void>): void {
    if (this.disposed) { void Promise.resolve().then(cleanup).catch(this.report); return; }
    this.cleanups.push(cleanup);
  }
  dispose(): Promise<void> {
    if (this.disposal) return this.disposal;
    this.disposed=true;
    this.disposal=(async()=>{ for(const cleanup of this.cleanups.splice(0).reverse()) { try { await cleanup(); } catch(error) { this.report(error); } } })();
    return this.disposal;
  }
}
