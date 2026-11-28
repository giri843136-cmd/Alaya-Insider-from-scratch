import fs from 'node:fs';
import path from 'node:path';

const source = () => fs.readFileSync(
  path.join(process.cwd(), 'src/app/(public)/about/page.tsx'),
  'utf8',
);

describe('public editorial standards stay transparent about product evidence', () => {
  it('describes product discovery using verifiable public information rather than implying hands-on testing', () => {
    const page = source();
    expect(page).toContain('product specifications');
    expect(page).toContain('manufacturer and retailer descriptions');
    expect(page).toContain('publicly available customer feedback');
    expect(page).toContain('We do not claim to physically test every product.');
  });

  it('requires a disclosed reviewer, test period and method for first-hand testing claims', () => {
    const page = source();
    expect(page).toContain('identify the reviewer');
    expect(page).toContain('test period and method');
    expect(page).toContain('not presented as proof of hands-on experience');
  });

  it('does not promise an in-house product testing team or long-term durability tests', () => {
    const page = source();
    expect(page).not.toMatch(/our editorial team evaluates products/i);
    expect(page).not.toMatch(/we look at real user feedback, consider long-term durability/i);
    expect(page).not.toMatch(/we genuinely like about products/i);
    expect(page).toContain('We do not invent customer reviews');
  });
});
