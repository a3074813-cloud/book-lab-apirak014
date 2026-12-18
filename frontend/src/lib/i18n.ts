import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import enCommon from '../locales/en/common.json';
import enAuth from '../locales/en/auth.json';
import enBooks from '../locales/en/books.json';
import enBorrowing from '../locales/en/borrowing.json';
import enChat from '../locales/en/chat.json';
import enProfile from '../locales/en/profile.json';
import enStaff from '../locales/en/staff.json';
import enAdmin from '../locales/en/admin.json';

import thCommon from '../locales/th/common.json';
import thAuth from '../locales/th/auth.json';
import thBooks from '../locales/th/books.json';
import thBorrowing from '../locales/th/borrowing.json';
import thChat from '../locales/th/chat.json';
import thProfile from '../locales/th/profile.json';
import thStaff from '../locales/th/staff.json';
import thAdmin from '../locales/th/admin.json';

export const NAMESPACES = ['common', 'auth', 'books', 'borrowing', 'chat', 'profile', 'staff', 'admin'] as const;

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    fallbackLng: 'en',
    supportedLngs: ['th', 'en'],
    nonExplicitSupportedLngs: true,
    load: 'languageOnly',
    ns: [...NAMESPACES],
    defaultNS: 'common',
    fallbackNS: 'common',
    resources: {
      en: {
        common: enCommon,
        auth: enAuth,
        books: enBooks,
        borrowing: enBorrowing,
        chat: enChat,
        profile: enProfile,
        staff: enStaff,
        admin: enAdmin,
      },
      th: {
        common: thCommon,
        auth: thAuth,
        books: thBooks,
        borrowing: thBorrowing,
        chat: thChat,
        profile: thProfile,
        staff: thStaff,
        admin: thAdmin,
      },
    },
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: 'bl-lang',
      caches: ['localStorage'],
    },
    interpolation: { escapeValue: false },
  });

function syncDocumentLanguage(language: string) {
  document.documentElement.lang = language.startsWith('th') ? 'th' : 'en';
}

syncDocumentLanguage(i18n.language || 'th');
i18n.on('languageChanged', syncDocumentLanguage);

export default i18n;
