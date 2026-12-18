'use client';

import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import { istDateTime } from '@/lib/ist-time';
import { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

const QUICK_PROMPTS = [
  'What should be fixed first?',
  'Which products are broken?',
  'Which products have missing affiliate links?',
  'Which products are missing images?',
  'Which collections are empty?',
  'Which categories are underpopulated?',
  'Which provider syncs failed?',
  'Which products have stale prices?',
  'Which pages have technical SEO issues?',
];

function AutomationsInner() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') === 'assistant' ? 'assistant' : 'jobs';
  const initialFocus = searchParams.get('focus');

  const [tab, setTab] = useState<'jobs' | 'assistant'>(initialTab);
  const [globalPaused, setGlobalPaused] = useState(false);
  const [jobs, setJobs] = useState<any[]>([]);
  const [recentRuns, setRecentRuns] = useState<any[]>([]);
  const [runningJobId, setRunningJobId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Assistant state
  const [summary, setSummary] = useState<any>(null);
  const [question, setQuestion] = useState(initialFocus === 'attention' ? 'Which products are broken?' : 'What should be fixed first?');
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [assistantResult, setAssistantResult] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const { success: showSuccess, error: showError } = useToast();

  const loadAll = useCallback(async () => {
    try {
      const [autoRes, asstRes] = await Promise.all([
        adminFetch('/api/admin/automations'),
        adminFetch('/api/admin/assistant?mode=summary'),
      ]);
      if (!autoRes.ok || !asstRes.ok) throw new Error('Unable to load automation workspace');
      const autoData = await autoRes.json();
      const asstData = await asstRes.json();
      setGlobalPaused(Boolean(autoData.globalPaused));
      setJobs(autoData.jobs || []);
      setRecentRuns(autoData.recentRuns || []);
      setSummary(asstData.summary || null);
      setAuditLogs(asstData.auditLogs || []);
      setLoading(false);
    } catch {
      setLoadError('Could not load automations and business assistant.');
      setLoading(false);
    }
  }, []);

  const askQuestion = useCallback(async (promptText: string) => {
    setQuestion(promptText);
    setAssistantBusy(true);
    try {
      const data = await writeAdmin('/api/admin/assistant', {
        method: 'POST',
        body: JSON.stringify({ mode: 'diagnose', question: promptText }),
      });
      setAssistantResult(data.response || null);
      if (data.summary) setSummary(data.summary);
    } catch (e: any) {
      showError(e instanceof AdminWriteError ? e.error : 'Assistant query failed');
    } finally {
      setAssistantBusy(false);
    }
  }, [showError]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [autoRes, asstRes] = await Promise.all([
          adminFetch('/api/admin/automations'),
          adminFetch('/api/admin/assistant?mode=summary'),
        ]);
        if (!active) return;
        if (!autoRes.ok || !asstRes.ok) throw new Error('Unable to load automation workspace');
        const autoData = await autoRes.json();
        const asstData = await asstRes.json();
        if (!active) return;
        setGlobalPaused(Boolean(autoData.globalPaused));
        setJobs(autoData.jobs || []);
        setRecentRuns(autoData.recentRuns || []);
        setSummary(asstData.summary || null);
        setAuditLogs(asstData.auditLogs || []);
        if (initialTab === 'assistant') {
          const diag = await writeAdmin('/api/admin/assistant', {
            method: 'POST',
            body: JSON.stringify({ mode: 'diagnose', question }),
          });
          if (active) {
            setAssistantResult(diag.response || null);
            if (diag.summary) setSummary(diag.summary);
          }
        }
        setLoading(false);
      } catch {
        if (!active) return;
        setLoadError('Could not load automations and business assistant.');
        setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [initialTab, question]);

  const handleGlobalPause = async () => {
    try {
      const data = await writeAdmin('/api/admin/automations', {
        method: 'POST',
        body: JSON.stringify({ action: 'set_global_pause', paused: !globalPaused }),
      });
      setGlobalPaused(Boolean(data.globalPaused));
      setJobs(data.jobs || jobs);
      showSuccess(data.globalPaused ? 'All scheduled automations paused' : 'Scheduled automations resumed');
    } catch (e: any) {
      showError(e instanceof AdminWriteError ? e.error : 'Failed to update pause state');
    }
  };

  const handleToggleJob = async (job: any) => {
    const enabled = !(job.is_enabled === 1 || job.is_enabled === true);
    try {
      const data = await writeAdmin('/api/admin/automations', {
        method: 'POST',
        body: JSON.stringify({ action: 'toggle_job', jobId: job.id, enabled }),
      });
      setJobs(data.jobs || []);
      showSuccess(enabled ? `${job.name} enabled` : `${job.name} paused`);
    } catch (e: any) {
      showError(e instanceof AdminWriteError ? e.error : 'Failed to update automation job');
    }
  };

  const handleRunNow = async (jobId: string) => {
    setRunningJobId(jobId);
    try {
      const data = await writeAdmin('/api/admin/automations', {
        method: 'POST',
        body: JSON.stringify({ action: 'run_job', jobId, allowWhilePaused: true }),
      });
      setJobs(data.jobs || []);
      setRecentRuns(data.recentRuns || []);
      const status = data?.result?.status;
      if (status === 'failed') {
        showError(`Job failed: ${data?.result?.error || 'Check run history'}`);
      } else {
        showSuccess(`Completed (${status || 'ok'})`);
      }
      await loadAll();
    } catch (e: any) {
      showError(e instanceof AdminWriteError ? e.error : 'Job execution failed');
    } finally {
      setRunningJobId(null);
    }
  };

  const previewAction = async (actionName: string) => {
    setAssistantBusy(true);
    try {
      const data = await writeAdmin('/api/admin/assistant', {
        method: 'POST',
        body: JSON.stringify({ mode: 'preview', action: actionName }),
      });
      setAssistantResult(data.response || null);
    } catch (e: any) {
      showError(e instanceof AdminWriteError ? e.error : 'Preview failed');
    } finally {
      setAssistantBusy(false);
    }
  };

  const applyAction = async (actionName: string) => {
    setAssistantBusy(true);
    try {
      const data = await writeAdmin('/api/admin/assistant', {
        method: 'POST',
        body: JSON.stringify({ mode: 'apply', action: actionName }),
      });
      setAssistantResult(data.response || null);
      if (data.summary) setSummary(data.summary);
      if (data.auditLogs) setAuditLogs(data.auditLogs);
      showSuccess('Action applied and recorded in audit trail');
    } catch (e: any) {
      showError(e instanceof AdminWriteError ? e.error : 'Failed to apply action');
    } finally {
      setAssistantBusy(false);
    }
  };

  const rollbackAction = async (auditId: string) => {
    if (!confirm('Restore records modified by this action?')) return;
    setAssistantBusy(true);
    try {
      const data = await writeAdmin('/api/admin/assistant', {
        method: 'POST',
        body: JSON.stringify({ mode: 'rollback', auditId }),
      });
      setAssistantResult(data.response || null);
      if (data.summary) setSummary(data.summary);
      if (data.auditLogs) setAuditLogs(data.auditLogs);
      showSuccess('Rollback completed');
    } catch (e: any) {
      showError(e instanceof AdminWriteError ? e.error : 'Rollback failed');
    } finally {
      setAssistantBusy(false);
    }
  };

  if (loading) return <p className="text-sm text-gray-500">Loading automations...</p>;
  if (loadError) return <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{loadError}</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">Automations & Business Assistant</h1>
          <p className="text-xs text-gray-500 mt-0.5">Scheduled maintenance checks and real-time catalogue diagnostics.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('jobs')}
            className={`px-3.5 py-2 text-sm rounded-md border ${tab === 'jobs' ? 'bg-accent text-white border-accent' : 'bg-white text-gray-700 border-gray-200'}`}
          >
            Automations ({jobs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('assistant')}
            className={`px-3.5 py-2 text-sm rounded-md border ${tab === 'assistant' ? 'bg-accent text-white border-accent' : 'bg-white text-gray-700 border-gray-200'}`}
          >
            Business Assistant
          </button>
        </div>
      </div>

      {tab === 'jobs' ? (
        <div className="space-y-6">
          <div className="bg-white border border-gray-100 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-gray-800">
                Scheduled Automations: {globalPaused ? 'Paused' : 'Active'}
              </p>
              <p className="text-xs text-gray-500 mt-0.5">
                {globalPaused
                  ? 'All automatic runs are skipped until resumed. Manual Run Now remains available.'
                  : 'Automatic jobs run on schedule with duplicate-run protection and retry backoff.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleGlobalPause}
              className={`px-4 py-2 text-sm font-medium rounded-md border ${globalPaused ? 'bg-green-600 text-white border-green-600' : 'bg-white text-red-600 border-red-200 hover:bg-red-50'}`}
            >
              {globalPaused ? 'Resume All Automations' : 'Pause All Automations'}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {jobs.map((job) => {
              const enabled = job.is_enabled === 1 || job.is_enabled === true;
              const isRunning = runningJobId === job.id || Boolean(job.running_since);
              return (
                <div key={job.id} className="bg-white border border-gray-100 rounded-lg p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] uppercase tracking-wider text-gray-400">{job.category} · {job.schedule}</span>
                        <h2 className="text-sm font-semibold text-gray-800 mt-0.5">{job.name}</h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleJob(job)}
                        className={`text-xs px-2.5 py-1 rounded-full ${enabled ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}
                      >
                        {enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>
                    <p className="text-xs text-gray-500 mt-2 leading-relaxed">{job.description}</p>
                    {job.last_error && (
                      <p className="mt-2 text-xs text-red-600 bg-red-50 rounded px-2.5 py-1.5">
                        Last issue: {job.last_error}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-gray-100 pt-3">
                    <div className="text-xs text-gray-500">
                      {job.last_run_at ? (
                        <span>
                          Last: <strong className={job.last_outcome === 'failed' ? 'text-red-600' : 'text-gray-700'}>{job.last_outcome || 'ok'}</strong> · {istDateTime(job.last_run_at)}
                        </span>
                      ) : (
                        <span>Never run</span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => handleRunNow(job.id)}
                      className="px-3 py-1.5 text-xs font-medium bg-accent text-white rounded-md disabled:opacity-50"
                    >
                      {isRunning ? 'Running...' : 'Run Now'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-white border border-gray-100 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-gray-100">
              <h2 className="text-sm font-semibold text-gray-800">Execution History</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="p-3 text-left text-xs font-medium text-gray-500">Job</th>
                    <th className="p-3 text-left text-xs font-medium text-gray-500">Trigger</th>
                    <th className="p-3 text-left text-xs font-medium text-gray-500">Outcome</th>
                    <th className="p-3 text-left text-xs font-medium text-gray-500">Attempts</th>
                    <th className="p-3 text-left text-xs font-medium text-gray-500">Started</th>
                    <th className="p-3 text-left text-xs font-medium text-gray-500">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {recentRuns.length === 0 ? (
                    <tr><td colSpan={6} className="p-6 text-center text-gray-500 text-xs">No automation runs recorded yet.</td></tr>
                  ) : recentRuns.map((run) => (
                    <tr key={run.id} className="border-b border-gray-50">
                      <td className="p-3 font-medium text-gray-800">{run.job_id}</td>
                      <td className="p-3 text-xs text-gray-500">{run.trigger_type}</td>
                      <td className="p-3">
                        <span className={`text-xs px-2 py-0.5 rounded-full ${
                          run.status === 'ok' ? 'bg-green-50 text-green-700' :
                          run.status === 'failed' ? 'bg-red-50 text-red-700' : 'bg-gray-100 text-gray-600'
                        }`}>
                          {run.status}
                        </span>
                      </td>
                      <td className="p-3 text-xs text-gray-600">{run.attempts}</td>
                      <td className="p-3 text-xs text-gray-500">{istDateTime(run.started_at)}</td>
                      <td className="p-3 text-xs text-gray-500 max-w-[280px] truncate">
                        {run.error_details || run.summary_json || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {summary && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                { label: 'Published Products', value: summary.publishedProducts },
                { label: 'Need Attention', value: summary.productsNeedingAttention },
                { label: 'Affiliate Gaps', value: summary.brokenAffiliateLinks },
                { label: 'Empty Collections', value: summary.emptyCollections },
                { label: 'SEO Gaps', value: summary.seoIssues },
              ].map((stat) => (
                <div key={stat.label} className="bg-white border border-gray-100 rounded-lg p-4">
                  <p className="text-xs text-gray-500">{stat.label}</p>
                  <p className="text-xl font-semibold text-gray-800 mt-0.5">{stat.value}</p>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white border border-gray-100 rounded-lg p-5 space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (question.trim()) void askQuestion(question);
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a question about products, affiliate links, collections, SEO, or sync status..."
                className="flex-1 min-w-[240px] px-3.5 py-2.5 border border-gray-200 rounded-md text-sm"
              />
              <button
                type="submit"
                disabled={assistantBusy}
                className="px-4 py-2.5 bg-accent text-white text-sm rounded-md disabled:opacity-50"
              >
                {assistantBusy ? 'Checking...' : 'Ask Assistant'}
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void askQuestion(q)}
                  className="text-xs px-2.5 py-1.5 rounded-full border border-gray-200 text-gray-600 hover:border-accent hover:text-accent transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>

            {assistantResult && (
              <div className="border-t border-gray-100 pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-gray-100 text-gray-600 mr-2">
                      {assistantResult.state}
                    </span>
                    <span className="text-sm font-semibold text-gray-800">{assistantResult.headline}</span>
                  </div>
                  {assistantResult.suggestedAction && (
                    <div className="flex items-center gap-2">
                      {assistantResult.state === 'suggestion' && (
                        <button
                          type="button"
                          disabled={assistantBusy}
                          onClick={() => void previewAction(assistantResult.suggestedAction.action)}
                          className="px-3 py-1.5 text-xs font-medium border border-accent text-accent rounded-md hover:bg-accent/5"
                        >
                          {assistantResult.suggestedAction.label}
                        </button>
                      )}
                      {assistantResult.state === 'preview' && (
                        <button
                          type="button"
                          disabled={assistantBusy}
                          onClick={() => void applyAction(assistantResult.suggestedAction.action)}
                          className="px-3 py-1.5 text-xs font-medium bg-accent text-white rounded-md"
                        >
                          Confirm & Apply Fix
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <p className="text-sm text-gray-600">{assistantResult.answer}</p>

                {assistantResult.items?.length > 0 && (
                  <div className="divide-y divide-gray-100 border border-gray-100 rounded-md">
                    {assistantResult.items.map((item: any) => (
                      <div key={item.id} className="p-3 flex items-center justify-between gap-3 text-sm">
                        <div>
                          <Link href={item.href} className="font-medium text-gray-800 hover:text-accent hover:underline">
                            {item.label}
                          </Link>
                          <p className="text-xs text-gray-500">{item.detail}</p>
                        </div>
                        <Link href={item.href} className="text-xs text-accent shrink-0 hover:underline">Open →</Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="bg-white border border-gray-100 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-gray-100">
              <h2 className="text-sm font-semibold text-gray-800">Assistant Action Audit Trail</h2>
            </div>
            <div className="divide-y divide-gray-100">
              {auditLogs.length === 0 ? (
                <p className="p-5 text-xs text-gray-500">No assistant modifications have been executed.</p>
              ) : auditLogs.map((log) => (
                <div key={log.id} className="p-4 flex items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-medium text-gray-800">
                      <span className="text-xs uppercase text-gray-500 mr-2">{log.mode}</span>
                      {log.action_name || log.question}
                    </p>
                    <p className="text-xs text-gray-500">
                      {log.actor_name || 'Admin'} · {istDateTime(log.created_at)}
                    </p>
                  </div>
                  {log.mode === 'apply' && (log.action_name === 'deactivate_empty_collections' || log.action_name === 'unpublish_broken_products') && (
                    <button
                      type="button"
                      disabled={assistantBusy}
                      onClick={() => void rollbackAction(log.id)}
                      className="px-3 py-1 text-xs border border-gray-200 rounded hover:border-red-300 hover:text-red-600"
                    >
                      Undo / Rollback
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminAutomationsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-gray-500">Loading automations...</p>}>
      <AutomationsInner />
    </Suspense>
  );
}
