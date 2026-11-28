import { msg } from '@/lib/i18n/msg';

const TYPES: Record<string, string> = {
  order: 'Pedido',
  system: 'Sistema',
  warning: 'Advertencia',
  info: 'Información',
  success: 'Éxito',
  error: 'Error',
};

const PRIORITIES: Record<string, string> = {
  urgent: 'Urgente',
  high: 'Alta',
  medium: 'Media',
  low: 'Baja',
};

export const notificationTypeLabel = (type: string) => msg(TYPES[type] ?? type);
export const notificationPriorityLabel = (priority: string) => msg(PRIORITIES[priority] ?? priority);

// The texts the backend stores in Spanish (convex/lib/domain/platform/notifications.ts).
const STORED_TEXTS: [RegExp, string][] = [
  [/^Pedido #(?<code>.*) en la mesa (?<table>.+)$/, 'Pedido #{code} en la mesa {table}'],
  [/^Pedido #(?<code>.*)$/, 'Pedido #{code}'],
  [
    /^(?<name>.+): quedan (?<stock>\S+) (?<unit>.+) \(mínimo (?<minimum>\S+)\)$/,
    '{name}: quedan {stock} {unit} (mínimo {minimum})',
  ],
];

/** A stored title, message or action text in the language of the screen. */
export function notificationText(text: string): string {
  for (const [pattern, template] of STORED_TEXTS) {
    const match = pattern.exec(text);
    if (match) return msg(template, match.groups);
  }
  return msg(text);
}
