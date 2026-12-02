import type { Locale } from "./config";
import { en, type MessageKey } from "./messages/en";
import { ru } from "./messages/ru";

export type Translator = (key: MessageKey, vars?: Record<string, string | number>) => string;

const DICTS: Record<Locale, Record<MessageKey, string>> = { en, ru };

export function createTranslator(locale: Locale): Translator {
  const dict = DICTS[locale];
  return (key, vars) => {
    let text = dict[key] ?? en[key] ?? key;
    if (vars) {
      for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(value));
    }
    return text;
  };
}
