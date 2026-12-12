/**
 * LATEST-REQUEST GATE — unit guard.
 *
 * The out-of-order response this prevents: a slow answer for "muj" landing
 * after the fast answer for "muji diffuser", so the panel shows matches for a
 * query the visitor has already moved past.
 */
import { createRequestGate } from '@/lib/latest-request';

describe('createRequestGate', () => {
  it('only the newest request is current', () => {
    const gate = createRequestGate();
    const first = gate.begin();
    const second = gate.begin();
    expect(gate.isCurrent(first.token)).toBe(false);
    expect(gate.isCurrent(second.token)).toBe(true);
  });

  it('starting a request aborts the previous one', () => {
    const gate = createRequestGate();
    const first = gate.begin();
    expect(first.signal?.aborted).toBe(false);
    gate.begin();
    expect(first.signal?.aborted).toBe(true);
  });

  it('cancel() makes every outstanding request stale', () => {
    const gate = createRequestGate();
    const first = gate.begin();
    gate.cancel();
    expect(gate.isCurrent(first.token)).toBe(false);
    expect(first.signal?.aborted).toBe(true);
  });

  it('a token never becomes current again after a newer request', () => {
    const gate = createRequestGate();
    const a = gate.begin();
    gate.begin();
    gate.cancel();
    const c = gate.begin();
    expect(gate.isCurrent(c.token)).toBe(true);
    expect(gate.isCurrent(a.token)).toBe(false);
  });

  it('works when AbortController is unavailable (old browsers)', () => {
    const original = globalThis.AbortController;
    // @ts-expect-error — deliberately removing the API for the test
    delete globalThis.AbortController;
    try {
      const gate = createRequestGate();
      const first = gate.begin();
      const second = gate.begin();
      expect(first.signal).toBeUndefined();
      expect(gate.isCurrent(second.token)).toBe(true);
      expect(gate.isCurrent(first.token)).toBe(false);
    } finally {
      globalThis.AbortController = original;
    }
  });
});
