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
import {Card} from '@/components/ui/Card';
import {ConfirmDialog} from '@/components/ui/ConfirmDialog';
import {DataTable, FilterBar} from '@/components/ui/DataTable';
import {EmptyState} from '@/components/ui/EmptyState';
import {ErrorState} from '@/components/ui/ErrorState';
import {FileViewerModal} from '@/components/ui/FileViewerModal';
import {LoadingState} from '@/components/ui/LoadingState';
import {PageHeader} from '@/components/ui/PageHeader';
import {PaginationBar} from '@/components/ui/PaginationBar';
import {SearchField} from '@/components/ui/SearchField';
import {cn} from '@/lib/cn';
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

function useIsMdUp() {
  const [matches, setMatches] = useState(true);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const onChange = () => setMatches(media.matches);
    onChange();
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  return matches;
}

type VisibleDoc = {
  key: string;
  title: string;
  description?: string;
  file: VerificationFile;
  required: boolean;
  approveLabel: string;
  rejectLabel: string;
};

function visibleDocuments(
  documentTypes: VerificationDocTypeMeta[],
  fileByType: Map<string, VerificationFile>,
  untypedFiles: VerificationFile[],
  filter: Filter,
): VisibleDoc[] {
  const docs: VisibleDoc[] = [];
  for (const meta of documentTypes) {
    const file = fileByType.get(meta.id);
    if (!file || !documentMatchesFilter(file, filter)) continue;
    docs.push({
      key: meta.id,
      title: meta.label,
      description: meta.description,
      file,
      required: meta.required,
      approveLabel: meta.label,
      rejectLabel: meta.label,
    });
  }
  for (const file of untypedFiles) {
    if (!documentMatchesFilter(file, filter)) continue;
    docs.push({
      key: file.id,
      title: 'Untyped document',
      file,
      required: false,
      approveLabel: file.originalName || 'Untyped document',
      rejectLabel: 'Untyped document',
    });
  }
  return docs;
}

function DocumentActions({
  file,
  canWrite,
  acting,
  actingFileId,
  actingAction,
  onView,
  onApprove,
  onReject,
  className,
}: {
  file: VerificationFile;
  canWrite: boolean;
  acting: boolean;
  actingFileId: string | null;
  actingAction: 'approve' | 'reject' | null;
  onView: () => void;
  onApprove: () => void;
  onReject: () => void;
  className?: string;
}) {
  return (
    <div className={cn('inline-flex flex-wrap justify-end gap-1', className)}>
      <Button size="sm" variant="outline" onClick={onView}>
        View
      </Button>
      {canWrite ? (
        <>
          <Button
            size="sm"
            disabled={acting || file.status === 'approved'}
            onClick={onApprove}>
            {actingFileId === file.id && actingAction === 'approve' ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : null}
            Approve
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={acting || file.status === 'rejected'}
            onClick={onReject}>
            {actingFileId === file.id && actingAction === 'reject' ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : null}
            Reject
          </Button>
        </>
      ) : null}
    </div>
  );
}

function DocStatus({file}: {file: VerificationFile}) {
  const display = file.displayStatus ?? file.status;
  return (
    <>
      <Badge tone={statusTone(display)}>{statusLabel(display)}</Badge>
      {file.rejectedReason ? (
        <div className="mt-1 text-xs text-destructive">{file.rejectedReason}</div>
      ) : null}
    </>
  );
}

function ReviewDocuments({
  layout,
  documentTypes,
  fileByType,
  untypedFiles,
  filter,
  canWrite,
  acting,
  actingFileId,
  actingAction,
  onView,
  onApprove,
  onReject,
}: {
  layout: 'table' | 'cards';
  documentTypes: VerificationDocTypeMeta[];
  fileByType: Map<string, VerificationFile>;
  untypedFiles: VerificationFile[];
  filter: Filter;
  canWrite: boolean;
  acting: boolean;
  actingFileId: string | null;
  actingAction: 'approve' | 'reject' | null;
  onView: (file: VerificationFile) => void;
  onApprove: (file: VerificationFile, label: string) => void;
  onReject: (file: VerificationFile, label: string) => void;
}) {
  const docs = visibleDocuments(documentTypes, fileByType, untypedFiles, filter);
  if (docs.length === 0) {
    return (
      <p className="px-1 py-2 text-sm text-muted-foreground">{filterEmptyMessage(filter)}</p>
    );
  }

  const actions = (doc: VisibleDoc) => (
    <DocumentActions
      file={doc.file}
      canWrite={canWrite}
      acting={acting}
      actingFileId={actingFileId}
      actingAction={actingAction}
      onView={() => onView(doc.file)}
      onApprove={() => onApprove(doc.file, doc.approveLabel)}
      onReject={() => onReject(doc.file, doc.rejectLabel)}
      className={layout === 'cards' ? 'mt-3 flex w-full justify-start' : undefined}
    />
  );

  if (layout === 'cards') {
    return (
      <div className="space-y-3">
        {docs.map(doc => (
          <div key={doc.key} className="rounded-xl border border-border bg-card p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-medium text-foreground">{doc.title}</div>
                {doc.description ? (
                  <div className="text-xs text-muted-foreground">{doc.description}</div>
                ) : null}
              </div>
              <Badge tone={doc.required ? 'warning' : 'muted'} className="shrink-0">
                {doc.required ? 'Required' : 'Optional'}
              </Badge>
            </div>
            <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Expires</dt>
              <dd className="min-w-0 text-end text-muted-foreground">
                {doc.file.expiresAt || '—'}
              </dd>
              <dt className="text-muted-foreground">Status</dt>
              <dd className="min-w-0 text-end">
                <DocStatus file={doc.file} />
              </dd>
            </dl>
            {actions(doc)}
          </div>
        ))}
      </div>
    );
  }

  return (
    <DataTable columns={['Document', 'Expires', 'Type', 'Status', '']}>
      {docs.map(doc => (
        <tr key={doc.key} className="border-b border-border last:border-0">
          <td className="px-4 py-3">
            <div className="font-medium text-foreground">{doc.title}</div>
            {doc.description ? (
              <div className="text-xs text-muted-foreground">{doc.description}</div>
            ) : null}
          </td>
          <td className="px-4 py-3 text-sm text-muted-foreground">
            {doc.file.expiresAt || '—'}
          </td>
          <td className="px-4 py-3">
            <Badge tone={doc.required ? 'warning' : 'muted'}>
              {doc.required ? 'Required' : 'Optional'}
            </Badge>
          </td>
          <td className="px-4 py-3">
            <DocStatus file={doc.file} />
          </td>
          <td className="px-4 py-3 text-end">{actions(doc)}</td>
        </tr>
      ))}
    </DataTable>
  );
}

export function VerificationScreen({actor}: {actor: SessionUser}) {
  const isMdUp = useIsMdUp();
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
        <label className="flex w-full min-w-0 items-center gap-2 text-sm text-muted-foreground sm:w-auto">
          <span className="whitespace-nowrap font-medium">Status</span>
          <select
            aria-label="Filter by verification status"
            className="h-9 w-full min-w-0 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground outline-none focus:border-primary sm:w-auto sm:min-w-[14rem]"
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
      ) : !isMdUp ? (
        <>
          <div className="space-y-3">
            {queue.map(item => {
              const status = item.verificationStatus ?? 'pending';
              const docs = documentsProgressForItem(item, documentTypes);
              const expanded = selectedId === item.id;
              const email = item.email?.trim() || '';
              const phone = item.phone?.trim() || '';
              const submitted = formatSubmittedParts(item.submittedAt);
              return (
                <Card key={item.id} className="p-4 sm:p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/professionals/${item.id}`}
                        className="break-words font-medium text-primary hover:underline">
                        {item.name}
                      </Link>
                      {email || phone ? (
                        <div className="mt-1">
                          {email ? (
                            <div className="break-words text-sm text-foreground">{email}</div>
                          ) : null}
                          {phone ? (
                            <div
                              className={
                                email
                                  ? 'break-words text-xs text-muted-foreground'
                                  : 'break-words text-sm text-foreground'
                              }>
                              {phone}
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <div className="mt-1 text-sm text-muted-foreground">—</div>
                      )}
                    </div>
                    <Badge tone={queueStatusTone(status)} className="shrink-0">
                      {verificationLabels[status as keyof typeof verificationLabels] ??
                        statusLabel(status)}
                    </Badge>
                  </div>
                  <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-2 text-sm">
                    <dt className="text-muted-foreground">Documents</dt>
                    <dd className="text-end tabular-nums text-foreground">
                      {docs.approved}/{docs.submitted} approved
                      <div className="text-xs text-muted-foreground">
                        {docs.submitted}/{docs.total} submitted
                      </div>
                    </dd>
                    <dt className="text-muted-foreground">Submitted</dt>
                    <dd className="text-end text-foreground">
                      {submitted ? (
                        <>
                          <div>{submitted.date}</div>
                          <div className="text-xs text-muted-foreground">{submitted.time}</div>
                        </>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </dd>
                  </dl>
                  <div className="mt-3 flex justify-end">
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
                  </div>
                  {expanded && selected ? (
                    <div className="mt-3 rounded-xl bg-muted/30 p-3">
                      <ReviewDocuments
                        layout="cards"
                        documentTypes={documentTypes}
                        fileByType={fileByType}
                        untypedFiles={untypedFiles}
                        filter={filter}
                        canWrite={canWrite}
                        acting={acting}
                        actingFileId={actingFileId}
                        actingAction={actingAction}
                        onView={file =>
                          setViewer({
                            professionalId: selected.id,
                            fileId: file.id,
                            name: file.originalName,
                          })
                        }
                        onApprove={(file, label) =>
                          setPendingFileApprove({item: selected, file, label})
                        }
                        onReject={(file, label) => {
                          setRejectReason('');
                          setPendingFileReject({item: selected, file, label});
                        }}
                      />
                    </div>
                  ) : null}
                </Card>
              );
            })}
          </div>
          <PaginationBar
            variant="standalone"
            meta={meta}
            disabled={loading || acting}
            onPageChange={next => void load(next)}
            onPerPageChange={next => {
              setPage(1);
              setPerPage(next);
            }}
          />
        </>
      ) : (
        <DataTable
          columns={[
            'Name',
            'Contact',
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
            const email = item.email?.trim() || '';
            const phone = item.phone?.trim() || '';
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
                  <td className="px-4 py-3">
                    {email || phone ? (
                      <div>
                        {email ? (
                          <div className="text-sm text-foreground">{email}</div>
                        ) : null}
                        {phone ? (
                          <div
                            className={
                              email
                                ? 'text-xs text-muted-foreground'
                                : 'text-sm text-foreground'
                            }>
                            {phone}
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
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
                    <td colSpan={6} className="px-4 py-4">
                      <ReviewDocuments
                        layout="table"
                        documentTypes={documentTypes}
                        fileByType={fileByType}
                        untypedFiles={untypedFiles}
                        filter={filter}
                        canWrite={canWrite}
                        acting={acting}
                        actingFileId={actingFileId}
                        actingAction={actingAction}
                        onView={file =>
                          setViewer({
                            professionalId: selected.id,
                            fileId: file.id,
                            name: file.originalName,
                          })
                        }
                        onApprove={(file, label) =>
                          setPendingFileApprove({item: selected, file, label})
                        }
                        onReject={(file, label) => {
                          setRejectReason('');
                          setPendingFileReject({item: selected, file, label});
                        }}
                      />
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
