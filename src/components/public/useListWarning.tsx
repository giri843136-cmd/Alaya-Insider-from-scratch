'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Escape clipped card containers and remain visible above the mobile toolbar.
export function useListWarning() {
  const [message, setMessage] = useState('');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  function warn(text: string) {
    window.clearTimeout(timer.current);
    setMessage(text);
    timer.current = window.setTimeout(() => setMessage(''), 6000);
  }
  const warning = message ? createPortal(
    <div role="alert" className="pointer-events-none fixed inset-x-4 bottom-24 z-[150] mx-auto max-w-sm rounded-xl bg-ink px-5 py-3 text-center text-sm text-white shadow-lg">
      {message}
    </div>, document.body,
  ) : null;
  return [warn, warning] as const;
}
