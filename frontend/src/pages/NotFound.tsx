import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldAlert, FileQuestion } from 'lucide-react';
import { EmptyState } from '../components/ui';

export function ForbiddenPage() {
  const { t } = useTranslation('common');
  return (
    <EmptyState
      icon={<ShieldAlert size={20} aria-hidden />}
      title={t('states.forbiddenTitle')}
      text={t('states.forbiddenText')}
      action={
        <Link to="/" className="btn btn-secondary btn-sm">
          {t('states.goHome')}
        </Link>
      }
    />
  );
}

export function NotFoundPage() {
  const { t } = useTranslation('common');
  return (
    <EmptyState
      icon={<FileQuestion size={20} aria-hidden />}
      title={t('states.notFoundTitle')}
      text={t('states.notFoundText')}
      action={
        <Link to="/" className="btn btn-secondary btn-sm">
          {t('states.goHome')}
        </Link>
      }
    />
  );
}
