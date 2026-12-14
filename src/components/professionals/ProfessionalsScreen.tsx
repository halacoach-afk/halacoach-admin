'use client';

import Link from 'next/link';
import {useEffect, useMemo, useState, type ReactNode} from 'react';
import {ChevronRight, Download} from 'lucide-react';
import {
  bulkUpdateProfessionals,
  exportProfessionalsCsv,
  isApiError,
  listProfessionals,
  listServices,
  type CatalogService,
  type ListProfessionalsParams,
  type ProfessionalBulkAction,
  type ProfessionalSortBy,
  type ProfessionalSummary,
  type SessionUser,
} from '@/api';
import {Badge} from '@/components/ui/Badge';
import {Button} from '@/components/ui/Button';
import {Card} from '@/components/ui/Card';
import {FoundingCrown} from '@/components/ui/FoundingCrown';
import {ConfirmDialog} from '@/components/ui/ConfirmDialog';
import {DataTable, FilterBar} from '@/components/ui/DataTable';
import {EmptyState} from '@/components/ui/EmptyState';
import {ErrorState} from '@/components/ui/ErrorState';
import {
  ExcelColumnFilter,
  ExcelFilterMultiSelect,
  ExcelFilterTextField,
} from '@/components/ui/ExcelColumnFilter';
import {LoadingState} from '@/components/ui/LoadingState';
import {PageHeader} from '@/components/ui/PageHeader';
import {PaginationBar} from '@/components/ui/PaginationBar';
import {SearchField} from '@/components/ui/SearchField';
import {
  DEFAULT_PER_PAGE,
  emptyPaginationMeta,
  type PaginationMeta,
} from '@/lib/pagination';
import {can} from '@/lib/permissions';
import {completionPercent, verificationLabels} from '@/lib/professional-utils';

const MAX_BULK_IDS = 100;

const BULK_ACTION_COPY: Record<
  ProfessionalBulkAction,
  {title: string; body: string; confirmLabel: string; destructive?: boolean}
> = {
  suspend: {
    title: 'Suspend selected coaches?',
    body: 'They will be signed out and cannot log in until unsuspended. Marketplace access is blocked while suspended.',
    confirmLabel: 'Suspend',
    destructive: true,
  },
  unsuspend: {
    title: 'Unsuspend selected coaches?',
    body: 'They will be able to log in again. Marketplace visibility still depends on verification.',
    confirmLabel: 'Unsuspend',
  },
};

type AccountFilter = 'all' | 'active' | 'suspended' | 'deleted';

type ColumnFilters = {
  id: string;
  name: string;
  email: string;
  phone: string;
  serviceIds: string[];
  location: string;
  createdFrom: string;
  createdTo: string;
  verificationStatuses: string[];
  accountStatuses: string[];
  creditsMin: string;
  creditsMax: string;
  profileMin: string;
  profileMax: string;
};

type FilterColumnKey =
  | 'id'
  | 'name'
  | 'contact'
  | 'serviceIds'
  | 'location'
  | 'joined'
  | 'verificationStatuses'
  | 'accountStatuses'
  | 'credits'
  | 'profile';

const COLUMN_SORT_BY: Record<FilterColumnKey, ProfessionalSortBy> = {
  id: 'id',
  name: 'name',
  contact: 'email',
  serviceIds: 'services',
  location: 'location',
  joined: 'joined',
  verificationStatuses: 'verification',
  accountStatuses: 'status',
  credits: 'credits',
  profile: 'profile',
};

const DEFAULT_SORT_BY: ProfessionalSortBy = 'joined';
const DEFAULT_SORT_DIR: 'asc' | 'desc' = 'desc';

const EMPTY_COLUMN_FILTERS: ColumnFilters = {
  id: '',
  name: '',
  email: '',
  phone: '',
  serviceIds: [],
  location: '',
  createdFrom: '',
  createdTo: '',
  verificationStatuses: [],
  accountStatuses: [],
  creditsMin: '',
  creditsMax: '',
  profileMin: '',
  profileMax: '',
};

function contactLine(value: string, verified: boolean, muted = false) {
  const display = value.trim();
  if (!display) return null;
  return (
    <div className="flex flex-wrap items-baseline gap-x-1.5">
      <span className={muted ? 'text-xs text-muted-foreground' : 'text-sm text-foreground'}>
        {display}
      </span>
      {!verified ? (
        <span className="shrink-0 text-xs text-muted-foreground">(unverified)</span>
      ) : null}
    </div>
  );
}

function contactCell(email: string, emailVerified: boolean, phone: string, phoneVerified: boolean) {
  const emailLine = contactLine(email, emailVerified);
  const phoneLine = contactLine(phone, phoneVerified, Boolean(email.trim()));
  if (!emailLine && !phoneLine) {
    return <span className="text-sm text-muted-foreground">—</span>;
  }
  return (
    <div className="flex flex-col gap-0.5">
      {emailLine}
      {phoneLine}
    </div>
  );
}

function verificationTone(status: ProfessionalSummary['verificationStatus']) {
  if (status === 'verified') return 'primary' as const;
  if (status === 'pending') return 'warning' as const;
  if (status === 'rejected') return 'danger' as const;
  return 'muted' as const;
}

type AccountStatus = 'deleted' | 'suspended' | 'active';

function accountStatus(row: ProfessionalSummary): AccountStatus {
  if (row.deletedAt) return 'deleted';
  if (row.suspended) return 'suspended';
  return 'active';
}

/** Cached flags for bulk action visibility (selection can span pages). */
type SelectedAccountFlags = {suspended: boolean; deleted: boolean};

function accountFlags(row: ProfessionalSummary): SelectedAccountFlags {
  return {
    suspended: Boolean(row.suspended),
    deleted: Boolean(row.deletedAt),
  };
}

const accountStatusLabels: Record<AccountStatus, string> = {
  deleted: 'Deleted',
  suspended: 'Suspended',
  active: 'Active',
};

function accountStatusTone(status: AccountStatus) {
  if (status === 'deleted' || status === 'suspended') return 'danger' as const;
  return 'primary' as const;
}

function servicesList(row: ProfessionalSummary): string[] {
  const listed = (row.services ?? []).map(s => s.trim()).filter(Boolean);
  if (listed.length) return listed;
  const specialty = row.specialty?.trim();
  if (specialty && specialty.toLowerCase() !== 'coaching') return [specialty];
  return [];
}

function formatJoined(iso: string | null | undefined) {
  if (!iso) return null;
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return null;
  return {
    date: date.toLocaleDateString(),
    time: date.toLocaleTimeString(undefined, {hour: '2-digit', minute: '2-digit'}),
  };
}

const COLUMN_CHIP_LABELS: Record<FilterColumnKey, string> = {
  id: 'ID',
  name: 'Name',
  contact: 'Contact',
  serviceIds: 'Services',
  location: 'Location',
  joined: 'Joined',
  verificationStatuses: 'Verification',
  accountStatuses: 'Status',
  credits: 'Credits',
  profile: 'Profile',
};

const VERIFICATION_CHIP_LABELS: Record<string, string> = {
  none: 'Not submitted',
  pending: 'In review',
  verified: 'Verified',
  rejected: 'Rejected',
};

function clearedColumnSlice(key: FilterColumnKey): Partial<ColumnFilters> {
  if (key === 'joined') return {createdFrom: '', createdTo: ''};
  if (key === 'credits') return {creditsMin: '', creditsMax: ''};
  if (key === 'profile') return {profileMin: '', profileMax: ''};
  if (key === 'contact') return {email: '', phone: ''};
  if (key === 'serviceIds') return {serviceIds: []};
  if (key === 'verificationStatuses') return {verificationStatuses: []};
  if (key === 'accountStatuses') return {accountStatuses: []};
  return {[key]: ''};
}

function activeFilterChips(
  filters: ColumnFilters,
  serviceOptions: Array<{value: string; label: string}>,
): Array<{key: FilterColumnKey; text: string}> {
  const chips: Array<{key: FilterColumnKey; text: string}> = [];
  const serviceName = (id: string) =>
    serviceOptions.find(s => s.value === id)?.label ?? id;

  if (filters.id.trim()) {
    chips.push({key: 'id', text: `${COLUMN_CHIP_LABELS.id}: ${filters.id.trim()}`});
  }
  if (filters.name.trim()) {
    chips.push({key: 'name', text: `${COLUMN_CHIP_LABELS.name}: ${filters.name.trim()}`});
  }
  if (filters.email.trim() || filters.phone.trim()) {
    const parts = [
      filters.email.trim() ? `Email ${filters.email.trim()}` : null,
      filters.phone.trim() ? `Number ${filters.phone.trim()}` : null,
    ].filter(Boolean);
    chips.push({
      key: 'contact',
      text: `${COLUMN_CHIP_LABELS.contact}: ${parts.join(' · ')}`,
    });
  }
  if (filters.serviceIds.length) {
    chips.push({
      key: 'serviceIds',
      text: `${COLUMN_CHIP_LABELS.serviceIds}: ${filters.serviceIds.map(serviceName).join(', ')}`,
    });
  }
  if (filters.location.trim()) {
    chips.push({
      key: 'location',
      text: `${COLUMN_CHIP_LABELS.location}: ${filters.location.trim()}`,
    });
  }
  if (filters.createdFrom.trim() || filters.createdTo.trim()) {
    const from = filters.createdFrom.trim() || '…';
    const to = filters.createdTo.trim() || '…';
    chips.push({key: 'joined', text: `${COLUMN_CHIP_LABELS.joined}: ${from} → ${to}`});
  }
  if (filters.verificationStatuses.length) {
    chips.push({
      key: 'verificationStatuses',
      text: `${COLUMN_CHIP_LABELS.verificationStatuses}: ${filters.verificationStatuses
        .map(s => VERIFICATION_CHIP_LABELS[s] ?? s)
        .join(', ')}`,
    });
  }
  if (filters.accountStatuses.length) {
    chips.push({
      key: 'accountStatuses',
      text: `${COLUMN_CHIP_LABELS.accountStatuses}: ${filters.accountStatuses
        .map(s => accountStatusLabels[s as AccountStatus] ?? s)
        .join(', ')}`,
    });
  }
  if (filters.creditsMin.trim() || filters.creditsMax.trim()) {
    const min = filters.creditsMin.trim() || '…';
    const max = filters.creditsMax.trim() || '…';
    chips.push({key: 'credits', text: `${COLUMN_CHIP_LABELS.credits}: ${min}–${max}`});
  }
  if (filters.profileMin.trim() || filters.profileMax.trim()) {
    const min = filters.profileMin.trim() || '…';
    const max = filters.profileMax.trim() || '…';
    chips.push({key: 'profile', text: `${COLUMN_CHIP_LABELS.profile}: ${min}–${max}%`});
  }
  return chips;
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

function ProfessionalCard({
  row,
  isSelected,
  selectionDisabled,
  onToggle,
}: {
  row: ProfessionalSummary;
  isSelected: boolean;
  selectionDisabled: boolean;
  onToggle: () => void;
}) {
  const pct = completionPercent(row.profileCompletion);
  const serviceNames = servicesList(row);
  const joined = formatJoined(row.createdAt);
  const location = row.location?.trim();
  const status = accountStatus(row);

  return (
    <Card className="p-4 sm:p-4">
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-4 shrink-0 rounded border-border"
          checked={isSelected}
          disabled={selectionDisabled}
          onChange={onToggle}
          aria-label={`Select ${row.name}`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="break-words font-medium text-foreground">{row.name}</span>
              {row.isFoundingProfessional ? <FoundingCrown /> : null}
            </div>
            <Link
              href={`/professionals/${row.id}`}
              className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline">
              View
              <ChevronRight size={16} />
            </Link>
          </div>
          <div className="mt-2 min-w-0 break-words [&_*]:min-w-0 [&_*]:break-words">
            {contactCell(
              row.email,
              Boolean(row.emailVerified),
              row.phone,
              Boolean(row.phoneVerified),
            )}
          </div>
          <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">ID</dt>
            <dd className="text-end font-medium tabular-nums text-foreground">{row.id}</dd>
            <dt className="text-muted-foreground">Services</dt>
            <dd className="min-w-0 text-end">
              {serviceNames.length > 0 ? (
                <div className="flex flex-wrap justify-end gap-1">
                  {serviceNames.map(name => (
                    <Badge key={name} tone="primary">
                      {name}
                    </Badge>
                  ))}
                </div>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </dd>
            <dt className="text-muted-foreground">Location</dt>
            <dd className="min-w-0 break-words text-end">
              {location ? (
                <span className="text-foreground">{location}</span>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </dd>
            <dt className="text-muted-foreground">Joined</dt>
            <dd className="text-end text-foreground">
              {joined ? (
                <>
                  <div>{joined.date}</div>
                  <div className="text-xs text-muted-foreground">{joined.time}</div>
                </>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </dd>
            <dt className="text-muted-foreground">Verification</dt>
            <dd className="text-end">
              <Badge tone={verificationTone(row.verificationStatus)}>
                {verificationLabels[row.verificationStatus]}
              </Badge>
            </dd>
            <dt className="text-muted-foreground">Status</dt>
            <dd className="text-end">
              <Badge tone={accountStatusTone(status)}>{accountStatusLabels[status]}</Badge>
            </dd>
            <dt className="text-muted-foreground">Credits</dt>
            <dd className="text-end font-medium tabular-nums text-foreground">{row.credits}</dd>
            <dt className="text-muted-foreground">Profile</dt>
            <dd className="flex items-center justify-end gap-2">
              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{width: `${pct}%`}} />
              </div>
              <span className="text-xs text-muted-foreground">{pct}%</span>
            </dd>
          </dl>
        </div>
      </div>
    </Card>
  );
}

function isColumnActive(filters: ColumnFilters, key: FilterColumnKey): boolean {
  switch (key) {
    case 'joined':
      return Boolean(filters.createdFrom.trim() || filters.createdTo.trim());
    case 'credits':
      return Boolean(filters.creditsMin.trim() || filters.creditsMax.trim());
    case 'profile':
      return Boolean(filters.profileMin.trim() || filters.profileMax.trim());
    case 'contact':
      return Boolean(filters.email.trim() || filters.phone.trim());
    case 'serviceIds':
      return filters.serviceIds.length > 0;
    case 'verificationStatuses':
      return filters.verificationStatuses.length > 0;
    case 'accountStatuses':
      return filters.accountStatuses.length > 0;
    default:
      return Boolean(filters[key].trim());
  }
}

export function ProfessionalsScreen({actor}: {actor: SessionUser}) {
  const isMdUp = useIsMdUp();
  const canWrite = can(actor, 'professionals:write');
  const [rows, setRows] = useState<ProfessionalSummary[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>(emptyPaginationMeta());
  const [counts, setCounts] = useState<Record<string, number>>({
    all: 0,
    active: 0,
    suspended: 0,
    deleted: 0,
  });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(DEFAULT_PER_PAGE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  /** Committed filters sent to the API (multiple columns AND together). */
  const [appliedFilters, setAppliedFilters] =
    useState<ColumnFilters>(EMPTY_COLUMN_FILTERS);
  /** Draft edited inside the open column menu until Apply. */
  const [draftFilters, setDraftFilters] = useState<ColumnFilters>(EMPTY_COLUMN_FILTERS);
  const [services, setServices] = useState<CatalogService[]>([]);
  const [openFilter, setOpenFilter] = useState<FilterColumnKey | null>(null);
  const [sortBy, setSortBy] = useState<ProfessionalSortBy>(DEFAULT_SORT_BY);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(DEFAULT_SORT_DIR);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [selectedFlags, setSelectedFlags] = useState<
    Record<string, SelectedAccountFlags>
  >({});
  const [pendingBulk, setPendingBulk] = useState<ProfessionalBulkAction | null>(null);
  const [bulkActing, setBulkActing] = useState(false);

  const clearSelection = () => {
    setSelectedIds(new Set());
    setSelectedFlags({});
  };

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(query.trim()), 400);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    void listServices()
      .then(list => {
        if (!cancelled) {
          setServices(list.filter(s => s.active).sort((a, b) => a.name.localeCompare(b.name)));
        }
      })
      .catch(() => {
        if (!cancelled) setServices([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const patchDraft = <K extends keyof ColumnFilters>(key: K, value: ColumnFilters[K]) => {
    setDraftFilters(prev => ({...prev, [key]: value}));
  };

  const openColumnMenu = (key: FilterColumnKey) => {
    setDraftFilters(appliedFilters);
    setOpenFilter(key);
  };

  const closeColumnMenu = () => {
    setOpenFilter(null);
  };

  const applyColumnDraft = () => {
    setAppliedFilters(draftFilters);
    setPage(1);
  };

  const clearColumnFilters = () => {
    setAppliedFilters(EMPTY_COLUMN_FILTERS);
    setDraftFilters(EMPTY_COLUMN_FILTERS);
    setOpenFilter(null);
  };

  const applySort = (key: FilterColumnKey, dir: 'asc' | 'desc') => {
    const nextBy = COLUMN_SORT_BY[key];
    // Clicking the same sort again clears it (back to default newest-first).
    if (sortBy === nextBy && sortDir === dir) {
      setSortBy(DEFAULT_SORT_BY);
      setSortDir(DEFAULT_SORT_DIR);
    } else {
      setSortBy(nextBy);
      setSortDir(dir);
    }
    setPage(1);
  };

  /** Multi-select toggles commit immediately so selecting again unselects. */
  const commitMultiSelect = (
    key: 'serviceIds' | 'verificationStatuses' | 'accountStatuses',
    values: string[],
  ) => {
    setDraftFilters(prev => ({...prev, [key]: values}));
    setAppliedFilters(prev => ({...prev, [key]: values}));
    setPage(1);
  };

  const setAccountFilterBar = (next: AccountFilter) => {
    const values = next === 'all' ? [] : [next];
    setDraftFilters(prev => ({...prev, accountStatuses: values}));
    setAppliedFilters(prev => ({...prev, accountStatuses: values}));
    setPage(1);
  };

  const clearOneColumn = (key: FilterColumnKey) => {
    const slice = clearedColumnSlice(key);
    setAppliedFilters(prev => ({...prev, ...slice}));
    setDraftFilters(prev => ({...prev, ...slice}));
    setPage(1);
  };

  const listFilterParams = (): Omit<ListProfessionalsParams, 'page' | 'perPage'> => ({
    q: debouncedQ || undefined,
    id: appliedFilters.id.trim() || undefined,
    name: appliedFilters.name.trim() || undefined,
    email: appliedFilters.email.trim() || undefined,
    phone: appliedFilters.phone.trim() || undefined,
    serviceIds: appliedFilters.serviceIds.length
      ? appliedFilters.serviceIds
      : undefined,
    location: appliedFilters.location.trim() || undefined,
    createdFrom: appliedFilters.createdFrom.trim() || undefined,
    createdTo: appliedFilters.createdTo.trim() || undefined,
    verificationStatuses: appliedFilters.verificationStatuses.length
      ? appliedFilters.verificationStatuses
      : undefined,
    accountStatuses: appliedFilters.accountStatuses.length
      ? appliedFilters.accountStatuses
      : undefined,
    creditsMin: appliedFilters.creditsMin.trim() || undefined,
    creditsMax: appliedFilters.creditsMax.trim() || undefined,
    profileMin: appliedFilters.profileMin.trim() || undefined,
    profileMax: appliedFilters.profileMax.trim() || undefined,
    sortBy,
    sortDir,
  });

  const load = async (nextPage = page) => {
    setLoading(true);
    setError(null);
    try {
      const res = await listProfessionals({
        page: nextPage,
        perPage,
        ...listFilterParams(),
      });
      setRows(res.data);
      setMeta(res.meta);
      setPage(res.meta.page);
      if (res.counts) {
        setCounts(res.counts);
      }
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not load professionals.');
    } finally {
      setLoading(false);
      setHasLoaded(true);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    setError(null);
    try {
      const blob = await exportProfessionalsCsv(listFilterParams());
      const stamp = new Date().toISOString().slice(0, 10);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `professionals-export-${stamp}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not export professionals.');
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    void load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQ, perPage, appliedFilters, sortBy, sortDir]);

  useEffect(() => {
    clearSelection();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQ, appliedFilters, sortBy, sortDir]);

  useEffect(() => {
    setOpenFilter(null);
  }, [isMdUp]);

  const pageIds = useMemo(() => rows.map(row => String(row.id)), [rows]);
  const selectedOnPage = useMemo(
    () => pageIds.filter(id => selectedIds.has(id)),
    [pageIds, selectedIds],
  );
  const allPageSelected =
    pageIds.length > 0 && selectedOnPage.length === pageIds.length;
  const somePageSelected =
    selectedOnPage.length > 0 && selectedOnPage.length < pageIds.length;
  const selectedCount = selectedIds.size;
  const selectedList = useMemo(() => [...selectedIds], [selectedIds]);

  const {showSuspend, showUnsuspend} = useMemo(() => {
    let suspend = false;
    let unsuspend = false;
    for (const id of selectedList) {
      const flags = selectedFlags[id];
      if (!flags || flags.deleted) continue;
      if (flags.suspended) unsuspend = true;
      else suspend = true;
      if (suspend && unsuspend) break;
    }
    return {showSuspend: suspend, showUnsuspend: unsuspend};
  }, [selectedList, selectedFlags]);

  const toggleSelectAllPage = () => {
    if (allPageSelected) {
      const nextIds = new Set(selectedIds);
      const nextFlags = {...selectedFlags};
      for (const id of pageIds) {
        nextIds.delete(id);
        delete nextFlags[id];
      }
      setSelectedIds(nextIds);
      setSelectedFlags(nextFlags);
      return;
    }

    const nextIds = new Set(selectedIds);
    const nextFlags = {...selectedFlags};
    for (const row of rows) {
      const id = String(row.id);
      if (nextIds.has(id)) {
        nextFlags[id] = accountFlags(row);
        continue;
      }
      if (nextIds.size >= MAX_BULK_IDS) continue;
      nextIds.add(id);
      nextFlags[id] = accountFlags(row);
    }
    setSelectedIds(nextIds);
    setSelectedFlags(nextFlags);
  };

  const toggleSelectOne = (id: string, row: ProfessionalSummary) => {
    const removing = selectedIds.has(id);
    if (!removing && selectedIds.size >= MAX_BULK_IDS) return;

    setSelectedIds(prev => {
      const next = new Set(prev);
      if (removing) next.delete(id);
      else next.add(id);
      return next;
    });
    setSelectedFlags(prev => {
      const next = {...prev};
      if (removing) delete next[id];
      else next[id] = accountFlags(row);
      return next;
    });
  };

  const runBulkAction = async () => {
    if (!pendingBulk || selectedList.length === 0) return;
    setBulkActing(true);
    setError(null);
    try {
      const result = await bulkUpdateProfessionals(selectedList, pendingBulk);
      if (result.failed.length > 0 && result.updated === 0) {
        setError(
          result.failed[0]?.message ??
            `Could not ${pendingBulk} the selected professionals.`,
        );
      } else if (result.failed.length > 0) {
        setError(
          `Updated ${result.updated}; ${result.failed.length} failed (e.g. deleted accounts).`,
        );
      }
      clearSelection();
      setPendingBulk(null);
      await load(page);
    } catch (err) {
      setError(
        isApiError(err)
          ? err.message
          : 'Could not update the selected professionals.',
      );
      setPendingBulk(null);
    } finally {
      setBulkActing(false);
    }
  };

  const exportSelectedCsv = async () => {
    if (selectedList.length === 0) return;
    setExporting(true);
    setError(null);
    try {
      const blob = await exportProfessionalsCsv({ids: selectedList});
      const stamp = new Date().toISOString().slice(0, 10);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `professionals-selected-${stamp}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not export selected professionals.');
    } finally {
      setExporting(false);
    }
  };

  const serviceOptions = useMemo(
    () => services.map(s => ({value: String(s.id), label: s.name})),
    [services],
  );

  const verificationOptions = [
    {value: 'none', label: 'Not submitted'},
    {value: 'pending', label: 'In review'},
    {value: 'verified', label: 'Verified'},
    {value: 'rejected', label: 'Rejected'},
  ];

  const accountStatusOptions = [
    {value: 'active', label: 'Active'},
    {value: 'suspended', label: 'Suspended'},
    {value: 'deleted', label: 'Deleted'},
  ];

  const header = (key: FilterColumnKey, label: string, body: ReactNode) => {
    const sortKey = COLUMN_SORT_BY[key];
    return (
      <ExcelColumnFilter
        label={label}
        active={isColumnActive(appliedFilters, key)}
        sortDirection={sortBy === sortKey ? sortDir : null}
        open={openFilter === key}
        onOpenChange={next => {
          if (next) openColumnMenu(key);
          else closeColumnMenu();
        }}
        onClear={() => clearOneColumn(key)}
        onApply={applyColumnDraft}
        onSortAsc={() => applySort(key, 'asc')}
        onSortDesc={() => applySort(key, 'desc')}
        sortAscLabel="Ascending"
        sortDescLabel="Descending">
        {body}
      </ExcelColumnFilter>
    );
  };

  const columns = [
    <label
      key="select"
      className="inline-flex cursor-pointer items-center gap-2"
      title={
        selectedCount >= MAX_BULK_IDS && !allPageSelected
          ? `Selection limited to ${MAX_BULK_IDS}`
          : 'Select page'
      }>
      <input
        type="checkbox"
        className="size-4 rounded border-border"
        checked={allPageSelected}
        ref={el => {
          if (el) el.indeterminate = somePageSelected;
        }}
        onChange={toggleSelectAllPage}
        aria-label="Select all on this page"
      />
    </label>,
    header(
      'id',
      'ID',
      <ExcelFilterTextField
        value={draftFilters.id}
        onChange={v => patchDraft('id', v)}
        placeholder="Equals…"
        autoFocus
      />,
    ),
    header(
      'name',
      'Name',
      <ExcelFilterTextField
        value={draftFilters.name}
        onChange={v => patchDraft('name', v)}
        placeholder="Contains…"
        autoFocus
      />,
    ),
    header(
      'contact',
      'Contact',
      <>
        <ExcelFilterTextField
          label="Email"
          value={draftFilters.email}
          onChange={v => patchDraft('email', v)}
          placeholder="Contains…"
          autoFocus
        />
        <ExcelFilterTextField
          label="Number"
          value={draftFilters.phone}
          onChange={v => patchDraft('phone', v)}
          placeholder="Contains…"
        />
      </>,
    ),
    header(
      'serviceIds',
      'Services',
      <ExcelFilterMultiSelect
        values={draftFilters.serviceIds}
        onChange={v => commitMultiSelect('serviceIds', v)}
        options={serviceOptions}
        searchPlaceholder="Search services…"
      />,
    ),
    header(
      'location',
      'Location',
      <ExcelFilterTextField
        value={draftFilters.location}
        onChange={v => patchDraft('location', v)}
        placeholder="Contains…"
        autoFocus
      />,
    ),
    header(
      'joined',
      'Joined',
      <>
        <ExcelFilterTextField
          type="date"
          label="From"
          value={draftFilters.createdFrom}
          onChange={v => patchDraft('createdFrom', v)}
        />
        <ExcelFilterTextField
          type="date"
          label="To"
          value={draftFilters.createdTo}
          onChange={v => patchDraft('createdTo', v)}
        />
      </>,
    ),
    header(
      'verificationStatuses',
      'Verification',
      <ExcelFilterMultiSelect
        values={draftFilters.verificationStatuses}
        onChange={v => commitMultiSelect('verificationStatuses', v)}
        options={verificationOptions}
      />,
    ),
    header(
      'accountStatuses',
      'Status',
      <ExcelFilterMultiSelect
        values={draftFilters.accountStatuses}
        onChange={v => commitMultiSelect('accountStatuses', v)}
        options={accountStatusOptions}
      />,
    ),
    header(
      'credits',
      'Credits',
      <>
        <ExcelFilterTextField
          type="number"
          label="Min"
          value={draftFilters.creditsMin}
          onChange={v => patchDraft('creditsMin', v)}
          placeholder="0"
        />
        <ExcelFilterTextField
          type="number"
          label="Max"
          value={draftFilters.creditsMax}
          onChange={v => patchDraft('creditsMax', v)}
          placeholder="∞"
        />
      </>,
    ),
    header(
      'profile',
      'Profile',
      <>
        <ExcelFilterTextField
          type="number"
          label="Min %"
          value={draftFilters.profileMin}
          onChange={v => patchDraft('profileMin', v)}
          placeholder="0"
        />
        <ExcelFilterTextField
          type="number"
          label="Max %"
          value={draftFilters.profileMax}
          onChange={v => patchDraft('profileMax', v)}
          placeholder="100"
        />
      </>,
    ),
    '',
  ];

  if (!hasLoaded && loading) {
    return <LoadingState label="Loading professionals..." />;
  }

  if (!hasLoaded && error) {
    return <ErrorState body={error} onRetry={() => void load()} />;
  }

  const filterChips = activeFilterChips(appliedFilters, serviceOptions);

  return (
    <>
      <PageHeader
        title="Professionals"
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={exporting || loading}
              onClick={() => void exportCsv()}>
              <Download className="size-3.5" strokeWidth={1.8} />
              {exporting ? 'Exporting…' : 'Export CSV'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
              Refresh
            </Button>
          </>
        }
      />

      {error ? <ErrorState body={error} onRetry={() => void load()} /> : null}

      <FilterBar>
        <label className="flex w-full min-w-0 items-center gap-2 text-sm text-muted-foreground sm:w-auto">
          <span className="whitespace-nowrap font-medium">Status</span>
          <select
            aria-label="Filter by account status"
            className="h-9 w-full min-w-0 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground outline-none focus:border-primary sm:w-auto sm:min-w-[11rem]"
            value={
              appliedFilters.accountStatuses.length === 1
                ? appliedFilters.accountStatuses[0]
                : appliedFilters.accountStatuses.length > 1
                  ? '__multiple__'
                  : ''
            }
            onChange={e => {
              const value = e.target.value;
              if (value === '' || value === '__multiple__') {
                setAccountFilterBar('all');
                return;
              }
              setAccountFilterBar(value as AccountFilter);
            }}>
            <option value="">All ({counts.all ?? 0})</option>
            {appliedFilters.accountStatuses.length > 1 ? (
              <option value="__multiple__">
                Multiple ({appliedFilters.accountStatuses.length})
              </option>
            ) : null}
            <option value="active">Active ({counts.active ?? 0})</option>
            <option value="suspended">Suspended ({counts.suspended ?? 0})</option>
            <option value="deleted">Deleted ({counts.deleted ?? 0})</option>
          </select>
        </label>
        <SearchField value={query} onChange={setQuery} />
      </FilterBar>

      {filterChips.length > 0 ? (
        <div className="mb-4 flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Active filters:</span>
          {filterChips.map(chip => (
            <button
              key={chip.key}
              type="button"
              onClick={() => clearOneColumn(chip.key)}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs text-foreground hover:border-primary hover:text-primary"
              title={`Remove ${COLUMN_CHIP_LABELS[chip.key]} filter`}>
              <span className="truncate">{chip.text}</span>
              <span aria-hidden className="text-muted-foreground">
                ×
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={clearColumnFilters}
            className="text-xs font-medium text-primary hover:underline">
            Clear all filters
          </button>
        </div>
      ) : null}

      {selectedCount > 0 ? (
        <div className="mb-4 flex min-w-0 flex-wrap items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2.5">
          <span className="text-sm font-medium text-foreground">
            {selectedCount} selected
            {selectedCount >= MAX_BULK_IDS ? (
              <span className="ms-1 text-xs font-normal text-muted-foreground">
                (max {MAX_BULK_IDS})
              </span>
            ) : null}
          </span>
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={exporting || bulkActing}
              onClick={() => void exportSelectedCsv()}>
              <Download className="size-3.5" strokeWidth={1.8} />
              {exporting ? 'Exporting…' : 'Export selected'}
            </Button>
            {canWrite && showSuspend ? (
              <Button
                variant="outline"
                size="sm"
                disabled={bulkActing}
                onClick={() => setPendingBulk('suspend')}>
                Suspend
              </Button>
            ) : null}
            {canWrite && showUnsuspend ? (
              <Button
                variant="outline"
                size="sm"
                disabled={bulkActing}
                onClick={() => setPendingBulk('unsuspend')}>
                Unsuspend
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              disabled={bulkActing}
              onClick={clearSelection}>
              Clear
            </Button>
          </div>
        </div>
      ) : null}

      {!isMdUp ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-border bg-card px-3 py-2.5 shadow-sm">
            {columns.map((column, index) =>
              typeof column === 'string' ? null : (
                <div key={index} className="shrink-0">
                  {column}
                </div>
              ),
            )}
          </div>
          {loading && rows.length === 0 ? (
            <Card className="py-8 text-center text-sm text-muted-foreground">Searching…</Card>
          ) : rows.length === 0 ? (
            <EmptyState
              title="No professionals match"
              body="Try another filter or clear the column filters."
            />
          ) : (
            <div className="space-y-3">
              {rows.map(row => {
                const rowId = String(row.id);
                const isSelected = selectedIds.has(rowId);
                return (
                  <ProfessionalCard
                    key={row.id}
                    row={row}
                    isSelected={isSelected}
                    selectionDisabled={!isSelected && selectedCount >= MAX_BULK_IDS}
                    onToggle={() => toggleSelectOne(rowId, row)}
                  />
                );
              })}
            </div>
          )}
          <PaginationBar
            variant="standalone"
            meta={meta}
            disabled={loading}
            onPageChange={next => void load(next)}
            onPerPageChange={next => {
              setPage(1);
              setPerPage(next);
            }}
          />
        </>
      ) : (
      <DataTable
        columns={columns}
        pagination={
          <PaginationBar
            variant="embedded"
            meta={meta}
            disabled={loading}
            onPageChange={next => void load(next)}
            onPerPageChange={next => {
              setPage(1);
              setPerPage(next);
            }}
          />
        }>
        {loading && rows.length === 0 ? (
          <tr>
            <td colSpan={12} className="px-4 py-8 text-center text-sm text-muted-foreground">
              Searching…
            </td>
          </tr>
        ) : rows.length === 0 ? (
          <tr>
            <td colSpan={12} className="px-4 py-6">
              <EmptyState
                title="No professionals match"
                body="Try another filter or clear the column filters."
              />
            </td>
          </tr>
        ) : (
          rows.map(row => {
            const pct = completionPercent(row.profileCompletion);
            const serviceNames = servicesList(row);
            const joined = formatJoined(row.createdAt);
            const location = row.location?.trim();
            const status = accountStatus(row);
            const rowId = String(row.id);
            const isSelected = selectedIds.has(rowId);
            return (
              <tr key={row.id} className="border-b border-border last:border-0">
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    className="size-4 rounded border-border"
                    checked={isSelected}
                    disabled={!isSelected && selectedCount >= MAX_BULK_IDS}
                    onChange={() => toggleSelectOne(rowId, row)}
                    aria-label={`Select ${row.name}`}
                  />
                </td>
                <td className="px-4 py-3 font-medium tabular-nums text-foreground">
                  {row.id}
                </td>
                <td className="px-4 py-3 font-medium text-foreground">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{row.name}</span>
                    {row.isFoundingProfessional ? <FoundingCrown /> : null}
                  </div>
                </td>
                <td className="px-4 py-3">
                  {contactCell(
                    row.email,
                    Boolean(row.emailVerified),
                    row.phone,
                    Boolean(row.phoneVerified),
                  )}
                </td>
                <td className="px-4 py-3">
                  {serviceNames.length > 0 ? (
                    <div className="flex flex-col items-start gap-1">
                      {serviceNames.map(name => (
                        <Badge key={name} tone="primary">
                          {name}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {location ? (
                    <span className="text-sm text-foreground">{location}</span>
                  ) : (
                    <span className="text-sm text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {joined ? (
                    <div>
                      <div className="text-sm text-foreground">{joined.date}</div>
                      <div className="text-xs text-muted-foreground">{joined.time}</div>
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <Badge tone={verificationTone(row.verificationStatus)}>
                    {verificationLabels[row.verificationStatus]}
                  </Badge>
                </td>
                <td className="px-4 py-3">
                  <Badge tone={accountStatusTone(status)}>
                    {accountStatusLabels[status]}
                  </Badge>
                </td>
                <td className="px-4 py-3 font-medium tabular-nums text-foreground">
                  {row.credits}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{width: `${pct}%`}}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground">{pct}%</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-end">
                  <Link
                    href={`/professionals/${row.id}`}
                    className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                    View
                    <ChevronRight size={16} />
                  </Link>
                </td>
              </tr>
            );
          })
        )}
      </DataTable>
      )}

      <ConfirmDialog
        open={pendingBulk !== null}
        title={
          pendingBulk
            ? `${BULK_ACTION_COPY[pendingBulk].title} (${selectedCount})`
            : ''
        }
        body={pendingBulk ? BULK_ACTION_COPY[pendingBulk].body : ''}
        confirmLabel={
          pendingBulk ? BULK_ACTION_COPY[pendingBulk].confirmLabel : 'Confirm'
        }
        destructive={pendingBulk ? BULK_ACTION_COPY[pendingBulk].destructive : false}
        onClose={() => {
          if (!bulkActing) setPendingBulk(null);
        }}
        onConfirm={() => void runBulkAction()}
      />
    </>
  );
}
