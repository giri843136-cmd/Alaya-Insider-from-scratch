'use client';
import { useState } from 'react';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import { buildFailuresCsv } from '@/lib/failures-csv';

interface RowResult {
  line: number;
  name: string;
  ok: boolean;
  error?: string;
  slug?: string;
  warnings?: string[];
}

/**
 * UNIT 1 (owner ruling 2026-09-23): the CSV upload is a FILE PICKER — choose
 * a .csv, submit. The only on-screen text is the control labels and the
 * result table. The sample CSV is generated from the real import contract
 * (IMPORT_COLUMNS + SAMPLE_CSV in product-import.ts) so it cannot drift from
 * the parser, and the importer refuses sample rows rather than trusting a
 * name. Refused rows download as CSV for fixing in Excel and re-uploading.
 */
export default function AdminImport() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ imported: number; failed: number; unknownColumns: string[]; rows: RowResult[]; notice?: string } | null>(null);
  const [fixResult, setFixResult] = useState<any>(null);
  // Step 4: quiet auto-dismissing success; persistent-until-dismissed failure.
  const { success: showToast, error: showToastError } = useToast();

  // Mirrors the server ceiling so the owner learns before uploading, not after.
  const BYTE_CEILING = 2 * 1024 * 1024;
  const ROW_LIMIT_TEXT = '5,000';

  const handleImport = async () => {
    if (!file) { showToastError('Choose a .csv file first'); return; }
    if (file.size > BYTE_CEILING) {
      showToastError(`That file is ${(file.size / 1024 / 1024).toFixed(1)} MB — the per-submission limit is 2 MB. Split it and upload the parts in order.`);
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const data = await writeAdmin('/api/admin/products/import', { method: 'POST', body: form });
      setResult(data);
      showToast(`Imported ${data.imported} product${data.imported === 1 ? '' : 's'}${data.failed ? `, ${data.failed} failed` : ''}`);
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Import failed');
      showToastError(msg);
    } finally {
      setBusy(false);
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

  // UNIT 1: refused rows download as CSV — built client-side from the result
  // the page already holds (formula-safe; goes straight back into Excel).
  const downloadFailures = () => {
    if (!result?.rows.some(r => !r.ok)) return;
    const csv = buildFailuresCsv(result.rows.filter(r => !r.ok));
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'import-failures.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-xl font-semibold text-gray-800">Bulk import products (CSV)</h1>

      <div className="bg-white border border-gray-100 rounded-lg p-6 space-y-4">
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">CSV file</label>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={e => { setFile(e.target.files?.[0] ?? null); setResult(null); }}
            className="text-sm"
          />
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleImport}
            disabled={busy || !file}
            className="px-4 py-2 bg-accent text-white rounded-md text-sm font-medium disabled:opacity-50"
          >
            {busy ? 'Importing…' : 'Import products'}
          </button>
          <button
            onClick={downloadSample}
            className="px-4 py-2 border border-gray-300 rounded-md text-sm"
          >
            Download sample CSV
          </button>
        </div>
      </div>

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
                setFixResult(data);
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
                setFixResult(data);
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
        {fixResult && (
          <div className="text-sm text-gray-700">
            <p className="mb-1">
              {fixResult.dryRun ? 'Preview — nothing written.' : `Applied ${fixResult.changed} changes.`}
              {fixResult.backup ? ` Backup: ${fixResult.backup}` : ''}
              {fixResult.message ? ` ${fixResult.message}` : ''}
            </p>
            {fixResult.outcomes?.some((o: any) => !o.action.startsWith('ok')) && (
              <table className="w-full text-xs border border-gray-100 rounded-lg overflow-hidden mt-2">
                <thead className="bg-gray-50 text-left text-gray-500"><tr><th className="px-2 py-1">Slug</th><th className="px-2 py-1">Action</th><th className="px-2 py-1">Detail</th></tr></thead>
                <tbody>
                  {fixResult.outcomes.filter((o: any) => !o.action.startsWith('ok')).map((o: any) => (
                    <tr key={o.slug + o.action} className="border-t border-gray-100">
                      <td className="px-2 py-1">{o.slug}</td>
                      <td className="px-2 py-1">{o.action}</td>
                      <td className="px-2 py-1 text-gray-500">{o.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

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
          {result.rows.some(r => !r.ok) && (
            <>
              <button
                onClick={downloadFailures}
                className="px-4 py-2 border border-gray-300 rounded-md text-sm"
              >
                Download failures
              </button>
              <table className="w-full text-sm border border-gray-100 rounded-lg overflow-hidden">
                <thead className="bg-gray-50 text-left text-xs text-gray-500">
                  <tr><th className="px-3 py-2">Line</th><th className="px-3 py-2">Product</th><th className="px-3 py-2">Status</th></tr>
                </thead>
                <tbody>
                  {result.rows.filter(r => !r.ok).map(r => (
                    <tr key={r.line} className="border-t border-gray-100">
                      <td className="px-3 py-2 text-gray-400">{r.line}</td>
                      <td className="px-3 py-2">{r.name || '—'}</td>
                      <td className="px-3 py-2 text-red-600">{r.error}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {result.rows.some(r => r.ok) && (
            <div className="text-xs text-gray-500">
              {result.rows.filter(r => r.ok).map(r => `${r.name} → /product/${r.slug} (draft)`).join(', ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
