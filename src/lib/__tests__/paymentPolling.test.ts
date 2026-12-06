import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pollUntil } from '@/lib/paymentPolling';

describe('pollUntil', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves with "settled" as soon as isSettled returns true', async () => {
    const fetchState = vi
      .fn<() => Promise<{ paid: boolean }>>()
      .mockResolvedValueOnce({ paid: false })
      .mockResolvedValueOnce({ paid: true });

    const promise = pollUntil({
      fetchState,
      isSettled: (s) => s.paid,
      intervalMs: 3000,
      timeoutMs: 90_000,
    });

    await vi.advanceTimersByTimeAsync(3000);
    expect(fetchState).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(3000);
    expect(fetchState).toHaveBeenCalledTimes(2);

    await expect(promise).resolves.toBe('settled');
  });

  it('resolves with "timeout" once timeoutMs elapses without settling', async () => {
    const fetchState = vi.fn<() => Promise<{ paid: boolean }>>().mockResolvedValue({ paid: false });

    const promise = pollUntil({
      fetchState,
      isSettled: (s) => s.paid,
      intervalMs: 3000,
      timeoutMs: 9000,
    });

    await vi.advanceTimersByTimeAsync(9000);

    await expect(promise).resolves.toBe('timeout');
    expect(fetchState).toHaveBeenCalledTimes(3);
  });

  it('stops polling immediately and resolves with "cancelled" when signal aborts', async () => {
    const controller = new AbortController();
    const fetchState = vi.fn<() => Promise<{ paid: boolean }>>().mockResolvedValue({ paid: false });

    const promise = pollUntil({
      fetchState,
      isSettled: (s) => s.paid,
      intervalMs: 3000,
      timeoutMs: 90_000,
      signal: controller.signal,
    });

    await vi.advanceTimersByTimeAsync(3000);
    expect(fetchState).toHaveBeenCalledTimes(1);

    controller.abort();
    await expect(promise).resolves.toBe('cancelled');

    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetchState).toHaveBeenCalledTimes(1);
  });

  it('returns "cancelled" immediately if signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchState = vi.fn<() => Promise<{ paid: boolean }>>();

    const outcome = await pollUntil({
      fetchState,
      isSettled: (s) => s.paid,
      signal: controller.signal,
    });

    expect(outcome).toBe('cancelled');
    expect(fetchState).not.toHaveBeenCalled();
  });
});
