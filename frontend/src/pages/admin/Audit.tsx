import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import type { AuditLogItem, Paged } from '../../lib/types';
import { EmptyState, ErrorState, PageHeader, PaginationBar, SkeletonList, errorMessageFor } from '../../components/ui';

function metadataSummary(metadata: unknown): string {
  if (metadata === null || metadata === undefined) return '';
  if (typeof metadata === 'string') return metadata;
  if (typeof metadata === 'object') {
    const entries = Object.entries(metadata as Record<string, unknown>).filter(([, value]) => value !== null && value !== undefined && value !== '');
    return entries.map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`).join(' · ');
  }
  return String(metadata);
}

export default function AdminAuditPage() {
  const { t, i18n } = useTranslation(['admin', 'staff', 'common']);
  const [actionInput, setActionInput] = useState('');
  const [action, setAction] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const lang = i18n.language;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAction(actionInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [actionInput]);

  const query = useQuery({
    queryKey: ['admin', 'audit', { action, dateFrom, dateTo, page }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: '50' });
      if (action) params.set('action', action);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      return api<Paged<AuditLogItem>>(`/admin/audit-logs?${params.toString()}`);
    },
  });

  const actionLabel = (code: string) => t(`staff:actionLabels.${code}`, { ns: 'staff', defaultValue: code });

  return (
    <div>
      <PageHeader title={t('audit.title')} subtitle={t('audit.subtitle')} />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_180px_180px_auto]">
        <div className="relative">
          <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <label htmlFor="audit-action" className="sr-only">
            {t('audit.actionPlaceholder')}
          </label>
          <input
            id="audit-action"
            type="search"
            className="input pl-10"
            placeholder={t('audit.actionPlaceholder')}
            value={actionInput}
            onChange={(event) => setActionInput(event.target.value)}
            maxLength={100}
          />
        </div>
        <div>
          <label htmlFor="audit-from" className="sr-only">
            {t('audit.dateFrom')}
          </label>
          <input
            id="audit-from"
            type="date"
            className="input"
            value={dateFrom}
            onChange={(event) => {
              setDateFrom(event.target.value);
              setPage(1);
            }}
            aria-label={t('audit.dateFrom')}
          />
        </div>
        <div>
          <label htmlFor="audit-to" className="sr-only">
            {t('audit.dateTo')}
          </label>
          <input
            id="audit-to"
            type="date"
            className="input"
            value={dateTo}
            onChange={(event) => {
              setDateTo(event.target.value);
              setPage(1);
            }}
            aria-label={t('audit.dateTo')}
          />
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setActionInput('');
            setAction('');
            setDateFrom('');
            setDateTo('');
            setPage(1);
          }}
        >
          {t('actions.clearFilters', { ns: 'common' })}
        </button>
      </div>
      <p className="mb-5 text-xs text-muted">{t('audit.readOnlyNote')}</p>

      {query.isPending ? (
        <SkeletonList rows={5} />
      ) : query.isError ? (
        <ErrorState message={errorMessageFor(query.error, t)} onRetry={() => void query.refetch()} />
      ) : (query.data?.items.length ?? 0) === 0 ? (
        <EmptyState title={t('audit.emptyTitle')} text={t('audit.emptyText')} />
      ) : (
        <>
          <div className="table-wrap hidden lg:block">
            <table className="table-base min-w-[900px]">
              <thead>
                <tr>
                  <th>{t('audit.colTime')}</th>
                  <th>{t('audit.colActor')}</th>
                  <th>{t('audit.colAction')}</th>
                  <th>{t('audit.colResource')}</th>
                  <th>{t('audit.colChange')}</th>
                  <th>{t('audit.colMetadata')}</th>
                </tr>
              </thead>
              <tbody>
                {query.data?.items.map((item) => (
                  <tr key={item.id}>
                    <td className="whitespace-nowrap text-xs">{formatDateTime(item.createdAt, lang)}</td>
                    <td className="whitespace-nowrap">{item.actorName ?? t('audit.systemActor')}</td>
                    <td>
                      <p className="font-medium leading-snug">{actionLabel(item.action)}</p>
                      <p className="font-mono text-[10px] text-muted">{item.action}</p>
                    </td>
                    <td className="whitespace-nowrap text-xs">{item.resourceType ? `${item.resourceType} #${item.resourceId ?? '—'}` : '—'}</td>
                    <td className="whitespace-nowrap text-xs">
                      {item.previousState || item.newState ? (
                        <>
                          {item.previousState ?? '—'} → {item.newState ?? '—'}
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="max-w-[320px] break-words text-xs text-muted">{metadataSummary(item.metadata) || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 lg:hidden">
            {query.data?.items.map((item) => (
              <article key={item.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium leading-snug">{actionLabel(item.action)}</p>
                    <p className="font-mono text-[10px] text-muted">{item.action}</p>
                  </div>
                  <time className="shrink-0 text-[11px] text-muted">{formatDateTime(item.createdAt, lang)}</time>
                </div>
                <dl className="mt-3 space-y-1 text-xs">
                  <div className="flex gap-2">
                    <dt className="w-24 shrink-0 text-muted">{t('audit.colActor')}</dt>
                    <dd>{item.actorName ?? t('audit.systemActor')}</dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="w-24 shrink-0 text-muted">{t('audit.colResource')}</dt>
                    <dd>{item.resourceType ? `${item.resourceType} #${item.resourceId ?? '—'}` : '—'}</dd>
                  </div>
                  {item.previousState || item.newState ? (
                    <div className="flex gap-2">
                      <dt className="w-24 shrink-0 text-muted">{t('audit.colChange')}</dt>
                      <dd>
                        {item.previousState ?? '—'} → {item.newState ?? '—'}
                      </dd>
                    </div>
                  ) : null}
                  {metadataSummary(item.metadata) ? (
                    <div className="flex gap-2">
                      <dt className="w-24 shrink-0 text-muted">{t('audit.colMetadata')}</dt>
                      <dd className="break-words">{metadataSummary(item.metadata)}</dd>
                    </div>
                  ) : null}
                </dl>
              </article>
            ))}
          </div>

          {query.data ? <PaginationBar pagination={query.data.pagination} onPageChange={setPage} /> : null}
        </>
      )}
    </div>
  );
}
