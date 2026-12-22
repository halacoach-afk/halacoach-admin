'use client';

import {Fragment, useCallback, useEffect, useState} from 'react';
import {CheckCircle2, ChevronDown, ChevronRight, RefreshCw, RotateCcw} from 'lucide-react';
import {
  isApiError,
  listErrorLogs,
  resolveErrorLog,
  type ErrorLogEntry,
  type SessionUser,
} from '@/api';
import {Badge} from '@/components/ui/Badge';
import {Button} from '@/components/ui/Button';
import {DataTable} from '@/components/ui/DataTable';
import {EmptyState} from '@/components/ui/EmptyState';
import {ErrorState} from '@/components/ui/ErrorState';
import {LoadingState} from '@/components/ui/LoadingState';
import {PageHeader} from '@/components/ui/PageHeader';
import {PaginationBar} from '@/components/ui/PaginationBar';
import {SearchField} from '@/components/ui/SearchField';
import type {PaginationMeta} from '@/lib/pagination';
import {can} from '@/lib/permissions';

const SOURCE_OPTIONS = ['all', 'api', 'sms', 'email', 'payment', 'ai'] as const;

function formatTime(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function ErrorLogsScreen({actor}: {actor: SessionUser}) {
  const canWrite = can(actor, 'error_logs:write');
  const [rows, setRows] = useState<ErrorLogEntry[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [state, setState] = useState<'unresolved' | 'resolved' | 'all'>('unresolved');
  const [source, setSource] = useState<string>('all');
  const [q, setQ] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listErrorLogs({
        page,
        perPage,
        state,
        source: source === 'all' ? undefined : source,
        q: q.trim() || undefined,
      });
      setRows(res.data);
      setMeta(res.meta);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not load error logs.');
    } finally {
      setLoading(false);
    }
  }, [page, perPage, state, source, q]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleResolve = async (row: ErrorLogEntry) => {
    setBusyId(row.id);
    try {
      const updated = await resolveErrorLog(row.id, !row.resolvedAt);
      setRows(prev =>
        state === 'all'
          ? prev.map(item => (item.id === row.id ? updated : item))
          : prev.filter(item => item.id !== row.id),
      );
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not update error log.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Error Logs"
        description="Exact server, SQL, SMS, and provider errors hidden from end users so admins can diagnose and fix them."
        actions={
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="w-full max-w-xs">
          <SearchField
            value={q}
            onChange={val => {
              setQ(val);
              setPage(1);
            }}
            placeholder="Search message, path, source..."
          />
        </div>

        <select
          className="h-9 rounded-lg border border-border bg-card px-2.5 text-sm outline-none focus:border-primary"
          value={state}
          onChange={e => {
            setState(e.target.value as 'unresolved' | 'resolved' | 'all');
            setPage(1);
          }}>
          <option value="unresolved">Unresolved</option>
          <option value="resolved">Resolved</option>
          <option value="all">All</option>
        </select>

        <select
          className="h-9 rounded-lg border border-border bg-card px-2.5 text-sm outline-none focus:border-primary"
          value={source}
          onChange={e => {
            setSource(e.target.value);
            setPage(1);
          }}>
          {SOURCE_OPTIONS.map(opt => (
            <option key={opt} value={opt}>
              {opt === 'all' ? 'All sources' : opt.toUpperCase()}
            </option>
          ))}
        </select>
      </div>

      {error ? <ErrorState body={error} onRetry={() => void load()} /> : null}

      {loading && !rows.length ? (
        <LoadingState />
      ) : !rows.length ? (
        <EmptyState
          title="No error logs"
          body={
            state === 'unresolved'
              ? 'No unresolved internal errors recorded.'
              : 'No error logs match the current filters.'
          }
        />
      ) : (
        <>
          <DataTable
            columns={['', 'When', 'Source', 'Status', 'Endpoint', 'Message', 'Actions']}
            columnHeaderClassNames={[
              'w-8',
              'whitespace-nowrap',
              'whitespace-nowrap',
              'whitespace-nowrap',
              undefined,
              undefined,
              'text-right',
            ]}>
            {rows.map(row => {
              const expanded = expandedId === row.id;
              return (
                <Fragment key={row.id}>
                  <tr
                    className="cursor-pointer border-b border-border hover:bg-muted/40"
                    onClick={() => setExpandedId(expanded ? null : row.id)}>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-muted-foreground">
                      {formatTime(row.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <Badge tone={row.level === 'error' ? 'danger' : 'warning'}>
                        {row.source}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs font-mono text-foreground">
                      {row.statusCode ?? '—'}
                    </td>
                    <td className="max-w-[220px] truncate px-4 py-2.5 font-mono text-xs text-muted-foreground">
                      {row.method ? `${row.method} ` : ''}
                      {row.path ?? '—'}
                    </td>
                    <td className="max-w-[360px] truncate px-4 py-2.5 text-xs text-foreground">
                      {row.message}
                    </td>
                    <td
                      className="whitespace-nowrap px-4 py-2.5 text-right"
                      onClick={e => e.stopPropagation()}>
                      {canWrite ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === row.id}
                          onClick={() => void toggleResolve(row)}>
                          {row.resolvedAt ? (
                            <>
                              <RotateCcw size={13} />
                              Reopen
                            </>
                          ) : (
                            <>
                              <CheckCircle2 size={13} />
                              Resolve
                            </>
                          )}
                        </Button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                  {expanded ? (
                    <tr className="border-b border-border bg-muted/20">
                      <td colSpan={7} className="px-6 py-4">
                        <div className="space-y-3 text-xs">
                          <div className="flex flex-wrap gap-4 text-muted-foreground">
                            <span>
                              <strong className="text-foreground">ID:</strong> #{row.id}
                            </span>
                            <span>
                              <strong className="text-foreground">Level:</strong> {row.level}
                            </span>
                            <span>
                              <strong className="text-foreground">Actor:</strong>{' '}
                              {row.userType
                                ? `${row.userType}${row.userId ? ` #${row.userId}` : ''}`
                                : 'anonymous / system'}
                            </span>
                            {row.resolvedAt ? (
                              <span>
                                <strong className="text-foreground">Resolved:</strong>{' '}
                                {formatTime(row.resolvedAt)}
                              </span>
                            ) : null}
                          </div>

                          <div>
                            <div className="mb-1 font-semibold text-foreground">Exact error</div>
                            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-card p-3 font-mono text-xs text-destructive">
                              {row.message}
                            </pre>
                          </div>

                          {row.context && Object.keys(row.context).length > 0 ? (
                            <div>
                              <div className="mb-1 font-semibold text-foreground">Context</div>
                              <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-card p-3 font-mono text-xs text-foreground">
                                {JSON.stringify(row.context, null, 2)}
                              </pre>
                            </div>
                          ) : null}

                          {row.stack ? (
                            <div>
                              <div className="mb-1 font-semibold text-foreground">Stack trace</div>
                              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-card p-3 font-mono text-[11px] text-muted-foreground">
                                {row.stack}
                              </pre>
                            </div>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </DataTable>

          {meta ? (
            <div className="mt-4">
              <PaginationBar
                meta={meta}
                onPageChange={setPage}
                onPerPageChange={next => {
                  setPerPage(next);
                  setPage(1);
                }}
              />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
