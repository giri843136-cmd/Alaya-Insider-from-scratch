import type { PhotoEvidenceRow } from './supplier-photo-evidence-snapshot';

const MAX_ROWS = 75000;
const MAX_PAGES = 200;
const DEFAULT_LIMIT = 1500;
const MIN_LIMIT = 100;

type EvidencePage = {
  schema: string;
  revision: number;
  captured_at: string;
  count: number;
  scanned: number;
  next_cursor: string | null;
  rows: PhotoEvidenceRow[];
};

type FetchPage = (query: URLSearchParams) => Promise<Response>;

/** Assemble a complete revision-bound review file, or throw without returning
 *  any partial file. The client never approves or changes a product. */
export async function collectPhotoEvidenceSnapshot(fetchPage: FetchPage, onProgress: (count: number) => void = () => {}) {
  let after = '';
  let revision: number | undefined;
  let capturedAt: string | undefined;
  let limit = DEFAULT_LIMIT;
  const rows: PhotoEvidenceRow[] = [];
  let lastId = '';
  for (let page = 0; page < MAX_PAGES; page++) {
    const query = new URLSearchParams({format:'variant-evidence',filter:'all',evidenceLimit:String(limit)});
    if (after) {
      query.set('after',after);
      query.set('revision',String(revision));
      query.set('capturedAt',capturedAt??'');
    }
    const response = await fetchPage(query);
    if (response.status === 413 && limit > MIN_LIMIT) {
      // Bounded recovery of a large individual page. Same cursor and revision;
      // nothing was appended. Never retry a changed revision or gateway error.
      limit = Math.max(MIN_LIMIT,Math.floor(limit/2));
      continue;
    }
    if (response.status === 409) throw new Error('Catalogue changed during export. Restart the complete export.');
    if (!response.ok) throw new Error('Evidence page failed. No partial snapshot was saved.');
    const data = await response.json() as EvidencePage;
    if(data.schema!=='alaya-supplier-photo-evidence-page-v1'||
      !Number.isSafeInteger(data.revision)||data.revision<0||
      typeof data.captured_at!=='string'||!Number.isFinite(Date.parse(data.captured_at))||
      !Array.isArray(data.rows)||data.count!==data.rows.length||
      !Number.isSafeInteger(data.scanned)||data.scanned<data.count||data.scanned>limit||
      !(data.next_cursor===null||typeof data.next_cursor==='string'))
      throw new Error('Invalid evidence page');
    if(revision===undefined){revision=data.revision;capturedAt=data.captured_at;}
    if(data.revision!==revision||data.captured_at!==capturedAt)
      throw new Error('Evidence snapshot changed during export');
    if(rows.length+data.rows.length>MAX_ROWS)
      throw new Error('Evidence snapshot exceeds the safe row limit; no partial snapshot was saved.');
    for(const row of data.rows){
      if(!row||typeof row.product_id!=='string'||row.product_id<=lastId||row.product_id<=after||
        typeof row.state_sha256!=='string'||!/^([a-f0-9]{64})$/.test(row.state_sha256)||
        (data.next_cursor!==null&&row.product_id>data.next_cursor))
        throw new Error('Evidence page has an invalid or duplicate row');
      rows.push(row);lastId=row.product_id;
    }
    onProgress(rows.length);
    if(data.next_cursor===null)
      return {schema:'alaya-supplier-photo-evidence-v1',captured_at:capturedAt,revision,count:rows.length,rows};
    if(!data.next_cursor||data.next_cursor<=after||data.scanned!==limit)
      throw new Error('Evidence page cursor did not advance');
    after=data.next_cursor;
  }
  throw new Error('Evidence snapshot exceeded the bounded request limit; no partial snapshot was saved.');
}
