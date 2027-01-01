'use client';
import { useEffect, useState } from 'react';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import { buildFailuresCsv } from '@/lib/failures-csv';
import TrackierCampaignCheck from '@/components/admin/TrackierCampaignCheck';
import { describeImportFailure, importReadinessBanner, type ImportFailure } from '@/lib/import-diagnostics';
import CjUsImportReview from '@/components/admin/CjUsImportReview';
import { ImportFromLink } from '@/components/admin/ImportFromLink';

interface RowResult {
  line: number;
  name: string;
  ok: boolean;
  error?: string;
  slug?: string;
  warnings?: string[];
  decision?: string;
}

interface PreviewResult {
  counts: Record<string, number> & { total: number };
  rowNumbers: Record<string, number[]>;
  rows: RowResult[];
  columnMapping?: { name: string; confirmed: boolean };
  defaultCategory?: string;
  unknownColumns: string[];
  notice?: string;
  safeChunk?: number | null;
  /** Grouped refusals: one line per CAUSE instead of one paragraph per row. */
  blockers?: { count: number; title: string; fix: string; scope: 'file' | 'rows' }[];
  /** Column-level notes about the file (resolved once, not per row). */
  fileWarnings?: string[];
  workbook?: { sheetName: string; rows: number; columns: number };
  /** Drive images copied into the site's own media library during this run. */
  images?: ImageIntakeNote;
  /** Brands the file names that do not exist yet — created on Apply. */
  brandsCreated?: string[];
  /** Pictures the operator supplied as a zip, read before the download pass. */
  imageArchive?: ImageArchiveNote;
}

interface ImageArchiveNote {
  /** Files the archive's manifest named. */
  supplied: number;
  stored: number;
  reused: number;
  failed: number;
  error?: string;
  failures: { url: string; reason?: string }[];
}

interface ImageIntakeNote {
  /** How many image links the file actually contains. */
  found: number;
  stored: number;
  reused: number;
  failed: number;
  deferred: number;
  unregistered: number;
  unregisteredReason?: string;
  /** Drive links still in the file that have no stored image behind them. */
  leftover: number;
  failures: { url: string; reason: string }[];
}

interface BatchChunk {
  index: number;
  rows: number;
  imported: number;
  updated: number;
  failed: number;
  rows_out: RowResult[];
}

interface ApplyResult {
  imported: number;
  updated: number;
  created: number;
  failed: number;
  columnMapping?: { name: string; confirmed: boolean };
  defaultCategory?: string;
  unknownColumns: string[];
  rows: RowResult[];
  /** Grouped refusals: one line per CAUSE instead of one paragraph per row. */
  blockers?: { count: number; title: string; fix: string; scope: 'file' | 'rows' }[];
  /** Column-level notes about the file (resolved once, not per row). */
  fileWarnings?: string[];
  workbook?: { sheetName: string; rows: number; columns: number };
  images?: ImageIntakeNote;
  brandsCreated?: string[];
  notice?: string;
  batch?: boolean;
  chunks?: BatchChunk[];
  nextChunk?: number;
  resumedFrom?: number;
}

const BUCKETS: { key: string; label: string; tone: string }[] = [
  { key: 'would-insert', label: 'Would create', tone: 'text-green-700' },
  { key: 'would-update', label: 'Would update in place', tone: 'text-blue-700' },
  { key: 'refused-archived', label: 'Archived ASIN match — refused', tone: 'text-red-700' },
  { key: 'refused-duplicate-asin', label: 'Same ASIN twice in file — refused', tone: 'text-red-700' },
  { key: 'title-ambiguity', label: 'Title ambiguity — refused', tone: 'text-red-700' },
  { key: 'unknown-category', label: 'Unknown category — refused', tone: 'text-red-700' },
  { key: 'unknown-brand', label: 'Unknown brand — refused', tone: 'text-red-700' },
  { key: 'malformed-row', label: 'Malformed rows — refused', tone: 'text-red-700' },
];

/**
 * UNIT 1 (owner ruling 2026-09-23): the CSV upload is a FILE PICKER — choose
 * a .csv, submit. The sample CSV is generated from the real import contract
 * (IMPORT_COLUMNS + SAMPLE_CSV in product-import.ts) so it cannot drift from
 * the parser, and the importer refuses sample rows rather than trusting a
 * name. Refused rows download as CSV for fixing in Excel and re-uploading.
 *
 * UNIT F (owner, 2026-09-25): PREVIEW comes first and writes nothing — the
 * counts buckets (with the row numbers behind each) render before any Apply
 * button is reachable. Apply stays disabled until a preview has completed
 * for the CURRENT file. The default-category and name-mapping controls cover
 * the Octoparse shape (no category column; title instead of name) without
 * ever inventing data: the category must exist, the mapping is proposed in
 * preview and confirmed at apply.
 */
export default function AdminImport() {
  const [file, setFile] = useState<File | null>(null);
  // Pictures the operator already has, when the supplier's CDN refuses this
  // server (hotlink protection). Bound to products by the archive's manifest.
  const [imageArchive, setImageArchive] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [defaultCategory, setDefaultCategory] = useState('');
  const [nameColumn, setNameColumn] = useState('');
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewFileStamp, setPreviewFileStamp] = useState<number | null>(null);
  const [result, setResult] = useState<ApplyResult | null>(null);
  const [resumeFrom, setResumeFrom] = useState(0);
  // Owner report 2026-11-26: a refusal arrived as a four-second toast and left
  // nothing behind. Both states below are PERSISTENT — they stay on screen
  // until the next attempt, so the reason can be read, copied or screenshotted.
  const [hostImport, setHostImport] = useState<{
    ready?: boolean; budgetMiB?: number | null; blocker?: string | null;
    source?: 'env' | 'setting' | null; hostLimitMiB?: number | null;
    servingBaselineMiB?: number; suggestedBudgetMiB?: number | null;
  } | null>(null);
  // Owner report 2026-11-26: the gate named an hPanel env var as the only way
  // out, on a host where the owner could not set one. The same operator-read
  // figure can now be recorded here — the rule stays "a limit nobody has read
  // is not a limit", it just stops requiring shell access to obey it.
  const [budgetDraft, setBudgetDraft] = useState('');
  const [budgetConfirmed, setBudgetConfirmed] = useState(false);
  const [budgetBusy, setBudgetBusy] = useState(false);
  const [lastFailure, setLastFailure] = useState<ImportFailure | null>(null);
  const { success: showToast, error: showToastError } = useToast();

  // Ask the host once, before any file is chosen, whether the gate is even
  // open. Reading it from System Health means the banner and the gate can
  // never disagree (both answer from memoryBudgetMiB()).
  const refreshHostImport = () =>
    adminFetch('/api/admin/system-health')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d?.import) setHostImport(d.import); return d?.import ?? null; })
      .catch(() => null);

  useEffect(() => {
    let alive = true;
    adminFetch('/api/admin/system-health')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (alive && d?.import) setHostImport(d.import); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  const readiness = importReadinessBanner(hostImport);

  // Mirrors the server ceiling so the owner learns before uploading, not after.
  const BYTE_CEILING = 2 * 1024 * 1024;
  const ROW_LIMIT_TEXT = '5,000';

  // Apply is gated on a preview of THIS file (any change re-gates it).
  const previewCurrent = preview !== null && previewFileStamp === file?.lastModified && previewFileStamp !== null;
  // UNIT I: a gate refusal the owner can act on is NOT a completed preview —
  // budget unset or safeChunk 0 means Apply is guaranteed to fail, so it
  // stays locked and the guidance says exactly what to do.
  const gateBlocked =
    preview !== null &&
    (preview.safeChunk === null || preview.safeChunk === 0);
  const budgetUnset = preview !== null && preview.safeChunk === null;
  const chunkZero = preview !== null && preview.safeChunk === 0;

  const query = (extra: Record<string, string> = {}) => {
    const params = new URLSearchParams();
    if (defaultCategory.trim()) params.set('defaultCategory', defaultCategory.trim());
    if (nameColumn.trim()) params.set('nameColumn', nameColumn.trim());
    for (const [k, v] of Object.entries(extra)) params.set(k, v);
    const qs = params.toString();
    return `/api/admin/products/import${qs ? `?${qs}` : ''}`;
  };

  const handlePreview = async () => {
    if (!file) { showToastError('Choose a .csv or .xlsx file first'); return; }
    if (file.size > BYTE_CEILING) {
      showToastError(`That file is ${(file.size / 1024 / 1024).toFixed(1)} MB — the per-submission limit is 2 MB. Split it and upload the parts in order.`);
      return;
    }
    setBusy(true);
    setResult(null);
    setLastFailure(null);
    try {
      const form = new FormData();
      form.append('file', file);
      if (imageArchive) form.append('images', imageArchive);
      const data = await writeAdmin(query({ preview: '1' }), { method: 'POST', body: form });
      setPreview(data);
      setPreviewFileStamp(file.lastModified);
      if (data?.error) showToastError(data.error);
      else showToast(`Preview ready — nothing was written. ${data.counts?.total ?? 0} rows checked.`);
    } catch (e: any) {
      setPreview(null);
      setPreviewFileStamp(null);
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Preview failed');
      const remedy = e instanceof AdminWriteError ? (e.data?.howTo as string | undefined) : undefined;
      setLastFailure(
        describeImportFailure(e instanceof AdminWriteError ? e.status : 0, msg, {
          code: e instanceof AdminWriteError ? e.data?.code : undefined,
          howTo: remedy,
        }),
      );
      showToastError(remedy ? `${msg}\n\n${remedy}` : msg);
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    if (!file) { showToastError('Choose a .csv or .xlsx file first'); return; }
    if (!window.confirm('Apply this import now? Run the Preview first if you have not — it writes nothing and shows every refusal.')) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      if (imageArchive) form.append('images', imageArchive);
      const params: Record<string, string> = {};
      if (resumeFrom > 0) params.resumeFrom = String(resumeFrom);
      // Resume re-enters batch mode; a plain apply stays on the single-shot path.
      const data = await writeAdmin(query(params), { method: 'POST', body: form });
      setResult(data);
      if (data?.error) showToastError(data.error);
      else showToast(`Imported ${data.imported} product${data.imported === 1 ? '' : 's'}${data.failed ? `, ${data.failed} failed` : ''}`);
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Import failed');
      const remedy = e instanceof AdminWriteError ? (e.data?.howTo as string | undefined) : undefined;
      setLastFailure(
        describeImportFailure(e instanceof AdminWriteError ? e.status : 0, msg, {
          code: e instanceof AdminWriteError ? e.data?.code : undefined,
          howTo: remedy,
        }),
      );
      showToastError(remedy ? `${msg}\n\n${remedy}` : msg);
    } finally {
      setBusy(false);
    }
  };

  // Record the ceiling from inside the panel. The value is typed by the
  // operator and confirmed against the host's own control panel — the app
  // never guesses it, and the env var still wins where one is set.
  const saveBudget = async () => {
    const value = Number(budgetDraft);
    if (!Number.isFinite(value) || value <= 0) {
      showToastError('Enter the memory limit as a positive number of MiB (e.g. 600)');
      return;
    }
    if (!budgetConfirmed) {
      showToastError('Tick the confirmation first — the figure has to come from the host, not from a guess');
      return;
    }
    setBudgetBusy(true);
    try {
      const data = await writeAdmin('/api/admin/import-budget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ budgetMiB: value }),
      });
      setBudgetDraft('');
      setBudgetConfirmed(false);
      showToast(`Memory budget recorded: ${data.budgetMiB} MiB — import is open.`);
      await refreshHostImport();
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Could not record the budget');
      setLastFailure(
        describeImportFailure(e instanceof AdminWriteError ? e.status : 0, msg, {
          code: e instanceof AdminWriteError ? e.data?.code : undefined,
          howTo: e instanceof AdminWriteError ? e.data?.howTo : undefined,
        }),
      );
      showToastError(msg);
    } finally {
      setBudgetBusy(false);
    }
  };

  const downloadSample = async () => {
    try {
      const r = await adminFetch('/api/admin/products/import/sample');
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sample-products.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      showToastError('Could not download the sample — try again.');
    }
  };

  // UNIT 1: refused rows download as CSV — built client-side from the rows
  // the page already holds (formula-safe; goes straight back into Excel).
  const downloadFailures = (rows: RowResult[]) => {
    if (!rows.some(r => !r.ok)) return;
    const csv = buildFailuresCsv(rows.filter(r => !r.ok));
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'import-failures.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderRowsTable = (rows: RowResult[]) => {
    const refused = rows.filter(r => !r.ok);
    if (!refused.length) return null;
    return (
      <>
        <button
          onClick={() => downloadFailures(rows)}
          className="px-4 py-2 border border-gray-300 rounded-md text-sm"
        >
          Download failures
        </button>
        <table className="w-full text-sm border border-gray-100 rounded-lg overflow-hidden">
          <thead className="bg-gray-50 text-left text-xs text-gray-500">
            <tr><th className="px-3 py-2">Line</th><th className="px-3 py-2">Product</th><th className="px-3 py-2">Status</th></tr>
          </thead>
          <tbody>
            {refused.map(r => (
              <tr key={r.line} className="border-t border-gray-100">
                <td className="px-3 py-2 text-gray-400">{r.line}</td>
                <td className="px-3 py-2">{r.name || '—'}</td>
                <td className="px-3 py-2 text-red-600">{r.error}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  };

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-xl font-semibold text-gray-800">Bulk import products (CSV)</h1>

      {/* The owner's real file is 188 MB; the upload box takes 2 MB. Link import
          is the path that actually carries it, so it comes first. */}
      <ImportFromLink />

      <TrackierCampaignCheck />
      <CjUsImportReview />

      {readiness && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
          <p className="text-sm font-semibold text-amber-800 mb-1">
            Import is blocked on this host — a file will be refused before any row is parsed.
          </p>
          <p className="text-xs text-amber-700 leading-relaxed">{readiness.text}</p>

          <div className="mt-3 pt-3 border-t border-amber-200 space-y-2">
            <p className="text-xs font-medium text-amber-900">
              Record the limit here instead
              {hostImport?.source === 'env' && ' — not needed: the environment variable already wins'}
            </p>
            {hostImport?.hostLimitMiB ? (
              <p className="text-[11px] text-amber-700">
                This container reports <strong>{hostImport.hostLimitMiB} MiB</strong>; the process is currently
                using <strong>{hostImport.servingBaselineMiB} MiB</strong> to serve the site.
                {hostImport.suggestedBudgetMiB
                  ? ` A budget of ${hostImport.suggestedBudgetMiB} MiB leaves room for the container and the import.`
                  : ' That leaves no room for an import — raise the plan or import from a bigger host.'}
              </p>
            ) : (
              <p className="text-[11px] text-amber-700">
                This host does not report a container limit to Node — read it from hPanel and enter it below.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min={1}
                value={budgetDraft}
                onChange={e => setBudgetDraft(e.target.value)}
                placeholder={`e.g. ${hostImport?.suggestedBudgetMiB ?? 600}`}
                className="w-32 border border-amber-300 rounded-md px-2 py-1 text-sm bg-white"
              />
              <span className="text-xs text-amber-700">MiB</span>
              <button
                onClick={saveBudget}
                disabled={budgetBusy}
                className="px-3 py-1.5 bg-amber-600 text-white rounded-md text-xs disabled:opacity-50"
              >
                {budgetBusy ? 'Recording…' : 'Record limit'}
              </button>
            </div>
            <label className="flex items-start gap-2 text-[11px] text-amber-800">
              <input
                type="checkbox"
                checked={budgetConfirmed}
                onChange={e => setBudgetConfirmed(e.target.checked)}
                className="mt-0.5"
              />
              I read this figure from the host&apos;s own memory limit, and it is below it — the container has
              overhead beyond this app.
            </label>
          </div>
        </div>
      )}

      {lastFailure && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm font-semibold text-red-800">{lastFailure.title}</p>
            <button
              onClick={() => navigator.clipboard?.writeText(
                `${lastFailure.title}\n\n${lastFailure.detail}${lastFailure.hint ? `\n\n${lastFailure.hint}` : ''}`,
              )}
              className="text-xs px-2 py-1 border border-red-300 rounded text-red-700 shrink-0"
            >
              Copy
            </button>
          </div>
          <p className="mt-2 text-xs text-red-700 whitespace-pre-wrap break-words leading-relaxed">{lastFailure.detail}</p>
          {lastFailure.hint && (
            <p className="mt-2 text-xs text-red-600/90 leading-relaxed">{lastFailure.hint}</p>
          )}
          <p className="mt-2 text-[11px] text-red-400">Stays here until your next attempt. Nothing was written.</p>
        </div>
      )}

      <div className="bg-white border border-gray-100 rounded-lg p-6 space-y-4">
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">CSV or Excel workbook</label>
          <input
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={e => { setFile(e.target.files?.[0] ?? null); setPreview(null); setPreviewFileStamp(null); setResult(null); }}
            className="text-sm"
          />
          <p className="mt-1 text-xs text-gray-500">
            .csv or .xlsx — an Excel workbook is read directly (its first sheet). No conversion needed.
          </p>
          {/* Owner, 2026-12-01: "update the same in everywhere like CSV." The sheet
              now names the same three levels, in the same order, as the product
              editor — department, category, subcategory. */}
          <p className="mt-1 text-xs text-gray-500">
            Placement columns: <span className="font-medium text-gray-700">department → category → subcategory</span>{' '}
            (the same three levels as the product editor). A file with only <span className="font-medium text-gray-700">category</span>{' '}
            and <span className="font-medium text-gray-700">subcategory</span> still imports exactly as it did.
          </p>
          {file && /\.xlsx$/i.test(file.name) && (
            <p className="mt-1 text-xs text-emerald-700">
              “{file.name}” is an Excel workbook — Preview reads its first sheet.
            </p>
          )}
        </div>

        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">Product images (optional .zip)</label>
          <input
            type="file"
            accept=".zip,application/zip"
            onChange={e => { setImageArchive(e.target.files?.[0] ?? null); setPreview(null); setPreviewFileStamp(null); setResult(null); }}
            className="text-sm"
          />
          <p className="mt-1 text-xs text-gray-500">
            Use this when the image host refuses this server (&ldquo;the image host answered HTTP 403&rdquo;) but the
            pictures open in your browser. Download them once in the browser, zip them with a
            <span className="font-medium text-gray-700"> manifest.csv</span> listing each file beside its source URL,
            and attach it here — every picture is checked as a real image and stored, and the manifest is what binds a
            file to its product. Files supplied this way are recorded as{' '}
            <span className="font-medium text-gray-700">owner-supplied-archive</span>, not as a supplier permission.
          </p>
          <p className="mt-1 text-xs text-gray-500">
            This box carries <span className="font-medium text-gray-700">one</span> archive, for a shop-sized batch
            (up to 5,000 files and 64 MB). A whole catalogue — the 56,769-row feed needs 53,487 photographs — is
            built and imported from the command line instead:{' '}
            <code className="text-gray-700">node scripts/build-image-archive.mjs</code> then{' '}
            <code className="text-gray-700">node scripts/import-feed.mjs &lt;file.csv&gt; --images &lt;dir&gt; --yes</code>.
            Same manifest rule, split into volumes so nothing has to fit in one upload.
          </p>
          {imageArchive && (
            <p className="mt-1 text-xs text-emerald-700">“{imageArchive.name}” will be read with this submission.</p>
          )}
        </div>

        {/* UNIT E controls: explicit, visible remedies for the Octoparse shape. */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">
              Default category <span className="text-gray-400">(optional — level 2, used only when the file has no category column; must already exist)</span>
            </label>
            <input
              type="text"
              value={defaultCategory}
              onChange={e => { setDefaultCategory(e.target.value); setPreview(null); setPreviewFileStamp(null); }}
              placeholder="e.g. Home"
              className="w-full border border-gray-200 rounded-md px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500 mb-1 block">
              Name column <span className="text-gray-400">(optional — if your file uses “title” instead of “name”, type: title)</span>
            </label>
            <input
              type="text"
              value={nameColumn}
              onChange={e => { setNameColumn(e.target.value); setPreview(null); setPreviewFileStamp(null); }}
              placeholder="title"
              className="w-full border border-gray-200 rounded-md px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* THE primary action: writes nothing. */}
          <button
            onClick={handlePreview}
            disabled={busy || !file}
            className="px-4 py-2 bg-accent text-white rounded-md text-sm font-medium disabled:opacity-50"
          >
            {busy ? 'Checking…' : 'Preview (writes nothing)'}
          </button>
          <button
            onClick={handleImport}
            disabled={busy || !file || !previewCurrent || gateBlocked}
            title={
              budgetUnset
                ? 'Apply is locked: IMPORT_MEM_BUDGET_MIB is not set — a limit nobody has read is not a limit'
                : chunkZero
                  ? 'Apply is locked: no chunk fits this host budget — raise IMPORT_MEM_BUDGET_MIB below the host limit, or move the import'
                  : previewCurrent
                    ? 'Apply the import'
                    : 'Run the Preview first — it shows every refusal before anything is written'
            }
            className="px-4 py-2 border border-accent text-accent rounded-md text-sm font-medium disabled:opacity-40"
          >
            Apply import
          </button>
          <button
            onClick={downloadSample}
            className="px-4 py-2 border border-gray-300 rounded-md text-sm"
          >
            Download sample CSV
          </button>
        </div>
        {!previewCurrent && file && (
          <p className="text-xs text-gray-500">Apply unlocks after a Preview of this file.</p>
        )}
        {/* UNIT I: gate-refusal states are guidance, never a dead button. */}
        {budgetUnset && (
          <p className="text-xs text-red-700">
            Memory budget not configured: IMPORT_MEM_BUDGET_MIB is not set — a limit nobody has read is not a limit.
            {' '}Set it as an hPanel environment variable (not a file), in MiB of total process RSS, <strong>below</strong> the host&apos;s actual memory limit (the container has overhead beyond this process). Apply stays locked until it is set.
          </p>
        )}
        {chunkZero && (
          <p className="text-xs text-red-700">
            No chunk fits this host budget: the serving baseline plus this catalogue&apos;s identity maps exceed IMPORT_MEM_BUDGET_MIB before the first row.
            {' '}Raise the budget — it must stay <strong>below</strong> the host&apos;s actual memory limit (the container has overhead beyond this process) — or import from a host with a higher ceiling. Apply stays locked.
          </p>
        )}
        {/* UNIT H: the owner never has to do the arithmetic. */}
        {preview?.safeChunk !== undefined && preview.safeChunk !== null && (
          <p className="text-xs text-gray-600">
            Safe chunk size for the current catalogue: <strong>~{preview.safeChunk || 0} rows</strong> per submission
            {preview.safeChunk === 0 ? ' — the host budget is smaller than the catalogue itself; raise IMPORT_MEM_BUDGET_MIB or contact the host.' : '.'}
          </p>
        )}
      </div>

      {preview && (
        <div className="border border-gray-100 rounded-lg p-5 space-y-3">
          <h2 className="text-sm font-semibold text-gray-700">
            Preview — nothing was written{previewFileStamp === file?.lastModified ? ' (this file)' : ''}
          </h2>
          {preview.columnMapping && (
            <p className="text-xs text-amber-700">
              Name mapping: the file&apos;s “{preview.columnMapping.name}” column will be used as the product name
              {preview.columnMapping.confirmed ? ' (confirmed).' : ' — proposed from the file shape; Apply confirms it.'}
            </p>
          )}
          {preview.defaultCategory && (
            <p className="text-xs text-amber-700">
              Category default: every row without a category column is filed under “{preview.defaultCategory}” (it already exists — nothing was created).
            </p>
          )}
          {preview.notice && <p className="text-xs text-amber-700">{preview.notice}</p>}
          {preview.workbook && (
            <p className="text-xs text-emerald-700">
              Read sheet “{preview.workbook.sheetName}” — {preview.workbook.rows} rows × {preview.workbook.columns} columns.
            </p>
          )}
          {preview.fileWarnings?.map((w) => (
            <p key={w} className="text-xs text-amber-700 border-l-2 border-amber-300 pl-2">{w}</p>
          ))}
          {/* BRANDS FROM THE FILE. Named, never silent: the owner sees exactly
              which brands the import will add before he presses Apply. */}
          {(preview.brandsCreated || []).length > 0 && (
            <div className="border border-sky-200 bg-sky-50/50 rounded-md p-3">
              <p className="text-xs text-sky-900">
                {preview.brandsCreated!.length} brand(s) named in this file do not exist yet and will be created
                on Apply, so the products can be imported:
              </p>
              <p className="text-xs text-sky-800 mt-1">{preview.brandsCreated!.join(', ')}</p>
            </div>
          )}
          {/* PICTURES THE OPERATOR SUPPLIED AS FILES. Read before the download
              pass, so a link that can still be fetched reuses this file rather
              than writing a second copy. */}
          {preview.imageArchive && (
            <div className={`border rounded-md p-3 space-y-1 ${preview.imageArchive.error ? 'border-red-200 bg-red-50/60' : 'border-sky-200 bg-sky-50/60'}`}>
              {preview.imageArchive.error ? (
                <p className="text-xs text-red-800">
                  The image archive could not be used: {preview.imageArchive.error}. The rows it would have
                  covered keep their refusal.
                </p>
              ) : (
                <>
                  <p className="text-xs text-sky-900">
                    Pictures supplied as files: <strong>{preview.imageArchive.supplied}</strong> in the archive —
                    {' '}{preview.imageArchive.stored} newly stored
                    {preview.imageArchive.reused ? `, ${preview.imageArchive.reused} already on the site` : ''}
                    {preview.imageArchive.failed ? `, ${preview.imageArchive.failed} refused` : ''}.
                  </p>
                  {preview.imageArchive.failed > 0 && (
                    <ul className="text-xs text-sky-800 mt-1 space-y-0.5">
                      {preview.imageArchive.failures.map((f: { url: string; reason?: string }) => (
                        <li key={f.url} className="break-all">
                          <span className="font-mono">{f.url}</span> — {f.reason}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          )}
          {/* IMAGES FROM DRIVE, COPIED IN. They are files on this site now, not
              links to someone else's — which is the rule the import enforces. */}
          {preview.images && (preview.images.stored > 0 || preview.images.reused > 0 || preview.images.failed > 0) && (
            <div className="border border-emerald-200 bg-emerald-50/50 rounded-md p-3 space-y-1">
              <p className="text-xs text-emerald-800">
                Image links found in this file: <strong>{preview.images.found}</strong>. Copied into your media
                library: {preview.images.stored} new
                {preview.images.reused ? `, ${preview.images.reused} already there` : ''}
                {preview.images.failed ? `, ${preview.images.failed} failed` : ''}
                {preview.images.deferred ? `, ${preview.images.deferred} waiting for the next run (per-run limit — press Preview again)` : ''}
                {preview.images.leftover ? `, ${preview.images.leftover} still unresolved` : ''}
                .
              </p>
              {preview.images.unregistered > 0 && (
                <p className="text-xs text-amber-800">
                  {preview.images.unregistered} image(s) were saved on the site and are attached to their products,
                  but could not be listed in the media library{preview.images.unregisteredReason ? ` (${preview.images.unregisteredReason})` : ''}.
                </p>
              )}
              {preview.images.failed > 0 && (
                <div className="text-xs text-red-700 space-y-0.5">
                  <p>{preview.images.failed} image link(s) could not be copied — the row keeps its refusal until they are fixed:</p>
                  {preview.images.failures.map((f) => (
                    <p key={f.url} className="pl-2 break-all">
                      {f.url} — {f.reason}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
          {/* WHY IT IS BLOCKED, GROUPED. The owner's 51-row file failed on five
              rules at once; the previous 51-paragraph list made the fix — "change
              these three things" — impossible to see. */}
          {(preview.blockers || []).length > 0 && (
            <div className="border border-red-200 bg-red-50/60 rounded-md p-3 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-xs font-semibold text-red-800">
                  Why rows were refused — {(preview.blockers || []).reduce((n, b) => n + b.count, 0)} of {preview.counts.total}
                </h3>
                <span className="text-[11px] text-red-600/80">grouped by cause; fix one line, clear every row under it</span>
              </div>
              <ul className="space-y-2">
                {(preview.blockers || []).map((b) => (
                  <li key={b.title} className="text-xs text-red-800">
                    <span className="inline-flex items-baseline gap-2">
                      <span className="font-semibold tabular-nums">{b.count}{b.scope === 'file' ? ' (all rows)' : ''}</span>
                      <span className="font-medium">{b.title}</span>
                    </span>
                    <span className="block text-red-700/90 mt-0.5 pl-1">{b.fix}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {BUCKETS.map(({ key, label, tone }) => (
              <div key={key} className="border border-gray-100 rounded-md p-2">
                <div className={`text-lg font-semibold ${tone}`}>{preview.counts[key] ?? 0}</div>
                <div className="text-[11px] text-gray-500 leading-tight">{label}</div>
                {(preview.rowNumbers[key] || []).length > 0 && (
                  <div className="text-[11px] text-gray-400 mt-1">lines: {preview.rowNumbers[key].join(', ')}</div>
                )}
              </div>
            ))}
          </div>
          <div className="text-xs text-gray-500">
            {preview.counts.total} rows checked in total.
            {preview.safeChunk !== undefined && preview.counts.total > (preview.safeChunk || 0) && (
              <span className="ml-2 text-amber-700">
                This file exceeds the safe chunk (~{preview.safeChunk || 0} rows) — split it before applying.
              </span>
            )}
          </div>
          {renderRowsTable(preview.rows)}
        </div>
      )}

      {result && (
        <div className="space-y-3">
          <div className="text-sm text-gray-700">
            {result.imported} imported · {result.failed} failed
            {result.unknownColumns.length > 0 && (
              <span className="ml-2 text-amber-600">
                unknown columns not imported: {result.unknownColumns.join(', ')}
              </span>
            )}
          </div>
          {result.notice && <p className="text-xs text-amber-700">{result.notice}</p>}

          {/* UNIT I: batch progress — what landed, what did not, resume action. */}
          {result.batch && result.chunks && (
            <div className="border border-gray-100 rounded-lg p-3 space-y-2">
              <h3 className="text-xs font-semibold text-gray-600">Batch progress — {result.chunks.length} slice(s) reported</h3>
              <table className="w-full text-xs border border-gray-100 rounded-lg overflow-hidden">
                <thead className="bg-gray-50 text-left text-gray-500">
                  <tr><th className="px-2 py-1">Slice</th><th className="px-2 py-1">Rows</th><th className="px-2 py-1">Imported</th><th className="px-2 py-1">Updated</th><th className="px-2 py-1">Failed</th><th className="px-2 py-1">State</th></tr>
                </thead>
                <tbody>
                  {result.chunks.map(c => (
                    <tr key={c.index} className="border-t border-gray-100">
                      <td className="px-2 py-1">{c.index}</td>
                      <td className="px-2 py-1">{c.rows}</td>
                      <td className="px-2 py-1 text-green-700">{c.imported}</td>
                      <td className="px-2 py-1 text-blue-700">{c.updated}</td>
                      <td className="px-2 py-1 text-red-600">{c.failed}</td>
                      <td className="px-2 py-1">{c.failed === 0 ? 'landed' : 'refusals — fix rows, then resume'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.chunks.some(c => c.failed > 0) && (
                <div className="flex items-center gap-3">
                  <p className="text-xs text-amber-700">
                    A slice has refusals. Fix them in the failures CSV, re-upload, and resume from the first failed slice — already-landed slices are skipped, so nothing is imported twice.
                  </p>
                </div>
              )}
              <p className="text-xs text-gray-400">Resuming from slice {resumeFrom}.</p>
            </div>
          )}

          {renderRowsTable(result.rows)}
          {result.rows.some(r => r.ok) && (
            <div className="text-xs text-gray-500">
              {result.rows.filter(r => r.ok).map(r => `${r.name} → /product/${r.slug}`).join(', ')}
            </div>
          )}
        </div>
      )}

      <div className="border border-gray-100 rounded-lg p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-700">Existing catalog — apply verified link fixes</h2>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={async () => {
              setBusy(true);
              try {
                const data = await writeAdmin('/api/admin/products/apply-amazon-fixes', { method: 'POST', body: JSON.stringify({ dryRun: true }) });
                setResult(null);
                setPreview(null);
                if (data?.error) showToastError(data.error);
                else showToast(`Preview: ${data.changed} change${data.changed === 1 ? '' : 's'} ready to apply`);
              } catch (e: any) {
                showToastError(e instanceof AdminWriteError ? e.error : (e?.message || 'Preview failed'));
              } finally { setBusy(false); }
            }}
            disabled={busy}
            className="px-3 py-2 border border-gray-300 rounded-md text-sm disabled:opacity-50"
          >
            Preview fixes
          </button>
          <button
            onClick={async () => {
              if (!window.confirm('Apply verified link fixes to the existing catalog? A database backup is taken first.')) return;
              setBusy(true);
              try {
                const data = await writeAdmin('/api/admin/products/apply-amazon-fixes', { method: 'POST', body: JSON.stringify({}) });
                if (data?.error) showToastError(data.error);
                else showToast(`Applied ${data.changed} fixes${data.backup ? ` · backup ${data.backup}` : ''}`);
              } catch (e: any) {
                showToastError(e instanceof AdminWriteError ? e.error : (e?.message || 'Apply failed — nothing was changed'));
              } finally { setBusy(false); }
            }}
            disabled={busy}
            className="px-4 py-2 bg-accent text-white rounded-md text-sm font-medium disabled:opacity-50"
          >
            Apply verified link fixes
          </button>
        </div>
      </div>
    </div>
  );
}
