/**
 * Messages for code outside React (toasts in hooks and handlers).
 *
 * The Spanish text is the key. Other languages load a dictionary when they
 * become active, so Spanish devices download nothing extra. A missing entry
 * falls back to Spanish.
 */
type Dictionary = Record<string, string>;

let dictionary: Dictionary | null = null;

export async function setMessageLocale(locale: string): Promise<void> {
  dictionary = locale === 'en' ? (await import('../../messages/en/toasts.json')).default : null;
}

export function msg(text: string, values?: Record<string, unknown>): string {
  const template = dictionary?.[text] ?? text;
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    name in values ? String(values[name]) : placeholder
  );
}
