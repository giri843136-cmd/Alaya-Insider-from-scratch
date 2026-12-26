'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  buildSuggestions,
  suggestionAction,
  highlightSegments,
  type SuggestCatalog,
  type Suggestion,
} from '@/lib/search-suggest';

/**
 * LIVE SEARCH AUTOCOMPLETE — one input, three sources of truth.
 *
 * 2026-11-26 (owner request: "when a customer enters even one character,
 * relevant text-based suggestions must start appearing and continuously update").
 *
 * How a keystroke is served:
 *
 *   1. INSTANT — if the tab has the catalogue snapshot (fetched once, on first
 *      focus), suggestions are computed in this component with the same pure
 *      engine the server uses. One character is enough; there is no network
 *      wait before the first list appears.
 *   2. SETTLED — 180ms after typing stops, the server is asked for the same
 *      query against FRESH data. That request is aborted the moment the input
 *      changes again, and every response carries the sequence number of the
 *      query that asked for it: a late answer to `m` can never overwrite the
 *      list for `muji`.
 *   3. FAILED — if the server cannot answer, the local list stays on screen and
 *      a quiet line says suggestions are unavailable; the query can still be
 *      submitted, exactly as before this component existed.
 *
 * The form still POSTs nothing and still GETs /search: Enter on a highlighted
 * row selects it, Enter with no selection submits what was typed. Selecting a
 * brand or category row refines the query instead of navigating: the words stay
 * in the box, the list keeps updating, and Enter searches.
 */

type Status = 'idle' | 'local' | 'loading' | 'ready' | 'error';

// 180ms: inside the 150–250ms window the brief specifies. Long enough that a
// fast typist sends one request instead of six, short enough that the refined
// list lands before the eye has finished the word. The FIRST list never waits
// for it — that one is computed locally from the snapshot.
const DEBOUNCE_MS = 180;
const ROW_ID_PREFIX = 'search-suggestion';

/** Shared between the desktop and mobile inputs: one snapshot per page. */
let catalogCache: SuggestCatalog | null = null;
let catalogCachedAt = 0;
const SNAPSHOT_TTL_MS = 45_000;
let catalogPromise: Promise<SuggestCatalog | null> | null = null;

function primeCatalog(): Promise<SuggestCatalog | null> {
  if (catalogCache && Date.now() - catalogCachedAt < SNAPSHOT_TTL_MS) return Promise.resolve(catalogCache);
  if (catalogPromise) return catalogPromise;
  catalogPromise = fetch('/api/search/suggest?index=1', { headers: { accept: 'application/json' } })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data && data.catalog && Array.isArray(data.catalog.products)) {
        catalogCache = data.catalog as SuggestCatalog;
        catalogCachedAt = Date.now();
        return catalogCache;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      catalogPromise = null;
    });
  return catalogPromise;
}

const TYPE_LABEL: Record<Suggestion['type'], string> = {
  product: 'Product',
  brand: 'Brand',
  category: 'Category',
  collection: 'Collection',
  article: 'Guide',
  comparison: 'Comparison',
  phrase: 'Search',
  query: 'Search',
};

export default function SearchSuggest({
  idPrefix,
  name = 'q',
  placeholder = 'Search products, brands, guides',
  autoComplete = 'off',
}: {
  idPrefix: string;
  name?: string;
  placeholder?: string;
  autoComplete?: string;
}) {
  const router = useRouter();
  const inputId = `${idPrefix}-${name}`;
  const listId = `${idPrefix}-suggest-list`;
  const helpId = `${idPrefix}-suggest-help`;
  const inputLabel = 'Search products, brands and guides';
  // One row is not "1 suggestions": both announcement paths go through here.
  const countAnnouncement = (count: number, query: string) =>
    `${count} suggestion${count === 1 ? '' : 's'} for ${query}`;
  const uid = useId().replace(/:/g, '');

  const inputRef = useRef<HTMLInputElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Sequence number of the newest query — the stale-response guard. */
  const seqRef = useRef(0);
  const refiningRef = useRef(false);

  const [value, setValue] = useState('');
  const [rows, setRows] = useState<Suggestion[]>([]);
  const [didYouMean, setDidYouMean] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [announce, setAnnounce] = useState('');

  const dept = useCallback((): string => {
    const form = formRef.current || inputRef.current?.form || null;
    const select = form?.querySelector<HTMLSelectElement>('select[name="dept"]');
    return select?.value || '';
  }, []);

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const close = useCallback(() => {
    clearTimer();
    abortRef.current?.abort();
    seqRef.current += 1;
    setOpen(false);
    setActive(-1);
  }, []);



  useEffect(
    () => () => {
      clearTimer();
      abortRef.current?.abort();
    },
    [],
  );

  // Clicking anywhere else closes the list; selecting a row must not.
  useEffect(() => {
    if (!open && !value) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && wrapRef.current && !wrapRef.current.contains(target)) close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, value, close]);

  /** Ask the server, cancelling whatever was in flight. */
  const askServer = useCallback(
    (query: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const seq = ++seqRef.current;

      setStatus('loading');

      const params = new URLSearchParams({ q: query, limit: '8' });
      const scope = dept();
      if (scope) params.set('dept', scope);

      fetch(`/api/search/suggest?${params.toString()}`, {
        signal: controller.signal,
        headers: { accept: 'application/json' },
      })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
        .then((data) => {
          // Stale-response protection: only the newest query may paint.
          if (seq !== seqRef.current) return;
          const next: Suggestion[] = Array.isArray(data.suggestions) ? data.suggestions : [];
          setRows(next);
          setDidYouMean(typeof data.didYouMean === 'string' ? data.didYouMean : null);
          setStatus('ready');
          setOpen(true);
          setActive(-1);
          const matched = next.filter((row) => row.type !== 'query').length;
          setAnnounce(
            matched === 0
              ? `No matches for ${query}. Press Enter to search.`
              : countAnnouncement(next.length, query),
          );
        })
        .catch((error: unknown) => {
          if ((error as Error)?.name === 'AbortError') return;
          if (seq !== seqRef.current) return;
          // Keep whatever local list is on screen; say what happened plainly.
          setStatus('error');
          setOpen(true);
          setAnnounce('Suggestions are unavailable. You can still search.');
        });
    },
    [dept],
  );

  useEffect(() => {
    const form = inputRef.current?.form;
    formRef.current = form ?? null;
    const select = form?.querySelector('select[name="dept"]');
    const reset = () => {
      close();
      setRows([]);
      setDidYouMean(null);
      const query = inputRef.current?.value.trim();
      setStatus(query ? 'loading' : 'idle');
      if (query) {
        setOpen(true);
        askServer(query);
      }
    };
    select?.addEventListener('change', reset);
    form?.addEventListener('submit', close);
    return () => {
      select?.removeEventListener('change', reset);
      form?.removeEventListener('submit', close);
    };
  }, [close, askServer]);

  const onChange = (raw: string) => {
    setValue(raw);
    setActive(-1);

    const trimmed = raw.trim();
    if (!trimmed) {
      clearTimer();
      abortRef.current?.abort();
      seqRef.current += 1; // invalidate anything still in flight
      setRows([]);
      setDidYouMean(null);
      setStatus('idle');
      setAnnounce('');
      close();
      return;
    }

    // Invalidate as soon as the text changes, including the debounce window.
    abortRef.current?.abort();
    const generation = ++seqRef.current;
    setRows([]);
    setDidYouMean(null);
    setStatus('loading');
    setOpen(true);
    // 1. Instant local answer — works for the very first character.
    if (catalogCache && Date.now() - catalogCachedAt < SNAPSHOT_TTL_MS) {
      const local = buildSuggestions(catalogCache, raw, { dept: dept(), fuzzy: false, limit: 8 });
      if (local.suggestions.length > 0) {
        setRows(local.suggestions);
        setDidYouMean(local.didYouMean);
        setStatus('local');
        setOpen(true);
        const matched = local.suggestions.filter((row) => row.type !== 'query').length;
        setAnnounce(
          matched === 0
            ? `No matches for ${trimmed}. Press Enter to search.`
            : countAnnouncement(local.suggestions.length, trimmed),
        );
      }
    } else {
      void primeCatalog().then((catalog) => {
        if (!catalog || generation !== seqRef.current) return;
        // Only paint if the input still holds the text this was primed for.
        if ((inputRef.current?.value ?? '') !== raw) return;
        const local = buildSuggestions(catalog, raw, { dept: dept(), fuzzy: false, limit: 8 });
        if (local.suggestions.length > 0) {
          setRows(local.suggestions);
          setDidYouMean(local.didYouMean);
          setStatus('local');
          setOpen(true);
        }
      });
    }

    // 2. Settled server answer, debounced and cancellable.
    clearTimer();
    timerRef.current = setTimeout(() => askServer(raw), DEBOUNCE_MS);
  };

  const submitQuery = (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    close();
    const params = new URLSearchParams({ q: trimmed });
    const scope = dept();
    if (scope) params.set('dept', scope);
    router.push(`/search?${params.toString()}`);
  };

  /** Fill the box with a row's words and keep the list refining around them. */
  const refine = (label: string) => {
    onChange(label);
    const el = inputRef.current;
    if (!el) return;
    // Focus can synchronously fire onFocus before React commits the new value.
    // Do not re-query the previous text and undo the selected suggestion.
    refiningRef.current = true;
    try { el.focus(); } finally { refiningRef.current = false; }
    // Caret to the end so the visitor keeps typing where the word stops.
    requestAnimationFrame(() => {
      try {
        el.setSelectionRange(el.value.length, el.value.length);
      } catch {
        // Some mobile browsers refuse selection while the keypad animates.
      }
    });
  };

  const select = (row: Suggestion) => {
    // One decision, in the engine, so the rule is unit-tested rather than
    // re-derived here: products navigate, phrases search, brands and categories
    // refine (owner decision 2026-11-26).
    const action = suggestionAction(row, value);
    if (action === 'refine') {
      refine(row.label);
      return;
    }
    setValue(row.label);
    close();
    if (action === 'search') {
      submitQuery(row.label);
      return;
    }
    router.push(row.href);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    const listOpen = open && rows.length > 0;

    if (event.key === 'ArrowDown') {
      if (rows.length === 0) return;
      event.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % rows.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      if (rows.length === 0) return;
      event.preventDefault();
      setOpen(true);
      setActive((i) => (i <= 0 ? rows.length - 1 : i - 1));
      return;
    }
    if (event.key === 'Enter') {
      if (listOpen && active >= 0 && rows[active]) {
        // Enter selects only what is visibly highlighted; otherwise the form
        // submits the typed query exactly as it always did.
        event.preventDefault();
        select(rows[active]);
      }
      return;
    }
    if (event.key === 'Escape') {
      if (open || value) {
        event.preventDefault();
        close();
      }
      return;
    }
  };

  const rowsForRender = useMemo(() => rows, [rows]);
  const hasRows = rowsForRender.length > 0;
  // "No match" means nothing in the catalogue matched. The visitor's own
  // "search this" row is always offered underneath, so an empty LIST never
  // happens — without this, the owner's empty-state sentence would be dead
  // code and a shopper typing "Samung" would see one cryptic row and no
  // explanation.
  const onlyOwnQuery = hasRows && rowsForRender.every((row) => row.type === 'query');
  const noMatch = !hasRows || onlyOwnQuery;
  const showEmpty = open && noMatch && (status === 'ready' || status === 'local');
  const showError = open && status === 'error';

  const idFor = (index: number) => `${ROW_ID_PREFIX}-${uid}-${index}`;

  return (
    <div ref={wrapRef} className="relative min-w-0 flex-1" onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) close();
    }}>
      <label htmlFor={inputId} className="sr-only">
        Search products, brands and guides
      </label>
      <input
        ref={inputRef}
        id={inputId}
        name={name}
        type="search"
        value={value}
        autoComplete={autoComplete}
        placeholder={placeholder}
        // Mobile: ask a phone for its search key rather than a general
        // keyboard, and never let it "correct" a brand name into a word.
        inputMode="search"
        enterKeyHint="search"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        // ── WHY `focus-visible:outline-none` AND NOT JUST `outline-none` ──────
        // globals.css has `*:focus-visible { outline: 2px solid var(--accent) }`
        // and --accent is #2d2b3d, i.e. black. A text input matches
        // :focus-visible even on a MOUSE click (browser heuristic), and that rule
        // is emitted AFTER @tailwind utilities, so `.outline-none` — same
        // specificity, earlier in the cascade — lost, and clicking the box drew a
        // black rectangle around it (owner, 2026-11-27).
        //
        // The needed specificity comes from the pseudo-class in the utility name
        // (0,2,0 against the rule's 0,1,0). Nothing is removed globally: the
        // header's own `focus-within:ring-2 ring-forest/60` still draws a visible
        // forest ring around the whole search pill for keyboard and mouse, so
        // keyboard users keep a clear indicator — in brand colour, not black.
        className="h-10 w-full min-w-0 bg-white px-3 text-[13.5px] text-[#0f1111] outline-none focus-visible:outline-none placeholder:text-[#6b6b6b]"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-describedby={helpId}
        // A field's name must not depend on its placeholder: the placeholder
        // vanishes the moment someone types, and screen-reader users who have
        // placeholders suppressed would otherwise meet an unnamed combobox.
        aria-label={inputLabel}
        aria-activedescendant={open && active >= 0 && rowsForRender[active] ? idFor(active) : undefined}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        onFocus={(event) => {
          void primeCatalog();
          if (!refiningRef.current && event.currentTarget.value.trim()) {
            onChange(event.currentTarget.value);
          }
        }}
      />
      <span id={helpId} className="sr-only">
        Suggestions update as you type. Use the up and down arrows to review them, Enter to choose, Escape to close.
      </span>
      <span className="sr-only" role="status" aria-live="polite">
        {announce}
      </span>

      {open && (hasRows || showEmpty || showError || status === 'loading') && (
        <div
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-[60] overflow-hidden rounded-md border border-[#d5d5d5] bg-white shadow-[0_16px_36px_-18px_rgba(15,17,17,0.45)]"
          data-search-suggest
        >
          {/* Loading: the local list stays exactly where it is, and a 2px
              line says a fresher answer is on its way. No layout shift, and
              nothing moves for visitors who ask for reduced motion. */}
          {status === 'loading' && (
            <div className="h-[2px] w-full overflow-hidden bg-[#eeeeee]" aria-hidden="true">
              <div className="h-full w-1/3 animate-pulse bg-forest motion-reduce:animate-none" />
            </div>
          )}

          {status === 'loading' && !hasRows && (
            <p className="px-3 py-2.5 text-[12.5px] text-[#565959]" role="status">Finding suggestions…</p>
          )}

          {showError && (
            <p className="border-b border-[#eee] bg-[#fff8f0] px-3 py-2 text-[12.5px] text-[#5c4a2e]">
              We&apos;re having trouble loading suggestions. You can still submit your search.
            </p>
          )}

          {showEmpty && (
            <div className="border-b border-[#eee] bg-[#fafafa] px-3 py-2.5">
              <p className="text-[12.5px] text-[#565959]">
                We couldn&apos;t find a match. Try another product, brand or category.
              </p>
              <p className="mt-1 text-[12px] text-[#767676]">Press Enter to search for “{value.trim()}”.</p>
            </div>
          )}

          {hasRows && (
            <ul
              id={listId}
              role="listbox"
              aria-label="Search suggestions"
              aria-busy={status === 'loading'}
              className="max-h-[70vh] overflow-y-auto py-1"
            >
              {rowsForRender.map((row, index) => {
                const isActive = index === active;
                // A refining row keeps the visitor in the box; show it, quietly.
                const keepsTyping = suggestionAction(row, value) === 'refine';
                return (
                  <li
                    key={`${row.type}-${row.href}`}
                    id={idFor(index)}
                    role="option"
                    aria-selected={isActive}
                    // Pointer-down (not click) so the input never blurs first.
                    onPointerDown={(event) => {
                      // Wait for a tap on touchscreens so a vertical scroll never navigates.
                      if (event.pointerType === 'touch') return;
                      event.preventDefault();
                      select(row);
                    }}
                    onClick={event => {
                      if (event.detail === 0 || ('pointerType' in event.nativeEvent && event.nativeEvent.pointerType === 'touch')) select(row);
                    }}
                    onMouseEnter={() => setActive(index)}
                    className={`flex min-h-[44px] cursor-pointer items-center gap-2 px-3 py-2 text-[13.5px] leading-snug ${
                      isActive ? 'bg-[#f3f3f3] shadow-[inset_3px_0_0_#1f3d2b]' : 'bg-white'
                    }`}
                  >
                    <span className="min-w-0 flex-1 break-words text-[#0f1111]">
                      {highlightSegments(row.label, value).map((segment, i) =>
                        segment.match ? (
                          <mark key={i} className="bg-transparent font-semibold text-[#0f1111]">
                            {segment.text}
                          </mark>
                        ) : (
                          <span key={i}>{segment.text}</span>
                        ),
                      )}
                    </span>
                    <span className="max-w-[35%] shrink-0 truncate text-[10.5px] uppercase tracking-[0.08em] text-[#767676]">
                      {row.sublabel || TYPE_LABEL[row.type]}
                    </span>
                    {keepsTyping && (
                      <span aria-hidden="true" className="shrink-0 text-[12px] text-[#9aa0a6]">
                        ›
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {didYouMean && (
            <button
              type="button"
              // Keep focus in the input (so the list does not close under the
              // pointer) but still let Enter/Space activate the button.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setValue(didYouMean);
                submitQuery(didYouMean);
              }}
              className="flex w-full items-center gap-1.5 border-t border-[#eee] px-3 py-2 text-left text-[12.5px] text-[#565959] hover:bg-[#f3f3f3]"
            >
              Did you mean <span className="font-semibold text-[#0f1111] underline underline-offset-2">{didYouMean}</span>?
            </button>
          )}
        </div>
      )}
    </div>
  );
}
