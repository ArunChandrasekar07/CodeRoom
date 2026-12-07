export class QueueFullError extends Error {
  constructor() {
    super("runner is busy, try again shortly");
    this.name = "QueueFullError";
  }
}

/**
 * Bounded FIFO job queue: at most `concurrency` jobs run at once and at most `maxPending`
 * wait. Anything beyond that is rejected immediately (backpressure) instead of piling up.
 */
export class JobQueue {
  constructor({ concurrency, maxPending }) {
    this.concurrency = concurrency;
    this.maxPending = maxPending;
    this.running = 0;
    this.pending = [];
  }

  get stats() {
    return { running: this.running, pending: this.pending.length };
  }

  run(job) {
    return new Promise((resolve, reject) => {
      if (this.running >= this.concurrency && this.pending.length >= this.maxPending) {
        reject(new QueueFullError());
        return;
      }
      this.pending.push({ job, resolve, reject });
      this.#drain();
    });
  }

  #drain() {
    while (this.running < this.concurrency && this.pending.length > 0) {
      const { job, resolve, reject } = this.pending.shift();
      this.running++;
      Promise.resolve()
        .then(job)
        .then(resolve, reject)
        .finally(() => {
          this.running--;
          this.#drain();
        });
    }
  }
}
