'use client';

import { useParams } from 'next/navigation';
import ProductEditor from '@/components/admin/ProductEditor';

export default function EditProduct() {
  const params = useParams();
  const productId = params.id as string;
  return <ProductEditor key={productId} productId={productId} />;
}
