import cs from '../i18n/cs.json';
import en from '../i18n/en.json';

export type Language = 'en' | 'cs';
export type Texts = Record<string, string>;

const texts: Record<Language, Texts> = { en: { ...en }, cs: { ...cs } };
let current: Language = 'en';

export function translate(source: Texts, key: string, values: Record<string, string | number> = {}): string {
  const text = source[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
}

/** The text for a key in the current language. */
export const t = (key: string, values?: Record<string, string | number>): string =>
  translate(texts[current], key, values);

/** Games bring their own texts, stored under their id. */
export function addTexts(prefix: string, added: Record<Language, Texts>): void {
  for (const language of ['en', 'cs'] as const) {
    for (const [key, text] of Object.entries(added[language])) texts[language][`${prefix}.${key}`] = text;
  }
}

export function setLanguage(language: Language): void {
  current = language;
  if (typeof document !== 'undefined') document.documentElement.lang = language;
}

export const getLanguage = (): Language => current;

/** Czech for Czech and Slovak browsers, English for everybody else. */
export function preferredLanguage(languages: readonly string[]): Language {
  return languages.some((l) => /^(cs|sk)\b/i.test(l)) ? 'cs' : 'en';
}
