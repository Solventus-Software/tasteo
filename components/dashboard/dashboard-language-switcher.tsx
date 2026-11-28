'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Globe } from 'lucide-react';
import { useUpdateUserPreferences } from '@/lib/hooks/use-user';

export function DashboardLanguageSwitcher() {
  const locale = useLocale();
  const t = useTranslations('auth.locales');
  const updatePreferences = useUpdateUserPreferences();
  const [isOpen, setIsOpen] = useState(false);

  const handleLocaleChange = async (newLocale: 'en' | 'es') => {
    // Both keys: Clerk's own screens (Mi Perfil) read the second one
    localStorage.setItem('preferred-locale', newLocale);
    localStorage.setItem('clerk-language-preference', newLocale);
    try {
      // The profile page treats the saved preference as the source of truth
      // (not waited for without a connection).
      await Promise.race([
        updatePreferences.mutate({ language_preference: newLocale }),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]);
    } catch {
      // The language still changes on this device
    }
    // Reload page to apply language change
    window.location.reload();
  };

  return (
    <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <Globe className="h-4 w-4" />
          <span className="hidden sm:inline">
            {locale === 'en' ? 'EN' : 'ES'}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onClick={() => handleLocaleChange('en')}
          className={locale === 'en' ? 'bg-accent' : ''}
        >
          {t('en')}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => handleLocaleChange('es')}
          className={locale === 'es' ? 'bg-accent' : ''}
        >
          {t('es')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}