'use client';

/**
 * /admin/messages — the contact inbox.
 *
 * The public form has always written contact_submissions and the API has
 * always served them to a session, but nothing in the panel ever read that
 * table: an enquiry was stored and then invisible. This page is the reader.
 *
 * Marking read and deleting go through /api/admin/contact (session-gated
 * PATCH/DELETE); the list itself is the same GET the API has always had.
 */
import { istDateTime, istDate } from '@/lib/ist-time';
import { useEffect, useState } from 'react';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';

interface Submission {
  id: string;
  name: string | null;
  email: string;
  reason: string | null;
  message: string;
  is_read: number;
  created_at: string;
}

export default function AdminMessages() {
  const [rows, setRows] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  // Fetch inside the effect's own async scope: the compiler lint forbids
  // calling a state-setting callback straight out of an effect body, and an
  // in-effect IIFE is also the only shape that can cancel itself on unmount.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    adminFetch('/api/admin/contact')
      .then((res) => res.json())
      .then((data) => {
        if (!alive) return;
        setRows(data.submissions || []);
        setErr(null);
      })
      .catch((e: any) => { if (alive) setErr(e?.message || 'Could not load messages'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [reloadKey]);

  const setRead = async (id: string, is_read: boolean) => {
    try {
      await writeAdmin('/api/admin/contact', { method: 'PATCH', body: JSON.stringify({ id, is_read }) });
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, is_read: is_read ? 1 : 0 } : r)));
    } catch (e: any) {
      setErr(e instanceof AdminWriteError ? e.error : 'Could not update that message');
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm('Delete this message? This cannot be undone.')) return;
    try {
      await writeAdmin('/api/admin/contact', { method: 'DELETE', body: JSON.stringify({ id }) });
      setRows((rs) => rs.filter((r) => r.id !== id));
    } catch (e: any) {
      setErr(e instanceof AdminWriteError ? e.error : 'Could not delete that message');
    }
  };

  const unread = rows.filter((r) => !r.is_read).length;
  const shown = onlyUnread ? rows.filter((r) => !r.is_read) : rows;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">Messages</h1>
          <p className="text-sm text-gray-400">
            {rows.length} message{rows.length === 1 ? '' : 's'}
            {unread > 0 ? ` · ${unread} unread` : ''}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-gray-600">
            <input type="checkbox" checked={onlyUnread} onChange={(e) => setOnlyUnread(e.target.checked)} />
            Unread only
          </label>
          <button
            type="button"
            onClick={() => { setLoading(true); setReloadKey((k) => k + 1); }}
            className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-600 hover:border-accent"
          >
            Refresh
          </button>
        </div>
      </div>

      {err && (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>
      )}

      {loading ? (
        <p className="p-8 text-center text-sm text-gray-400">Loading…</p>
      ) : shown.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-200 bg-white p-8 text-center text-sm text-gray-400">
          {rows.length === 0 ? 'No messages yet. The contact form writes here.' : 'Nothing unread.'}
        </div>
      ) : (
        <ul className="space-y-2">
          {shown.map((m) => {
            const isOpen = open === m.id;
            return (
              <li
                key={m.id}
                className={`rounded-lg border bg-white ${m.is_read ? 'border-gray-100' : 'border-accent/40'}`}
              >
                <div className="flex flex-wrap items-center gap-3 p-3">
                  <button
                    type="button"
                    onClick={() => { setOpen(isOpen ? null : m.id); if (!m.is_read) void setRead(m.id, true); }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block truncate text-sm font-medium text-gray-800">
                      {m.name?.trim() || m.email}
                      {m.reason ? <span className="ml-2 text-xs font-normal text-gray-400">· {m.reason}</span> : null}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-gray-500">
                      {m.message.slice(0, 120)}
                    </span>
                  </button>
                  <span className="text-xs text-gray-400">
                    {istDateTime(m.created_at, '')}
                  </span>
                  <a
                   href={`mailto:${m.email}?subject=Re: your message to Alaya Insider`}
                    className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-600 hover:border-accent"
                  >
                    Reply
                  </a>
                  <button
                    type="button"
                    onClick={() => void setRead(m.id, !m.is_read)}
                    className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-600 hover:border-accent"
                  >
                    {m.is_read ? 'Mark unread' : 'Mark read'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(m.id)}
                    className="rounded-md border border-red-200 px-2 py-1 text-xs text-red-600 hover:border-red-400"
                  >
                    Delete
                  </button>
                </div>
                {isOpen && (
                  <div className="border-t border-gray-100 p-3">
                    <p className="whitespace-pre-wrap text-sm text-gray-700">{m.message}</p>
                    <p className="mt-3 text-xs text-gray-400">{m.email}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
