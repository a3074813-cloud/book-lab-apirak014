import { useTranslation } from 'react-i18next';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemeMode } from '../lib/theme';

const THEME_ORDER: ThemeMode[] = ['light', 'dark', 'system'];

export function ThemeToggle() {
  const { t } = useTranslation('common');
  const { mode, setMode } = useTheme();
  const Icon = mode === 'light' ? Sun : mode === 'dark' ? Moon : Monitor;
  const next = THEME_ORDER[(THEME_ORDER.indexOf(mode) + 1) % THEME_ORDER.length] ?? 'system';
  return (
    <button
      type="button"
      className="btn-icon"
      onClick={() => setMode(next)}
      aria-label={`${t('theme.label')}: ${t(`theme.${mode}`)}`}
      title={`${t('theme.label')}: ${t(`theme.${mode}`)}`}
    >
      <Icon size={18} aria-hidden />
    </button>
  );
}

export function LanguageSwitch({ compact = false }: { compact?: boolean }) {
  const { t, i18n } = useTranslation('common');
  const current = i18n.language.startsWith('th') ? 'th' : 'en';
  return (
    <div
      className="inline-flex items-center rounded border border-line bg-surface p-0.5"
      role="group"
      aria-label={t('language.label')}
    >
      {(['th', 'en'] as const).map((lang) => (
        <button
          key={lang}
          type="button"
          onClick={() => void i18n.changeLanguage(lang)}
          aria-pressed={current === lang}
          className={`rounded-sm px-2.5 py-1 text-xs font-medium transition-colors ${
            current === lang ? 'bg-accent text-accent-ink' : 'text-muted hover:text-ink'
          }`}
        >
          {compact ? lang.toUpperCase() : t(`language.${lang}`)}
        </button>
      ))}
    </div>
  );
}
