import { useTranslation } from 'react-i18next';
import { ChatThread } from '../components/ChatThread';
import { PageHeader } from '../components/ui';

export default function ChatPage() {
  const { t } = useTranslation(['chat', 'common']);
  return (
    <div>
      <PageHeader title={t('user.title')} subtitle={t('user.subtitle')} />
      <div className="card h-[calc(100dvh-250px)] min-h-[440px] overflow-hidden lg:h-[calc(100vh-200px)]">
        <ChatThread mode="user" className="h-full" />
      </div>
    </div>
  );
}
