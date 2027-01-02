import { dailyClickCsv } from '../click-report';

const day = {date:'2027-01-02', clicks:3, india_clicks:1, global_clicks:2};
test('keeps every returned active date, including earlier dates and no private columns', () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({
    ...day, date: '2026-12-' + String(i+1).padStart(2,'0'), referrer:'private'
  }));
  const csv = dailyClickCsv(rows)!;
  expect(csv.trim().split('\r\n')).toHaveLength(31);
  expect(csv).toContain('2026-12-01,3,1,2');
  expect(csv).toContain('2026-12-30,3,1,2');
  expect(csv).not.toContain('private');
});
test('no export for missing or unsafe records', () => {
  expect(dailyClickCsv([])).toBeNull();
  expect(dailyClickCsv([{...day,date:'=1+1'}])).toBeNull();
  expect(dailyClickCsv([{...day,clicks:NaN}])).toBeNull();
  expect(dailyClickCsv([{...day,india_clicks:-1}])).toBeNull();
});
