import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { formatDateTime, formatNumber } from '../../lib/format';
import type { DashboardData } from '../../lib/types';
import { ErrorState, PageHeader, SkeletonList, errorMessageFor } from '../../components/ui';

function Stat({ value, label, to, tone = 'default' }: { value: number; label: string; to?: string; tone?: 'default' | 'warn' | 'err' | 'accent' }) {
  const { i18n } = useTranslation();
  const toneClass =
    tone === 'warn' ? 'text-warn' : tone === 'err' ? 'text-err' : tone === 'accent' ? 'text-accent' : 'text-ink';
  const body = (
    <>
      <span className={`font-display text-3xl font-semibold leading-none tabular-nums sm:text-4xl ${toneClass}`}>
        {formatNumber(value, i18n.language)}
      </span>
      <span className="mt-2 block text-xs leading-snug text-muted">{label}</span>
    </>
  );
  const cardClass =
    'block rounded-lg border border-line bg-surface px-4 py-4 shadow-sm transition-colors';
  if (to) {
    return (
      <Link to={to} className={`${cardClass} hover:border-accent hover:bg-surface-2/50`}>
        {body}
      </Link>
    );
  }
  return <div className={cardClass}>{body}</div>;
}

export default function StaffDashboardPage() {
  const { t, i18n } = useTranslation(['staff', 'common']);
  const query = useQuery({
    queryKey: ['staff', 'dashboard'],
    queryFn: () => api<DashboardData>('/staff/dashboard'),
    refetchInterval: 20_000,
  });

  if (query.isPending) {
    return (
      <div>
        <PageHeader title={t('dashboard.title')} subtitle={t('dashboard.subtitle')} />
        <SkeletonList rows={4} />
      </div>
    );
  }
  if (query.isError) {
    return <ErrorState message={errorMessageFor(query.error, t)} onRetry={() => void query.refetch()} />;
  }

  const { stats, recentActivity, topBorrowers } = query.data;
  const lang = i18n.language;

  return (
    <div>
      <PageHeader
        title={t('dashboard.title')}
        subtitle={t('dashboard.subtitle')}
        actions={
          <Link to="/staff/transactions" className="btn btn-primary btn-sm">
            {t('dashboard.viewQueue')}
          </Link>
        }
      />

      <section aria-label={t('dashboard.openRequests')} className="mb-9">
        <p className="kicker mb-2">{t('dashboard.openRequests')}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          <Stat value={stats.pendingBorrowRequests} label={t('dashboard.statPendingBorrow')} to="/staff/transactions" tone={stats.pendingBorrowRequests > 0 ? 'warn' : 'default'} />
          <Stat value={stats.pendingReturns} label={t('dashboard.statPendingReturn')} to="/staff/transactions" tone={stats.pendingReturns > 0 ? 'warn' : 'default'} />
          <Stat value={stats.overdueBorrows} label={t('dashboard.statOverdue')} tone={stats.overdueBorrows > 0 ? 'err' : 'default'} />
          <Stat value={stats.activeBorrows} label={t('dashboard.statBorrowed')} tone="accent" />
        </div>
      </section>

      <section className="mb-9">
        <p className="kicker mb-2">{t('nav.library', { ns: 'common' })}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          <Stat value={stats.titles} label={t('dashboard.statTitles')} to="/staff/books" />
          <Stat value={stats.totalCopies} label={t('dashboard.statTotalCopies')} />
          <Stat value={stats.availableCopies} label={t('dashboard.statAvailable')} />
          <Stat value={stats.borrowedCopies} label={t('dashboard.statBorrowed')} />
          <Stat value={stats.members} label={t('dashboard.statMembers')} to="/admin/users" />
        </div>
      </section>

      <section className="mb-9">
        <h2 className="font-display text-xl font-semibold">{t('dashboard.topBorrowers')}</h2>
        {topBorrowers.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t('dashboard.topBorrowersEmpty')}</p>
        ) : (
          <div className="card mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                  <th className="w-16 px-4 py-3 font-medium">{t('dashboard.rank')}</th>
                  <th className="px-4 py-3 font-medium">{t('dashboard.member')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('dashboard.borrowedCount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {topBorrowers.map((borrower, index) => (
                  <tr key={borrower.userId}>
                    <td className="px-4 py-3 font-display text-lg font-semibold tabular-nums text-accent">{index + 1}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink">{borrower.displayName}</p>
                      <p className="text-xs text-muted">@{borrower.username}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                      {formatNumber(borrower.borrowCount, lang)} {t('dashboard.copiesUnit')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2 className="font-display text-xl font-semibold">{t('dashboard.recentActivity')}</h2>
        {recentActivity.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t('dashboard.noActivity')}</p>
        ) : (
          <div className="card mt-3 divide-y divide-line">
            {recentActivity.map((item) => (
              <div key={item.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">
                    {t(`actionLabels.${item.action}`, { defaultValue: item.action })}
                    {item.actorName ? <span className="font-normal text-muted"> · {item.actorName}</span> : null}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {item.resourceType ? `${item.resourceType} #${item.resourceId ?? '—'}` : ''}
                    {item.previousState || item.newState ? (
                      <span className="ml-2">
                        {item.previousState ?? '—'} → {item.newState ?? '—'}
                      </span>
                    ) : null}
                  </p>
                </div>
                <time className="shrink-0 text-xs text-muted">{formatDateTime(item.createdAt, lang)}</time>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
