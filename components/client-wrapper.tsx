'use client';

import { useAuthStateCleanup } from '@/lib/hooks/use-auth-state-cleanup';

interface ClientWrapperProps {
  children: React.ReactNode;
}

export function ClientWrapper({ children }: ClientWrapperProps) {
  // Automatically clear user data when auth state changes
  useAuthStateCleanup();

  return <>{children}</>;
}
