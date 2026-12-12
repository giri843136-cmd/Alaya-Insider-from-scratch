import { MEDIA_UPLOAD_RATE_LIMIT, MEDIA_UPLOAD_RATE_WINDOW_MS, MAX_MEDIA_UPLOAD_BATCH } from '@/lib/media-upload-limits';
import { getAuthUser } from '@/lib/auth';
import { rateLimit } from '@/lib/rate-limit';
import { POST } from '@/app/api/upload/route';

jest.mock('@/lib/init', () => ({ ensureDbReady: jest.fn() }));
jest.mock('@/lib/auth', () => ({ getAuthUser: jest.fn() }));
jest.mock('@/lib/rate-limit', () => ({ rateLimit: jest.fn(), getClientIP: () => '192.0.2.1' }));
jest.mock('@/lib/db', () => ({ __esModule: true, default: jest.fn() }));

const auth = jest.mocked(getAuthUser);
const limiter = jest.mocked(rateLimit);
const request = () => ({ formData: async () => new FormData() }) as any;

describe('media upload rate limit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    auth.mockResolvedValue({ id: 'editor', permissions: { products: true } } as any);
  });

  it('allows one 500-file batch without hitting the old 20-request ceiling and blocks request 501', async () => {
    const counts = new Map<string, number>();
    limiter.mockImplementation((key, limit, window) => {
      expect(limit).toBe(MAX_MEDIA_UPLOAD_BATCH);
      expect(window).toBe(60_000);
      const count = (counts.get(key) || 0) + 1;
      counts.set(key, count);
      return { allowed: count <= limit!, remaining: Math.max(0, limit! - count) };
    });
    expect(MEDIA_UPLOAD_RATE_LIMIT).toBe(500);
    expect(MEDIA_UPLOAD_RATE_WINDOW_MS).toBe(60_000);
    for (let i = 0; i < 500; i++) {
      // No file is supplied: the normal validation must still run after the limiter.
      expect((await POST(request())).status).toBe(400);
    }
    const blocked = await POST(request());
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Retry-After')).toBe('60');
    expect(counts.get('upload:192.0.2.1')).toBe(501);
    expect(counts.get('upload-user:editor')).toBe(501);
  });

  it('rejects unauthorised users before consuming the upload quota', async () => {
    auth.mockResolvedValue(null);
    const result = await POST(request());
    expect(result.status).toBe(401);
    expect(limiter).not.toHaveBeenCalled();
  });

  it('blocks when either the per-IP or the per-user bucket is exhausted', async () => {
    limiter.mockImplementation(key => ({ allowed: !key.startsWith('upload-user:'), remaining: 0 }));
    expect((await POST(request())).status).toBe(429);
    limiter.mockImplementation(key => ({ allowed: !key.startsWith('upload:'), remaining: 0 }));
    expect((await POST(request())).status).toBe(429);
  });
});
