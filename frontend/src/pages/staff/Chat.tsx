import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { MessageSquare, Search } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import type { MemberSummary, StaffConversation } from '../../lib/types';
import { ChatThread } from '../../components/ChatThread';
import { EmptyState, ErrorState, PageHeader, SkeletonList, errorMessageFor } from '../../components/ui';

interface SelectedMember {
  userId: number;
  displayName: string;
  username: string;
}

export default function StaffChatPage() {
  const { t, i18n } = useTranslation(['chat', 'common']);
  const [tab, setTab] = useState<'conversations' | 'members'>('conversations');
  const [convSearchInput, setConvSearchInput] = useState('');
  const [convSearch, setConvSearch] = useState('');
  const [memberSearchInput, setMemberSearchInput] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [selected, setSelected] = useState<SelectedMember | null>(null);
  const lang = i18n.language;

  useEffect(() => {
    const timer = window.setTimeout(() => setConvSearch(convSearchInput.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [convSearchInput]);

  useEffect(() => {
    const timer = window.setTimeout(() => setMemberSearch(memberSearchInput.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [memberSearchInput]);

  const conversationsQuery = useQuery({
    queryKey: ['staff', 'conversations', convSearch],
    queryFn: () => {
      const params = new URLSearchParams();
      if (convSearch) params.set('search', convSearch);
      const suffix = params.toString() ? `?${params.toString()}` : '';
      return api<StaffConversation[]>(`/staff/conversations${suffix}`);
    },
    refetchInterval: 5000,
    enabled: tab === 'conversations',
  });

  const membersQuery = useQuery({
    queryKey: ['staff', 'members', memberSearch],
    queryFn: () => {
      const params = new URLSearchParams();
      if (memberSearch) params.set('search', memberSearch);
      const suffix = params.toString() ? `?${params.toString()}` : '';
      return api<MemberSummary[]>(`/staff/members${suffix}`);
    },
    refetchInterval: 15000,
    enabled: tab === 'members',
  });

  const listPanelClass = selected ? 'hidden lg:flex' : 'flex';
  const threadPanelClass = selected ? 'flex' : 'hidden lg:flex';

  return (
    <div>
      <PageHeader title={t('staff.title')} subtitle={t('staff.subtitle')} />

      <div className="card flex h-[calc(100dvh-240px)] min-h-[480px] overflow-hidden lg:h-[calc(100vh-200px)]">
        {/* List panel */}
        <aside className={`${listPanelClass} w-full flex-col border-line lg:w-[320px] lg:shrink-0 lg:border-r`}>
          <div className="border-b border-line p-3">
            <div className="mb-2.5 inline-flex rounded border border-line bg-surface p-0.5" role="tablist">
              {(['conversations', 'members'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${
                    tab === key ? 'bg-accent text-accent-ink' : 'text-muted hover:text-ink'
                  }`}
                >
                  {key === 'conversations' ? t('staff.conversations') : t('staff.members')}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
              {tab === 'conversations' ? (
                <>
                  <label htmlFor="staff-conv-search" className="sr-only">
                    {t('staff.searchConversations')}
                  </label>
                  <input
                    id="staff-conv-search"
                    type="search"
                    className="input h-9 pl-9 text-sm"
                    placeholder={t('staff.searchConversations')}
                    value={convSearchInput}
                    onChange={(event) => setConvSearchInput(event.target.value)}
                    maxLength={100}
                  />
                </>
              ) : (
                <>
                  <label htmlFor="staff-member-search" className="sr-only">
                    {t('staff.searchMembers')}
                  </label>
                  <input
                    id="staff-member-search"
                    type="search"
                    className="input h-9 pl-9 text-sm"
                    placeholder={t('staff.searchMembers')}
                    value={memberSearchInput}
                    onChange={(event) => setMemberSearchInput(event.target.value)}
                    maxLength={100}
                  />
                </>
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === 'conversations' ? (
              conversationsQuery.isPending ? (
                <div className="p-3">
                  <SkeletonList rows={3} />
                </div>
              ) : conversationsQuery.isError ? (
                <div className="p-3">
                  <ErrorState message={errorMessageFor(conversationsQuery.error, t)} onRetry={() => void conversationsQuery.refetch()} />
                </div>
              ) : (conversationsQuery.data ?? []).length === 0 ? (
                <p className="p-4 text-sm text-muted">{t('staff.noConversations')}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {(conversationsQuery.data ?? []).map((conversation) => {
                    const active = selected?.userId === conversation.userId;
                    const preview = conversation.lastMessage || (conversation.lastAttachmentCount > 0 ? t('staff.attachmentOnly') : '');
                    return (
                      <li key={conversation.conversationId}>
                        <button
                          type="button"
                          onClick={() =>
                            setSelected({
                              userId: conversation.userId,
                              displayName: conversation.displayName,
                              username: conversation.username,
                            })
                          }
                          className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${
                            active ? 'bg-surface-2' : 'hover:bg-surface-2/60'
                          }`}
                        >
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold text-ink">
                            {conversation.displayName.trim().slice(0, 2).toUpperCase()}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                              <span className="truncate text-sm font-medium text-ink">{conversation.displayName}</span>
                              {conversation.unreadCount > 0 ? (
                                <span className="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-accent-ink">
                                  {conversation.unreadCount}
                                </span>
                              ) : null}
                            </span>
                            <span className="block truncate text-xs text-muted">{preview || `@${conversation.username}`}</span>
                            <span className="mt-0.5 block text-[10px] text-muted">{formatDateTime(conversation.updatedAt, lang)}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )
            ) : membersQuery.isPending ? (
              <div className="p-3">
                <SkeletonList rows={3} />
              </div>
            ) : membersQuery.isError ? (
              <div className="p-3">
                <ErrorState message={errorMessageFor(membersQuery.error, t)} onRetry={() => void membersQuery.refetch()} />
              </div>
            ) : (membersQuery.data ?? []).length === 0 ? (
              <p className="p-4 text-sm text-muted">{t('staff.noMembers')}</p>
            ) : (
              <ul className="divide-y divide-line">
                {(membersQuery.data ?? []).map((member) => (
                  <li key={member.userId}>
                    <button
                      type="button"
                      onClick={() => setSelected({ userId: member.userId, displayName: member.displayName, username: member.username })}
                      className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                        selected?.userId === member.userId ? 'bg-surface-2' : 'hover:bg-surface-2/60'
                      }`}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold text-ink">
                        {member.displayName.trim().slice(0, 2).toUpperCase()}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-ink">{member.displayName}</span>
                        <span className="block truncate text-xs text-muted">@{member.username}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* Thread panel */}
        <div className={`${threadPanelClass} min-w-0 flex-1 flex-col`}>
          {selected ? (
            <ChatThread
              key={selected.userId}
              mode="staff"
              staffUserId={selected.userId}
              title={selected.displayName}
              subtitle={`@${selected.username}`}
              onBack={() => setSelected(null)}
              className="h-full"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center p-6">
              <EmptyState icon={<MessageSquare size={20} aria-hidden />} title={t('staff.selectConversation')} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
