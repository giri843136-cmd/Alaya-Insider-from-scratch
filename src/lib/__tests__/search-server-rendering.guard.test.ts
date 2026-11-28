import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('server-rendered search results', () => {
  it('runs the canonical search handler before returning the initial /search page', () => {
    const page = read('src/app/(public)/search/page.tsx');
    expect(page).toContain("import { GET as getSearchResults } from '@/app/api/search/route'");
    expect(page).toContain('new NextRequest(url, { headers: incomingHeaders })');
    expect(page).toContain('initialResults={initialResults}');
    expect(page).toContain('initialAttempted={initialAttempted}');
  });

  it('hydrates from the server result instead of issuing a duplicate first API request', () => {
    const client = read('src/app/(public)/search/SearchClient.tsx');
    expect(client).toContain('isSearchResponse(initialResults) ? initialResults : null');
    expect(client).toContain('if (skipInitialFetch.current)');
    expect(client).toContain('<SearchClient key={clientKey} {...props} />');
  });
});
