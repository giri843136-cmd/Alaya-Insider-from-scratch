import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';

const MAX_LOG_READ_BYTES = 2 * 1024 * 1024;

function logFile(): { file: string; source: 'configured' | 'default' } {
  const configured = process.env.CREATORS_LOG;
  if (configured) return { file: path.resolve(configured), source: 'configured' };
  const dbPath = process.env.DATABASE_PATH || './data/alaya.db';
  const dir = path.dirname(path.resolve(process.cwd(), dbPath));
  return { file: path.join(dir, 'logs', 'creators-api.log'), source: 'default' };
}

/**
 * GET /api/creators/logs?store=in|us|all&lines=50
 * Settings administrators only. Returns the last N matching log lines, never
 * the physical server path or raw filesystem errors. At most 2 MiB are read
 * from disk per request so a large/rotated log cannot exhaust worker memory.
 */
export async function GET(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.settings)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(req.url);
  const store = (url.searchParams.get('store') || 'all').toLowerCase();
  if (!['all', 'in', 'us'].includes(store)) {
    return NextResponse.json({ error: 'store must be all, in or us' }, { status: 400 });
  }
  const requested = Number.parseInt(url.searchParams.get('lines') || '50', 10);
  const lines = Number.isFinite(requested) ? Math.min(500, Math.max(1, requested)) : 50;

  const target = logFile();
  try {
    if (!fs.existsSync(target.file)) {
      return NextResponse.json({
        lines: [],
        source: target.source,
        message: 'No log file yet.',
      }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const stat = fs.statSync(target.file);
    const readBytes = Math.min(stat.size, MAX_LOG_READ_BYTES);
    const fd = fs.openSync(target.file, 'r');
    let content: string;
    try {
      const buffer = Buffer.alloc(readBytes);
      if (readBytes > 0) fs.readSync(fd, buffer, 0, readBytes, stat.size - readBytes);
      content = buffer.toString('utf8');
    } finally {
      fs.closeSync(fd);
    }

    // If the first byte is in the middle of a line, discard only that partial
    // line. The returned content always represents a suffix of the file.
    if (stat.size > readBytes) {
      const firstBreak = content.indexOf('\n');
      content = firstBreak >= 0 ? content.slice(firstBreak + 1) : '';
    }

    const all = content.split('\n').filter(Boolean);
    const filtered = store === 'all'
      ? all
      : all.filter((line) => {
          const match = line.match(/\[(in|us)\]/i);
          return !match || match[1].toLowerCase() === store;
        });

    return NextResponse.json({
      lines: filtered.slice(-lines),
      source: target.source,
      returned: Math.min(lines, filtered.length),
      truncated: stat.size > readBytes,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Creators logs read failed:', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'Failed to read integration logs' }, { status: 500 });
  }
}
