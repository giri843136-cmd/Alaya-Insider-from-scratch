type DailyClicks = { date: string; clicks: number; india_clicks: number; global_clicks: number };

// Only aggregate counts leave the dashboard. Reject malformed cells rather
// than turning missing values into zero or exporting executable spreadsheet text.
export function dailyClickCsv(rows: DailyClicks[]): string | null {
  if (!rows.length) return null;
  const lines = ['Date (IST),Outbound clicks,India,Global'];
  for (const row of rows) {
    const values = [row.clicks, row.india_clicks, row.global_clicks];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
        !values.every(n => Number.isSafeInteger(n) && n >= 0)) return null;
    lines.push([row.date, ...values].join(','));
  }
  return lines.join('\r\n') + '\r\n';
}
