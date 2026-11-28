"use client";

import { NextIntlClientProvider } from 'next-intl';
import { setMessageLocale } from '@/lib/i18n/msg';
import { useState, useEffect, ReactNode } from 'react';
import { TasteoLoadingScreen } from '@/components/restaurant/tasteo-loading-screen';

interface IntlProviderProps {
  children: ReactNode;
}

// Get browser language with fallback
function getBrowserLanguage(): string {
  if (typeof window === 'undefined') {
    return 'es'; // Default for SSR
  }

  // Check for stored preference first
  const storedLocale = localStorage.getItem('preferred-locale');
  if (storedLocale && ['es', 'en'].includes(storedLocale)) {
    return storedLocale;
  }

  const browserLang = navigator.language || (navigator as Navigator & { userLanguage?: string }).userLanguage;
  const langCode = browserLang?.split('-')[0] || 'es';

  // Check if we support this language
  const supportedLanguages = ['es', 'en'];
  return supportedLanguages.includes(langCode) ? langCode : 'es';
}

// Function to load messages for a given locale
async function loadMessages(locale: string): Promise<Record<string, unknown>> {
  try {
    const [
      auth,
      dashboard,
      common,
      onboarding,
      allergens,
      dietaryFilters,
      client,
      register,
      orders,
      pos,
      tables,
      analytics,
      menu,
      staff,
      itemForm,
      settings,
      invoices,
      subscription,
      upgrade,
      inventory,
      categoryOptions,
      registerClosings,
      registerPayments,
      admin,
      notifications,
      profile,
    ] = await Promise.all([
      import(`../../messages/${locale}/auth.json`),
      import(`../../messages/${locale}/dashboard.json`),
      import(`../../messages/${locale}/common.json`),
      import(`../../messages/${locale}/onboarding.json`),
      import(`../../messages/${locale}/allergens.json`),
      import(`../../messages/${locale}/dietary-filters.json`),
      import(`../../messages/${locale}/client.json`),
      import(`../../messages/${locale}/register.json`),
      import(`../../messages/${locale}/orders.json`),
      import(`../../messages/${locale}/pos.json`),
      import(`../../messages/${locale}/tables.json`),
      import(`../../messages/${locale}/analytics.json`),
      import(`../../messages/${locale}/menu.json`),
      import(`../../messages/${locale}/staff.json`),
      import(`../../messages/${locale}/item-form.json`),
      import(`../../messages/${locale}/settings.json`),
      import(`../../messages/${locale}/invoices.json`),
      import(`../../messages/${locale}/subscription.json`),
      import(`../../messages/${locale}/upgrade.json`),
      import(`../../messages/${locale}/inventory.json`),
      import(`../../messages/${locale}/category-options.json`),
      import(`../../messages/${locale}/register-closings.json`),
      import(`../../messages/${locale}/register-payments.json`),
      import(`../../messages/${locale}/admin.json`),
      import(`../../messages/${locale}/notifications.json`),
      import(`../../messages/${locale}/profile.json`),
      // Before anything renders, so no text flashes in the wrong language.
      setMessageLocale(locale),
    ]);

    return {
      auth: auth.default,
      dashboard: dashboard.default,
      common: common.default,
      onboarding: onboarding.default,
      allergens: allergens.default,
      dietaryFilters: dietaryFilters.default,
      ...client.default,
      register: register.default,
      orders: orders.default,
      pos: pos.default,
      tables: tables.default,
      analytics: analytics.default,
      menu: menu.default,
      staff: staff.default,
      itemForm: itemForm.default,
      settings: settings.default,
      invoices: invoices.default,
      subscription: subscription.default,
      upgrade: upgrade.default,
      inventory: inventory.default,
      categoryOptions: categoryOptions.default,
      registerClosings: registerClosings.default,
      registerPayments: registerPayments.default,
      admin: admin.default,
      notifications: notifications.default,
      profile: profile.default,
    };
  } catch {
    // Fallback to Spanish if loading fails
    return loadMessages('es');
  }
}

export function IntlProvider({ children }: IntlProviderProps) {
  const [locale, setLocaleState] = useState<string>('es');
  const [messages, setMessages] = useState<Record<string, unknown> | null>(null);

  // Listen for locale changes from localStorage
  useEffect(() => {
    const handleLocaleChange = (event?: CustomEvent<string>) => {
      const newLocale = event?.detail || localStorage.getItem('preferred-locale') || getBrowserLanguage();
      if (newLocale !== locale && (newLocale === 'es' || newLocale === 'en')) {
        setLocaleState(newLocale);
        loadMessages(newLocale).then(setMessages);
      }
    };

    // Listen for custom locale change events (same-tab updates)
    const customHandler = ((e: CustomEvent<string>) => handleLocaleChange(e)) as EventListener;
    const storageHandler = () => handleLocaleChange();
    window.addEventListener('locale-change', customHandler);
    
    // Listen for storage events (from other tabs/windows)
    window.addEventListener('storage', storageHandler);

    return () => {
      window.removeEventListener('locale-change', customHandler);
      window.removeEventListener('storage', storageHandler);
    };
  }, [locale]);

  useEffect(() => {
    const detectedLocale = getBrowserLanguage();
    setLocaleState(detectedLocale);

    loadMessages(detectedLocale).then(setMessages);
  }, []);

  // Don't render until messages are loaded to avoid context errors
  if (!messages) {
    return <TasteoLoadingScreen isLoading={true} />;
  }

  return (
    <NextIntlClientProvider 
      locale={locale} 
      messages={messages}
      timeZone="Europe/Madrid"
    >
      {children}
    </NextIntlClientProvider>
  );
}
