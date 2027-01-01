'use client';
import { useState } from 'react';
import ProductPlaceholder from './ProductPlaceholder';

// Supplier-hotlinked photos can disappear when the shop rotates or removes
// them. On error, fall back to the generated placeholder instead of a dead
// broken-image frame.
export default function SupplierImg({ src, alt, name, category, seed, priority = false }: {
  src: string;
  alt: string;
  name: string;
  category?: string | null;
  seed?: string;
  priority?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return <ProductPlaceholder name={name} category={category ?? null} seed={seed ?? name} className="h-full w-full" />;
  }
  return (
    <img
      src={src}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      referrerPolicy="no-referrer"
      className="absolute inset-0 h-full w-full object-cover"
      onError={() => setBroken(true)}
    />
  );
}
