"use client";

import { useLocale } from 'next-intl';
import { useState, useEffect } from 'react';

interface LanguageSwitcherProps {
  variant?: 'light' | 'dark';
  className?: string;
  reloadOnChange?: boolean; // If true, reloads page. If false, updates dynamically
}

export function LanguageSwitcher({
  variant = 'light',
  className = "",
  reloadOnChange = true // Default to reload for backward compatibility
}: LanguageSwitcherProps) {
  const currentLocale = useLocale();
  const [isChanging, setIsChanging] = useState(false);

  // Listen for language changes from preferences page
  useEffect(() => {
    const handleLocaleChange = (event: CustomEvent) => {
      const newLocale = event.detail;
      if (newLocale !== currentLocale && reloadOnChange) {
        setIsChanging(true);
        window.location.reload();
      }
    };

    window.addEventListener('locale-change', handleLocaleChange as EventListener);
    return () => {
      window.removeEventListener('locale-change', handleLocaleChange as EventListener);
    };
  }, [currentLocale, reloadOnChange]);

  const toggleLanguage = () => {
    if (isChanging) return; // Prevent multiple clicks

    const newLocale = currentLocale === 'es' ? 'en' : 'es';

    // Store preference in localStorage (matches IntlProvider)
    localStorage.setItem('preferred-locale', newLocale);

    // Also sync with Clerk localization context
    localStorage.setItem('clerk-language-preference', newLocale);

    if (reloadOnChange) {
      // Reload page to apply new locale (original behavior)
      setIsChanging(true);
      window.location.reload();
    } else {
      // Dispatch a custom event to notify IntlProvider of the change (same-tab, no reload)
      window.dispatchEvent(new CustomEvent('locale-change', { detail: newLocale }));

      // Small delay to allow state update, then trigger a re-render
      setIsChanging(true);
      setTimeout(() => {
        setIsChanging(false);
      }, 100);
    }
  };

  const baseClasses = "flex items-center space-x-2 px-3 py-2 rounded-lg transition-all duration-200";

  const variantClasses = {
    light: "bg-transparent text-white hover:opacity-80",
    dark: "bg-gray-100 text-gray-700 hover:bg-gray-200"
  };

  return (
    <button
      onClick={toggleLanguage}
      className={`${baseClasses} ${variantClasses[variant]} ${className}`}
      style={{ fontFamily: 'Inter, sans-serif' }}
    >
      {/* Globe icon */}
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129"
        />
      </svg>
      <span className="text-sm font-medium">
        {currentLocale === 'es' ? 'EN' : 'ES'}
      </span>
    </button>
  );
}