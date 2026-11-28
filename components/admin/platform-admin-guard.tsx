'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useConvexAuth } from 'convex/react';
import { TasteoLoadingScreen } from '@/components/restaurant/tasteo-loading-screen';
import { usePlatformAdminAccess } from '@/lib/hooks/use-platform-admin';

interface PlatformAdminGuardProps {
  children: React.ReactNode;
}

export function PlatformAdminGuard({ children }: PlatformAdminGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const { access, hasAccess, isLoading: accessLoading } = usePlatformAdminAccess();

  useEffect(() => {
    if (authLoading) {
      return;
    }

    if (!isAuthenticated) {
      const redirect = encodeURIComponent(pathname || '/admin');
      router.replace(`/sign-in?redirect_url=${redirect}`);
      return;
    }

    if (!accessLoading && access && !hasAccess) {
      router.replace('/dashboard');
    }
  }, [authLoading, isAuthenticated, accessLoading, access, hasAccess, pathname, router]);

  if (authLoading || !isAuthenticated || accessLoading || !access || !hasAccess) {
    return <TasteoLoadingScreen isLoading={true} message="Checking access..." />;
  }

  return <>{children}</>;
}
