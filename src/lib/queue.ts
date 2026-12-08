// Heavy work takes turns: the engines hold whole files in memory
let queue: Promise<unknown> = Promise.resolve();

export function enqueue<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  const result = queue.then(() => {
    signal.throwIfAborted();
    return work();
  });
  queue = result.catch(() => {});
  return result;
}
