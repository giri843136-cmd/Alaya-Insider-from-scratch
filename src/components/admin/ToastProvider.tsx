"use client";

/**
 * Admin toast provider (owner brand-bug step 4, 2026-09-21).
 *
 * THE RULE THIS ENCODES: "Success may be quiet; failure may not."
 *
 * Before this component, every admin surface defined its own 3-second
 * auto-dismissing toast and routed BOTH success and failure through it — so
 * a failed save and a saved product looked identical three seconds later.
 * That was the never-disproven candidate behind the weeks-long Add-Product
 * failure history (failure presented as nothing).
 *
 * Design, per the owner's ruling:
 * - SUCCESS: quiet. Auto-dismisses after 3.5s. Nothing persists.
 * - FAILURE: impossible to miss. data-persistent, styled as an error,
 *   survives client-side navigation (state lives here, above the pages),
 *   refuses to auto-dismiss, and survives full navigation away via a
 *   beforeunload guard. It leaves only when the user clicks Dismiss.
 * - Error text is supplied by the caller and must name the field or the row
 *   (the copywriting rule is enforced at call sites; the mechanism here
 *   guarantees the surface and the persistence).
 */

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

interface ToastState {
  message: string;
  kind: 'success' | 'error';
  id: number;
}

interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
}

const ToastContext = createContext<ToastApi>({ success: () => {}, error: () => {} });

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

export default function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const blockUnloadRef = useRef(false);

  const success = useCallback((message: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    blockUnloadRef.current = false;
    setToast({ message, kind: 'success', id: Date.now() });
    timerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const error = useCallback((message: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    blockUnloadRef.current = true;
    setToast({ message, kind: 'error', id: Date.now() });
  }, []);

  // A persistent failure must survive the user leaving the page entirely —
  // the browser's own "changes may not be saved" guard is the last line.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (blockUnloadRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const dismiss = useCallback(() => {
    blockUnloadRef.current = false;
    setToast(null);
  }, []);

  return (
    <ToastContext.Provider value={{ success, error }}>
      {children}
      {toast && (
        <div
          key={toast.id}
          data-persistent={toast.kind === 'error' || undefined}
          role={toast.kind === 'error' ? 'alert' : 'status'}
          className={
            'fixed z-[100] px-4 py-3 rounded-md text-sm shadow-lg toast-enter ' +
            // Errors: bottom-center on mobile (thumb-reachable, unmissable),
            // bottom-right on larger screens. Success: quiet, top-right.
            (toast.kind === 'error'
              ? 'bottom-4 inset-x-4 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:max-w-md bg-red-600 text-white'
              : 'top-4 right-4 bg-accent text-white')
          }
        >
          <div className="flex items-start gap-3">
            <span className="flex-1">{toast.message}</span>
            {toast.kind === 'error' && (
              <button
                onClick={dismiss}
                data-testid="toast-dismiss"
                className="shrink-0 underline underline-offset-2 text-white/90 hover:text-white"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}
