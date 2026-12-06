export type PollOutcome = 'settled' | 'timeout' | 'cancelled';

export interface PollUntilOptions<T> {
  fetchState: () => Promise<T>;
  isSettled: (state: T) => boolean;
  intervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

function waitWithSignal(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Polls `fetchState` on `intervalMs` until `isSettled` returns true,
 * `timeoutMs` elapses, or `signal` is aborted (e.g. component unmount).
 */
export async function pollUntil<T>({
  fetchState,
  isSettled,
  intervalMs = 3000,
  timeoutMs = 90_000,
  signal,
}: PollUntilOptions<T>): Promise<PollOutcome> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (signal?.aborted) return 'cancelled';
    const continued = await waitWithSignal(intervalMs, signal);
    if (!continued || signal?.aborted) return 'cancelled';

    const state = await fetchState();
    if (signal?.aborted) return 'cancelled';

    if (isSettled(state)) {
      return 'settled';
    }
  }

  return signal?.aborted ? 'cancelled' : 'timeout';
}
