'use client';

import { msg } from '@/lib/i18n/msg';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@clerk/nextjs';
import { useConvexAuth } from 'convex/react';
import { TasteoLoadingScreen } from '@/components/restaurant/tasteo-loading-screen';
import { usePlatformAdminAccess } from '@/lib/hooks/use-platform-admin';

export default function PostAuthPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const { isLoaded: clerkLoaded, isSignedIn } = useAuth();
  const { access, hasAccess, isLoading: accessLoading } = usePlatformAdminAccess();

  useEffect(() => {
    if (authLoading || !clerkLoaded) {
      return;
    }

    if (!isAuthenticated) {
      // Just after sign-up or sign-in Clerk has the session before Convex has
      // its token; wait instead of bouncing to /sign-in and back.
      if (!isSignedIn) router.replace('/sign-in');
      return;
    }

    if (!accessLoading && access) {
      router.replace(hasAccess ? '/admin' : '/dashboard');
    }
  }, [authLoading, clerkLoaded, isSignedIn, isAuthenticated, accessLoading, access, hasAccess, router]);

  return <TasteoLoadingScreen isLoading={true} message={msg("Preparando tu espacio...")} />;
}
