"use client";

import { ClerkProvider } from '@clerk/nextjs';
import { esES, enUS, frFR, itIT } from '@clerk/localizations';
import { ReactNode } from 'react';
import { useClerkLocalization } from '@/lib/context/clerk-localization-context';

interface ClerkProviderWrapperProps {
  children: ReactNode;
}

export function ClerkProviderWrapper({ children }: ClerkProviderWrapperProps) {
  const { languagePreference } = useClerkLocalization();

  // Get the appropriate Clerk localization
  const getClerkLocalization = () => {
    switch (languagePreference) {
      case 'en': return enUS;
      case 'fr': return frFR;
      case 'it': return itIT;
      case 'es':
      default: return esES;
    }
  };

  return (
    <ClerkProvider
      localization={getClerkLocalization()}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      afterSignInUrl="/post-auth"
      afterSignUpUrl="/post-auth"
    >
      {children}
    </ClerkProvider>
  );
}
