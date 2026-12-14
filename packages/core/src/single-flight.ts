export class SingleFlight {
  private running: Promise<void> | undefined;

  isRunning(): boolean {
    return this.running !== undefined;
  }

  run(task: () => Promise<unknown>): Promise<void> {
    const settle = () => {
      this.running = undefined;
    };

    // Order: one task in flight; concurrent callers share it, and it settles even if the task fails.
    this.running ??= task().then(settle, settle);

    return this.running;
  }
}
