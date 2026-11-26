import { parseImportCsv, parseSpecifications, IMPORT_COLUMNS } from '@/lib/product-import';

// The admin editor can set specifications / full_description / benefits. If the
// importer cannot read the same three columns, a CSV import silently drops copy
// the operator can see in the editor — the CSV→DB→frontend→admin loop has to be
// closed in BOTH directions. These tests pin that closure.

describe('the editor-owned editorial columns are importable', () => {
  it('advertises every column the product editor can set', () => {
    expect(IMPORT_COLUMNS).toContain('specifications');
    expect(IMPORT_COLUMNS).toContain('full_description');
    expect(IMPORT_COLUMNS).toContain('benefits');
  });

  it('reads all three without flagging them as unknown', () => {
    const csv = [
      'name,category,india_asin,specifications,full_description,benefits',
      'Kettle,Home,B0CJFQWSYZ,"Capacity: 1.5L|Body: Steel","A long description, with a comma.",Boils fast; Keeps warm',
    ].join('\n');
    const { rows, unknownColumns } = parseImportCsv(csv);
    expect(unknownColumns).toEqual([]);
    expect(rows[0].errors).toEqual([]);
    expect(rows[0].specifications).toEqual({ Capacity: '1.5L', Body: 'Steel' });
    expect(rows[0].full_description).toBe('A long description, with a comma.');
    expect(rows[0].benefits).toEqual(['Boils fast', 'Keeps warm']);
  });

  it('keeps benefits readable whether separated by semicolons or newlines', () => {
    const csv = 'name,category,benefits\nKettle,Home,"One; Two"\n';
    expect(parseImportCsv(csv).rows[0].benefits).toEqual(['One', 'Two']);
  });

  it('leaves the three fields empty when the columns are absent', () => {
    const { rows } = parseImportCsv('name,category\nKettle,Home\n');
    expect(rows[0].specifications).toEqual({});
    expect(rows[0].full_description).toBe('');
    expect(rows[0].benefits).toEqual([]);
  });
});

describe('parseSpecifications', () => {
  it('splits on the first colon only, so values may contain colons', () => {
    expect(parseSpecifications('Capacity: 1.8L: 6 cups')).toEqual({ Capacity: '1.8L: 6 cups' });
  });

  it('drops fragments with no colon, no label, or no value', () => {
    expect(parseSpecifications('Material: Steel|broken|: no label|Empty: ')).toEqual({ Material: 'Steel' });
  });

  it('caps the table at 20 rows', () => {
    const cell = Array.from({ length: 30 }, (_, i) => `K${i}: V${i}`).join('|');
    expect(Object.keys(parseSpecifications(cell))).toHaveLength(20);
  });

  it('treats an empty cell as no specs, not as a parse error', () => {
    expect(parseSpecifications('')).toEqual({});
  });
});
