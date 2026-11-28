/**
 * Utility to sync language preference across:
 * 1. Database (source of truth via user preferences)
 * 2. Clerk context (clerk-language-preference localStorage)
 * 3. Next-intl (preferred-locale localStorage)
 */

export function syncLanguagePreference(language: 'es' | 'en' | 'fr' | 'it') {
  // Sync both localStorage keys
  localStorage.setItem('clerk-language-preference', language)
  localStorage.setItem('preferred-locale', language)

  // Dispatch event to notify all components
  window.dispatchEvent(new CustomEvent('locale-change', { detail: language }))
}
