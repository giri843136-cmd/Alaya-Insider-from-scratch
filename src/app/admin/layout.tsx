import AdminShell from '@/components/admin/AdminShell';
import { countUnreadMessages } from '@/lib/admin-inbox';

// Force ALL admin pages to be dynamic (never prerendered at build time).
// This prevents the Hostinger CDN from caching stale admin HTML with wrong JS chunk references.
export const dynamic = 'force-dynamic';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  // Server truth for the nav badge: a visitor's message must not wait for the
  // operator to remember to open the inbox. The helper never throws.
  const unreadMessages = countUnreadMessages();
  return <AdminShell unreadMessages={unreadMessages}>{children}</AdminShell>;
}
