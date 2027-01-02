export type SearchBudget = {
  term: string;
  currency: 'INR' | 'USD';
  amount: number;
  operator: '<' | '<=' | '>' | '>=';
};

// A price must follow a comparison. Leave Under Armour and model numbers intact.
export function parseBudget(query: string, store: 'in' | 'us' = 'in'): SearchBudget | null {
  const match = /(?:^|\s)(under|below|less than|up to|upto|at most|max(?:imum)?|over|above|at least|more than)\s*(₹|rs\.?|inr|\$|usd)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(k)?(?:\s*(inr|usd|rupees|dollars))?(?=\s|$)/i.exec(query);
  if (!match || !/^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(match[3])) return null;
  const term = (query.slice(0, match.index) + ' ' + query.slice(match.index + match[0].length)).trim().replace(/\s+/g, ' ');
  const amount = Number(match[3].replace(/,/g, '')) * (match[4] ? 1000 : 1);
  if (term.length < 2 || !Number.isFinite(amount) || amount <= 0) return null;
  const unit = match[2] || match[5];
  const currency = unit ? /^(?:\$|usd|dollars)$/i.test(unit) ? 'USD' : 'INR' : store === 'us' ? 'USD' : 'INR';
  const prefix = match[1].toLowerCase();
  const operator = ['under','below','less than'].includes(prefix) ? '<' : ['over','above','more than'].includes(prefix) ? '>' : prefix === 'at least' ? '>=' : '<=';
  return { term, amount, currency, operator };
}

/**
 * How old a checked price may be and still decide whether a product fits a
 * budget. It was 24 hours, so one late retailer feed emptied every "under ₹…"
 * search on the site. The page states this window beside the results.
 */
export const BUDGET_PRICE_DAYS = 7;

export function budgetFilter(budget: SearchBudget | null, now = Date.now()) {
  if (!budget) return { sql: '', params: [] };
  const stamp = (time: number) => new Date(time).toISOString().slice(0,19).replace('T',' ');
  const comparison = { '<':'<', '<=':'<=', '>':'>', '>=':'>=' }[budget.operator];
  return {
    sql: `p.current_price > 0 AND UPPER(p.currency) = ? AND p.current_price ${comparison} ?
      AND REPLACE(SUBSTR(p.price_updated_at,1,19),'T',' ') BETWEEN ? AND ?
      AND COALESCE(p.availability,'') <> 'out_of_stock'`,
    params: [budget.currency, budget.amount, stamp(now - BUDGET_PRICE_DAYS * 86400000), stamp(now)],
  };
}
