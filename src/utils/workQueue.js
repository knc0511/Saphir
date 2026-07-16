class WorkQueue {
  constructor() {
    this.tail = Promise.resolve();
    this.activeByKey = new Map();
  }

  enqueue(keyOrOperation, maybeOperation) {
    const hasKey = typeof maybeOperation === "function";
    const key = hasKey ? String(keyOrOperation) : null;
    const operation = hasKey ? maybeOperation : keyOrOperation;

    if (typeof operation !== "function") {
      throw new TypeError("WorkQueue.enqueue requires an operation function");
    }

    if (key && this.activeByKey.has(key)) {
      return this.activeByKey.get(key);
    }

    const run = this.tail.then(() => operation());
    this.tail = run.catch(() => {});
    if (key) {
      this.activeByKey.set(key, run);
      run.finally(() => {
        if (this.activeByKey.get(key) === run) this.activeByKey.delete(key);
      }).catch(() => {});
    }
    return run;
  }
}

module.exports = { WorkQueue };
