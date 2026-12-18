'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getAuthToken } from '@/lib/admin-auth-context';

// AdminShell intercepts unauthenticated sessions and renders the login form.
// Authenticated visitors landing on /admin/login are directed straight to the dashboard.
export default function AdminLoginPage() {
  const router = useRouter();
  useEffect(() => {
    if (getAuthToken()) {
      router.replace('/admin');
    }
  }, [router]);
  return null;
}
