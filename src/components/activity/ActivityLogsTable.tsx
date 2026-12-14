'use client';

import Link from 'next/link';
import {useEffect, useMemo, useState, type ReactNode} from 'react';
import {
  isApiError,
  listActivityLogs,
  listClientActivityLogs,
  listLeadActivityLogs,
  listProfessionalActivityLogs,
  type ActivityLogEntry,
} from '@/api';
import {
  ExcelColumnFilter,
  ExcelFilterMultiSelect,
  ExcelFilterSelectField,
  ExcelFilterTextField,
} from '@/components/ui/ExcelColumnFilter';
import {Card} from '@/components/ui/Card';
import {DataTable} from '@/components/ui/DataTable';
import {ErrorState} from '@/components/ui/ErrorState';
import {PaginationBar} from '@/components/ui/PaginationBar';
import {
  ACTIVITY_ACTOR_KIND_OPTIONS,
  ACTIVITY_EVENT_FILTER_OPTIONS,
  activityActorHref,
  activityActorKindLabel,
  activityActorLabel,
  activityEntityHref,
  activityEntityTypeLabel,
  activityEventLabel,
  activitySummary,
  formatActivityWhenParts,
  resolveActivityActorKind,
} from '@/lib/activity-utils';
import {
  DEFAULT_PER_PAGE,
  emptyPaginationMeta,
  type PaginationMeta,
} from '@/lib/pagination';

export type ActivityLogsTableScope =
  | {kind: 'global'}
  | {kind: 'client'; id: string}
  | {kind: 'coach'; id: string}
  | {kind: 'lead'; id: string};

type ColumnKey = 'id' | 'when' | 'type' | 'event' | 'actor' | 'entities';

type Filters = {
  id: string;
  events: string[];
  actorKind: string;
  actorName: string;
  actorId: string;
  entityType: string;
  entityId: string;
  from: string;
  to: string;
};

const EMPTY_FILTERS: Filters = {
  id: '',
  events: [],
  actorKind: '',
  actorName: '',
  actorId: '',
  entityType: '',
  entityId: '',
  from: '',
  to: '',
};

const TYPE_FILTER_OPTIONS = [
  {value: '', label: 'Any'},
  ...ACTIVITY_ACTOR_KIND_OPTIONS,
];

/** Send YYYY-MM-DD for date filters; API expands to day start/end. */
function dateFilterValue(local: string) {
  const trimmed = local.trim();
  if (!trimmed) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toISOString().slice(0, 10);
}

function ActivityEntityList({row}: {row: ActivityLogEntry}) {
  if (row.entities.length === 0) return <>—</>;

  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
      {row.entities.map((entity, index) => {
        const href = activityEntityHref(entity, row.entities);
        const typeLabel = activityEntityTypeLabel(entity.type);
        const key = `${entity.type}:${entity.id}`;
        return (
          <span key={key} className="inline-flex items-center gap-1">
            {index > 0 ? <span className="text-muted-foreground/50">·</span> : null}
            <span>
              {typeLabel}{' '}
              {href ? (
                <Link href={href} className="text-primary hover:underline">
                  #{entity.id}
                </Link>
              ) : (
                <span>#{entity.id}</span>
              )}
            </span>
          </span>
        );
      })}
    </div>
  );
}

function ActivityLogCard({row}: {row: ActivityLogEntry}) {
  const when = formatActivityWhenParts(row.occurredAt);
  const kind = resolveActivityActorKind(row);
  const actorHref = activityActorHref(row);
  const actorName = activityActorLabel(row);
  const details = activitySummary(row);

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{activityEventLabel(row.event)}</p>
          <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
            {when ? (
              <>
                <span className="text-foreground">{when.absolute}</span>
                <span className="text-muted-foreground/80"> · {when.relative}</span>
              </>
            ) : (
              '—'
            )}
          </p>
        </div>
        <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
          #{row.id}
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Actor</dt>
        <dd className="min-w-0 text-end text-foreground">
          {actorHref && actorName !== '—' ? (
            <Link href={actorHref} className="font-medium text-primary hover:underline">
              {actorName}
            </Link>
          ) : (
            <span>{actorName}</span>
          )}
        </dd>
        <dt className="text-muted-foreground">Actor type</dt>
        <dd className="text-end text-foreground">{activityActorKindLabel(kind)}</dd>
        <dt className="text-muted-foreground">Entities</dt>
        <dd className="min-w-0 text-end text-muted-foreground">
          <div className="flex justify-end">
            <ActivityEntityList row={row} />
          </div>
        </dd>
      </dl>
      <p className="mt-3 border-t border-border pt-3 text-sm text-muted-foreground">{details}</p>
    </Card>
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

function isColumnActive(filters: Filters, key: ColumnKey) {
  if (key === 'id') return Boolean(filters.id.trim());
  if (key === 'when') return Boolean(filters.from || filters.to);
  if (key === 'type') return Boolean(filters.actorKind);
  if (key === 'event') return filters.events.length > 0;
  if (key === 'actor') {
    return Boolean(filters.actorName.trim() || filters.actorId.trim());
  }
  return Boolean(filters.entityType.trim() || filters.entityId.trim());
}

function clearedColumn(key: ColumnKey): Partial<Filters> {
  if (key === 'id') return {id: ''};
  if (key === 'when') return {from: '', to: ''};
  if (key === 'type') return {actorKind: ''};
  if (key === 'event') return {events: []};
  if (key === 'actor') return {actorName: '', actorId: ''};
  return {entityType: '', entityId: ''};
}

function pickColumn(filters: Filters, key: ColumnKey): Partial<Filters> {
  if (key === 'id') return {id: filters.id};
  if (key === 'when') return {from: filters.from, to: filters.to};
  if (key === 'type') return {actorKind: filters.actorKind};
  if (key === 'event') return {events: filters.events};
  if (key === 'actor') return {actorName: filters.actorName, actorId: filters.actorId};
  return {entityType: filters.entityType, entityId: filters.entityId};
}

async function fetchRows(
  scope: ActivityLogsTableScope,
  page: number,
  perPage: number,
  filters: Filters,
) {
  const params = {
    page,
    perPage,
    id: filters.id.trim() || undefined,
    events: filters.events.length ? filters.events : undefined,
    actorKind: filters.actorKind || undefined,
    actorName: filters.actorName.trim() || undefined,
    actorId: filters.actorId.trim() || undefined,
    entityType: filters.entityType.trim() || undefined,
    entityId: filters.entityId.trim() || undefined,
    from: dateFilterValue(filters.from),
    to: dateFilterValue(filters.to),
  };
  if (scope.kind === 'client') return listClientActivityLogs(scope.id, params);
  if (scope.kind === 'coach') return listProfessionalActivityLogs(scope.id, params);
  if (scope.kind === 'lead') return listLeadActivityLogs(scope.id, params);
  return listActivityLogs(params);
}

type Props = {
  scope: ActivityLogsTableScope;
  /** When true, hide entity-type filters (scope already pins entity). */
  compactFilters?: boolean;
};

export function ActivityLogsTable({scope, compactFilters = false}: Props) {
  const isMdUp = useIsMdUp();
  const [rows, setRows] = useState<ActivityLogEntry[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>(emptyPaginationMeta());
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(DEFAULT_PER_PAGE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  const [applied, setApplied] = useState<Filters>(EMPTY_FILTERS);
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [openColumn, setOpenColumn] = useState<ColumnKey | null>(null);

  const scopeKey = scope.kind === 'global' ? 'global' : `${scope.kind}:${scope.id}`;

  const load = async (nextPage = page, filters = applied) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchRows(scope, nextPage, perPage, filters);
      setRows(res.data);
      setMeta(res.meta);
      setPage(res.meta.page);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not load activity.');
    } finally {
      setLoading(false);
      setHasLoaded(true);
    }
  };

  useEffect(() => {
    setOpenColumn(null);
  }, [isMdUp]);

  useEffect(() => {
    setApplied(EMPTY_FILTERS);
    setDraft(EMPTY_FILTERS);
    setPage(1);
    void load(1, EMPTY_FILTERS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, perPage]);

  const patchDraft = <K extends keyof Filters>(key: K, value: Filters[K]) => {
    setDraft(prev => ({...prev, [key]: value}));
  };

  const applyColumn = (key: ColumnKey) => {
    const next = {...applied, ...pickColumn(draft, key)};
    setApplied(next);
    setOpenColumn(null);
    setPage(1);
    void load(1, next);
  };

  const clearColumn = (key: ColumnKey) => {
    const next = {...applied, ...clearedColumn(key)};
    setApplied(next);
    setDraft(prev => ({...prev, ...clearedColumn(key)}));
    setOpenColumn(null);
    setPage(1);
    void load(1, next);
  };

  const openMenu = (key: ColumnKey, open: boolean) => {
    if (open) {
      setDraft(applied);
      setOpenColumn(key);
    } else {
      setOpenColumn(null);
    }
  };

  const header = (key: ColumnKey, label: string, children: ReactNode) => (
    <ExcelColumnFilter
      label={label}
      active={isColumnActive(applied, key)}
      open={openColumn === key}
      onOpenChange={open => openMenu(key, open)}
      onApply={() => applyColumn(key)}
      onClear={() => clearColumn(key)}>
      {children}
    </ExcelColumnFilter>
  );

  const columns = useMemo(() => {
    const cols: ReactNode[] = [
      header(
        'id',
        'ID',
        <ExcelFilterTextField
          label="Activity ID"
          value={draft.id}
          onChange={v => patchDraft('id', v)}
          placeholder="e.g. 42"
        />,
      ),
      header(
        'when',
        'When',
        <>
          <ExcelFilterTextField
            type="date"
            label="From"
            value={draft.from}
            onChange={v => patchDraft('from', v)}
          />
          <ExcelFilterTextField
            type="date"
            label="To"
            value={draft.to}
            onChange={v => patchDraft('to', v)}
          />
        </>,
      ),
      header(
        'event',
        'Event',
        <ExcelFilterMultiSelect
          values={draft.events}
          onChange={v => patchDraft('events', v)}
          options={ACTIVITY_EVENT_FILTER_OPTIONS}
        />,
      ),
      header(
        'actor',
        'Actor',
        <>
          <ExcelFilterTextField
            label="Name"
            value={draft.actorName}
            onChange={v => patchDraft('actorName', v)}
            placeholder="Search name"
          />
          <ExcelFilterTextField
            label="ID"
            value={draft.actorId}
            onChange={v => patchDraft('actorId', v)}
            placeholder="Actor ID"
          />
        </>,
      ),
      header(
        'type',
        'Actor Type',
        <ExcelFilterSelectField
          label="Actor type"
          value={draft.actorKind}
          onChange={v => patchDraft('actorKind', v)}
          options={TYPE_FILTER_OPTIONS}
        />,
      ),
    ];
    if (!compactFilters) {
      cols.push(
        header(
          'entities',
          'Entities',
          <>
            <ExcelFilterTextField
              label="Type"
              value={draft.entityType}
              onChange={v => patchDraft('entityType', v)}
              placeholder="lead, client, coach…"
            />
            <ExcelFilterTextField
              label="ID"
              value={draft.entityId}
              onChange={v => patchDraft('entityId', v)}
              placeholder="Entity ID"
            />
          </>,
        ),
      );
    } else {
      cols.push('Entities');
    }
    cols.push('Details');
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applied, draft, openColumn, compactFilters]);

  const colSpan = columns.length;
  const showSpinner = loading && rows.length === 0;
  const showEmpty = !loading && rows.length === 0;
  const pagination =
    rows.length > 0 || meta.total > 0 ? (
      <PaginationBar
        variant={isMdUp ? 'embedded' : 'standalone'}
        meta={meta}
        disabled={loading}
        onPageChange={next => void load(next)}
        onPerPageChange={next => {
          setPage(1);
          setPerPage(next);
        }}
      />
    ) : undefined;

  const errorBanner = error ? (
    <div className="mb-3">
      <ErrorState body={error} onRetry={() => void load(hasLoaded ? page : 1)} />
    </div>
  ) : null;

  if (!isMdUp) {
    return (
      <>
        {errorBanner}
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-border bg-card px-3 py-2.5 shadow-sm">
          {columns.map((column, index) =>
            typeof column === 'string' ? null : (
              <div key={index} className="shrink-0">
                {column}
              </div>
            ),
          )}
        </div>
        {showSpinner ? (
          <Card className="py-10 text-center">
            <div className="inline-flex items-center gap-3 text-sm text-muted-foreground">
              <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-border border-t-primary" />
              Loading activity…
            </div>
          </Card>
        ) : showEmpty ? (
          <Card className="whitespace-normal py-10 text-center text-sm text-muted-foreground">
            No activity found. Try widening column filters or wait for new events.
          </Card>
        ) : (
          <div className="space-y-3">
            {rows.map(row => (
              <ActivityLogCard key={row.id} row={row} />
            ))}
          </div>
        )}
        {pagination}
      </>
    );
  }

  return (
    <>
      {errorBanner}
      <DataTable columns={columns} pagination={pagination}>
        {showSpinner ? (
          <tr>
            <td colSpan={colSpan} className="px-4 py-10 text-center">
              <div className="inline-flex items-center gap-3 text-sm text-muted-foreground">
                <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-border border-t-primary" />
                Loading activity…
              </div>
            </td>
          </tr>
        ) : showEmpty ? (
          <tr>
            <td
              colSpan={colSpan}
              className="whitespace-normal px-4 py-10 text-center text-sm text-muted-foreground">
              No activity found. Try widening column filters or wait for new events.
            </td>
          </tr>
        ) : (
          rows.map(row => {
            const when = formatActivityWhenParts(row.occurredAt);
            const kind = resolveActivityActorKind(row);
            const actorHref = activityActorHref(row);
            const actorName = activityActorLabel(row);
            const details = activitySummary(row);
            return (
              <tr key={row.id} className="border-b border-border last:border-0">
                <td className="px-4 py-3 align-top text-sm font-medium tabular-nums text-foreground">
                  {row.id}
                </td>
                <td className="px-4 py-3 align-top text-sm text-muted-foreground">
                  {when ? (
                    <div className="leading-snug">
                      <div className="text-foreground">{when.absolute}</div>
                      <div className="text-xs text-muted-foreground/80">{when.relative}</div>
                    </div>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="whitespace-normal px-4 py-3 align-top text-sm font-medium text-foreground">
                  {activityEventLabel(row.event)}
                </td>
                <td className="px-4 py-3 align-top text-sm text-foreground">
                  {actorHref && actorName !== '—' ? (
                    <Link href={actorHref} className="font-medium text-primary hover:underline">
                      {actorName}
                    </Link>
                  ) : (
                    <span>{actorName}</span>
                  )}
                </td>
                <td className="px-4 py-3 align-top text-sm text-foreground">
                  {activityActorKindLabel(kind)}
                </td>
                <td className="whitespace-normal px-4 py-3 align-top text-sm text-muted-foreground">
                  <ActivityEntityList row={row} />
                </td>
                <td className="max-w-[18rem] whitespace-normal px-4 py-3 align-top text-sm text-muted-foreground">
                  {details}
                </td>
              </tr>
            );
          })
        )}
      </DataTable>
    </>
  );
}
