// Language Types for Internationalization

export type LanguageCode = 'es' | 'en' | 'fr' | 'de' | 'it' | 'pt'

export interface Language {
  code: LanguageCode
  name: string
  native_name: string
  currency_symbol?: string
  currency_code?: string
  date_format?: string
  decimal_separator: string
  thousands_separator: string
  is_active: boolean
  created_at?: string
  updated_at?: string
}

export interface Translation {
  id: string
  language_code: LanguageCode
  name: string
  description?: string
  created_at?: string
  updated_at?: string
}

// Map language codes to country codes for flags
const LANGUAGE_TO_COUNTRY_CODE: Record<LanguageCode, string> = {
  es: 'es', // Spanish -> Spain
  en: 'gb', // English -> Great Britain
  fr: 'fr', // French -> France
  de: 'de', // German -> Germany
  it: 'it', // Italian -> Italy
  pt: 'pt', // Portuguese -> Portugal
}

// Default supported languages
const SUPPORTED_LANGUAGES: Readonly<Record<LanguageCode, { name: string; nativeName: string; countryCode: string }>> = {
  es: { name: 'Spanish', nativeName: 'Español', countryCode: 'es' },
  en: { name: 'English', nativeName: 'English', countryCode: 'gb' },
  fr: { name: 'French', nativeName: 'Français', countryCode: 'fr' },
  de: { name: 'German', nativeName: 'Deutsch', countryCode: 'de' },
  it: { name: 'Italian', nativeName: 'Italiano', countryCode: 'it' },
  pt: { name: 'Portuguese', nativeName: 'Português', countryCode: 'pt' },
} as const

export const DEFAULT_LANGUAGE: LanguageCode = 'es'

// Helper function to get language display name
export function getLanguageDisplayName(code: LanguageCode): string {
  return SUPPORTED_LANGUAGES[code]?.nativeName || code
}

// Helper function to get country code for language (for direct SVG imports)
export function getLanguageCountryCode(code: LanguageCode): string {
  return LANGUAGE_TO_COUNTRY_CODE[code] || 'xx'
}
