'use client';

import Link from 'next/link';
import {useEffect, useState} from 'react';
import {ChevronRight} from 'lucide-react';
import {isApiError, listClients, type ClientSummary} from '@/api';
import {Badge} from '@/components/ui/Badge';
import {Button} from '@/components/ui/Button';
import {Card} from '@/components/ui/Card';
import {DataTable, FilterBar} from '@/components/ui/DataTable';
import {EmptyState} from '@/components/ui/EmptyState';
import {ErrorState} from '@/components/ui/ErrorState';
import {LoadingState} from '@/components/ui/LoadingState';
import {PageHeader} from '@/components/ui/PageHeader';
import {PaginationBar} from '@/components/ui/PaginationBar';
import {SearchField} from '@/components/ui/SearchField';
import {dobWithBandParts} from '@/lib/age-display';
import {
  DEFAULT_PER_PAGE,
  emptyPaginationMeta,
  type PaginationMeta,
} from '@/lib/pagination';
import {completionPercent} from '@/lib/professional-utils';

type Filter = 'all' | 'active' | 'suspended' | 'deleted';

type AccountStatus = 'deleted' | 'suspended' | 'active';

function accountStatus(row: ClientSummary): AccountStatus {
  if (row.deletedAt) return 'deleted';
  if (row.suspended) return 'suspended';
  return 'active';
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

function contactCell(
  email: string,
  emailVerified: boolean,
  phone: string,
  phoneVerified: boolean,
) {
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

function ClientCard({row}: {row: ClientSummary}) {
  const pct = completionPercent(row.profileCompletion);
  const status = accountStatus(row);
  const birth = dobWithBandParts(row.birthDate);

  return (
    <Card className="p-4 sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 break-words font-medium text-foreground">{row.name}</span>
        <Link
          href={`/clients/${row.id}`}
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
        <dt className="text-muted-foreground">Birth date</dt>
        <dd className="text-end text-foreground">
          {birth ? (
            <>
              <div>{birth.date}</div>
              {birth.band ? (
                <div className="text-xs text-muted-foreground">{birth.band}</div>
              ) : null}
            </>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </dd>
        <dt className="text-muted-foreground">Status</dt>
        <dd className="text-end">
          <Badge tone={accountStatusTone(status)}>{accountStatusLabels[status]}</Badge>
        </dd>
        <dt className="text-muted-foreground">Profile</dt>
        <dd className="flex items-center justify-end gap-2">
          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{width: `${pct}%`}} />
          </div>
          <span className="text-xs text-muted-foreground">{pct}%</span>
        </dd>
      </dl>
    </Card>
  );
}

export function ClientsScreen() {
  const isMdUp = useIsMdUp();
  const [rows, setRows] = useState<ClientSummary[]>([]);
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
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [hasLoaded, setHasLoaded] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(query.trim()), 400);
    return () => window.clearTimeout(timer);
  }, [query]);

  const load = async (nextPage = page, nextFilter = filter) => {
    setLoading(true);
    setError(null);
    try {
      const res = await listClients({
        page: nextPage,
        perPage,
        q: debouncedQ || undefined,
        filter: nextFilter === 'all' ? undefined : nextFilter,
      });
      setRows(res.data);
      setMeta(res.meta);
      setPage(res.meta.page);
      if (res.counts) {
        setCounts(res.counts);
      }
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not load clients.');
    } finally {
      setLoading(false);
      setHasLoaded(true);
    }
  };

  useEffect(() => {
    void load(1, filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQ, filter, perPage]);

  if (!hasLoaded && loading) {
    return <LoadingState label="Loading clients..." />;
  }

  if (!hasLoaded && error) {
    return <ErrorState body={error} onRetry={() => void load()} />;
  }

  return (
    <>
      <PageHeader
        title="Clients"
        actions={
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            Refresh
          </Button>
        }
      />

      {error ? <ErrorState body={error} onRetry={() => void load()} /> : null}

      <FilterBar>
        {(
          [
            ['all', 'All'],
            ['active', 'Active'],
            ['suspended', 'Suspended'],
            ['deleted', 'Deleted'],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            variant={filter === key ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setFilter(key)}>
            {label} ({counts[key] ?? 0})
          </Button>
        ))}
        <SearchField value={query} onChange={setQuery} />
      </FilterBar>

      {loading && rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Searching…</p>
      ) : rows.length === 0 ? (
        <EmptyState title="No clients match" body="Try another filter or clear the search box." />
      ) : (
        !isMdUp ? (
          <>
            <div className="space-y-3">
              {rows.map(row => (
                <ClientCard key={row.id} row={row} />
              ))}
            </div>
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
          columns={[
            'ID',
            'Name',
            'Contact',
            'Birth date',
            'Status',
            'Profile',
            '',
          ]}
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
          {rows.map(row => {
            const pct = completionPercent(row.profileCompletion);
            const status = accountStatus(row);
            return (
              <tr key={row.id} className="border-b border-border last:border-0">
                <td className="px-4 py-3 font-medium tabular-nums text-foreground">
                  {row.id}
                </td>
                <td className="px-4 py-3 font-medium text-foreground">{row.name}</td>
                <td className="px-4 py-3">
                  {contactCell(
                    row.email,
                    Boolean(row.emailVerified),
                    row.phone,
                    Boolean(row.phoneVerified),
                  )}
                </td>
                <td className="px-4 py-3">
                  {(() => {
                    const parts = dobWithBandParts(row.birthDate);
                    if (!parts) {
                      return <span className="text-sm text-muted-foreground">—</span>;
                    }
                    return (
                      <div>
                        <div className="text-sm text-foreground">{parts.date}</div>
                        {parts.band ? (
                          <div className="text-xs text-muted-foreground">{parts.band}</div>
                        ) : null}
                      </div>
                    );
                  })()}
                </td>
                <td className="px-4 py-3">
                  <Badge tone={accountStatusTone(status)}>
                    {accountStatusLabels[status]}
                  </Badge>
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
                    href={`/clients/${row.id}`}
                    className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                    View
                    <ChevronRight size={16} />
                  </Link>
                </td>
              </tr>
            );
          })}
        </DataTable>
        )
      )}
    </>
  );
}
