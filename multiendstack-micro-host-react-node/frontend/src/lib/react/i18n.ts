import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
export async function createMultiEndStackI18n(options: { locale?: string; fallbackLocale?: string; messages: Record<string, Record<string, string>> }) {
  const i18n = createInstance();
  await i18n.use(initReactI18next).init({ lng: options.locale ?? 'zh-CN', fallbackLng: options.fallbackLocale ?? 'zh-CN', resources: Object.fromEntries(Object.entries(options.messages).map(([locale, translation]) => [locale, { translation }])), interpolation: { escapeValue: false }, react: { useSuspense: false } });
  return i18n;
}
export { I18nextProvider, useTranslation } from 'react-i18next';
