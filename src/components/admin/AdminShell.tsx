"use client";

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';

import { AuthContext, AdminWriteError, storeAuthToken, getAuthToken, clearAuthToken, writeAdmin, logoutAndInvalidateSession } from '@/lib/admin-auth-context';
import ToastProvider from '@/components/admin/ToastProvider';

interface AuthUser {
  id: string; email: string; username: string; first_name: string; last_name: string; role_name: string;
  permissions: Record<string, boolean>;
}

const navGroups = [
  { label: 'Products', items: [
    { href: '/admin/products', label: 'Product catalogue' },
    { href: '/admin/import', label: 'Import products' },
  ] },
  { label: 'Categories & Collections', items: [
    { href: '/admin/categories', label: 'Categories' },
    { href: '/admin/brands', label: 'Brands' },
    { href: '/admin/collections', label: 'Collections' },
  ] },
  { label: 'Affiliate Links', items: [
    { href: '/admin/affiliate-links', label: 'Link health' },
    { href: '/admin/amazon', label: 'Amazon connection' },
    { href: '/admin/marketplace-sync', label: 'Retailer feeds' },
  ] },
  { label: 'Media Library', items: [
    { href: '/admin/media', label: 'Media library' },
    { href: '/admin/art', label: 'Category artwork' },
  ] },
  { label: 'Content & SEO', items: [
    { href: '/admin/articles', label: 'Editorial' },
    { href: '/admin/comparisons', label: 'Comparisons' },
    { href: '/admin/homepage', label: 'Homepage' },
    { href: '/admin/hero', label: 'Hero' },
    { href: '/admin/chrome', label: 'Navigation & announcements' },
  ] },
  { label: 'Analytics', items: [
    { href: '/admin/analytics', label: 'Engagement' },
    { href: '/admin/revenue', label: 'Affiliate clicks' },
    { href: '/admin/messages', label: 'Messages' },
    { href: '/admin/newsletter', label: 'Newsletter' },
  ] },
  { label: 'Automations', items: [
    { href: '/admin/automations', label: 'Automations & Assistant' },
    { href: '/admin/discovery', label: 'Discovery' },
    { href: '/admin/system-health', label: 'System health' },
    { href: '/admin/activity', label: 'Activity history' },
  ] },
  { label: 'Settings', items: [
    { href: '/admin/settings', label: 'Preferences & security' },
    { href: '/admin/users', label: 'Team access' },
  ] },
];

export default function AdminShell({
  children,
  unreadMessages = 0,
}: {
  children: React.ReactNode;
  /** Server-counted unread contact messages; see src/lib/admin-inbox.ts. */
  unreadMessages?: number;
}) {
  const [view, setView] = useState<'checking' | 'login' | 'ready'>('checking');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // P2 security: whether the last logout VERIFIED the session dead.
  const [logoutVerified, setLogoutVerified] = useState(true);
  const pathname = usePathname();

  useEffect(() => {
    // Boot outside the effect's synchronous phase (React 19 lint: no sync
    // setState in effects) — resolves on the next microtask, same as before.
    const boot = async () => {
      await Promise.resolve();
      const token = getAuthToken();
      if (!token) {
        setView('login');
        return;
      }
      setView('ready');
      try {
        const res = await fetch('/api/auth/me', {
          headers: { 'Authorization': `Bearer ${token}` },
        });
        if (res.status === 401 || res.status === 403) {
          // The stored token is dead (expired, password change, logout in
          // another tab). Before this, the shell stayed "ready" with a null
          // user and every panel rendered half-broken — the "sometimes the
          // admin doesn't load properly" symptom. Show the login form instead.
          clearAuthToken();
          setUser(null);
          setView('login');
          return;
        }
        const data = res.ok ? await res.json() : null;
        if (data?.user) {
          setUser(data.user);
        }
      } catch {
        // Network blip: stay in the shell with no user rather than trapping
        // the operator on "Loading…".
      }
    };
    void boot();
  }, []);

  /**
   * AFTER SIGN-IN: A REAL NAVIGATION, NOT A history.pushState.
   *
   * THE OWNER'S REPORT (2026-11-19): "after entering login details i need to
   * click on dashboard then only admin panel loads; without clicking on
   * dashboard if i select other menu it wont load."
   *
   * THE CAUSE: this handler pushed the URL with `window.history.pushState`,
   * which the Next.js App Router never sees. The address bar said /admin, the
   * router still believed it was on /admin/login, and the tree it had rendered
   * was the login route's (empty) children — so the shell showed a BLANK panel.
   * Any sidebar click then had to re-sync a router that was already out of
   * step, which is why clicking Dashboard "fixed" it.
   *
   * THE FIX: sign-in stores the token and then performs a genuine document
   * load at /admin. The session cookie is already set by the login response,
   * so the server renders the dashboard's own HTML: fresh chunks, fresh router
   * state, no stale prefetch. A full load costs ~300 ms and happens once per
   * login.
   */
  const onLoginSuccess = (authUser: AuthUser) => {
    setUser(authUser);
    setView('ready');
    if (typeof window !== 'undefined') {
      // Return to the page they were trying to reach; the dashboard is the
      // fallback when they signed in at /admin/login.
      const target =
        pathname && pathname.startsWith('/admin') && pathname !== '/admin/login'
          ? pathname
          : '/admin';
      window.location.replace(target);
    }
  };

  const logout = async () => {
    // P2 SECURITY (owner amendment): sign-out is VERIFIED, not assumed. The
    // helper kills the session server-side (users.updated_at watermark bump),
    // then re-requests a gated route with the OLD token — 401/403 confirms the
    // session is dead. A session that survives (2xx on the probe) is reported
    // to the user instead of silently presenting a logged-out UI.
    const { verified } = await logoutAndInvalidateSession();
    setUser(null);
    setView('login');
    setLogoutVerified(verified);
    // Same reasoning as sign-in: a real URL change, not a router-blind pushState.
    if (typeof window !== 'undefined' && window.location.pathname !== '/admin/login') {
      window.location.replace('/admin/login');
    }
  };

  if (view === 'checking') {
    return (
      <div className="min-h-screen bg-gray-50 flex">
        <aside className="hidden lg:block w-56 bg-white border-r border-gray-100 shrink-0" aria-hidden="true" />
        <div className="flex-1 flex flex-col min-w-0">
          <header className="h-14 bg-white border-b border-gray-100 shrink-0" />
          <main className="flex-1 p-4 sm:p-6">
            <div className="h-7 w-44 rounded bg-gray-200/70 mb-6" />
            <div className="h-96 w-full rounded-lg bg-white border border-gray-100" />
          </main>
        </div>
      </div>
    );
  }

  if (view === 'login') {
    return (
      <AuthContext.Provider value={{ user, logout }}>
        {!logoutVerified && (
          <div role="alert" className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-md shadow">
            Sign-out could not be verified — the session may still be alive. Close this browser or sign in again and retry.
          </div>
        )}
        <LoginForm onSuccess={onLoginSuccess} />
      </AuthContext.Provider>
    );
  }

  return (
    <ToastProvider>
    <AuthContext.Provider value={{ user, logout }}>
      <div className="min-h-screen bg-gray-50 flex">
        {sidebarOpen && (
          <div className="fixed inset-0 bg-black/20 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />
        )}

        <aside className={`fixed lg:static inset-y-0 left-0 z-50 w-56 bg-white border-r border-gray-100 flex flex-col transition-transform duration-200
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
          <div className="h-14 flex items-center px-5 border-b border-gray-100">
            <Link href="/admin" className="text-sm font-semibold text-accent">Alaya Admin</Link>
          </div>
          <nav className="flex-1 overflow-y-auto py-3 px-3">
            <Link href="/admin" onClick={() => setSidebarOpen(false)}
              aria-current={pathname === '/admin' ? 'page' : undefined}
              className={`mb-1 flex items-center rounded-md px-3 py-2 text-sm font-medium ${pathname === '/admin' ? 'bg-accent text-white' : 'text-gray-700 hover:bg-gray-50 hover:text-accent'}`}>
              Overview
            </Link>
            {navGroups.map(group => {
              const groupActive = group.items.some(item => pathname === item.href || pathname.startsWith(`${item.href}/`));
              return (
                <details key={group.label} open={groupActive} className="group border-b border-gray-100/80 py-0.5">
                  <summary className="flex cursor-pointer list-none items-center justify-between rounded-md px-3 py-2 text-[12px] font-semibold tracking-wide text-gray-500 hover:bg-gray-50 hover:text-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                    {group.label}
                    <span aria-hidden="true" className="text-[10px] text-gray-400 transition-transform group-open:rotate-180">⌄</span>
                  </summary>
                  <div className="pb-1 pl-2">
                    {group.items.map(item => {
                      const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
                      return (
                        <Link key={item.href} href={item.href} onClick={() => setSidebarOpen(false)}
                          aria-current={isActive ? 'page' : undefined}
                          className={`flex items-center justify-between rounded-md px-3 py-1.5 text-[13px] transition-colors ${isActive ? 'bg-accent/10 font-medium text-accent' : 'text-gray-600 hover:bg-gray-50 hover:text-accent'}`}>
                          {item.label}
                          {item.href === '/admin/messages' && unreadMessages > 0 && (
                            <span className="min-w-5 rounded-full bg-accent px-1.5 text-center text-[10px] font-semibold leading-5 text-white"
                              aria-label={`${unreadMessages} unread message${unreadMessages === 1 ? '' : 's'}`}>
                              {unreadMessages > 99 ? '99+' : unreadMessages}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </details>
              );
            })}
          </nav>
          <div className="p-3 border-t border-gray-100">
            <Link href="/admin/automations?tab=assistant" onClick={() => setSidebarOpen(false)} className="block px-3 py-2 text-xs font-medium text-accent hover:bg-gray-50 rounded-md">
              Business Assistant →
            </Link>
            <Link href="/" target="_blank" className="block px-3 py-2 text-xs text-gray-500 hover:text-accent">
              View Site →
            </Link>
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          <header className="h-14 bg-white border-b border-gray-100 flex items-center justify-between px-4 sm:px-6 flex-shrink-0">
            <button onClick={() => setSidebarOpen(!sidebarOpen)} className="lg:hidden text-gray-500 p-1">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <div className="text-sm text-gray-400 hidden lg:block">
              {pathname.split('/').slice(1).map((s, i) => (
                <span key={i}>{i > 0 ? ' / ' : ''}<span className="capitalize">{s.replace(/-/g, ' ')}</span></span>
              ))}
            </div>
            <div className="flex items-center gap-4">
              <span className="text-sm text-gray-500">
                {user ? `${user.first_name} ${user.last_name}` : 'Admin'}
              </span>
              <button onClick={logout} className="text-xs text-gray-400 hover:text-red-500 transition-colors">
                Logout
              </button>
            </div>
          </header>

          <main className="flex-1 overflow-y-auto p-4 sm:p-6">
            {children}
          </main>
        </div>
      </div>
    </AuthContext.Provider>
    </ToastProvider>
  );
}

function LoginForm({ onSuccess }: { onSuccess: (user: AuthUser) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [requires2FA, setRequires2FA] = useState(false);
  const [twoFaCode, setTwoFaCode] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const body: any = { email, password };
      if (requires2FA) body.twoFactorCode = twoFaCode;

      // P2: login goes through the same choke point — a failed login can only
      // reach the catch branch, never a success path.
      const data = await writeAdmin('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(body),
      });

      if (data.requires2FA) {
        setRequires2FA(true);
        setLoading(false);
        return;
      }

      if (data.token && data.user) {
        storeAuthToken(data.token);
        onSuccess(data.user);
      } else {
        setError(data?.error || 'Login failed');
        setLoading(false);
      }
    } catch (err: any) {
      setError(err instanceof AdminWriteError ? err.error : (err?.message || 'Sign in failed. Check your credentials and try again.'));
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="text-xl font-semibold text-accent">Alaya Insider</h1>
          <p className="text-sm text-gray-400 mt-1">Admin Panel</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white border border-gray-100 rounded-lg p-6 shadow-sm">
          <div className="mb-4">
            <label className="text-sm font-medium text-gray-700 mb-1 block">Email or Username</label>
            <input type="text" inputMode="email" value={email} onChange={e => setEmail(e.target.value)} required
              autoComplete="username"
              className="w-full px-3 py-2.5 border border-gray-200 rounded-md text-sm focus:outline-none focus:border-accent"
              placeholder="Enter your email" />
          </div>
          <div className="mb-5">
            <label className="text-sm font-medium text-gray-700 mb-1 block">Password</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                autoComplete="new-password"
                className="w-full px-3 py-2.5 border border-gray-200 rounded-md text-sm focus:outline-none focus:border-accent pr-16"
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 hover:text-gray-600 select-none"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {error && <p className="text-red-600 text-sm mb-4">{error}</p>}

          {requires2FA && (
            <div className="mb-5">
              <label className="text-sm font-medium text-gray-700 mb-1 block">2FA Code</label>
              <input type="text" value={twoFaCode} onChange={e => setTwoFaCode(e.target.value)}
                placeholder="6-digit code" maxLength={6}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-md text-sm focus:outline-none focus:border-accent" />
              <p className="text-xs text-gray-400 mt-1">Enter the code from your authenticator app</p>
            </div>
          )}

          <button type="submit" disabled={loading}
            className="w-full py-2.5 bg-accent text-white text-sm font-medium rounded-md hover:bg-accent-light transition-colors disabled:opacity-50">
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
