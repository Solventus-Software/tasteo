// lib/utils/toast-debounce.ts
import { toast as sonnerToast } from 'sonner';

interface PendingToast {
  key: string;
  message: string;
  count: number;
  timeout: NodeJS.Timeout;
  type: 'success' | 'error' | 'info' | 'warning';
}

class ToastDebouncer {
  private pendingToasts: Map<string, PendingToast> = new Map();
  private readonly DEFAULT_DEBOUNCE_MS = 1500;

  /**
   * Debounce delay configuration per toast category
   */
  private debounceDelays: Record<string, number> = {
    'order-item-add': 2000,      // Batch "item added" toasts
    'order-item-update': 1500,   // Batch "item updated" toasts
    'order-item-remove': 1500,   // Batch "item removed" toasts
    'order-create': 0,            // Show immediately
    'order-update': 500,          // Small debounce
    'payment': 0,                 // Show immediately
    default: this.DEFAULT_DEBOUNCE_MS,
  };

  /**
   * Get the debounce delay for a given category
   */
  private getDebounceDelay(category: string): number {
    return this.debounceDelays[category] ?? this.debounceDelays.default;
  }

  /**
   * Debounced toast - batches similar toasts together
   *
   * @param category - Toast category for batching (e.g., 'order-item-add')
   * @param message - Toast message template
   * @param type - Toast type (success, error, etc.)
   * @param pluralMessage - Optional message to show when count > 1
   */
  success(
    category: string,
    message: string,
    pluralMessage?: string
  ): void {
    this.showDebounced(category, message, 'success', pluralMessage);
  }

  error(
    category: string,
    message: string,
    pluralMessage?: string
  ): void {
    this.showDebounced(category, message, 'error', pluralMessage);
  }

  info(
    category: string,
    message: string,
    pluralMessage?: string
  ): void {
    this.showDebounced(category, message, 'info', pluralMessage);
  }

  warning(
    category: string,
    message: string,
    pluralMessage?: string
  ): void {
    this.showDebounced(category, message, 'warning', pluralMessage);
  }

  /**
   * Core debouncing logic
   */
  private showDebounced(
    category: string,
    message: string,
    type: 'success' | 'error' | 'info' | 'warning',
    pluralMessage?: string
  ): void {
    const delay = this.getDebounceDelay(category);

    // No debouncing - show immediately
    if (delay === 0) {
      this.showToast(type, message);
      return;
    }

    // Check if we have a pending toast for this category
    const pending = this.pendingToasts.get(category);

    if (pending) {
      // Update existing pending toast
      clearTimeout(pending.timeout);
      pending.count++;
      pending.timeout = setTimeout(() => {
        this.flushPending(category, pluralMessage);
      }, delay);
    } else {
      // Create new pending toast
      const timeout = setTimeout(() => {
        this.flushPending(category, pluralMessage);
      }, delay);

      this.pendingToasts.set(category, {
        key: category,
        message,
        count: 1,
        timeout,
        type,
      });
    }
  }

  /**
   * Flush a pending toast and show it
   */
  private flushPending(category: string, pluralMessage?: string): void {
    const pending = this.pendingToasts.get(category);
    if (!pending) return;

    clearTimeout(pending.timeout);
    this.pendingToasts.delete(category);

    // Determine message based on count
    let displayMessage = pending.message;
    if (pending.count > 1 && pluralMessage) {
      // Replace {count} placeholder with actual count
      displayMessage = pluralMessage.replace('{count}', pending.count.toString());
    }

    this.showToast(pending.type, displayMessage);
  }

  /**
   * Show the toast using sonner
   */
  private showToast(
    type: 'success' | 'error' | 'info' | 'warning',
    message: string
  ): void {
    switch (type) {
      case 'success':
        sonnerToast.success(message);
        break;
      case 'error':
        sonnerToast.error(message);
        break;
      case 'info':
        sonnerToast.info(message);
        break;
      case 'warning':
        sonnerToast.warning(message);
        break;
    }
  }

  /**
   * Flush all pending toasts immediately
   */
  flushAll(): void {
    this.pendingToasts.forEach((_, category) => {
      this.flushPending(category);
    });
  }

  /**
   * Clear all pending toasts without showing them
   */
  clearAll(): void {
    this.pendingToasts.forEach(pending => {
      clearTimeout(pending.timeout);
    });
    this.pendingToasts.clear();
  }

  /**
   * Configure debounce delay for a specific category
   */
  setDebounceDelay(category: string, delayMs: number): void {
    this.debounceDelays[category] = delayMs;
  }
}

// Export singleton instance
export const debouncedToast = new ToastDebouncer();

// Also export the class for testing
;
