'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ProductCard from '@/components/public/ProductCard';

/**
 * DISCOVER — upload a photo, or describe what you want.
 *
 * Honesty rules this component enforces in the UI, not just the API:
 *  - It never prints a similarity percentage. It cannot: the API does not send
 *    one. What it prints instead is which engine ran and how many products
 *    were compared.
 *  - When the backend has no AI key it says so plainly ("matched on words, not
 *    meaning") instead of implying it understood the photo.
 *  - The uploaded file is previewed locally via an object URL and revoked, so
 *    no customer image is ever written to disk on this path.
 */

interface Engine {
  provider: string;
  model: string;
  remote: boolean;
  note: string;
  indexed: number;
  published: number;
  truncated: boolean;
}

interface DiscoverResponse {
  products: any[];
  engine: Engine | null;
  coldStart?: boolean;
  error?: string;
  refusedReason?: string;
}

type Mode = 'image' | 'text';

export default function DiscoverClient() {
  const [mode, setMode] = useState<Mode>('image');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DiscoverResponse | null>(null);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  // "Upload a photo" both selects the photo tab AND opens the chooser. When it
  // is clicked from the text tab the file input has not mounted yet, so the
  // click is deferred to the commit that renders the photo panel. A ref, not
  // state: opening a picker is a side effect, not a render input.
  const pickAfterMount = useRef(false);

  useEffect(() => {
    if (mode !== 'image' || !pickAfterMount.current) return;
    pickAfterMount.current = false;
    // Runs in a mount-effect after the panel committed, so the input exists.
    // Calling .click() still counts as the user's gesture.
    inputRef.current?.click();
  }, [mode]);

  // The preview URL is DERIVED during render, not stored in state.
  //
  // The first version kept it in `useState` and set it from this effect, which
  // the react-hooks lint rule correctly rejects: `setState` synchronously inside
  // an effect queues a second render on every file change. Deriving it removes
  // the extra render entirely — and the effect is left owning only cleanup,
  // which is the part that cannot be derived.
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : ''), [file]);

  useEffect(() => {
    if (!preview) return;
    // Revoking is the whole point: an un-released object URL pins the blob for
    // the lifetime of the tab.
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  // A response belongs to the photo or text submitted, never the next input.
  const active = useRef<AbortController | null>(null);
  const resetSearch=useCallback(()=>{
    active.current?.abort();
    setBusy(false);
    setResult(null);
    setError('');
  },[]);
  useEffect(()=>()=>active.current?.abort(),[]);

  const accept = useCallback((f: File | null | undefined) => {
    setError('');
    if (!f) return;
    resetSearch();
    setFile(null);
    if (!f.size || !/^image\/(jpe?g|png|webp|gif)$/i.test(f.type)) {
      setError('That is not an image. Choose a JPEG, PNG, WebP or GIF.');
      return;
    }
    if (f.size > 6 * 1024 * 1024) {
      setError('That image is over 6 MB. Please choose a smaller one.');
      return;
    }
    setFile(f);
    setMode('image');
  }, [resetSearch]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith('image/'));
      if (item) accept(item.getAsFile());
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [accept]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setResult(null);

    if (mode === 'image' && !file) {
      setError('Choose a photo first, or switch to describing it in words.');
      return;
    }
    if (mode === 'text' && text.trim().length < 2) {
      setError('Tell us a little more — at least a couple of words.');
      return;
    }

    active.current?.abort();
    const controller=new AbortController();
    active.current=controller;
    setBusy(true);
    try {
      let res: Response;
      if (mode === 'image' && file) {
        const form = new FormData();
        form.append('image', file);
        res = await fetch('/api/discover', { method: 'POST', signal:controller.signal, body: form });
      } else {
        res = await fetch('/api/discover', {
          method: 'POST', signal:controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
      }
      const json = (await res.json()) as DiscoverResponse;
      if(controller.signal.aborted)return;
      if (!res.ok) {
        setError(json?.error || 'Something went wrong. Please try again.');
      } else {
        setResult(json);
      }
    } catch {
      if(!controller.signal.aborted)setError('Could not reach the site. Check your connection and try again.');
    } finally {
      if(!controller.signal.aborted)setBusy(false);
    }
  }

  const products = result?.products || [];
  const engine = result?.engine;

  return (
    <div>
      <form onSubmit={submit} className="mx-auto max-w-2xl">
        <div className="mb-5 flex gap-2" role="tablist" aria-label="How you want to search">
          {(['image', 'text'] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                if (m === 'image') {
                  // The photo tab's label is an action ("Upload a photo"), so it
                  // must behave like one: switch tabs and open the picker.
                  pickAfterMount.current = mode !== 'image';
                  inputRef.current?.click();
                }
                if(mode!==m)resetSearch();
                setMode(m);
              }}
              className={`rounded-full border px-4 py-2 text-[13px] tracking-wide transition ${
                mode === m
                  ? 'border-[#1f2b33] bg-[#1f2b33] text-[#f6f2ec]'
                  : 'border-[#d8d0c4] text-[#1f2b33] hover:border-[#1f2b33]'
              }`}
            >
              {m === 'image' ? 'Upload a photo' : 'Describe it'}
            </button>
          ))}
        </div>

        {mode === 'image' ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              accept(e.dataTransfer.files?.[0]);
            }}
            className={`relative flex min-h-[220px] flex-col items-center justify-center rounded-[4px] border border-dashed p-6 text-center transition ${
              dragging ? 'border-[#b08a52] bg-[#fbf9f6]' : 'border-[#d8d0c4] bg-[#fbf9f6]'
            }`}
          >
            {preview ? (
              <>
                {/* A local object URL, never uploaded to disk. */}
                <img src={preview} alt="Your uploaded photo" className="mb-3 max-h-[240px] w-auto rounded-[3px] object-contain" />
                <p className="text-[13px] text-[#1f2b33]/70">{file?.name}</p>
                <button
                  type="button"
                  onClick={() => {
                    resetSearch();
                    setFile(null);
                    if (inputRef.current) inputRef.current.value = '';
                    inputRef.current?.click();
                  }}
                  className="mt-2 text-[13px] underline decoration-[#b08a52] underline-offset-4"
                >
                  Choose a different photo
                </button>
              </>
            ) : (
              <>
                <p className="mb-2 font-serif text-[19px] text-[#1f2b33]">Drop a product photo here</p>
                <p className="mb-4 max-w-sm text-[13px] leading-relaxed text-[#1f2b33]/65">
                  A photo from your phone, a screenshot, or a picture of something you already own.
                  JPEG, PNG, WebP or GIF, up to 6 MB. You can also paste with ⌘V.
                </p>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="rounded-[3px] bg-[#1f2b33] px-5 py-2.5 text-[13px] tracking-wide text-[#f6f2ec] transition hover:bg-[#131f1c]"
                >
                  Choose a photo
                </button>
              </>
            )}
            <input
              ref={inputRef}
              type="file"
              aria-label="Upload product photo"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(e) => accept(e.target.files?.[0])}
              className="sr-only"
            />
          </div>
        ) : (
          <div>
            <label htmlFor="discover-text" className="mb-2 block text-[13px] text-[#1f2b33]/70">
              What are you looking for?
            </label>
            <textarea
              id="discover-text"
              value={text}
              onChange={(e) => {resetSearch();setText(e.target.value);}}
              rows={4}
              maxLength={800}
              placeholder="e.g. a small ceramic pour-over coffee set in matte black"
              className="w-full rounded-[4px] border border-[#d8d0c4] bg-[#fbf9f6] p-4 font-serif text-[17px] text-[#1f2b33] outline-none focus:border-[#1f2b33]"
            />
          </div>
        )}

        <div className="mt-5 flex items-center gap-4">
          <button
            type="submit"
            disabled={busy}
            className="rounded-[3px] bg-[#1f2b33] px-6 py-3 text-[13px] tracking-wide text-[#f6f2ec] transition hover:bg-[#131f1c] disabled:opacity-50"
          >
            {busy ? 'Looking…' : mode === 'image' ? 'Find this product' : 'Find matches'}
          </button>
          {busy && <span className="text-[13px] text-[#1f2b33]/60">Comparing against the catalogue…</span>}
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-[4px] border border-[#b08a52]/40 bg-[#fbf9f6] p-3 text-[13px] text-[#1f2b33]">
            {error}
          </p>
        )}
      </form>

      {result && (
        <section className="mt-12" aria-live="polite">
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-3 border-b border-[#d8d0c4] pb-3">
            <h2 className="font-serif text-[26px] tracking-tight text-[#1f2b33]">
              {products.length > 0 ? 'Closest matches' : 'Nothing close enough'}
            </h2>
            {/* A refusal has no ranking to compare against — showing the caption
                as well as the refusal note would say the same thing twice. */}
            {engine && !result.refusedReason && (
              <p className="text-[12px] text-[#1f2b33]/60">
                Compared {engine.indexed} of {engine.published} products ·{' '}
                {engine.remote ? `AI embeddings (${engine.model})` : engine.note}
              </p>
            )}
          </div>

          {engine && !engine.remote && (
            <p className="mb-6 border-l-2 border-[#b08a52] pl-3 text-[12.5px] leading-relaxed text-[#1f2b33]/70">
              {engine.provider === 'local'
                ? 'These results come from matching words and colour, not from an AI model. They are real products from the catalogue, but the ranking is a simple visual and text comparison.'
                : ''}
            </p>
          )}

          {result.coldStart && (
            <p className="mb-6 border-l-2 border-[#b08a52] pl-3 text-[12.5px] text-[#1f2b33]/70">
              The catalogue has not been indexed yet, so there is nothing to compare against.
              An administrator can build the index from the admin panel.
            </p>
          )}

          {products.length > 0 && (
            <p className="mb-5 text-[12.5px] leading-relaxed text-[#1f2b33]/60">
              Ranked by how closely each product looks and reads compared with your image — not by
              price, popularity or stock. The first item is simply the closest of the ones we found,
              and every item links to the retailer that actually sells it.
            </p>
          )}

          {products.length === 0 && !result.coldStart ? (
            <p className="max-w-xl text-[14px] leading-relaxed text-[#1f2b33]/70">
              {/* The server says WHY when it has a reason (e.g. the photo has no
                  clear subject); only fall back to the generic message when it
                  does not. */}
              {result.refusedReason && engine?.note
                ? engine.note
                : 'We did not find anything in the catalogue close enough to show. Try a clearer photo, a different angle, or describing the item in a few words instead.'}
            </p>
          ) : (
            <div className="product-grid grid grid-cols-2 gap-x-4 gap-y-9 md:grid-cols-3 lg:grid-cols-4">
              {products.map((p, i) => (
                <ProductCard key={p.slug || i} product={p} index={i} bestMatch={i === 0} />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
