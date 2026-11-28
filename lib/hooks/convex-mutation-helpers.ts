import { msg } from '@/lib/i18n/msg';

/** Server error codes a person can act on. Anything else shows the server's message. */
const KNOWN_ERRORS: Record<string, string> = {
  NO_OPEN_SHIFT: 'Abre la caja antes de cobrar en efectivo',
  INVALID_QUANTITY: 'La cantidad debe ser un número entero mayor que cero',
  INVALID_AMOUNT: 'El importe no es válido',
  UNAVAILABLE: 'Un producto ya no está disponible',
  PRICE_CHANGED: 'La carta ha cambiado. Revisa el pedido e inténtalo de nuevo',
  FORBIDDEN: 'No tienes permiso para hacer esto',
  FEATURE_LOCKED: 'Tu plan gratuito no incluye esta función. Está en acceso anticipado',
  EMAIL_NOT_VERIFIED: 'Verifica tu email antes de crear un restaurante',
  PLAN_LIMIT_EXCEEDED: 'Has llegado al límite de tu plan',
  TOO_MANY_REQUESTS: 'Demasiados intentos. Inténtalo más tarde',
};

/**
 * The readable message of an error. A `ConvexError` carries its payload in
 * `data`; its own `message` is that payload serialized as JSON.
 */
export function getErrorMessage(error: unknown): string {
  const data = (error as { data?: { code?: string; message?: unknown } } | null)?.data;
  const known = data && typeof data === 'object' && data.code ? KNOWN_ERRORS[data.code] : undefined;
  if (known) return msg(known);
  if (data && typeof data === 'object' && typeof data.message === 'string') {
    return data.message;
  }
  return error instanceof Error ? error.message : msg('Error desconocido');
}

type MutationHandlerConfig<TInput, TResult> = {
  execute: (input: TInput) => Promise<TResult>;
  onSuccess?: (result: TResult, input: TInput) => void;
  onError?: (error: unknown, input: TInput) => void;
};

export function createMutationHandlers<TInput, TResult>({
  execute,
  onSuccess,
  onError,
}: MutationHandlerConfig<TInput, TResult>) {
  // Both report failures and rethrow: callers add recovery, never the message.
  const mutateAsync = async (input: TInput): Promise<TResult> => {
    let result: TResult;
    try {
      result = await execute(input);
    } catch (error) {
      onError?.(error, input);
      throw error;
    }
    onSuccess?.(result, input);
    return result;
  };

  return { mutate: mutateAsync, mutateAsync };
}
