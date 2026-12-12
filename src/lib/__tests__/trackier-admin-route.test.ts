const auth = jest.fn();
const check = jest.fn();
jest.mock('@/lib/auth', () => ({ getAuthUser: () => auth() }));
jest.mock('@/lib/trackier-campaigns', () => ({readTrackierCampaigns: (...args: unknown[]) => check(...args)}));
import { GET } from '@/app/api/admin/trackier/campaigns/route';

beforeEach(() => {auth.mockReset(); check.mockReset();});
it('denies anonymous and non-product administrators without calling the upstream', async () => {
  auth.mockResolvedValueOnce(null).mockResolvedValueOnce({permissions:{}});
  expect((await GET()).status).toBe(401); expect((await GET()).status).toBe(401);
  expect(check).not.toHaveBeenCalled();
});
it('returns a non-cacheable result to a product administrator', async () => {
  auth.mockResolvedValue({permissions:{products:true}});
  check.mockResolvedValue({ok:false,code:'not_configured',message:'Not configured.'});
  const res = await GET();
  expect(res.status).toBe(503); expect(res.headers.get('Cache-Control')).toBe('no-store');
});
