'use client';

import DestinationSelector from '@/components/public/DestinationSelector';

export default function ProductCTA({ product, compact = false }: { product: any; compact?: boolean }) {
  return <DestinationSelector product={product} compact={compact} />;
}
