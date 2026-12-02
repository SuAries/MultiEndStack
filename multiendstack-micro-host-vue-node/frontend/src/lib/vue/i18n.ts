import { createI18n } from 'vue-i18n';
export function createMultiEndStackI18n(options: { locale?: string; fallbackLocale?: string; messages: Record<string, Record<string, string>> }) {
  return createI18n({ legacy: false, locale: options.locale ?? 'zh-CN', fallbackLocale: options.fallbackLocale ?? 'zh-CN', messages: options.messages, missingWarn: false, fallbackWarn: false });
}
export { useI18n } from 'vue-i18n';
