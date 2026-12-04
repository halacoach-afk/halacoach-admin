'use client';

import Link from 'next/link';
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {ChevronDown, ChevronRight, Loader2} from 'lucide-react';
import {
  approveVerificationFile,
  fetchVerificationFileBlob,
  isApiError,
  listVerificationQueue,
  rejectVerificationFile,
  type SessionUser,
  type VerificationDocTypeMeta,
  type VerificationFile,
  type VerificationQueueItem,
} from '@/api';
import {Badge} from '@/components/ui/Badge';
import {Button} from '@/components/ui/Button';
import {ConfirmDialog} from '@/components/ui/ConfirmDialog';
import {DataTable, FilterBar} from '@/components/ui/DataTable';
import {EmptyState} from '@/components/ui/EmptyState';
import {ErrorState} from '@/components/ui/ErrorState';
import {FileViewerModal} from '@/components/ui/FileViewerModal';
import {LoadingState} from '@/components/ui/LoadingState';
import {PageHeader} from '@/components/ui/PageHeader';
import {PaginationBar} from '@/components/ui/PaginationBar';
import {SearchField} from '@/components/ui/SearchField';
import {can} from '@/lib/permissions';
import {
  DEFAULT_PER_PAGE,
  emptyPaginationMeta,
  type PaginationMeta,
} from '@/lib/pagination';
import {verificationLabels} from '@/lib/professional-utils';

const REJECT_REASON_OPTIONS = [
  'Document is blurry or unreadable',
  'Document is expired',
  'Name on document does not match profile',
  'Wrong document type uploaded',
  'Document is incomplete or cropped',
  'Document appears altered or invalid',
  'Expiry date is missing or unclear',
] as const;

type Filter = 'all' | 'pending' | 'rejected' | 'verified' | 'expiring_soon' | 'expired';

function formatSubmittedParts(at: string): {date: string; time: string} | null {
  const date = new Date(at);
  if (!Number.isFinite(date.getTime())) return null;
  return {
    date: date.toLocaleDateString(),
    time: date.toLocaleTimeString(),
  };
}

/** End of local calendar day for ISO date `YYYY-MM-DD` (or full ISO). */
function expiresAtEndOfDay(expiresAt: string): Date | null {
  const raw = expiresAt.trim();
  if (!raw) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T23:59:59.999` : raw;
  const end = new Date(dateOnly);
  return Number.isFinite(end.getTime()) ? end : null;
}

function fileIsExpired(file: VerificationFile, asOf = new Date()): boolean {
  if (file.status !== 'approved' || !file.expiresAt) return false;
  const end = expiresAtEndOfDay(file.expiresAt);
  if (!end) return false;
  const startOfToday = new Date(asOf);
  startOfToday.setHours(0, 0, 0, 0);
  return end < startOfToday;
}

function fileIsExpiringSoon(file: VerificationFile): boolean {
  if (file.status !== 'approved') return false;
  if (file.expiringSoon === true) return true;
  return false;
}

function fileIsPendingReview(file: VerificationFile): boolean {
  const status = file.status ?? 'submitted';
  return status === 'submitted' || status === 'under_review';
}

/** Which uploaded docs to show in the expanded Review panel for the active Status filter. */
function documentMatchesFilter(file: VerificationFile, filter: Filter): boolean {
  if (filter === 'all') return true;
  if (filter === 'pending') return fileIsPendingReview(file);
  if (filter === 'rejected') return file.status === 'rejected';
  if (filter === 'expired') return fileIsExpired(file);
  if (filter === 'expiring_soon') return fileIsExpiringSoon(file);
  // verified: all approved docs, including expired
  if (filter === 'verified') return file.status === 'approved';
  return true;
}

function filterEmptyMessage(filter: Filter): string {
  switch (filter) {
    case 'pending':
      return 'No pending documents for this coach.';
    case 'expired':
      return 'No expired documents for this coach.';
    case 'expiring_soon':
      return 'No documents expiring soon for this coach.';
    case 'rejected':
      return 'No rejected documents for this coach.';
    case 'verified':
      return 'No approved documents for this coach.';
    default:
      return 'No documents uploaded for this coach.';
  }
}

function statusTone(status?: string) {
  if (status === 'approved') return 'primary' as const;
  if (status === 'rejected') return 'danger' as const;
  if (status === 'expiring_soon') return 'warning' as const;
  if (status === 'under_review') return 'sky' as const;
  return 'muted' as const;
}

function statusLabel(status?: string) {
  return String(status ?? 'submitted')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, char => char.toUpperCase());
}

function queueStatusTone(status?: string) {
  if (status === 'rejected') return 'danger' as const;
  if (status === 'pending') return 'warning' as const;
  if (status === 'verified') return 'primary' as const;
  return 'muted' as const;
}

/** Count approved / submitted / catalog total for the queue column. */
function documentsProgressForItem(
  item: VerificationQueueItem,
  documentTypes: VerificationDocTypeMeta[],
) {
  const byType = new Map<string, VerificationFile>();
  for (const file of item.verificationFiles ?? []) {
    if (file.docType) byType.set(file.docType, file);
  }
  const submitted = byType.size;
  const total = documentTypes.length;
  let approved = 0;
  for (const file of byType.values()) {
    const status = file.displayStatus ?? file.status;
    if (status === 'approved' || status === 'expiring_soon') {
      approved += 1;
    }
  }
  return {approved, submitted, total};
}

function ReasonSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <select
      required
      className="mt-2 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
      value={value}
      onChange={event => onChange(event.target.value)}>
      <option value="">Select a reason</option>
      {REJECT_REASON_OPTIONS.map(option => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

export function VerificationScreen({actor}: {actor: SessionUser}) {
  const canWrite = can(actor, 'verification:write');
  const [queue, setQueue] = useState<VerificationQueueItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>(emptyPaginationMeta());
  const [counts, setCounts] = useState<Record<string, number>>({
    all: 0,
    pending: 0,
    rejected: 0,
    verified: 0,
    expiring_soon: 0,
    expired: 0,
  });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(DEFAULT_PER_PAGE);
  const [documentTypes, setDocumentTypes] = useState<VerificationDocTypeMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('pending');
  const [query, setQuery] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [hasLoaded, setHasLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [pendingFileReject, setPendingFileReject] = useState<{
    item: VerificationQueueItem;
    file: VerificationFile;
    label: string;
  } | null>(null);
  const [pendingFileApprove, setPendingFileApprove] = useState<{
    item: VerificationQueueItem;
    file: VerificationFile;
    label: string;
  } | null>(null);
  const [acting, setActing] = useState(false);
  /** Row button currently running approve/reject (spinner + disabled). */
  const [actingFileId, setActingFileId] = useState<string | null>(null);
  const [actingAction, setActingAction] = useState<'approve' | 'reject' | null>(
    null,
  );
  const actingRef = useRef(false);
  const [viewer, setViewer] = useState<{
    professionalId: string;
    fileId: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(query.trim()), 400);
    return () => window.clearTimeout(timer);
  }, [query]);

  const loadViewerFile = useCallback(async () => {
    if (!viewer) {
      throw new Error('Unable to open file.');
    }
    return fetchVerificationFileBlob(viewer.professionalId, viewer.fileId);
  }, [viewer]);

  const load = async (nextPage = page, nextFilter = filter) => {
    setLoading(true);
    setError(null);
    try {
      const queueRes = await listVerificationQueue({
        page: nextPage,
        perPage,
        status: nextFilter === 'all' ? undefined : nextFilter,
        q: debouncedQ || undefined,
      });
      setQueue(queueRes.items);
      setDocumentTypes(queueRes.documentTypes);
      setMeta(queueRes.meta);
      setPage(queueRes.meta.page);
      if (queueRes.counts) {
        setCounts(queueRes.counts);
      }
      setSelectedId(current =>
        current && queueRes.items.some(item => item.id === current) ? current : null,
      );
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not load verification queue.');
    } finally {
      setLoading(false);
      setHasLoaded(true);
    }
  };

  useEffect(() => {
    void load(1, filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, debouncedQ, perPage]);

  const selected = queue.find(item => item.id === selectedId) ?? null;

  const fileByType = useMemo(() => {
    const map = new Map<string, VerificationFile>();
    for (const file of selected?.verificationFiles ?? []) {
      if (file.docType) map.set(file.docType, file);
    }
    return map;
  }, [selected]);

  const untypedFiles = useMemo(
    () => (selected?.verificationFiles ?? []).filter(file => !file.docType),
    [selected],
  );

  const onFileAction = async (
    action: 'approve' | 'reject',
    item: VerificationQueueItem,
    file: VerificationFile,
    reason?: string,
  ) => {
    if (action === 'reject' && !reason?.trim()) {
      setError('Please select a rejection reason.');
      return;
    }
    if (actingRef.current) {
      return;
    }
    actingRef.current = true;
    // Close confirm UI first; spinner lives on the table action button.
    setPendingFileApprove(null);
    setPendingFileReject(null);
    setRejectReason('');
    setActing(true);
    setActingFileId(file.id);
    setActingAction(action);
    setError(null);
    try {
      if (action === 'approve') {
        await approveVerificationFile(item.id, file.id);
      } else {
        await rejectVerificationFile(item.id, file.id, {reason});
      }
      await load();
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not update document status.');
    } finally {
      actingRef.current = false;
      setActing(false);
      setActingFileId(null);
      setActingAction(null);
    }
  };

  if (!hasLoaded && loading) {
    return <LoadingState label="Loading verification queue..." />;
  }

  if (!hasLoaded && error) {
    return <ErrorState body={error} onRetry={() => void load()} />;
  }

  return (
    <>
      <PageHeader
        title="Documents Verification"
        actions={
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={acting || loading}>
            Refresh
          </Button>
        }
      />

      {error ? <ErrorState body={error} onRetry={() => void load()} /> : null}

      <FilterBar>
        <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <span className="whitespace-nowrap font-medium">Status</span>
          <select
            aria-label="Filter by verification status"
            className="h-9 min-w-[14rem] rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground outline-none focus:border-primary"
            value={filter}
            onChange={e => setFilter(e.target.value as Filter)}>
            <option value="all">All ({counts.all ?? 0})</option>
            <option value="expired">Expired ({counts.expired ?? 0})</option>
            <option value="expiring_soon">
              Expiring soon ({counts.expiring_soon ?? 0})
            </option>
            <option value="pending">Pending ({counts.pending ?? 0})</option>
            <option value="rejected">Rejected ({counts.rejected ?? 0})</option>
            <option value="verified">Verified ({counts.verified ?? 0})</option>
          </select>
        </label>
        <SearchField value={query} onChange={setQuery} />
      </FilterBar>

      {loading && queue.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Searching…</p>
      ) : queue.length === 0 ? (
        <EmptyState
          title={
            filter === 'verified'
              ? 'No verified coaches'
              : filter === 'expiring_soon'
                ? 'No expiring documents'
                : filter === 'expired'
                  ? 'No expired documents'
                  : 'Queue is clear'
          }
          body={
            filter === 'verified'
              ? 'No verified coaches match this view right now.'
              : filter === 'expiring_soon'
                ? 'No coaches have an approved document expiring within 30 days.'
                : filter === 'expired'
                  ? 'No coaches have an approved document past its expiry date.'
                  : 'No coaches are waiting for document review right now.'
          }
        />
      ) : (
        <DataTable
          columns={[
            'Coach',
            'Email',
            'Phone',
            'Status',
            'Documents',
            'Submitted',
            '',
          ]}
          pagination={
            <PaginationBar
              variant="embedded"
              meta={meta}
              disabled={loading || acting}
              onPageChange={next => void load(next)}
              onPerPageChange={next => {
                setPage(1);
                setPerPage(next);
              }}
            />
          }>
          {queue.map(item => {
            const status = item.verificationStatus ?? 'pending';
            const docs = documentsProgressForItem(item, documentTypes);
            const expanded = selectedId === item.id;
            return (
              <Fragment key={item.id}>
                <tr className="border-b border-border last:border-0">
                  <td className="px-4 py-3">
                    <Link
                      href={`/professionals/${item.id}`}
                      className="font-medium text-primary hover:underline">
                      {item.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-sm text-foreground">{item.email || '—'}</td>
                  <td className="px-4 py-3 text-sm text-foreground">
                    {item.phone || '—'}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={queueStatusTone(status)}>
                      {verificationLabels[status as keyof typeof verificationLabels] ??
                        statusLabel(status)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-sm tabular-nums text-foreground">
                    {docs.approved}/{docs.submitted} approved
                    <div className="text-xs text-muted-foreground">
                      {docs.submitted}/{docs.total} submitted
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {(() => {
                      const parts = formatSubmittedParts(item.submittedAt);
                      if (!parts) {
                        return <span className="text-sm text-muted-foreground">—</span>;
                      }
                      return (
                        <div>
                          <div className="text-sm text-foreground">{parts.date}</div>
                          <div className="text-xs text-muted-foreground">{parts.time}</div>
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-4 py-3 text-end">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                      aria-expanded={expanded}
                      onClick={() =>
                        setSelectedId(current => (current === item.id ? null : item.id))
                      }>
                      Review
                      {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </button>
                  </td>
                </tr>
                {expanded && selected ? (
                  <tr className="border-b border-border bg-muted/30 last:border-0">
                    <td colSpan={7} className="px-4 py-4">
                      {(() => {
                        const submittedDocs = documentTypes.filter(meta => {
                          const file = fileByType.get(meta.id);
                          return file ? documentMatchesFilter(file, filter) : false;
                        });
                        const visibleUntyped = untypedFiles.filter(file =>
                          documentMatchesFilter(file, filter),
                        );
                        if (submittedDocs.length === 0 && visibleUntyped.length === 0) {
                          return (
                            <p className="px-1 py-2 text-sm text-muted-foreground">
                              {filterEmptyMessage(filter)}
                            </p>
                          );
                        }
                        return (
                          <DataTable columns={['Document', 'Expires', 'Type', 'Status', '']}>
                            {submittedDocs.map(meta => {
                              const file = fileByType.get(meta.id)!;
                              const display = file.displayStatus ?? file.status;
                              return (
                                <tr
                                  key={meta.id}
                                  className="border-b border-border last:border-0">
                                  <td className="px-4 py-3">
                                    <div className="font-medium text-foreground">{meta.label}</div>
                                    {meta.description ? (
                                      <div className="text-xs text-muted-foreground">
                                        {meta.description}
                                      </div>
                                    ) : null}
                                  </td>
                                  <td className="px-4 py-3 text-sm text-muted-foreground">
                                    {file.expiresAt || '—'}
                                  </td>
                                  <td className="px-4 py-3">
                                    <Badge tone={meta.required ? 'warning' : 'muted'}>
                                      {meta.required ? 'Required' : 'Optional'}
                                    </Badge>
                                  </td>
                                  <td className="px-4 py-3">
                                    <Badge tone={statusTone(display)}>
                                      {statusLabel(display)}
                                    </Badge>
                                    {file.rejectedReason ? (
                                      <div className="mt-1 text-xs text-destructive">
                                        {file.rejectedReason}
                                      </div>
                                    ) : null}
                                  </td>
                                  <td className="px-4 py-3 text-end">
                                    <div className="inline-flex flex-wrap justify-end gap-1">
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() =>
                                          setViewer({
                                            professionalId: selected.id,
                                            fileId: file.id,
                                            name: file.originalName,
                                          })
                                        }>
                                        View
                                      </Button>
                                      {canWrite ? (
                                        <>
                                          <Button
                                            size="sm"
                                            disabled={
                                              acting || file.status === 'approved'
                                            }
                                            onClick={() =>
                                              setPendingFileApprove({
                                                item: selected,
                                                file,
                                                label: meta.label,
                                              })
                                            }>
                                            {actingFileId === file.id &&
                                            actingAction === 'approve' ? (
                                              <Loader2
                                                className="size-4 animate-spin"
                                                aria-hidden
                                              />
                                            ) : null}
                                            Approve
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="destructive"
                                            disabled={
                                              acting || file.status === 'rejected'
                                            }
                                            onClick={() => {
                                              setRejectReason('');
                                              setPendingFileReject({
                                                item: selected,
                                                file,
                                                label: meta.label,
                                              });
                                            }}>
                                            {actingFileId === file.id &&
                                            actingAction === 'reject' ? (
                                              <Loader2
                                                className="size-4 animate-spin"
                                                aria-hidden
                                              />
                                            ) : null}
                                            Reject
                                          </Button>
                                        </>
                                      ) : null}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                            {visibleUntyped.map(file => {
                              const display = file.displayStatus ?? file.status;
                              return (
                                <tr
                                  key={file.id}
                                  className="border-b border-border last:border-0">
                                  <td className="px-4 py-3">
                                    <div className="font-medium text-foreground">
                                      Untyped document
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-sm text-muted-foreground">
                                    {file.expiresAt || '—'}
                                  </td>
                                  <td className="px-4 py-3">
                                    <Badge tone="muted">Optional</Badge>
                                  </td>
                                  <td className="px-4 py-3">
                                    <Badge tone={statusTone(display)}>
                                      {statusLabel(display)}
                                    </Badge>
                                    {file.rejectedReason ? (
                                      <div className="mt-1 text-xs text-destructive">
                                        {file.rejectedReason}
                                      </div>
                                    ) : null}
                                  </td>
                                  <td className="px-4 py-3 text-end">
                                    <div className="inline-flex flex-wrap justify-end gap-1">
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() =>
                                          setViewer({
                                            professionalId: selected.id,
                                            fileId: file.id,
                                            name: file.originalName,
                                          })
                                        }>
                                        View
                                      </Button>
                                      {canWrite ? (
                                        <>
                                          <Button
                                            size="sm"
                                            disabled={
                                              acting || file.status === 'approved'
                                            }
                                            onClick={() =>
                                              setPendingFileApprove({
                                                item: selected,
                                                file,
                                                label:
                                                  file.originalName ||
                                                  'Untyped document',
                                              })
                                            }>
                                            {actingFileId === file.id &&
                                            actingAction === 'approve' ? (
                                              <Loader2
                                                className="size-4 animate-spin"
                                                aria-hidden
                                              />
                                            ) : null}
                                            Approve
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="destructive"
                                            disabled={
                                              acting || file.status === 'rejected'
                                            }
                                            onClick={() => {
                                              setRejectReason('');
                                              setPendingFileReject({
                                                item: selected,
                                                file,
                                                label: 'Untyped document',
                                              });
                                            }}>
                                            {actingFileId === file.id &&
                                            actingAction === 'reject' ? (
                                              <Loader2
                                                className="size-4 animate-spin"
                                                aria-hidden
                                              />
                                            ) : null}
                                            Reject
                                          </Button>
                                        </>
                                      ) : null}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </DataTable>
                        );
                      })()}
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </DataTable>
      )}

      <FileViewerModal
        open={viewer !== null}
        title={viewer?.name ?? ''}
        onClose={() => setViewer(null)}
        load={loadViewerFile}
      />

      <ConfirmDialog
        open={pendingFileApprove !== null}
        title="Approve this document?"
        body={
          pendingFileApprove
            ? `Confirm approval of “${pendingFileApprove.label}” for ${pendingFileApprove.item.name}.`
            : ''
        }
        confirmLabel="Approve"
        onClose={() => {
          if (!acting) setPendingFileApprove(null);
        }}
        onConfirm={() => {
          if (!pendingFileApprove || acting) return;
          const pending = pendingFileApprove;
          void onFileAction('approve', pending.item, pending.file);
        }}
      />

      {pendingFileReject ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl bg-card p-6 shadow-lg">
            <h2 className="text-lg font-semibold text-foreground">Reject this document?</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {pendingFileReject.label}
            </p>
            <label className="mt-4 block text-sm">
              <span className="font-medium">Reason</span>
              <ReasonSelect value={rejectReason} onChange={setRejectReason} />
            </label>
            <div className="mt-6 flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setPendingFileReject(null)}
                disabled={acting}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={acting || !rejectReason}
                onClick={() => {
                  if (!pendingFileReject || acting || !rejectReason) return;
                  const pending = pendingFileReject;
                  const reason = rejectReason;
                  void onFileAction('reject', pending.item, pending.file, reason);
                }}>
                Reject document
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
