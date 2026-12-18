import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Check, CheckCheck, MessageSquare, Paperclip, Send, X } from 'lucide-react';
import { api, buildFormData } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatTime } from '../lib/format';
import type { ChatMessage } from '../lib/types';
import { EmptyState, ErrorState, SkeletonList, Spinner, errorMessageFor } from './ui';
import { useToast } from './Toast';

interface ChatThreadProps {
  mode: 'user' | 'staff';
  staffUserId?: number;
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  className?: string;
}

interface ThreadResponse {
  conversationId: number;
  messages: ChatMessage[];
  user?: { id: number; username: string; displayName: string; role: string };
}

export function ChatThread({ mode, staffUserId, title, subtitle, onBack, className = '' }: ChatThreadProps) {
  const { t, i18n } = useTranslation(['chat', 'common']);
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const firstScrollRef = useRef(true);

  const queryKey = mode === 'user' ? ['chat', 'user'] : ['chat', 'staff', staffUserId];
  const endpoint = mode === 'user' ? '/chat/messages' : `/staff/conversations/${staffUserId}/messages`;
  const enabled = mode === 'user' || Boolean(staffUserId);

  const threadQuery = useQuery({
    queryKey,
    queryFn: () => api<ThreadResponse>(`${endpoint}?limit=100`),
    enabled,
    refetchInterval: 3000,
    refetchIntervalInBackground: false,
  });

  const messages = threadQuery.data?.messages ?? [];

  const sendMutation = useMutation({
    mutationFn: (formData: FormData) => api<ChatMessage>(endpoint, { method: 'POST', formData }),
    onSuccess: (created) => {
      setText('');
      setFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
      queryClient.setQueryData<ThreadResponse>(queryKey, (current) =>
        current ? { ...current, messages: [...current.messages.filter((m) => m.id !== created.id), created] } : current,
      );
      void queryClient.invalidateQueries({ queryKey });
      window.setTimeout(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
      }, 30);
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });

  useEffect(() => {
    firstScrollRef.current = true;
  }, [mode, staffUserId]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const last = messages[messages.length - 1];
    const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 180;
    const ownLast = last && user && last.senderId === user.id;
    if (firstScrollRef.current || nearBottom || ownLast) {
      container.scrollTop = container.scrollHeight;
      firstScrollRef.current = false;
    }
  }, [messages, user]);

  const groupedFiles = useMemo(
    () => files.map((file) => ({ name: file.name, size: file.size, kind: file.type.startsWith('video/') ? 'VIDEO' : 'IMAGE' })),
    [files],
  );

  const onPickFiles = (picked: FileList | null) => {
    if (!picked) return;
    const next = [...files, ...Array.from(picked)];
    if (next.length > 4) {
      toast.error(t('upload.tooMany'));
      return;
    }
    setFiles(next);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (sendMutation.isPending) return;
    if (!text.trim() && files.length === 0) return;
    const formData = buildFormData({ body: text.trim() ? text.trim() : undefined }, files);
    sendMutation.mutate(formData);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const loadError = threadQuery.error ? errorMessageFor(threadQuery.error, t) : null;

  return (
    <section className={`flex min-h-0 flex-col ${className}`}>
      {title || onBack ? (
        <header className="flex items-center gap-3 border-b border-line px-4 py-3">
          {onBack ? (
            <button type="button" className="btn-icon lg:hidden" onClick={onBack} aria-label={t('staff.backToList')}>
              <ArrowLeft size={18} aria-hidden />
            </button>
          ) : null}
          <div className="min-w-0">
            {title ? <h2 className="truncate font-display text-lg font-semibold">{title}</h2> : null}
            {subtitle ? <p className="truncate text-xs text-muted">{subtitle}</p> : null}
          </div>
        </header>
      ) : null}

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {threadQuery.isPending ? (
          <SkeletonList rows={3} />
        ) : loadError ? (
          <ErrorState message={loadError} onRetry={() => void threadQuery.refetch()} />
        ) : messages.length === 0 ? (
          <EmptyState
            icon={<MessageSquare size={20} aria-hidden />}
            title={mode === 'user' ? t('user.emptyTitle') : t('staff.noMessages')}
            text={mode === 'user' ? t('user.emptyText') : undefined}
          />
        ) : (
          <div className="space-y-4">
            {messages.map((message) => {
              const own = user?.id === message.senderId;
              return (
                <div key={message.id} className={`flex ${own ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[88%] sm:max-w-[72%] ${own ? 'items-end' : 'items-start'}`}>
                    {!own ? (
                      <p className="mb-1 flex items-center gap-1.5 text-xs text-muted">
                        <span className="font-medium text-ink">{message.senderName}</span>
                        {message.senderRole !== 'USER' ? (
                          <span className="rounded-full border border-line px-1.5 py-px text-[10px]">{t('message.staffBadge')}</span>
                        ) : null}
                      </p>
                    ) : null}
                    <div
                      className={`rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                        own
                          ? 'rounded-br-sm bg-accent text-accent-ink'
                          : 'rounded-bl-sm border border-line bg-surface text-ink'
                      }`}
                    >
                      {message.body ? <p className="whitespace-pre-wrap break-words">{message.body}</p> : null}
                      {message.attachments.length > 0 ? (
                        <div className={`space-y-2 ${message.body ? 'mt-2' : ''}`}>
                          {message.attachments.map((attachment) =>
                            attachment.kind === 'IMAGE' ? (
                              <a
                                key={attachment.id}
                                href={attachment.url}
                                target="_blank"
                                rel="noreferrer"
                                className="block overflow-hidden rounded border border-black/10"
                              >
                                <img
                                  src={attachment.url}
                                  alt={attachment.originalName}
                                  loading="lazy"
                                  className="max-h-64 w-auto max-w-full object-contain"
                                />
                              </a>
                            ) : (
                              <video
                                key={attachment.id}
                                src={attachment.url}
                                controls
                                preload="metadata"
                                className="max-h-72 w-full max-w-sm rounded border border-black/10 bg-black"
                              />
                            ),
                          )}
                        </div>
                      ) : null}
                    </div>
                    <p className={`mt-1 flex items-center gap-1.5 text-[11px] ${own ? 'justify-end text-muted' : 'text-muted'}`}>
                      <span>{formatTime(message.createdAt, i18n.language)}</span>
                      {own || mode === 'staff' ? (
                        message.readAt ? (
                          <span className="inline-flex items-center gap-0.5 text-ok">
                            <CheckCheck size={13} aria-hidden />
                            {t('message.read')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5">
                            <Check size={13} aria-hidden />
                            {t('message.sent')}
                          </span>
                        )
                      ) : null}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <form onSubmit={submit} className="border-t border-line bg-surface px-3 py-3 sm:px-4">
        {groupedFiles.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-2">
            {groupedFiles.map((file, index) => (
              <span key={`${file.name}-${index}`} className="flex items-center gap-1.5 rounded border border-line bg-surface-2 px-2 py-1 text-xs">
                <span className="max-w-[160px] truncate">{file.name}</span>
                <button
                  type="button"
                  onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                  aria-label={t('upload.remove')}
                  className="text-muted hover:text-err"
                >
                  <X size={13} aria-hidden />
                </button>
              </span>
            ))}
          </div>
        ) : null}
        <div className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            multiple
            accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm"
            onChange={(e) => onPickFiles(e.target.files)}
          />
          <button
            type="button"
            className="btn-icon shrink-0"
            onClick={() => fileInputRef.current?.click()}
            aria-label={t('user.attach')}
            title={t('user.attach')}
            disabled={sendMutation.isPending}
          >
            <Paperclip size={18} aria-hidden />
          </button>
          <label htmlFor="chat-message-input" className="sr-only">
            {t('user.placeholder')}
          </label>
          <textarea
            id="chat-message-input"
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t('user.placeholder')}
            maxLength={4000}
            className="textarea max-h-32 min-h-[40px] flex-1 resize-none py-2"
          />
          <button
            type="submit"
            className="btn btn-primary shrink-0 px-3"
            disabled={sendMutation.isPending || (!text.trim() && files.length === 0)}
            aria-label={t('user.send')}
          >
            {sendMutation.isPending ? <Spinner className="h-4 w-4" /> : <Send size={17} aria-hidden />}
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-muted">{t('user.attachmentHint')}</p>
      </form>
    </section>
  );
}
