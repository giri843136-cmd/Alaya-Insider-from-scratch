'use client';

import dynamic from 'next/dynamic';

// The 3D showroom pulls in three.js (~600KB+). It sits below the fold, so
// load it on demand instead of taxing every homepage visit's first paint.
// ssr:false must live in a Client Component (Next 16 forbids it in Server
// Components), hence this one-line wrapper around the server page import.
const Showroom = dynamic(() => import('./Showroom'), { ssr: false });

export default function ShowroomLazy(props: React.ComponentProps<typeof import('./Showroom').default>) {
  return <Showroom {...props} />;
}
