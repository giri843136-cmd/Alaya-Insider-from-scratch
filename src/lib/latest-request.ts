/**
 * LATEST-REQUEST GATE — stop an old answer from overwriting a new one.
 *
 * MEASURED GAP (2026-11-19 audit, Part 1 "search performance"): both search
 * surfaces fired `fetch('/api/search?q=…')` per debounced keystroke and applied
 * whatever came back, first. Typing "muji" then "muji diffuser" on a slow
 * connection is two requests; if the shorter one answers second, the results
 * panel shows matches for "muji" under the text "muji diffuser". The debounce
 * (220 ms) reduces the chance, it does not remove it — and on a phone it is
 * easy to hit.
 *
 * The rule is one line wide: only the most recently STARTED request may write.
 * Everything older is aborted (cheap) and ignored (correct even if the abort
 * loses the race, which it does on some browsers).
 *
 * Deliberately a plain factory, not a hook: the same object works in an effect,
 * a click handler and a test, and there is nothing React-specific about it.
 */

export interface RequestGate {
  /** Open a new request, aborting the previous one. Returns this request's token. */
  begin(): { token: number; signal: AbortSignal | undefined };
  /** True only for the newest request started. */
  isCurrent(token: number): boolean;
  /** Abort whatever is in flight (component unmount, panel closed). */
  cancel(): void;
}

export function createRequestGate(): RequestGate {
  let latest = 0;
  let controller: AbortController | null = null;

  return {
    begin() {
      latest += 1;
      const token = latest;
      try {
        controller?.abort();
      } catch {
        /* an environment without AbortController: the token check still holds */
      }
      controller = typeof AbortController === 'function' ? new AbortController() : null;
      return { token, signal: controller?.signal };
    },
    isCurrent(token: number) {
      return token === latest;
    },
    cancel() {
      latest += 1; // any in-flight response is now stale by definition
      try {
        controller?.abort();
      } catch {
        /* ignore */
      }
      controller = null;
    },
  };
}
