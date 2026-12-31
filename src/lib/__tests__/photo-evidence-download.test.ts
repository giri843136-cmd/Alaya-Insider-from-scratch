import { collectPhotoEvidenceSnapshot } from '../photo-evidence-download';

const base={schema:'alaya-supplier-photo-evidence-page-v1',revision:19,captured_at:'2026-12-31T10:00:00.000Z'};
const row=(product_id:string)=>({product_id,state_sha256:'a'.repeat(64)});
const page=(data:Record<string,unknown>)=>new Response(JSON.stringify({...base,...data}));

test('combines ordered bounded pages into the exact existing offline file schema',async()=>{
  const fetch=jest.fn()
    .mockResolvedValueOnce(page({count:1,scanned:1500,rows:[row('a')],next_cursor:'b'}))
    .mockResolvedValueOnce(page({count:1,scanned:1,rows:[row('c')],next_cursor:null}));
  const progress=jest.fn();
  const result=await collectPhotoEvidenceSnapshot(fetch,progress);
  expect(result).toMatchObject({schema:'alaya-supplier-photo-evidence-v1',revision:19,count:2,rows:[row('a'),row('c')]});
  const second=fetch.mock.calls[1][0] as URLSearchParams;
  expect(second.get('after')).toBe('b');
  expect(second.get('revision')).toBe('19');
  expect(second.get('capturedAt')).toBe(base.captured_at);
  expect(progress.mock.calls).toEqual([[1],[2]]);
});
test('empty mismatch pages still advance across raw rows',async()=>{
  const fetch=jest.fn()
    .mockResolvedValueOnce(page({count:0,scanned:1500,rows:[],next_cursor:'b'}))
    .mockResolvedValueOnce(page({count:1,scanned:1,rows:[row('c')],next_cursor:null}));
  expect((await collectPhotoEvidenceSnapshot(fetch)).count).toBe(1);
});
test('an oversized page can be retried smaller without returning partial rows',async()=>{
  const fetch=jest.fn()
    .mockResolvedValueOnce(new Response('',{status:413}))
    .mockResolvedValueOnce(page({count:1,scanned:1,rows:[row('a')],next_cursor:null}));
  expect((await collectPhotoEvidenceSnapshot(fetch)).count).toBe(1);
  expect((fetch.mock.calls[1][0] as URLSearchParams).get('evidenceLimit')).toBe('750');
});
test.each([
  {revision:20,count:1,scanned:1,rows:[row('c')],next_cursor:null},
  {count:1,scanned:1,rows:[row('a')],next_cursor:null},
  {count:0,scanned:1500,rows:[],next_cursor:'b'},
])('fails closed on changed revision, duplicate rows or stalled cursor',async data=>{
  const fetch=jest.fn()
    .mockResolvedValueOnce(page({count:1,scanned:1500,rows:[row('a')],next_cursor:'b'}))
    .mockResolvedValueOnce(page(data));
  await expect(collectPhotoEvidenceSnapshot(fetch)).rejects.toThrow();
});
test('gateway and conflict failures do not retry and never return partial files',async()=>{
  for(const status of [504,409]){
    const fetch=jest.fn()
      .mockResolvedValueOnce(page({count:1,scanned:1500,rows:[row('a')],next_cursor:'b'}))
      .mockResolvedValueOnce(new Response('',{status}));
    await expect(collectPhotoEvidenceSnapshot(fetch)).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(2);
  }
});
