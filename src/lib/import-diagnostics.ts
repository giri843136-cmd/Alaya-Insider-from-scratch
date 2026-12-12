/**
 * Why did the import request fail? (owner report, 2026-11-26)
 *
 * The owner's report was "its not importing" + "shows a red error toast" —
 * a toast that appears for four seconds, wraps one long server sentence, and
 * is gone before it can be read or screenshotted. Worse, several very
 * different failures all arrived that way with no remedy attached: an expired
 * session (401), the memory gate (413), a column-shape refusal (422), and a
 * crash (5xx) looked equally like "broken".
 *
 * This is the pure mapping used by the import page. It never invents a cause:
 * the server's own words are kept verbatim as `detail`, and the hint is only
 * ever advice keyed off a status the server actually returned.
 */

export interface ImportFailure {
  /** Short headline naming the layer that refused. */
  title: string;
  /** The server's own message, verbatim (never reworded). */
  detail: string;
  /** What the operator can do about it, when we know. */
  hint: string | null;
}

const BUDGET_HINT =
  'IMPORT_MEM_BUDGET_MIB is an hPanel environment variable (Hosting → hPanel → Advanced → Environment Variables), ' +
  'not a file in this app. Set it in MiB below the host\'s real memory limit, then restart the app.';

const SESSION_HINT =
  'Your page is still loaded from an older session. Sign out, sign in again, and retry — a 401 here means the ' +
  'cookie the browser sent was not accepted by the API, even though it was accepted for the page.';

const COLUMNS_HINT =
  'Compare the header row against Admin → Import → “Download sample”. Required columns are name, category and ' +
  'brand; a file whose headers carry a prefix (e.g. “identity.product_name”) has no “name” column at all.';

/** The codes src/lib/import-file-shape.ts returns when the upload is not text. */
const FILE_SHAPE_CODES = new Set([
  'EXCEL_NOT_CSV',
  'EXCEL_97_NOT_CSV',
  'ZIP_NOT_CSV',
  'PDF_NOT_CSV',
  'GZIP_NOT_CSV',
  'BINARY_NOT_CSV',
]);

export function describeImportFailure(
  status: number,
  message: string,
  shape?: { code?: string | null; howTo?: string | null },
): ImportFailure {
  const detail = (message || '').trim() || `The server returned HTTP ${status} with no message.`;

  if (status === 401 || status === 403) {
    return { title: `The API refused your session (HTTP ${status}) — nothing was uploaded.`, detail, hint: SESSION_HINT };
  }
  if (status === 413) {
    // Two different 413s reach here: the app's memory gate (it says so) and a
    // proxy body-size refusal (it does not). Only claim the gate when the
    // server's text names it.
    const gate = /IMPORT_MEM_BUDGET_MIB|memory/i.test(detail);
    return {
      title: gate
        ? 'The import memory gate refused this host (HTTP 413) — no file was read.'
        : 'The request was refused before it reached the importer (HTTP 413).',
      detail,
      hint: gate
        ? BUDGET_HINT
        : 'The upload body was rejected upstream. Try a smaller file, or upload it from a different connection.',
    };
  }
  if (status === 422) {
    // A 422 is not always about columns (owner report, 2026-11-29). An Excel
    // workbook named .csv was refused here and the headline said "column
    // shape", which sent him looking for a fault in headers that were fine.
    // The server names the container it found; the headline follows that.
    if (shape?.code && FILE_SHAPE_CODES.has(shape.code)) {
      return {
        title: 'That file is not a CSV — nothing was read (HTTP 422).',
        detail,
        hint: shape.howTo || 'Save the spreadsheet as “CSV UTF-8 (Comma delimited)” and upload that file.',
      };
    }
    return { title: 'The file was refused on its column shape (HTTP 422) — no rows were parsed.', detail, hint: COLUMNS_HINT };
  }
  if (status === 400) {
    return { title: 'The request was rejected (HTTP 400).', detail, hint: 'Most often this is an empty file or no file attached — pick the .csv again and retry.' };
  }
  if (status >= 500) {
    return {
      title: `The server failed while handling the file (HTTP ${status}).`,
      detail,
      hint: 'Nothing was written. Check Admin → System Health, then retry; if it repeats, the app log line carries the stack.',
    };
  }
  if (status === 0) {
    return { title: 'The request never reached the server.', detail, hint: 'Check your connection and retry — a network drop looks identical to a refused upload.' };
  }
  return { title: `The upload failed (HTTP ${status}).`, detail, hint: null };
}

/**
 * The persistent banner shown before a file is even chosen. `null` means the
 * gate is open and the page stays quiet.
 */
export function importReadinessBanner(
  health: { ready?: boolean; budgetMiB?: number | null; blocker?: string | null } | null | undefined,
): { tone: 'blocked' | 'ready' | 'unknown'; text: string } | null {
  if (!health) return null; // health unknown — never scare the operator
  // Only an EXPLICIT ready:false blocks. A payload without the field (older
  // build, partial response) is unknown, and unknown must stay silent — the
  // panel must never invent a blocker.
  if (health.ready !== false) return null;
  return {
    tone: 'blocked',
    text:
      health.blocker ||
      'The import gate is closed on this host, so every file is refused before a single row is parsed.',
  };
}
