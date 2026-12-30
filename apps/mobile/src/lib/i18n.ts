import type { Language } from '@xatu/shared';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from '../locales/en.json';
import ta from '../locales/ta.json';

export const resources = { en: { translation: en }, ta: { translation: ta } } as const;

// English on a new phone, whatever the phone's own language is (owner, 31 Dec 2026). Tamil is one
// tap away on the first page, and a saved choice always wins.
void i18n.use(initReactI18next).init({
  resources,
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export function setLanguage(language: Language): void {
  void i18n.changeLanguage(language);
}

export default i18n;
