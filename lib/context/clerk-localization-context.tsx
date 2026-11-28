"use client";

import React, { createContext, useContext, useState, useEffect } from 'react';

type LanguagePreference = 'es' | 'en' | 'fr' | 'it';

interface ClerkLocalizationContextType {
  languagePreference: LanguagePreference;
  setLanguagePreference: (language: LanguagePreference) => void;
}

const ClerkLocalizationContext = createContext<ClerkLocalizationContextType | undefined>(undefined);

export function ClerkLocalizationProvider({ children }: { children: React.ReactNode }) {
  const [languagePreference, setLanguagePreferenceState] = useState<LanguagePreference>('es');

  const setLanguagePreference = (language: LanguagePreference) => {
    setLanguagePreferenceState(language);
    // Store in localStorage for persistence
    if (typeof window !== 'undefined') {
      localStorage.setItem('clerk-language-preference', language);
    }
  };

  // Load from localStorage on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('clerk-language-preference') as LanguagePreference;
      if (stored && ['es', 'en', 'fr', 'it'].includes(stored)) {
        setLanguagePreferenceState(stored);
      } else if (navigator.language?.startsWith('en')) {
        // Same rule as IntlProvider, so Clerk's forms match the rest of the page.
        setLanguagePreferenceState('en');
      }
    }
  }, []);

  // Follow the language switchers, which change the language without a reload.
  useEffect(() => {
    const handleLocaleChange = (event: Event) => {
      const language = (event as CustomEvent<LanguagePreference>).detail;
      if (['es', 'en', 'fr', 'it'].includes(language)) {
        setLanguagePreferenceState(language);
      }
    };

    window.addEventListener('locale-change', handleLocaleChange);
    return () => window.removeEventListener('locale-change', handleLocaleChange);
  }, []);

  return (
    <ClerkLocalizationContext.Provider value={{ languagePreference, setLanguagePreference }}>
      {children}
    </ClerkLocalizationContext.Provider>
  );
}

export function useClerkLocalization() {
  const context = useContext(ClerkLocalizationContext);
  if (context === undefined) {
    throw new Error('useClerkLocalization must be used within a ClerkLocalizationProvider');
  }
  return context;
}
